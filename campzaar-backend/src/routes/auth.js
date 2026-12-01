const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { User } = require("../db/schema");
const { auth } = require("../middleware/auth");
const asyncHandler = require("../middleware/asyncHandler");

const router = express.Router();
const JWT_SECRET = process.env.JWT_SECRET;
const publicUser = (user) => {
  const result = user.toObject ? user.toObject() : { ...user };
  delete result.password;
  delete result._id;
  delete result.__v;
  return result;
};
const createToken = (user) => jwt.sign({ id: user.id }, JWT_SECRET, { expiresIn: "7d" });

router.post("/register", asyncHandler(async (req, res) => {
  const { email, username, password, full_name, college } = req.body;
  if (![email, username, password, full_name, college].every((value) => typeof value === "string" && value.trim())) {
    return res.status(400).json({ error: "All fields are required" });
  }
  if (password.length < 8 || password.length > 72) {
    return res.status(400).json({ error: "Password must be between 8 and 72 characters" });
  }

  const normalizedEmail = email.trim().toLowerCase();
  const normalizedUsername = username.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    return res.status(400).json({ error: "Enter a valid email address" });
  }
  if (!/^[a-z0-9_]{3,24}$/.test(normalizedUsername)) {
    return res.status(400).json({ error: "Username must be 3–24 characters (letters, numbers, underscores)" });
  }

  const existing = await User.findOne({
    $or: [{ email: normalizedEmail }, { username: normalizedUsername }],
  }).lean();
  if (existing) return res.status(409).json({ error: "Email or username is already in use" });

  const user = await User.create({
    email: normalizedEmail,
    username: normalizedUsername,
    password: await bcrypt.hash(password, 12),
    full_name: full_name.trim(),
    college: college.trim(),
  });
  res.status(201).json({ token: createToken(user), user: publicUser(user) });
}));

router.post("/login", asyncHandler(async (req, res) => {
  const { email, password } = req.body;
  if (typeof email !== "string" || typeof password !== "string" || !email.trim() || !password) {
    return res.status(400).json({ error: "Email and password are required" });
  }

  const user = await User.findOne({ email: email.trim().toLowerCase() }).select("+password");
  if (!user || !(await bcrypt.compare(password, user.password))) {
    return res.status(401).json({ error: "Invalid email or password" });
  }

  res.json({ token: createToken(user), user: publicUser(user) });
}));

router.get("/me", auth, asyncHandler(async (req, res) => {
  const user = await User.findOne({ id: req.user.id }).lean();
  if (!user) return res.status(404).json({ error: "User not found" });
  delete user._id;
  delete user.__v;
  res.json(user);
}));

router.put("/profile", auth, asyncHandler(async (req, res) => {
  const allowed = ["full_name", "college", "bio", "avatar_url"];
  const updates = {};
  allowed.forEach((field) => {
    if (typeof req.body[field] === "string") updates[field] = req.body[field].trim();
  });
  const user = await User.findOneAndUpdate(
    { id: req.user.id },
    { $set: updates },
    { new: true, runValidators: true }
  );
  if (!user) return res.status(404).json({ error: "User not found" });
  res.json(publicUser(user));
}));

router.get("/", (req, res) => res.send("Auth working"));

module.exports = router;
