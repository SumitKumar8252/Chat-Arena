import { Server } from "socket.io";
import http from "http";
import express from "express";
import jwt from "jsonwebtoken";
import User from "../models/user.model.js";

const app = express();
const server = http.createServer(app);

const allowedOrigins = [
  "http://localhost:5173",
  ...(process.env.CLIENT_URL ? [process.env.CLIENT_URL] : []),
];

const io = new Server(server, {
  cors: {
    origin: allowedOrigins,
    credentials: true,
  },
});

const parseCookies = (cookieHeader) => {
  if (!cookieHeader) return {};
  return Object.fromEntries(
    cookieHeader.split(";").map((c) => {
      const [key, ...v] = c.trim().split("=");
      return [key, decodeURIComponent(v.join("="))];
    })
  );
};

// Authenticate socket connections using JWT and verify tokenVersion against DB
io.use(async (socket, next) => {
  const cookies = parseCookies(socket.request.headers.cookie);
  const token = cookies.jwt || socket.handshake.auth?.token;

  if (!token) {
    return next(new Error("Authentication error: No token provided"));
  }

  let decoded;
  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET);
  } catch (error) {
    return next(new Error("Authentication error: Invalid token"));
  }

  try {
    const user = await User.findById(decoded.userId).select("+tokenVersion");
    if (!user) {
      return next(new Error("Authentication error: User not found"));
    }

    const jwtVersion = typeof decoded.tokenVersion === "number" ? decoded.tokenVersion : 0;
    const dbVersion = typeof user.tokenVersion === "number" ? user.tokenVersion : 0;
    if (jwtVersion !== dbVersion) {
      return next(new Error("Authentication error: Token revoked"));
    }

    socket.userId = user._id.toString();
    next();
  } catch (error) {
    return next(new Error("Authentication error: Unable to verify session"));
  }
});

// used to store online users: { userId: Set(socketIds) }
const userSocketMap = {};

export function getReceiverSocketId(userId) {
  return userSocketMap[userId] ? userId.toString() : null;
}

io.on("connection", (socket) => {
  const userId = socket.userId;
  console.log("A user connected", socket.id, "userId:", userId);

  socket.join(userId);

  if (!userSocketMap[userId]) {
    userSocketMap[userId] = new Set();
  }
  userSocketMap[userId].add(socket.id);

  // io.emit() sends events to all connected clients
  io.emit("getOnlineUsers", Object.keys(userSocketMap));

  socket.on("disconnect", () => {
    console.log("A user disconnected", socket.id);
    if (userSocketMap[userId]) {
      userSocketMap[userId].delete(socket.id);
      if (userSocketMap[userId].size === 0) {
        delete userSocketMap[userId];
      }
    }
    io.emit("getOnlineUsers", Object.keys(userSocketMap));
  });
});

export { io, app, server };
