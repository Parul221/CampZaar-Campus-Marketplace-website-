const express = require("express");
const { v4: uuid } = require("uuid");
const { createHmac, randomInt, timingSafeEqual } = require("node:crypto");
const { Conversation, Listing, Message, User } = require("../db/schema");
const serialize = require("../db/serialize");
const { auth } = require("../middleware/auth");
const asyncHandler = require("../middleware/asyncHandler");
const { broadcast } = require("../websocket/wsServer");
const sendSaleOtpEmail = require("../services/sendSaleOtpEmail");

const router = express.Router();
const SALE_OTP_TTL_MS = 10 * 60 * 1000;
const SALE_OTP_RESEND_DELAY_MS = 60 * 1000;
const SALE_OTP_MAX_ATTEMPTS = 5;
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

function saleConfirmationSummary(conversation, userId) {
  const sale = conversation.sale_confirmation;
  if (!sale) return null;
  const summary = {
    id: sale.id,
    status: sale.status,
    requested_at: sale.requested_at,
    expires_at: sale.expires_at,
    buyer_verified: Boolean(sale.buyer_verified_at),
    seller_verified: Boolean(sale.seller_verified_at),
  };
  if (userId) {
    summary.verified_by_you = userId === conversation.buyer_id
      ? summary.buyer_verified
      : userId === conversation.seller_id && summary.seller_verified;
  }
  return summary;
}

function safeConversation(conversation, userId) {
  const result = serialize(conversation);
  result.status = result.status || "open";
  result.sale_confirmation = saleConfirmationSummary(conversation, userId);
  return result;
}

function otpHash(confirmationId, userId, code) {
  return createHmac("sha256", process.env.JWT_SECRET)
    .update(`${confirmationId}:${userId}:${code}`)
    .digest("hex");
}

function matchesOtp(actual, expected) {
  if (typeof actual !== "string" || typeof expected !== "string") return false;
  const actualBytes = Buffer.from(actual, "hex");
  const expectedBytes = Buffer.from(expected, "hex");
  return actualBytes.length === expectedBytes.length
    && timingSafeEqual(actualBytes, expectedBytes);
}

function broadcastSaleUpdate(conversation, type) {
  broadcast([conversation.buyer_id, conversation.seller_id], {
    type,
    data: {
      conversation_id: conversation.id,
      conversation_status: conversation.status || "open",
      sale_confirmation: saleConfirmationSummary(conversation),
    },
  });
}

async function finalizeSale(conversationId) {
  const conversation = await Conversation.findOne({
    id: conversationId,
    status: { $ne: "closed" },
    "sale_confirmation.status": "pending",
    "sale_confirmation.buyer_verified_at": { $ne: null },
    "sale_confirmation.seller_verified_at": { $ne: null },
  }).lean();
  if (!conversation) return { conversation: await Conversation.findOne({ id: conversationId }).lean(), completed: false, conflict: false };

  const listing = await Listing.findOneAndUpdate(
    {
      id: conversation.listing_id,
      seller_id: conversation.seller_id,
      type: "sell",
      status: "active",
    },
    { $set: { status: "sold", sold_conversation_id: conversation.id } },
    { new: true }
  ).lean();
  const alreadyClaimed = listing || await Listing.exists({
    id: conversation.listing_id,
    seller_id: conversation.seller_id,
    status: "sold",
    sold_conversation_id: conversation.id,
  });

  if (!alreadyClaimed) {
    await Conversation.updateOne(
      { id: conversation.id, "sale_confirmation.id": conversation.sale_confirmation.id, "sale_confirmation.status": "pending" },
      { $set: { "sale_confirmation.status": "failed" } }
    );
    return { conversation: await Conversation.findOne({ id: conversationId }).lean(), completed: false, conflict: true };
  }

  const result = await Conversation.updateOne(
    {
      id: conversation.id,
      status: { $ne: "closed" },
      "sale_confirmation.id": conversation.sale_confirmation.id,
      "sale_confirmation.status": "pending",
      "sale_confirmation.buyer_verified_at": { $ne: null },
      "sale_confirmation.seller_verified_at": { $ne: null },
    },
    {
      $set: {
        status: "closed",
        "sale_confirmation.status": "completed",
        "sale_confirmation.completed_at": new Date(),
      },
    }
  );
  return {
    conversation: await Conversation.findOne({ id: conversationId }).lean(),
    completed: result.modifiedCount === 1,
    conflict: false,
  };
}

