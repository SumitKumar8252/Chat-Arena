import { useChatStore } from "../store/useChatStore";
import { useEffect, useRef, useState } from "react";
import { Download, ImageOff, Trash2, X } from "lucide-react";
import toast from "react-hot-toast";

import ChatHeader from "./ChatHeader";
import MessageInput from "./MessageInput";
import MessageSkeleton from "./skeletons/MessageSkeleton";
import { useAuthStore } from "../store/useAuthStore";
import { formatMessageTime } from "../lib/utils";

const ChatContainer = () => {
  const {
    messages,
    getMessages,
    isMessagesLoading,
    selectedUser,
    subscribeToMessages,
    unsubscribeFromMessages,
    deleteMessage,
    deletingMessageIds,
  } = useChatStore();
  const { authUser } = useAuthStore();
  const messageEndRef = useRef(null);
  const [previewImage, setPreviewImage] = useState(null);
  const [previewMessageId, setPreviewMessageId] = useState(null);
  const [failedImages, setFailedImages] = useState({});
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);

  useEffect(() => {
    setConfirmDeleteId(null);
    setPreviewImage(null);
    setPreviewMessageId(null);
    getMessages(selectedUser._id);

    subscribeToMessages();

    return () => unsubscribeFromMessages();
  }, [selectedUser._id, getMessages, subscribeToMessages, unsubscribeFromMessages]);

  useEffect(() => {
    if (messageEndRef.current) {
      messageEndRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages.length]);

  useEffect(() => {
    if (!previewMessageId) return;
    const previewed = messages.find((m) => m._id === previewMessageId);
    if (!previewed || previewed.isDeleted) {
      setPreviewImage(null);
      setPreviewMessageId(null);
    }
  }, [messages, previewMessageId]);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        setPreviewImage(null);
        setPreviewMessageId(null);
      }
    };
    if (previewImage) {
      window.addEventListener("keydown", handleKeyDown);
    }
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [previewImage]);

  const handleDownloadImage = async (imageUrl) => {
    try {
      const res = await fetch(imageUrl);
      if (!res.ok) throw new Error("Network response was not ok");
      const blob = await res.blob();
      const blobUrl = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = blobUrl;
      link.download = imageUrl.split("/").pop()?.split("?")[0] || "chat-image.jpg";
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => window.URL.revokeObjectURL(blobUrl), 1000);
    } catch {
      // Fallback: Cloudinary fl_attachment transformation or direct download link
      const downloadUrl = imageUrl.includes("/upload/")
        ? imageUrl.replace("/upload/", "/upload/fl_attachment/")
        : imageUrl;
      const link = document.createElement("a");
      link.href = downloadUrl;
      link.download = imageUrl.split("/").pop()?.split("?")[0] || "chat-image.jpg";
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }
  };

  if (isMessagesLoading) {
    return (
      <div className="flex-1 flex flex-col overflow-auto">
        <ChatHeader />
        <MessageSkeleton />
        <MessageInput />
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col overflow-auto">
      <ChatHeader />

      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {messages.map((message) => (
          <div
            key={message._id}
            className={`chat ${message.senderId === authUser._id ? "chat-end" : "chat-start"}`}
          >
            <div className=" chat-image avatar">
              <div className="size-10 rounded-full border">
                <img
                  src={
                    message.senderId === authUser._id
                      ? authUser.profilePic || "/avatar.png"
                      : selectedUser.profilePic || "/avatar.png"
                  }
                  alt="profile pic"
                />
              </div>
            </div>
            <div className="chat-header mb-1 flex items-center gap-2">
              <time className="text-xs opacity-50 ml-1">
                {formatMessageTime(message.createdAt)}
              </time>
              {message.senderId === authUser._id && !message.isDeleted && (
                confirmDeleteId === message._id ? (
                  <span className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      onClick={async () => {
                        await deleteMessage(message._id);
                        setConfirmDeleteId(null);
                      }}
                      disabled={Boolean(deletingMessageIds[message._id])}
                      className="btn btn-error btn-xs text-[11px] h-5 min-h-0 px-1.5"
                      aria-label="Confirm delete message"
                    >
                      {deletingMessageIds[message._id] ? "Deleting..." : "Delete"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      disabled={Boolean(deletingMessageIds[message._id])}
                      className="btn btn-ghost btn-xs text-[11px] h-5 min-h-0 px-1.5"
                      aria-label="Cancel delete message"
                    >
                      Cancel
                    </button>
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(message._id)}
                    disabled={Boolean(deletingMessageIds[message._id])}
                    className="btn btn-ghost btn-xs px-1 text-base-content/50 hover:text-error"
                    aria-label="Delete message"
                    title="Delete message"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                )
              )}
            </div>
            <div className="chat-bubble flex flex-col">
              {message.isDeleted ? (
                <p className="italic text-sm opacity-60">Message Deleted !!</p>
              ) : (
                <>
                  {message.image && (
                    failedImages[message._id] ? (
                      <div className="flex items-center gap-2 p-2.5 my-1 rounded-md bg-base-300/70 text-xs text-base-content/70 border border-base-300">
                        <ImageOff className="size-4 shrink-0 text-error" />
                        <span>Image failed to load</span>
                      </div>
                    ) : (
                      <img
                        src={message.image}
                        alt="Attachment"
                        className="sm:max-w-[200px] rounded-md mb-2 cursor-pointer hover:opacity-90 transition-opacity"
                        onClick={() => {
                          setPreviewImage(message.image);
                          setPreviewMessageId(message._id);
                        }}
                        onError={() =>
                          setFailedImages((prev) => ({ ...prev, [message._id]: true }))
                        }
                      />
                    )
                  )}
                  {message.text && <p>{message.text}</p>}
                </>
              )}
            </div>
          </div>
        ))}
        <div ref={messageEndRef} />
      </div>

      <MessageInput />

      {previewImage && (
        <div
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4 backdrop-blur-sm"
          onClick={() => {
            setPreviewImage(null);
            setPreviewMessageId(null);
          }}
        >
          <div
            className="relative max-w-[90vw] max-h-[85vh] flex flex-col items-center justify-center"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="absolute -top-12 right-0 flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleDownloadImage(previewImage)}
                className="btn btn-circle btn-sm bg-base-300/90 hover:bg-base-200 border-none text-white shadow-md"
                title="Download image"
                aria-label="Download image"
              >
                <Download className="size-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setPreviewImage(null);
                  setPreviewMessageId(null);
                }}
                className="btn btn-circle btn-sm bg-base-300/90 hover:bg-base-200 border-none text-white shadow-md"
                title="Close preview"
                aria-label="Close preview"
              >
                <X className="size-4" />
              </button>
            </div>
            <img
              src={previewImage}
              alt="Enlarged preview"
              className="max-w-[90vw] max-h-[85vh] object-contain rounded-lg shadow-2xl"
              onError={() => {
                toast.error("Failed to load image preview");
                setPreviewImage(null);
                setPreviewMessageId(null);
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
};
export default ChatContainer;
