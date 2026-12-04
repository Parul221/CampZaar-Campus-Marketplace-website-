const express = require("express");
const { Listing, ListingLike, User } = require("../db/schema");
const serialize = require("../db/serialize");
const { auth, optionalAuth } = require("../middleware/auth");
const asyncHandler = require("../middleware/asyncHandler");

const router = express.Router();
const MAX_IMAGE_DATA_URL_LENGTH = 1_400_000;
const imageDataUrlPattern = /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
const orderMap = {
  newest: { created_at: -1 },
  oldest: { created_at: 1 },
  price_asc: { price: 1 },
  price_desc: { price: -1 },
  popular: { views: -1 },
};
const validImages = (images) => Array.isArray(images)
  && images.length <= 5
  && images.every((image) => {
    if (typeof image !== "string") return false;
    if (image.length <= MAX_IMAGE_DATA_URL_LENGTH && imageDataUrlPattern.test(image)) return true;
    if (image.length > 2048) return false;
    try { return new URL(image).protocol === "https:"; } catch { return false; }
  });

async function enrichListing(row, userId) {
  const listing = serialize(row);
  const [seller, like] = await Promise.all([
    User.findOne({ id: listing.seller_id }).select("id username full_name college avatar_url verified rating rating_count").lean(),
    userId ? ListingLike.exists({ user_id: userId, listing_id: listing.id }) : null,
  ]);
  listing.seller = serialize(seller);
  listing.liked = Boolean(like);
  return listing;
}

async function enrichListings(rows, userId) {
  if (rows.length === 0) return [];
  const sellerIds = [...new Set(rows.map((row) => row.seller_id))];
  const listingIds = rows.map((row) => row.id);
  const [sellers, likes] = await Promise.all([
    User.find({ id: { $in: sellerIds } }).select("id username full_name college avatar_url verified rating rating_count").lean(),
    userId
      ? ListingLike.find({ user_id: userId, listing_id: { $in: listingIds } }).select("listing_id").lean()
      : [],
  ]);
  const sellersById = new Map(sellers.map((seller) => [seller.id, seller]));
  const likedIds = new Set(likes.map((like) => like.listing_id));

  return rows.map((row) => {
    const listing = serialize(row);
    listing.seller = serialize(sellersById.get(row.seller_id) || null);
    listing.liked = likedIds.has(row.id);
    return listing;
  });
}

router.get("/", optionalAuth, asyncHandler(async (req, res) => {
  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
  const limit = Math.min(50, Math.max(1, Number.parseInt(req.query.limit, 10) || 20));
  const filter = { status: "active" };
  if (typeof req.query.category === "string" && req.query.category !== "all") filter.category = req.query.category;
  if (typeof req.query.type === "string" && ["sell", "rent"].includes(req.query.type)) filter.type = req.query.type;
  if (typeof req.query.condition === "string") filter.condition = req.query.condition;
  if (req.query.q) {
    const query = String(req.query.q).trim().slice(0, 100).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (query) filter.$or = [{ title: { $regex: query, $options: "i" } }, { description: { $regex: query, $options: "i" } }];
  }

  const [rows, total] = await Promise.all([
    Listing.find(filter).sort(orderMap[req.query.sort] || orderMap.newest).skip((page - 1) * limit).limit(limit).lean(),
    Listing.countDocuments(filter),
  ]);
  res.json({
    listings: await enrichListings(rows, req.user?.id),
    total,
    page,
    pages: Math.ceil(total / limit),
  });
}));

router.get("/user/:userId", optionalAuth, asyncHandler(async (req, res) => {
  const rows = await Listing.find({ seller_id: req.params.userId, status: { $ne: "removed" } }).sort({ created_at: -1 }).lean();
  res.json(await enrichListings(rows, req.user?.id));
}));

router.get("/:id", optionalAuth, asyncHandler(async (req, res) => {
  const row = await Listing.findOneAndUpdate(
    { id: req.params.id },
    { $inc: { views: 1 } },
    { new: true }
  ).lean();
  if (!row) return res.status(404).json({ error: "Listing not found" });
  res.json(await enrichListing(row, req.user?.id));
}));

