import { create } from "zustand";
import toast from "react-hot-toast";
import { axiosInstance } from "../lib/axios";
import { useAuthStore } from "./useAuthStore";

let activeMessageRequestId = 0;

const appendMessage = (messages, newMessage) => {
  if (!newMessage) return messages;
  if (newMessage._id && messages.some((m) => m._id === newMessage._id)) {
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

  subscribeToMessages: () => {
    const { selectedUser } = get();
    if (!selectedUser) return;

    const socket = useAuthStore.getState().socket;
    if (!socket) return;

    // Remove existing listener to prevent duplicate attachments
    socket.off("newMessage");

    socket.on("newMessage", (newMessage) => {
      const isMessageSentFromSelectedUser = newMessage.senderId === get().selectedUser?._id;
      if (!isMessageSentFromSelectedUser) return;

      set({
        messages: appendMessage(get().messages, newMessage),
      });
    });
  },

  unsubscribeFromMessages: () => {
    const socket = useAuthStore.getState().socket;
    if (socket) {
      socket.off("newMessage");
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
