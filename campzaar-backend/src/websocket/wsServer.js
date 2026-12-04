const { WebSocketServer } = require("ws");
const { v4: uuid } = require("uuid");
const jwt = require("jsonwebtoken");
const { Conversation, Message, User } = require("../db/schema");
const serialize = require("../db/serialize");
const { JWT_SECRET } = require("../middleware/auth");

const clients = new Map();

function send(ws, data) {
  if (ws.readyState === 1) ws.send(JSON.stringify(data));
}

function broadcast(userIds, data) {
  userIds.forEach((userId) => {
    const sockets = clients.get(userId);
    if (sockets) sockets.forEach((socket) => send(socket, data));
  });
}

function setupWebSocket(server) {
  const wss = new WebSocketServer({ server, path: "/ws", maxPayload: 16 * 1024 });

  wss.on("connection", (ws) => {
    let userId = null;
    ws.isAlive = true;
    ws.on("pong", () => { ws.isAlive = true; });

    ws.on("message", (raw) => {
      handleMessage(ws, raw, () => userId, (id) => { userId = id; })
        .catch((error) => {
          console.error("WebSocket request failed:", error.message);
          send(ws, { type: "error", message: "Unable to process request" });
        });
    });

    ws.on("close", () => {
      if (!userId) return;
      const sockets = clients.get(userId);
      if (sockets) {
        sockets.delete(ws);
        if (sockets.size === 0) clients.delete(userId);
      }
    });
    ws.on("error", (error) => console.error("WebSocket error:", error.message));
  });

  const heartbeat = setInterval(() => {
    wss.clients.forEach((ws) => {
      if (!ws.isAlive) return ws.terminate();
      ws.isAlive = false;
      ws.ping();
    });
  }, 30000);
  wss.on("close", () => clearInterval(heartbeat));
  return wss;
}

async function handleMessage(ws, raw, getUserId, setUserId) {
  let message;
  try {
    message = JSON.parse(raw.toString());
  } catch {
    return send(ws, { type: "error", message: "Invalid message format" });
  }

  if (message.type === "auth") {
    try {
      if (typeof message.token !== "string") throw new Error("Missing token");
      const payload = jwt.verify(message.token, JWT_SECRET);
      if (getUserId() && getUserId() !== payload.id) throw new Error("Already authenticated");
      setUserId(payload.id);
      if (!clients.has(payload.id)) clients.set(payload.id, new Set());
      clients.get(payload.id).add(ws);
      send(ws, { type: "auth_ok", userId: payload.id });

      const conversations = await Conversation.find({
        $or: [{ buyer_id: payload.id }, { seller_id: payload.id }],
      }).select("id").lean();
      const unread = await Message.aggregate([
        {
          $match: {
            conversation_id: { $in: conversations.map((conversation) => conversation.id) },
            sender_id: { $ne: payload.id },
            read: false,
          },
        },
        { $group: { _id: "$conversation_id", count: { $sum: 1 } } },
      ]);
      send(ws, {
        type: "unread_counts",
        data: unread.map((item) => ({ conversation_id: item._id, count: item.count })),
      });
    } catch (error) {
      send(ws, { type: "error", message: "Authentication failed" });
    }
    return;
  }

  const userId = getUserId();
  if (!userId) return send(ws, { type: "error", message: "Not authenticated" });

  if (message.type === "send_message") {
    const { conversation_id: conversationId, text } = message;
    if (typeof conversationId !== "string" || typeof text !== "string" || !text.trim() || text.trim().length > 4000) {
      return send(ws, { type: "error", message: "Invalid message" });
    }
    const conversation = await Conversation.findOne({ id: conversationId }).lean();
    if (!conversation) return send(ws, { type: "error", message: "Conversation not found" });
    if (conversation.buyer_id !== userId && conversation.seller_id !== userId) {
      return send(ws, { type: "error", message: "Forbidden" });
    }
    if (conversation.status === "closed") return send(ws, { type: "error", message: "This conversation is closed" });

    const savedMessage = await Message.create({
      id: uuid(),
      conversation_id: conversationId,
      sender_id: userId,
      text: text.trim(),
    });
    await Conversation.updateOne({ id: conversationId }, { $set: { updated_at: new Date() } });
    const sender = await User.findOne({ id: userId }).select("id username full_name avatar_url").lean();
    broadcast([conversation.buyer_id, conversation.seller_id], {
      type: "new_message",
      data: { ...serialize(savedMessage), sender: serialize(sender) },
    });
    return;
  }

  if (message.type === "mark_read") {
    const { conversation_id: conversationId } = message;
    const conversation = await Conversation.findOne({ id: conversationId }).lean();
    if (!conversation || (conversation.buyer_id !== userId && conversation.seller_id !== userId)) {
      return send(ws, { type: "error", message: "Conversation not found" });
    }
    await Message.updateMany(
      { conversation_id: conversationId, sender_id: { $ne: userId }, read: false },
      { $set: { read: true } }
    );
    send(ws, { type: "marked_read", conversation_id: conversationId });
    return;
  }

  if (message.type === "typing") {
    const conversation = await Conversation.findOne({ id: message.conversation_id }).lean();
    if (!conversation || conversation.status === "closed" || (conversation.buyer_id !== userId && conversation.seller_id !== userId)) return;
    const otherId = conversation.buyer_id === userId ? conversation.seller_id : conversation.buyer_id;
    broadcast([otherId], { type: "typing", conversation_id: conversation.id, userId });
  }
}

module.exports = { setupWebSocket, broadcast, clients };