router.post("/", auth, asyncHandler(async (req, res) => {
  const { title, description, price, original_price, type, rent_period, category, condition, tags, images, meetup_location } = req.body;
  if (typeof title !== "string" || !title.trim()
    || typeof description !== "string" || !description.trim()
    || price === undefined || !type
    || typeof category !== "string" || !category.trim()
    || typeof condition !== "string" || !condition.trim()) {
    return res.status(400).json({ error: "Missing required fields" });
  }
  if (title.trim().length > 140 || description.trim().length > 5000) {
    return res.status(400).json({ error: "Title or description is too long" });
  }
  if (!Number.isFinite(Number(price)) || Number(price) < 0 || !["sell", "rent"].includes(type)) {
    return res.status(400).json({ error: "Enter a valid price and listing type" });
  }
  if (!validImages(images || [])) return res.status(400).json({ error: "Use up to 5 secure HTTPS image URLs" });

  const listing = await Listing.create({
    seller_id: req.user.id,
    title: title.trim(),
    description: description.trim(),
    price: Number(price),
    original_price: original_price === "" || original_price == null ? null : Number(original_price),
    type,
    rent_period: rent_period || null,
    category,
    condition,
    tags: Array.isArray(tags) ? tags : [],
    images: Array.isArray(images) ? images : [],
    meetup_location: meetup_location || "",
  });
  res.status(201).json(await enrichListing(listing, req.user.id));
}));

router.put("/:id", auth, asyncHandler(async (req, res) => {
  const listing = await Listing.findOne({ id: req.params.id });
  if (!listing) return res.status(404).json({ error: "Listing not found" });
  if (listing.seller_id !== req.user.id) return res.status(403).json({ error: "Forbidden" });

  const { title, description, price, original_price, condition, tags, images, meetup_location, status } = req.body;
  if (price !== undefined && (!Number.isFinite(Number(price)) || Number(price) < 0)) {
    return res.status(400).json({ error: "Enter a valid price" });
  }
  if (status !== undefined && !["active", "sold", "removed"].includes(status)) {
    return res.status(400).json({ error: "Invalid listing status" });
  }
  if (status === "sold") {
    return res.status(400).json({ error: "Complete sale confirmation in a buyer conversation to mark this listing sold" });
  }
  if (images !== undefined && !validImages(images)) {
    return res.status(400).json({ error: "Use up to 5 secure HTTPS image URLs" });
  }
  ["title", "description", "condition", "meetup_location"].forEach((field) => {
    if (typeof req.body[field] === "string") listing[field] = req.body[field].trim();
  });
  if (price !== undefined) listing.price = Number(price);
  if (original_price !== undefined) listing.original_price = original_price === "" || original_price == null ? null : Number(original_price);
  if (Array.isArray(tags)) listing.tags = tags;
  if (Array.isArray(images)) listing.images = images;
  if (status !== undefined) listing.status = status;

  await listing.save();
  res.json(await enrichListing(listing, req.user.id));
}));

router.delete("/:id", auth, asyncHandler(async (req, res) => {
  const listing = await Listing.findOne({ id: req.params.id });
  if (!listing) return res.status(404).json({ error: "Listing not found" });
  if (listing.seller_id !== req.user.id) return res.status(403).json({ error: "Forbidden" });
  listing.status = "removed";
  await listing.save();
  res.json({ success: true });
}));

router.post("/:id/like", auth, asyncHandler(async (req, res) => {
  if (!(await Listing.exists({ id: req.params.id, status: "active" }))) return res.status(404).json({ error: "Active listing not found" });
  const existing = await ListingLike.findOneAndDelete({ user_id: req.user.id, listing_id: req.params.id });
  if (existing) return res.json({ liked: false });

  try {
    await ListingLike.create({ user_id: req.user.id, listing_id: req.params.id });
  } catch (error) {
    if (error.code !== 11000) throw error;
  }
  res.json({ liked: true });
}));

module.exports = router;
