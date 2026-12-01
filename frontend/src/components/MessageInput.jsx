import { useEffect, useRef, useState } from "react";
import { useChatStore } from "../store/useChatStore";
import { Image, Send, Smile, X } from "lucide-react";
import EmojiPicker from "emoji-picker-react";
import toast from "react-hot-toast";
import { ALLOWED_IMAGE_ACCEPT, ALLOWED_IMAGE_MIME_TYPES } from "../constants";

const DAISY_PICKER_THEME_VARS = {
  "--epr-bg-color": "oklch(var(--b1))",
  "--epr-category-label-bg-color": "oklch(var(--b2))",
  "--epr-text-color": "oklch(var(--bc))",
  "--epr-search-input-bg-color": "oklch(var(--b2))",
  "--epr-search-input-bg-color-active": "oklch(var(--b3))",
  "--epr-search-input-text-color": "oklch(var(--bc))",
  "--epr-search-input-placeholder-color": "oklch(var(--bc) / 0.5)",
  "--epr-picker-border-color": "oklch(var(--b3))",
  "--epr-hover-bg-color": "oklch(var(--b2))",
  "--epr-focus-bg-color": "oklch(var(--b3))",
  "--epr-highlight-color": "oklch(var(--p))",
  "--epr-category-icon-active-color": "oklch(var(--p))",
};

const MessageInput = () => {
  const [text, setText] = useState("");
  const [imagePreview, setImagePreview] = useState(null);
  const [isSending, setIsSending] = useState(false);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const fileInputRef = useRef(null);
  const textInputRef = useRef(null);
  const emojiButtonRef = useRef(null);
  const emojiPickerRef = useRef(null);
  const { sendMessage } = useChatStore();

  useEffect(() => {
    if (!showEmojiPicker) return;

    const handlePointerDown = (e) => {
      if (
        !emojiPickerRef.current?.contains(e.target) &&
        !emojiButtonRef.current?.contains(e.target)
      ) {
        setShowEmojiPicker(false);
      }
    };

    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        setShowEmojiPicker(false);
        textInputRef.current?.focus();
      }
    };

    document.addEventListener("mousedown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [showEmojiPicker]);

  const handleEmojiClick = (emojiData) => {
    const emoji = emojiData?.emoji;
    if (!emoji) return;

    const input = textInputRef.current;
    const start = input?.selectionStart ?? text.length;
    const end = input?.selectionEnd ?? text.length;

    setText((prev) => {
      const safeStart = Math.min(start, prev.length);
      const safeEnd = Math.min(end, prev.length);
      return `${prev.slice(0, safeStart)}${emoji}${prev.slice(safeEnd)}`;
    });

    const nextCursor = start + emoji.length;
    requestAnimationFrame(() => {
      if (textInputRef.current) {
        textInputRef.current.focus();
        textInputRef.current.setSelectionRange(nextCursor, nextCursor);
      }
    });
  };

  const handleImageChange = (e) => {
    const file = e.target.files[0];
    if (!file) return;

    if (!ALLOWED_IMAGE_MIME_TYPES.includes(file.type)) {
      toast.error("Please select a JPEG, PNG, WebP, or GIF image");
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      toast.error("Image size must be less than 5MB");
      return;
    }

    const reader = new FileReader();
    reader.onloadend = () => {
      setImagePreview(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const removeImage = () => {
    setImagePreview(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleSendMessage = async (e) => {
    e.preventDefault();
    if ((!text.trim() && !imagePreview) || isSending) return;

    setIsSending(true);
    try {
      await sendMessage({
        text: text.trim(),
        image: imagePreview,
      });

      // Clear form only on success
      setText("");
      setImagePreview(null);
      setShowEmojiPicker(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    } catch (error) {
      console.error("Failed to send message:", error);
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div className="p-4 w-full relative">
      {showEmojiPicker && (
        <div
          ref={emojiPickerRef}
          role="dialog"
          aria-label="Emoji picker"
          className="absolute bottom-full left-4 right-4 sm:left-auto sm:right-4 sm:w-[340px] mb-2 z-40 shadow-xl rounded-lg overflow-hidden border border-base-300"
        >
          <EmojiPicker
            onEmojiClick={handleEmojiClick}
            emojiStyle="native"
            lazyLoadEmojis={true}
            previewConfig={{ showPreview: false }}
            width="100%"
            height={320}
            style={DAISY_PICKER_THEME_VARS}
          />
        </div>
      )}
      {imagePreview && (
        <div className="mb-3 flex items-center gap-2">
          <div className="relative">
            <img
              src={imagePreview}
              alt="Preview"
              className="w-20 h-20 object-cover rounded-lg border border-zinc-700"
            />
            <button
              onClick={removeImage}
              className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-base-300
              flex items-center justify-center"
              type="button"
            >
              <X className="size-3" />
            </button>
          </div>
        </div>
      )}

      <form onSubmit={handleSendMessage} className="flex items-center gap-2">
        <div className="flex-1 flex gap-2">
          <input
            ref={textInputRef}
            type="text"
            className="w-full input input-bordered rounded-lg input-sm sm:input-md"
            placeholder="Type a message..."
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <input
            type="file"
            accept={ALLOWED_IMAGE_ACCEPT}
            className="hidden"
            ref={fileInputRef}
            onChange={handleImageChange}
          />

          <button
            ref={emojiButtonRef}
            type="button"
            className={`flex btn btn-circle btn-sm sm:btn-md
                     ${showEmojiPicker ? "text-primary" : "text-zinc-400"}`}
            onClick={() => setShowEmojiPicker((prev) => !prev)}
            disabled={isSending}
            aria-label="Toggle emoji picker"
            aria-expanded={showEmojiPicker}
            title="Add emoji"
          >
            <Smile size={20} />
          </button>

          <button
            type="button"
            className={`flex btn btn-circle btn-sm sm:btn-md
                     ${imagePreview ? "text-emerald-500" : "text-zinc-400"}`}
            onClick={() => fileInputRef.current?.click()}
            disabled={isSending}
            aria-label="Attach image"
            title="Attach image"
          >
            <Image size={20} />
          </button>
        </div>
        <button
          type="submit"
          className="btn btn-sm sm:btn-md btn-circle"
          disabled={(!text.trim() && !imagePreview) || isSending}
          aria-label="Send message"
        >
          <Send size={20} />
        </button>
      </form>
    </div>
  );
};
export default MessageInput;
