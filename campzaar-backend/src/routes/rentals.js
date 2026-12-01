const express = require("express");
const { v4: uuid } = require("uuid");
const { Listing, RentalBooking, RentalSlot, User } = require("../db/schema");
const serialize = require("../db/serialize");
const { auth } = require("../middleware/auth");
const asyncHandler = require("../middleware/asyncHandler");

const router = express.Router();
const validDate = (date) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const parsed = new Date(`${date}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
};

router.get("/availability/:listingId", asyncHandler(async (req, res) => {
  const { month } = req.query;
  const filter = { listing_id: req.params.listingId };
  if (month !== undefined) {
    if (typeof month !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
      return res.status(400).json({ error: "Month must use YYYY-MM format" });
    }
    filter.date = { $regex: `^${month}-` };
  }
  const slots = await RentalSlot.find(filter).select("date").lean();
  res.json({ dates: slots.map((slot) => slot.date) });
}));

router.get("/bookings", auth, asyncHandler(async (req, res) => {
  const bookings = await RentalBooking.find({
    $or: [{ renter_id: req.user.id }, { seller_id: req.user.id }],
  }).sort({ created_at: -1 }).lean();
  const result = await Promise.all(bookings.map(async (booking) => {
    const [listing, otherUser] = await Promise.all([
      Listing.findOne({ id: booking.listing_id }).select("id title price images").lean(),
      User.findOne({ id: booking.renter_id === req.user.id ? booking.seller_id : booking.renter_id })
        .select("id full_name username college").lean(),
    ]);
    return { ...serialize(booking), listing: serialize(listing), other_user: serialize(otherUser) };
  }));
  res.json(result);
}));

router.post("/bookings", auth, asyncHandler(async (req, res) => {
  const { listing_id: listingId, dates } = req.body;
  if (typeof listingId !== "string" || !listingId || !Array.isArray(dates) || dates.length === 0 || dates.length > 30) {
    return res.status(400).json({ error: "Choose a listing and between 1 and 30 rental dates" });
  }
  if (dates.some((date) => typeof date !== "string" || !validDate(date)) || new Set(dates).size !== dates.length) {
    return res.status(400).json({ error: "Rental dates must be unique valid dates in YYYY-MM-DD format" });
  }
  const today = new Date().toISOString().slice(0, 10);
  if (dates.some((date) => date < today)) return res.status(400).json({ error: "Past dates cannot be requested" });

  const listing = await Listing.findOne({ id: listingId, type: "rent", status: "active" }).lean();
  if (!listing) return res.status(404).json({ error: "Active rental listing not found" });
  if (listing.seller_id === req.user.id) return res.status(400).json({ error: "You cannot book your own listing" });

  const bookingId = uuid();
  const booking = await RentalBooking.create({
    id: bookingId,
    listing_id: listingId,
    renter_id: req.user.id,
    seller_id: listing.seller_id,
    dates: [...dates].sort(),
  });
  try {
    await RentalSlot.insertMany(
      dates.map((date) => ({ listing_id: listingId, date, booking_id: bookingId })),
      { ordered: true }
    );
  } catch (error) {
    await RentalSlot.deleteMany({ booking_id: bookingId });
    await RentalBooking.deleteOne({ id: bookingId });
    if (error.code === 11000 || error.writeErrors?.some((item) => item.code === 11000)) {
      return res.status(409).json({ error: "One or more selected dates are no longer available" });
    }
    throw error;
  }

  res.status(201).json({
    ...serialize(booking),
    listing: serialize(listing),
    status: "pending",
  });
}));

router.patch("/bookings/:id", auth, asyncHandler(async (req, res) => {
  const { status } = req.body;
  const booking = await RentalBooking.findOne({ id: req.params.id });
  if (!booking) return res.status(404).json({ error: "Booking request not found" });

  if (req.user.id === booking.seller_id && booking.status === "pending" && ["confirmed", "declined"].includes(status)) {
    booking.status = status;
  } else if (req.user.id === booking.renter_id && ["pending", "confirmed"].includes(booking.status) && status === "cancelled") {
    booking.status = status;
  } else {
    return res.status(403).json({ error: "You cannot change this booking request" });
  }

  await booking.save();
  if (["declined", "cancelled"].includes(booking.status)) {
    await RentalSlot.deleteMany({ booking_id: booking.id });
  }
  res.json(serialize(booking));
}));

module.exports = router;
