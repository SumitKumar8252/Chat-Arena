# Phase — Message Soft Deletion (Delete for Everyone) Implementation Report

**Project:** Chat Arena
**Role:** Senior Full-Stack Engineer
**Mode:** Controlled Implementation
**Date:** 2026-12-01

---

## 1. Files Inspected

- [message.model.js](file:///Users/sumit/Projects/fullstack-chat-app/backend/src/models/message.model.js)
- [message.controller.js](file:///Users/sumit/Projects/fullstack-chat-app/backend/src/controllers/message.controller.js)
- [message.route.js](file:///Users/sumit/Projects/fullstack-chat-app/backend/src/routes/message.route.js)
- [socket.js](file:///Users/sumit/Projects/fullstack-chat-app/backend/src/lib/socket.js)
- [auth.middleware.js](file:///Users/sumit/Projects/fullstack-chat-app/backend/src/middleware/auth.middleware.js)
- [useChatStore.js](file:///Users/sumit/Projects/fullstack-chat-app/frontend/src/store/useChatStore.js)
- [ChatContainer.jsx](file:///Users/sumit/Projects/fullstack-chat-app/frontend/src/components/ChatContainer.jsx)
- [MessageInput.jsx](file:///Users/sumit/Projects/fullstack-chat-app/frontend/src/components/MessageInput.jsx)

---

## 2. Files Modified

- [message.model.js](file:///Users/sumit/Projects/fullstack-chat-app/backend/src/models/message.model.js)
- [message.controller.js](file:///Users/sumit/Projects/fullstack-chat-app/backend/src/controllers/message.controller.js)
- [message.route.js](file:///Users/sumit/Projects/fullstack-chat-app/backend/src/routes/message.route.js)
- [useChatStore.js](file:///Users/sumit/Projects/fullstack-chat-app/frontend/src/store/useChatStore.js)
- [ChatContainer.jsx](file:///Users/sumit/Projects/fullstack-chat-app/frontend/src/components/ChatContainer.jsx)

No dependencies were installed and no unrelated subsystems were changed.

---

## 3. Schema Changes ([message.model.js](file:///Users/sumit/Projects/fullstack-chat-app/backend/src/models/message.model.js#L21-L34))

Added soft-delete metadata while preserving `_id`, `senderId`, `receiverId`, `text`, `image`, and `timestamps`:

- `isDeleted`: `Boolean`, default `false`
- `deletedAt`: `Date`, default `null`
- `deletedBy`: `mongoose.Schema.Types.ObjectId` referencing `"User"`, default `null`

Documents remain persisted in MongoDB (no `deleteOne` / `findByIdAndDelete`).

---

## 4. API Endpoint and Authorization Behavior

- **Route ([message.route.js](file:///Users/sumit/Projects/fullstack-chat-app/backend/src/routes/message.route.js#L16)):** `PATCH /api/messages/:messageId/delete` protected by `protectRoute`.
- **Controller (`deleteMessage` in [message.controller.js](file:///Users/sumit/Projects/fullstack-chat-app/backend/src/controllers/message.controller.js#L118-L178)):**
  1. Validates `messageId` via `isValidObjectId` → returns HTTP `400` on malformed IDs.
  2. Looks up existing message via `Message.findById(messageId)` → returns HTTP `404` if missing.
  3. Checks `existingMessage.senderId.toString() !== req.user._id.toString()` (ignoring any client-supplied sender IDs) → returns HTTP `403`.
  4. Executes atomic `Message.findOneAndUpdate({ _id: messageId, senderId: userId, isDeleted: { $ne: true } }, { $set: { isDeleted: true, deletedAt: new Date(), deletedBy: userId } }, { new: true })`.
  5. If already deleted (concurrent or repeated request), fetches and returns the existing sanitized message (`200`) without modifying original `deletedAt` or `deletedBy`.

---

## 5. Socket.IO Event and Room Synchronization

- Reuses the existing `socket.join(userId)` / `getReceiverSocketId(userId)` user-room architecture in [socket.js](file:///Users/sumit/Projects/fullstack-chat-app/backend/src/lib/socket.js).
- After transitioning `isDeleted` from `false` to `true`, `deleteMessage` emits **`messageDeleted`** with the sanitized message payload to both `senderRoom` and `receiverRoom` (`io.to(room).emit("messageDeleted", sanitizedMessage)`), delivering updates to all active tabs/sessions of both participants without global broadcasting.
- In [useChatStore.js](file:///Users/sumit/Projects/fullstack-chat-app/frontend/src/store/useChatStore.js#L136-L157), `subscribeToMessages` listens for `"messageDeleted"`, verifies the deleted message belongs to the open conversation (`selectedUser` ↔ `authUser`), updates state via `applyDeletedMessage`, and unsubscribes both `"newMessage"` and `"messageDeleted"` in `unsubscribeFromMessages`.

---

## 6. Frontend Changes

- **Store ([useChatStore.js](file:///Users/sumit/Projects/fullstack-chat-app/frontend/src/store/useChatStore.js#L8-L43,L92-L114)):**
  - Added `deletingMessageIds` per-message loading map and `deleteMessage(messageId)` calling `PATCH /api/messages/${messageId}/delete`.
  - Updates state only on API success (API errors show toast without marking the message deleted).
  - Updated `appendMessage` so stale non-deleted payloads cannot overwrite a message already marked `isDeleted: true`.
- **Message UI ([ChatContainer.jsx](file:///Users/sumit/Projects/fullstack-chat-app/frontend/src/components/ChatContainer.jsx#L130-L202)):**
  - Shows a subtle Lucide `Trash2` delete button only on messages where `message.senderId === authUser._id && !message.isDeleted`.
  - Includes an inline confirmation step (`Delete` / `Cancel`) and disables repeated clicks while `deletingMessageIds[message._id]` is active.
  - Renders `Message Deleted !!` in muted italic style (`italic text-sm opacity-60`) for deleted text and image messages while keeping sender/receiver alignment, avatar, and timestamp intact.
  - Closes any open enlarged image preview modal if that message becomes deleted.

---

## 7. Security Protections

- **Centralized sanitization (`serializeMessage` in [message.controller.js](file:///Users/sumit/Projects/fullstack-chat-app/backend/src/controllers/message.controller.js#L10-L32)):** Applied consistently in `getMessages`, `sendMessage`, `deleteMessage`, and Socket.IO `"newMessage"` / `"messageDeleted"` events. Whenever `isDeleted === true`, `text` is forced to `""` and `image` is forced to `null` while keeping identifiers, participants, timestamps, and deletion metadata intact.
- **Strict server-side ownership & auth:** `protectRoute` authenticates the caller via verified JWT + `tokenVersion`, and `deleteMessage` enforces `existingMessage.senderId.toString() === req.user._id.toString()` using `req.user._id` only.
- **Idempotent concurrency control:** Atomic `{ isDeleted: { $ne: true } }` filter prevents concurrent or repeated delete requests from modifying original `deletedAt` / `deletedBy`.

---

## 8. Tests Executed and Actual Results

1. **Backend syntax checks (`node --check`):**
   - `message.model.js`, `message.controller.js`, `message.route.js` → exited `0`.
2. **Automated soft-delete security & Socket.IO test script (`verify_message_deletion.mjs` with mocked Mongoose `Message` store and simulated dual-tab sender + receiver Socket.IO connections):**
   - Verified `Message` schema defaults (`isDeleted: false`, `deletedAt: null`, `deletedBy: null`).
   - Verified `401` on unauthenticated `protectRoute`, `400` on invalid `messageId`, `404` on nonexistent ID, and `403` when receiver attempts to delete sender's message.
   - Verified sender soft-deletes text and image messages (`isDeleted: true`, document kept in store, `text: ""`, `image: null`, original Cloudinary URL and text omitted from `deleteMessage`, `getMessages`, and `"messageDeleted"` payloads).
   - Verified repeated delete preserves original `deletedAt` and `deletedBy`.
   - Verified Socket.IO emits `"messageDeleted"` to both `senderId` and `receiverId` rooms without using global `io.emit`.
   - Result: `PASS: All Phase D soft-delete backend authorization, persistence & sanitization checks passed`.
3. **OTP regression suite (`verify_otp_reset.mjs`):** exited `0` (all prior checks still passing).
4. **Frontend checks:**
   - `npm run lint --prefix frontend` → exited `0`.
   - `npm run build --prefix frontend` → exited `0` (`✓ 1691 modules transformed`, built in `1.46s`).

---

## 9. Tests Not Performed

- Live MongoDB Atlas persistence check (deletion persistence across actual DB writes, page refresh, and logout/login).
- Live two-browser multi-session UI interaction tests (inline `Delete` / `Cancel` click flow, real-time `"messageDeleted"` update across tabs, open preview modal auto-close, and failed-request UI rollback).

---

## 10. Known Limitations and Remaining Risks

- **Cloudinary asset retention:** Soft deletion removes `image` from all API/socket responses and renders `Message Deleted !!`, while leaving the original image file in Cloudinary storage (physical media purge is out of scope for soft delete).
- **Mocked DB/Socket verification:** Backend tests ran against in-memory Mongoose and Socket.IO room mocks rather than a live MongoDB replica set and browser sessions.
