const mongoose = require("mongoose");
const { v4: uuid } = require("uuid");

const timestamps = { timestamps: { createdAt: "created_at", updatedAt: "updated_at" } };
const idField = () => ({ type: String, default: uuid, unique: true });

const userSchema = new mongoose.Schema({
  id: idField(),
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  username: { type: String, required: true, unique: true, lowercase: true, trim: true },
  password: { type: String, required: true, select: false },
  full_name: { type: String, required: true, trim: true },
  college: { type: String, required: true, trim: true },
  bio: { type: String, default: "" },
  avatar_url: { type: String, default: "" },
  verified: { type: Boolean, default: false },
  rating: { type: Number, default: 0 },
  rating_count: { type: Number, default: 0 },
  joined_at: { type: Date, default: Date.now },
}, timestamps);

const listingSchema = new mongoose.Schema({
  id: idField(),
  seller_id: { type: String, required: true, index: true },
  title: { type: String, required: true, trim: true, maxlength: 140 },
  description: { type: String, required: true, maxlength: 5000 },
  price: { type: Number, required: true, min: 0 },
  original_price: { type: Number, default: null, min: 0 },
  type: { type: String, enum: ["sell", "rent"], required: true },
  rent_period: { type: String, default: null },
  category: { type: String, required: true },
  condition: { type: String, required: true },
  tags: { type: [String], default: [] },
  images: { type: [String], default: [] },
  meetup_location: { type: String, default: "" },
  status: { type: String, default: "active", index: true },
  sold_conversation_id: { type: String, default: null },
  views: { type: Number, default: 0 },
}, timestamps);
listingSchema.index({ status: 1, created_at: -1 });
listingSchema.index({ status: 1, category: 1, type: 1, condition: 1 });

const listingLikeSchema = new mongoose.Schema({
  user_id: { type: String, required: true },
  listing_id: { type: String, required: true },
}, { timestamps: { createdAt: "created_at", updatedAt: false } });
listingLikeSchema.index({ user_id: 1, listing_id: 1 }, { unique: true });

const startupSchema = new mongoose.Schema({
  id: idField(),
  founder_id: { type: String, required: true, index: true },
  name: { type: String, required: true, trim: true },
  tagline: { type: String, required: true },
  description: { type: String, required: true },
  category: { type: String, required: true },
  stage: { type: String, required: true },
  raised: { type: String, default: "" },
  looking_for: { type: String, default: "" },
  website: { type: String, default: "" },
  tags: { type: [String], default: [] },
  upvotes: { type: Number, default: 0 },
}, timestamps);

const startupUpvoteSchema = new mongoose.Schema({
  user_id: { type: String, required: true },
  startup_id: { type: String, required: true },
}, { timestamps: { createdAt: "created_at", updatedAt: false } });
startupUpvoteSchema.index({ user_id: 1, startup_id: 1 }, { unique: true });

const reviewSchema = new mongoose.Schema({
  id: idField(),
  reviewer_id: { type: String, required: true },
  seller_id: { type: String, required: true, index: true },
  listing_id: { type: String, default: null },
  rating: { type: Number, required: true, min: 1, max: 5 },
  text: { type: String, required: true, trim: true },
}, timestamps);

const saleConfirmationSchema = new mongoose.Schema({
  id: { type: String, required: true },
  status: { type: String, enum: ["pending", "completed", "expired", "delivery_failed", "failed"], required: true },
  requested_at: { type: Date, required: true },
  expires_at: { type: Date, required: true },
  completed_at: { type: Date, default: null },
  buyer_otp_hash: { type: String, default: null },
  seller_otp_hash: { type: String, default: null },
  buyer_verified_at: { type: Date, default: null },
  seller_verified_at: { type: Date, default: null },
  buyer_attempts: { type: Number, default: 0 },
  seller_attempts: { type: Number, default: 0 },
}, { _id: false });

const conversationSchema = new mongoose.Schema({
  id: idField(),
  listing_id: { type: String, default: null },
  buyer_id: { type: String, required: true },
  seller_id: { type: String, required: true },
  status: { type: String, enum: ["open", "closed"], default: "open" },
  sale_confirmation: { type: saleConfirmationSchema, default: null },
}, timestamps);
conversationSchema.index({ listing_id: 1, buyer_id: 1, seller_id: 1 }, { unique: true });

const messageSchema = new mongoose.Schema({
  id: idField(),
  conversation_id: { type: String, required: true, index: true },
  sender_id: { type: String, required: true },
  text: { type: String, required: true, trim: true },
  read: { type: Boolean, default: false },
}, timestamps);

const rentalBookingSchema = new mongoose.Schema({
  id: idField(),
  listing_id: { type: String, required: true, index: true },
  renter_id: { type: String, required: true, index: true },
  seller_id: { type: String, required: true, index: true },
  dates: { type: [String], required: true },
  status: { type: String, enum: ["pending", "confirmed", "declined", "cancelled"], default: "pending" },
}, timestamps);

const rentalSlotSchema = new mongoose.Schema({
  listing_id: { type: String, required: true },
  date: { type: String, required: true },
  booking_id: { type: String, required: true, index: true },
}, { timestamps: { createdAt: "created_at", updatedAt: false } });
rentalSlotSchema.index({ listing_id: 1, date: 1 }, { unique: true });

const model = (name, schema) => mongoose.models[name] || mongoose.model(name, schema);

module.exports = {
  connectDatabase: async () => {
    if (!process.env.MONGO_URI) {
      throw new Error("MONGO_URI is required. Configure a MongoDB Atlas connection string.");
    }
    await mongoose.connect(process.env.MONGO_URI);
    await Promise.all(Object.values(module.exports)
      .filter((value) => value && typeof value.init === "function")
      .map((model) => model.init()));
  },
  User: model("User", userSchema),
  Listing: model("Listing", listingSchema),
  ListingLike: model("ListingLike", listingLikeSchema),
  Startup: model("Startup", startupSchema),
  StartupUpvote: model("StartupUpvote", startupUpvoteSchema),
  Review: model("Review", reviewSchema),
  Conversation: model("Conversation", conversationSchema),
  Message: model("Message", messageSchema),
  RentalBooking: model("RentalBooking", rentalBookingSchema),
  RentalSlot: model("RentalSlot", rentalSlotSchema),
};
