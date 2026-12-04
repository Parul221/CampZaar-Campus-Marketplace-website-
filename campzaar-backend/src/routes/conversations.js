const express = require("express");
const { v4: uuid } = require("uuid");
const { Conversation, Listing, Message, User } = require("../db/schema");
const serialize = require("../db/serialize");
const { auth } = require("../middleware/auth");
const asyncHandler = require("../middleware/asyncHandler");
const { broadcast } = require("../websocket/wsServer");

const router = express.Router();
const safeUser = async (id) => serialize(
  await User.findOne({ id }).select("id username full_name avatar_url college").lean()
);
const listingSummary = async (id) => {
  if (!id) return null;
  const listing = await Listing.findOne({ id }).select("id title price images status type").lean();
  return serialize(listing);
};
const isParticipant = (conversation, userId) =>
  conversation.buyer_id === userId || conversation.seller_id === userId;

function safeConversation(conversation) {
  const result = serialize(conversation);
  result.status = result.status || "open";
  delete result.sale_confirmation;
  return result;
}

function broadcastConversationClosed(conversation) {
  broadcast([conversation.buyer_id, conversation.seller_id], {
    type: "conversation_closed",
    data: {
      conversation_id: conversation.id,
      conversation_status: "closed",
      listing_status: "sold",
    },
  });
}

router.get("/", auth, asyncHandler(async (req, res) => {
  const conversations = await Conversation.find({
    $or: [{ buyer_id: req.user.id }, { seller_id: req.user.id }],
  }).sort({ updated_at: -1, created_at: -1 }).lean();
  const conversationIds = conversations.map((conversation) => conversation.id);
  const otherUserIds = [...new Set(conversations.map((conversation) =>
    conversation.buyer_id === req.user.id ? conversation.seller_id : conversation.buyer_id
  ))];
  const listingIds = [...new Set(conversations.map((conversation) => conversation.listing_id).filter(Boolean))];
  const [messageSummaries, users, listings] = conversationIds.length
    ? await Promise.all([
      Message.aggregate([
        { $match: { conversation_id: { $in: conversationIds } } },
        { $sort: { created_at: -1 } },
        {
          $group: {
            _id: "$conversation_id",
            last_message: { $first: "$text" },
            last_message_at: { $first: "$created_at" },
            unread_count: {
              $sum: {
                $cond: [
                  { $and: [{ $ne: ["$sender_id", req.user.id] }, { $eq: ["$read", false] }] },
                  1,
                  0,
                ],
              },
            },
          },
        },
      ]),
      User.find({ id: { $in: otherUserIds } }).select("id username full_name avatar_url college").lean(),
      Listing.find({ id: { $in: listingIds } }).select("id title price images status type").lean(),
    ])
    : [[], [], []];
  const summariesByConversation = new Map(messageSummaries.map((summary) => [summary._id, summary]));
  const usersById = new Map(users.map((user) => [user.id, user]));
  const listingsById = new Map(listings.map((listing) => [listing.id, listing]));
  const enriched = conversations.map((conversation) => {
    const summary = summariesByConversation.get(conversation.id);
    const otherUserId = conversation.buyer_id === req.user.id ? conversation.seller_id : conversation.buyer_id;
    return {
      ...safeConversation(conversation),
      last_message: summary?.last_message || null,
      last_message_at: summary?.last_message_at || null,
      unread_count: summary?.unread_count || 0,
      other_user: serialize(usersById.get(otherUserId) || null),
      listing: serialize(listingsById.get(conversation.listing_id) || null),
    };
  });
  res.json(enriched);
}));

router.get("/:id/messages", auth, asyncHandler(async (req, res) => {
  const conversation = await Conversation.findOne({ id: req.params.id }).lean();
  if (!conversation) return res.status(404).json({ error: "Conversation not found" });
  if (!isParticipant(conversation, req.user.id)) return res.status(403).json({ error: "Forbidden" });

  await Message.updateMany(
    { conversation_id: req.params.id, sender_id: { $ne: req.user.id }, read: false },
    { $set: { read: true } }
  );
  const messages = await Message.find({ conversation_id: req.params.id }).sort({ created_at: 1 }).lean();
  const senderIds = [...new Set(messages.map((message) => message.sender_id))];
  const senders = await User.find({ id: { $in: senderIds } })
    .select("id username full_name avatar_url college")
    .lean();
  const sendersById = new Map(senders.map((sender) => [sender.id, sender]));
  res.json(messages.map((message) => ({
    ...serialize(message),
    sender: serialize(sendersById.get(message.sender_id) || null),
  })));
}));