router.get("/", auth, asyncHandler(async (req, res) => {
  const conversations = await Conversation.find({
    $or: [{ buyer_id: req.user.id }, { seller_id: req.user.id }],
  }).sort({ updated_at: -1, created_at: -1 }).lean();
  const currentConversations = await Promise.all(conversations.map(async (conversation) => {
    const sale = conversation.sale_confirmation;
    if (sale?.status === "pending" && sale.buyer_verified_at && sale.seller_verified_at) {
      const result = await finalizeSale(conversation.id);
      return result.conversation || conversation;
    }
    return conversation;
  }));
  const enriched = await Promise.all(currentConversations.map(async (conversation) => {
    const [lastMessage, unreadCount, otherUser, listing] = await Promise.all([
      Message.findOne({ conversation_id: conversation.id }).sort({ created_at: -1 }).lean(),
      Message.countDocuments({ conversation_id: conversation.id, sender_id: { $ne: req.user.id }, read: false }),
      safeUser(conversation.buyer_id === req.user.id ? conversation.seller_id : conversation.buyer_id),
      listingSummary(conversation.listing_id),
    ]);
    return {
      ...safeConversation(conversation, req.user.id),
      last_message: lastMessage?.text || null,
      last_message_at: lastMessage?.created_at || null,
      unread_count: unreadCount,
      other_user: otherUser,
      listing,
    };
  }));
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
  res.json(await Promise.all(messages.map(async (message) => ({
    ...serialize(message),
    sender: await safeUser(message.sender_id),
  }))));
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
    ...safeConversation(conversation, req.user.id),
    other_user: await safeUser(seller_id),
    listing: await listingSummary(conversation.listing_id),
  });
}));

router.post("/:id/sale-confirmation", auth, asyncHandler(async (req, res) => {
  const conversation = await Conversation.findOne({ id: req.params.id });
  if (!conversation) return res.status(404).json({ error: "Conversation not found" });
  if (conversation.seller_id !== req.user.id) return res.status(403).json({ error: "Only the listing owner can initiate sale confirmation" });
  if (conversation.status === "closed" || conversation.sale_confirmation?.status === "completed") {
    return res.status(409).json({ error: "This conversation is already closed" });
  }
  if (!conversation.listing_id) return res.status(400).json({ error: "This conversation is not linked to a listing" });
  if (!process.env.RESEND_API_KEY || !process.env.EMAIL_FROM) {
    return res.status(503).json({ error: "Email OTP delivery is not configured on the server" });
  }

  const now = new Date();
  const previousRequestAt = conversation.sale_confirmation?.requested_at;
  if (conversation.sale_confirmation?.status === "pending"
    && previousRequestAt
    && now.getTime() - new Date(previousRequestAt).getTime() < SALE_OTP_RESEND_DELAY_MS) {
    return res.status(429).json({ error: "Confirmation codes were sent recently. Wait one minute before resending." });
  }

  const listing = await Listing.findOne({
    id: conversation.listing_id,
    seller_id: conversation.seller_id,
    type: "sell",
    status: "active",
  }).select("id title").lean();
  if (!listing) return res.status(409).json({ error: "This item is no longer available for sale" });

  const [buyer, seller] = await Promise.all([
    User.findOne({ id: conversation.buyer_id }).select("email full_name").lean(),
    User.findOne({ id: conversation.seller_id }).select("email full_name").lean(),
  ]);
  if (!buyer?.email || !seller?.email) return res.status(409).json({ error: "Both participants need an email address to confirm the sale" });

  const confirmationId = uuid();
  const buyerCode = String(randomInt(100000, 1000000));
  const sellerCode = String(randomInt(100000, 1000000));
  const expiresAt = new Date(now.getTime() + SALE_OTP_TTL_MS);
  conversation.sale_confirmation = {
    id: confirmationId,
    status: "pending",
    requested_at: now,
    expires_at: expiresAt,
    buyer_otp_hash: otpHash(confirmationId, conversation.buyer_id, buyerCode),
    seller_otp_hash: otpHash(confirmationId, conversation.seller_id, sellerCode),
    buyer_verified_at: null,
    seller_verified_at: null,
    buyer_attempts: 0,
    seller_attempts: 0,
  };
  await conversation.save();

  const deliveries = await Promise.allSettled([
    sendSaleOtpEmail({
      recipient: buyer.email,
      userName: buyer.full_name,
      listingTitle: listing.title,
      code: buyerCode,
      expiresMinutes: SALE_OTP_TTL_MS / 60000,
    }),
    sendSaleOtpEmail({
      recipient: seller.email,
      userName: seller.full_name,
      listingTitle: listing.title,
      code: sellerCode,
      expiresMinutes: SALE_OTP_TTL_MS / 60000,
    }),
  ]);
  const deliveryFailure = deliveries.find(result => result.status === "rejected");
  if (deliveryFailure) {
    conversation.sale_confirmation.status = "delivery_failed";
    conversation.sale_confirmation.buyer_otp_hash = null;
    conversation.sale_confirmation.seller_otp_hash = null;
    await conversation.save();
    console.error("Sale confirmation email delivery failed:", deliveryFailure.reason.message);
    broadcastSaleUpdate(conversation, "sale_confirmation_updated");
    return res.status(502).json({ error: "Unable to deliver both confirmation emails. Please try again." });
  }

  broadcastSaleUpdate(conversation, "sale_confirmation_updated");
  res.status(202).json({
    conversation_status: conversation.status || "open",
    sale_confirmation: saleConfirmationSummary(conversation, req.user.id),
  });
}));

