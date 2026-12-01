const express = require("express");
const { v4: uuid } = require("uuid");
const { User, Listing, Review, Startup, StartupUpvote } = require("../db/schema");
const serialize = require("../db/serialize");
const { auth, optionalAuth } = require("../middleware/auth");
const asyncHandler = require("../middleware/asyncHandler");

const usersRouter = express.Router();
const startupsRouter = express.Router();

usersRouter.get("/:id", optionalAuth, asyncHandler(async (req, res) => {
  const user = await User.findOne({ id: req.params.id })
    .select("id username full_name college bio avatar_url verified rating rating_count joined_at")
    .lean();
  if (!user) return res.status(404).json({ error: "User not found" });

  const [activeListings, soldListings, reviewCount, reviews] = await Promise.all([
    Listing.countDocuments({ seller_id: req.params.id, status: "active" }),
    Listing.countDocuments({ seller_id: req.params.id, status: "sold" }),
    Review.countDocuments({ seller_id: req.params.id }),
    Review.find({ seller_id: req.params.id }).sort({ created_at: -1 }).limit(10).lean(),
  ]);
  const reviewerIds = [...new Set(reviews.map((review) => review.reviewer_id))];
  const reviewers = await User.find({ id: { $in: reviewerIds } })
    .select("id username full_name avatar_url").lean();
  const byId = new Map(reviewers.map((reviewer) => [reviewer.id, serialize(reviewer)]));

  res.json({
    ...serialize(user),
    stats: { listings: activeListings, sold: soldListings, reviews: reviewCount },
    reviews: reviews.map((review) => ({
      ...serialize(review),
      username: byId.get(review.reviewer_id)?.username,
      full_name: byId.get(review.reviewer_id)?.full_name,
      avatar_url: byId.get(review.reviewer_id)?.avatar_url,
    })),
  });
}));

usersRouter.post("/:id/review", auth, asyncHandler(async (req, res) => {
  const { rating, text, listing_id } = req.body;
  const score = Number(rating);
  if (!Number.isInteger(score) || score < 1 || score > 5 || typeof text !== "string" || !text.trim()) {
    return res.status(400).json({ error: "A rating from 1 to 5 and review text are required" });
  }
  if (req.params.id === req.user.id) return res.status(400).json({ error: "Cannot review yourself" });
  if (!(await User.exists({ id: req.params.id }))) return res.status(404).json({ error: "User not found" });

  await Review.create({
    id: uuid(),
    reviewer_id: req.user.id,
    seller_id: req.params.id,
    listing_id: listing_id || null,
    rating: score,
    text: text.trim(),
  });
  const [aggregate] = await Review.aggregate([
    { $match: { seller_id: req.params.id } },
    { $group: { _id: null, average: { $avg: "$rating" }, count: { $sum: 1 } } },
  ]);
  await User.updateOne({ id: req.params.id }, {
    $set: { rating: Math.round(aggregate.average * 10) / 10, rating_count: aggregate.count },
  });
  res.status(201).json({ success: true });
}));

startupsRouter.get("/", optionalAuth, asyncHandler(async (req, res) => {
  const filter = typeof req.query.category === "string" && req.query.category !== "All"
    ? { category: req.query.category }
    : {};
  const rows = await Startup.find(filter).sort({ upvotes: -1, created_at: -1 }).lean();
  const founderIds = [...new Set(rows.map((startup) => startup.founder_id))];
  const founders = await User.find({ id: { $in: founderIds } }).select("id username full_name college").lean();
  const founderById = new Map(founders.map((founder) => [founder.id, serialize(founder)]));
  const upvotes = req.user
    ? await StartupUpvote.find({ user_id: req.user.id, startup_id: { $in: rows.map((row) => row.id) } }).select("startup_id").lean()
    : [];
  const upvotedIds = new Set(upvotes.map((upvote) => upvote.startup_id));

  res.json(rows.map((row) => {
    const founder = founderById.get(row.founder_id) || {};
    return {
      ...serialize(row),
      username: founder.username,
      full_name: founder.full_name,
      college: founder.college,
      upvoted: upvotedIds.has(row.id),
    };
  }));
}));

startupsRouter.post("/", auth, asyncHandler(async (req, res) => {
  const { name, tagline, description, category, stage, raised, looking_for, website, tags } = req.body;
  if (![name, tagline, description, category, stage].every((value) => typeof value === "string" && value.trim())) {
    return res.status(400).json({ error: "Name, tagline, description, category and stage are required" });
  }
  const startup = await Startup.create({
    id: uuid(),
    founder_id: req.user.id,
    name: name.trim(),
    tagline: tagline.trim(),
    description: description.trim(),
    category: category.trim(),
    stage: stage.trim(),
    raised: raised || "",
    looking_for: looking_for || "",
    website: website || "",
    tags: Array.isArray(tags) ? tags : [],
  });
  res.status(201).json(serialize(startup));
}));

startupsRouter.post("/:id/upvote", auth, asyncHandler(async (req, res) => {
  if (!(await Startup.exists({ id: req.params.id }))) return res.status(404).json({ error: "Startup not found" });
  const existing = await StartupUpvote.findOneAndDelete({ user_id: req.user.id, startup_id: req.params.id });
  if (existing) {
    await Startup.updateOne({ id: req.params.id, upvotes: { $gt: 0 } }, { $inc: { upvotes: -1 } });
    return res.json({ upvoted: false });
  }
  try {
    await StartupUpvote.create({ user_id: req.user.id, startup_id: req.params.id });
  } catch (error) {
    if (error.code !== 11000) throw error;
    return res.json({ upvoted: true });
  }
  await Startup.updateOne({ id: req.params.id }, { $inc: { upvotes: 1 } });
  res.json({ upvoted: true });
}));

module.exports = { usersRouter, startupsRouter };
