import User from "../models/user.model.js";
import Message from "../models/message.model.js";

import cloudinary from "../lib/cloudinary.js";
import { validateBase64Image } from "../lib/imageValidation.js";
import { getReceiverSocketId, io } from "../lib/socket.js";

const isValidObjectId = (id) => typeof id === "string" && /^[0-9a-fA-F]{24}$/.test(id);

export const serializeMessage = (message) => {
  const doc = typeof message?.toObject === "function" ? message.toObject() : { ...message };
  if (doc.isDeleted) {
    return {
      _id: doc._id,
      senderId: doc.senderId,
      receiverId: doc.receiverId,
      text: "",
      image: null,
      isDeleted: true,
      deletedAt: doc.deletedAt ?? null,
      deletedBy: doc.deletedBy ?? null,
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
    };
  }
  return {
    ...doc,
    isDeleted: false,
    deletedAt: doc.deletedAt ?? null,
    deletedBy: doc.deletedBy ?? null,
  };
};

export const getUsersForSidebar = async (req, res) => {
  try {
    const loggedInUserId = req.user._id;
    const filteredUsers = await User.find({ _id: { $ne: loggedInUserId } }).select("-password");

    res.status(200).json(filteredUsers);
  } catch (error) {
    console.error("Error in getUsersForSidebar: ", error.message);
    res.status(500).json({ message: "Internal server error" });
  }
};

export const getMessages = async (req, res) => {
  try {
    const { id: userToChatId } = req.params;
    const myId = req.user._id;

    if (!isValidObjectId(userToChatId)) {
      return res.status(400).json({ message: "Invalid user ID format" });
    }

    const messages = await Message.find({
      $or: [
        { senderId: myId, receiverId: userToChatId },
        { senderId: userToChatId, receiverId: myId },
      ],
    }).sort({ createdAt: 1 });

    res.status(200).json(messages.map(serializeMessage));
  } catch (error) {
    console.log("Error in getMessages controller: ", error.message);
    res.status(500).json({ message: "Internal server error" });
  }
};

export const sendMessage = async (req, res) => {
  try {
    const { text, image } = req.body;
    const { id: receiverId } = req.params;
    const senderId = req.user._id;

    if (!isValidObjectId(receiverId)) {
      return res.status(400).json({ message: "Invalid recipient ID format" });
    }

    const trimmedText = text?.trim();
    if (!trimmedText && !image) {
      return res.status(400).json({ message: "Message cannot be empty" });
    }

    let imageUrl;
    if (image !== undefined && image !== null && image !== "") {
      const validation = validateBase64Image(image);
      if (!validation.valid) {
        return res.status(400).json({ message: validation.message });
      }
      // Upload base64 image to cloudinary
      const uploadResponse = await cloudinary.uploader.upload(image);
      imageUrl = uploadResponse.secure_url;
    }

    const newMessage = new Message({
      senderId,
      receiverId,
      text: trimmedText || "",
      image: imageUrl,
    });

    await newMessage.save();

    const serializedMessage = serializeMessage(newMessage);

    const receiverSocketId = getReceiverSocketId(receiverId);
    if (receiverSocketId) {
      io.to(receiverSocketId).emit("newMessage", serializedMessage);
    }

    res.status(201).json(serializedMessage);
  } catch (error) {
    console.log("Error in sendMessage controller: ", error.message);
    res.status(500).json({ message: "Internal server error" });
  }
};

export const deleteMessage = async (req, res) => {
  try {
    const { messageId } = req.params;
    const userId = req.user._id;

    if (!isValidObjectId(messageId)) {
      return res.status(400).json({ message: "Invalid message ID format" });
    }

    const existingMessage = await Message.findById(messageId);
    if (!existingMessage) {
      return res.status(404).json({ message: "Message not found" });
    }

    if (existingMessage.senderId.toString() !== userId.toString()) {
      return res.status(403).json({ message: "Forbidden - You can only delete your own messages" });
    }

    // Atomic transition ensures concurrent or repeated deletes cannot overwrite deletedAt/deletedBy
    const deletedMessage = await Message.findOneAndUpdate(
      {
        _id: messageId,
        senderId: userId,
        isDeleted: { $ne: true },
      },
      {
        $set: {
          isDeleted: true,
          deletedAt: new Date(),
          deletedBy: userId,
        },
      },
      { new: true }
    );

    if (!deletedMessage) {
      const currentMessage = await Message.findById(messageId);
      if (!currentMessage) {
        return res.status(404).json({ message: "Message not found" });
      }
      return res.status(200).json(serializeMessage(currentMessage));
    }

    const sanitizedMessage = serializeMessage(deletedMessage);

    const senderRoom = getReceiverSocketId(deletedMessage.senderId.toString());
    const receiverRoom = getReceiverSocketId(deletedMessage.receiverId.toString());

    if (senderRoom) {
      io.to(senderRoom).emit("messageDeleted", sanitizedMessage);
    }
    if (receiverRoom && receiverRoom !== senderRoom) {
      io.to(receiverRoom).emit("messageDeleted", sanitizedMessage);
    }

    return res.status(200).json(sanitizedMessage);
  } catch (error) {
    console.error("Error in deleteMessage controller:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
};