router.post("/:id/sale-confirmation/verify", auth, asyncHandler(async (req, res) => {
  if (typeof req.body.code !== "string" || !/^\d{6}$/.test(req.body.code)) {
    return res.status(400).json({ error: "Enter the six-digit code from your email" });
  }

  let conversation = await Conversation.findOne({ id: req.params.id }).lean();
  if (!conversation) return res.status(404).json({ error: "Conversation not found" });
  if (!isParticipant(conversation, req.user.id)) return res.status(403).json({ error: "Forbidden" });
  if (conversation.status === "closed") return res.status(409).json({ error: "This conversation is already closed" });

  const sale = conversation.sale_confirmation;
  if (!sale || sale.status !== "pending") return res.status(409).json({ error: "There is no active sale confirmation" });

  const now = new Date();
  if (new Date(sale.expires_at).getTime() <= now.getTime()) {
    await Conversation.updateOne(
      { id: conversation.id, "sale_confirmation.id": sale.id, "sale_confirmation.status": "pending" },
      {
        $set: {
          "sale_confirmation.status": "expired",
          "sale_confirmation.buyer_otp_hash": null,
          "sale_confirmation.seller_otp_hash": null,
        },
      }
    );
    conversation = await Conversation.findOne({ id: conversation.id }).lean();
    broadcastSaleUpdate(conversation, "sale_confirmation_updated");
    return res.status(410).json({ error: "This code has expired. Ask the seller to send new codes." });
  }

  const role = req.user.id === conversation.buyer_id ? "buyer" : "seller";
  const hashField = `${role}_otp_hash`;
  const verifiedField = `${role}_verified_at`;
  const attemptsField = `sale_confirmation.${role}_attempts`;
  if (sale[`${role}_attempts`] >= SALE_OTP_MAX_ATTEMPTS) {
    return res.status(429).json({ error: "Too many incorrect attempts. Ask the seller to send new codes." });
  }
  if (!matchesOtp(otpHash(sale.id, req.user.id, req.body.code), sale[hashField])) {
    const updated = await Conversation.findOneAndUpdate(
      {
        id: conversation.id,
        status: { $ne: "closed" },
        "sale_confirmation.id": sale.id,
        "sale_confirmation.status": "pending",
        "sale_confirmation.expires_at": { $gt: now },
        [attemptsField]: { $lt: SALE_OTP_MAX_ATTEMPTS },
      },
      { $inc: { [attemptsField]: 1 } },
      { new: true }
    ).lean();
    if (!updated) return res.status(429).json({ error: "This confirmation code is no longer available" });
    const attempts = updated.sale_confirmation[`${role}_attempts`];
    return res.status(400).json({
      error: `Incorrect code. ${SALE_OTP_MAX_ATTEMPTS - attempts} attempts remaining.`,
    });
  }

  await Conversation.updateOne(
    {
      id: conversation.id,
      status: { $ne: "closed" },
      "sale_confirmation.id": sale.id,
      "sale_confirmation.status": "pending",
      [`sale_confirmation.${hashField}`]: sale[hashField],
      [`sale_confirmation.${verifiedField}`]: null,
    },
    { $set: { [`sale_confirmation.${verifiedField}`]: now } }
  );
  conversation = await Conversation.findOne({ id: conversation.id }).lean();
  if (conversation.sale_confirmation.id !== sale.id) {
    return res.status(409).json({ error: "These confirmation codes have been replaced" });
  }

  if (conversation.sale_confirmation.buyer_verified_at && conversation.sale_confirmation.seller_verified_at) {
    const result = await finalizeSale(conversation.id);
    conversation = result.conversation;
    if (result.conflict) {
      broadcastSaleUpdate(conversation, "sale_confirmation_updated");
      return res.status(409).json({ error: "This listing is no longer available to mark as sold" });
    }
    if (result.completed) broadcastSaleUpdate(conversation, "sale_completed");
  } else {
    broadcastSaleUpdate(conversation, "sale_confirmation_updated");
  }

  res.json({
    conversation_status: conversation.status || "open",
    sale_confirmation: saleConfirmationSummary(conversation, req.user.id),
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