router.post("/", auth, asyncHandler(async (req, res) => {
  const { listing_id, seller_id } = req.body;
  if (typeof seller_id !== "string" || !seller_id) return res.status(400).json({ error: "seller_id is required" });
  if (seller_id === req.user.id) return res.status(400).json({ error: "Cannot message yourself" });
  if (!(await User.exists({ id: seller_id }))) return res.status(404).json({ error: "Seller not found" });
  if (listing_id) {
    const listing = await Listing.findOne({ id: listing_id, seller_id, status: "active" }).lean();
    if (!listing) return res.status(404).json({ error: "Active listing not found for this seller" });
  }

  const filter = { buyer_id: req.user.id, seller_id, listing_id: listing_id || null };
  let conversation = await Conversation.findOne(filter);
  if (!conversation) {
    try {
      conversation = await Conversation.create({ id: uuid(), ...filter });
    } catch (error) {
      if (error.code !== 11000) throw error;
      conversation = await Conversation.findOne(filter);
    }
  }
  res.json({
    ...safeConversation(conversation),
    other_user: await safeUser(seller_id),
    listing: await listingSummary(conversation.listing_id),
  });
}));

router.post("/:id/close-sale", auth, asyncHandler(async (req, res) => {
  const conversation = await Conversation.findOne({ id: req.params.id }).lean();
  if (!conversation) return res.status(404).json({ error: "Conversation not found" });
  if (conversation.seller_id !== req.user.id) return res.status(403).json({ error: "Only the seller can close this deal" });
  if (conversation.status === "closed") {
    return res.status(409).json({ error: "This conversation is already closed" });
  }
  if (!conversation.listing_id) return res.status(400).json({ error: "This conversation is not linked to a listing" });

  const existingListing = await Listing.findOne({
    id: conversation.listing_id,
    seller_id: conversation.seller_id,
  }).select("status sold_conversation_id").lean();
  if (!existingListing) return res.status(404).json({ error: "This listing was not found for your account" });

  const listing = await Listing.findOneAndUpdate(
    {
      id: conversation.listing_id,
      seller_id: conversation.seller_id,
      status: "active",
    },
    { $set: { status: "sold", sold_conversation_id: conversation.id } },
    { new: true }
  ).lean();
  const currentListing = listing || await Listing.findOne({
    id: conversation.listing_id,
    seller_id: conversation.seller_id,
  }).select("status sold_conversation_id").lean();
  const alreadySoldInThisConversation = currentListing?.status === "sold"
    && currentListing.sold_conversation_id === conversation.id;
  if (!listing && !alreadySoldInThisConversation) {
    const status = currentListing?.status || "unavailable";
    return res.status(409).json({ error: `This listing is ${status} and cannot be marked sold` });
  }

  await Conversation.updateOne(
    { id: conversation.id, status: { $ne: "closed" } },
    { $set: { status: "closed" } }
  );
  const closedConversation = await Conversation.findOne({ id: conversation.id }).lean();
  if (closedConversation.status !== "closed") {
    return res.status(409).json({ error: "Unable to close this conversation" });
  }
  broadcastConversationClosed(closedConversation);
  res.json({
    conversation_status: "closed",
    listing_status: "sold",
  });
}));

router.post("/:id/messages", auth, asyncHandler(async (req, res) => {
  const { text } = req.body;
  if (typeof text !== "string" || !text.trim()) return res.status(400).json({ error: "Message text is required" });
  if (text.trim().length > 4000) return res.status(400).json({ error: "Message is too long" });

  const conversation = await Conversation.findOne({ id: req.params.id }).lean();
  if (!conversation) return res.status(404).json({ error: "Conversation not found" });
  if (!isParticipant(conversation, req.user.id)) return res.status(403).json({ error: "Forbidden" });
  if (conversation.status === "closed") return res.status(409).json({ error: "This conversation is closed" });

  const message = await Message.create({
    id: uuid(),
    conversation_id: req.params.id,
    sender_id: req.user.id,
    text: text.trim(),
  });
  await Conversation.updateOne({ id: req.params.id }, { $set: { updated_at: new Date() } });
  const result = { ...serialize(message), sender: await safeUser(req.user.id) };
  broadcast([conversation.buyer_id, conversation.seller_id], { type: "new_message", data: result });
  res.status(201).json(result);
}));

module.exports = router;
