import { create } from "zustand";
import toast from "react-hot-toast";
import { axiosInstance } from "../lib/axios";
import { useAuthStore } from "./useAuthStore";

let activeMessageRequestId = 0;

const applyDeletedMessage = (messages, deletedMessage) => {
  if (!deletedMessage?._id) return messages;
  return messages.map((m) =>
    m._id === deletedMessage._id
      ? {
          ...m,
          ...deletedMessage,
          text: "",
          image: null,
          isDeleted: true,
        }
      : m
  );
};

const appendMessage = (messages, newMessage) => {
  if (!newMessage) return messages;
  const existing = newMessage._id && messages.find((m) => m._id === newMessage._id);
  if (existing) {
    // Never let a stale non-deleted payload restore a deleted message
    if (newMessage.isDeleted && !existing.isDeleted) {
      return applyDeletedMessage(messages, newMessage);
    }
    return messages;
  }
  return [...messages, newMessage];
};

export const useChatStore = create((set, get) => ({
  messages: [],
  users: [],
  selectedUser: null,
  isUsersLoading: false,
  isMessagesLoading: false,
  deletingMessageIds: {},

  getUsers: async () => {
    set({ isUsersLoading: true });
    try {
      const res = await axiosInstance.get("/messages/users");
      set({ users: res.data });
    } catch (error) {
      toast.error(error.response?.data?.message || "Failed to load users");
    } finally {
      set({ isUsersLoading: false });
    }
  },

  getMessages: async (userId) => {
    if (!userId) return;
    const requestId = ++activeMessageRequestId;
    set({ isMessagesLoading: true });
    try {
      const res = await axiosInstance.get(`/messages/${userId}`);
      if (requestId === activeMessageRequestId && get().selectedUser?._id === userId) {
        set({ messages: res.data });
      }
    } catch (error) {
      if (requestId === activeMessageRequestId && get().selectedUser?._id === userId) {
        toast.error(error.response?.data?.message || "Failed to load messages");
      }
    } finally {
      if (requestId === activeMessageRequestId && get().selectedUser?._id === userId) {
        set({ isMessagesLoading: false });
      }
    }
  },

  sendMessage: async (messageData) => {
    const { selectedUser } = get();
    if (!selectedUser) return;
    const targetUserId = selectedUser._id;
    try {
      const res = await axiosInstance.post(`/messages/send/${targetUserId}`, messageData);
      if (get().selectedUser?._id === targetUserId) {
        set({ messages: appendMessage(get().messages, res.data) });
      }
      return res.data;
    } catch (error) {
      toast.error(error.response?.data?.message || "Failed to send message");
      throw error;
    }
  },

  deleteMessage: async (messageId) => {
    if (!messageId || get().deletingMessageIds[messageId]) return;

    set((state) => ({
      deletingMessageIds: { ...state.deletingMessageIds, [messageId]: true },
    }));

    try {
      const res = await axiosInstance.patch(`/messages/${messageId}/delete`);
      set((state) => ({
        messages: applyDeletedMessage(state.messages, res.data),
      }));
      return res.data;
    } catch (error) {
      toast.error(error.response?.data?.message || "Failed to delete message");
    } finally {
      set((state) => {
        const nextDeleting = { ...state.deletingMessageIds };
        delete nextDeleting[messageId];
        return { deletingMessageIds: nextDeleting };
      });
    }
  },

  subscribeToMessages: () => {
    const { selectedUser } = get();
    if (!selectedUser) return;

    const socket = useAuthStore.getState().socket;
    if (!socket) return;

    // Remove existing listeners to prevent duplicate attachments
    socket.off("newMessage");
    socket.off("messageDeleted");

    socket.on("newMessage", (newMessage) => {
      const isMessageSentFromSelectedUser = newMessage.senderId === get().selectedUser?._id;
      if (!isMessageSentFromSelectedUser) return;

      set({
        messages: appendMessage(get().messages, newMessage),
      });
    });

    socket.on("messageDeleted", (deletedMessage) => {
      const selectedUserId = get().selectedUser?._id;
      const myId = useAuthStore.getState().authUser?._id;
      if (!selectedUserId || !myId || !deletedMessage) return;

      const belongsToOpenChat =
        (deletedMessage.senderId === selectedUserId && deletedMessage.receiverId === myId) ||
        (deletedMessage.senderId === myId && deletedMessage.receiverId === selectedUserId);
      if (!belongsToOpenChat) return;

      set({
        messages: applyDeletedMessage(get().messages, deletedMessage),
      });
    });
  },

  unsubscribeFromMessages: () => {
    const socket = useAuthStore.getState().socket;
    if (socket) {
      socket.off("newMessage");
      socket.off("messageDeleted");
    }
  },

  setSelectedUser: (selectedUser) => {
    activeMessageRequestId++;
    set({
      selectedUser,
      messages: [],
      isMessagesLoading: !!selectedUser,
    });
  },
}));
