require("dotenv").config();

const express = require("express");
const cors = require("cors");
const http = require("http");
const { connectDatabase } = require("./db/schema");
const authRoutes = require("./routes/auth");
const listingsRoutes = require("./routes/listings");
const conversationsRoutes = require("./routes/conversations");
const rentalsRoutes = require("./routes/rentals");
const { usersRouter, startupsRouter } = require("./routes/users");
const { setupWebSocket } = require("./websocket/wsServer");

if (!process.env.JWT_SECRET) throw new Error("JWT_SECRET is required.");

const app = express();
const server = http.createServer(app);
const allowedOrigins = (process.env.FRONTEND_URL || "http://localhost:3000")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

app.disable("x-powered-by");
app.use(cors({
  origin: (origin, callback) => callback(null, !origin || allowedOrigins.includes(origin)),
  methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"],
  maxAge: 86400,
}));
app.use(express.json({ limit: "8mb" }));
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  next();
});

app.get("/", (req, res) => res.json({ status: "ok", service: "CampZaar API" }));
app.get("/health", (req, res) => res.json({ status: "ok" }));
app.use("/api/auth", authRoutes);
app.use("/api/listings", listingsRoutes);
app.use("/api/conversations", conversationsRoutes);
app.use("/api/rentals", rentalsRoutes);
app.use("/api/users", usersRouter);
app.use("/api/startups", startupsRouter);

app.use((req, res) => res.status(404).json({ error: "Route not found" }));
app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  if (error.code === 11000) return res.status(409).json({ error: "A record with these details already exists" });
  if (error.type === "entity.too.large") return res.status(413).json({ error: "Uploaded images exceed the maximum request size" });
  if (error instanceof SyntaxError && Object.prototype.hasOwnProperty.call(error, "body")) {
    return res.status(400).json({ error: "Invalid JSON request body" });
  }
  if (error.name === "ValidationError" || error.name === "CastError") {
    return res.status(400).json({ error: "Invalid request data" });
  }
  console.error("Request failed:", error.message);
  res.status(500).json({ error: "Server error" });
});

async function start() {
  await connectDatabase();
  console.log("Connected to MongoDB");
  setupWebSocket(server);
  const port = Number(process.env.PORT) || 4000;
  server.listen(port, "0.0.0.0", () => console.log(`CampZaar API listening on port ${port}`));
}

if (require.main === module) {
  start().catch((error) => {
    console.error("Unable to start CampZaar:", error.message);
    process.exitCode = 1;
  });
}

module.exports = { app, server, start };
