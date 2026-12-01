# Phase 6 — Production Readiness Audit

**Project:** Chat Arena
**Role:** Principal Full-Stack Engineer / Security Reviewer
**Mode:** STRICT READ-ONLY SOURCE-LEVEL AUDIT
**Date:** 2026-11-27

> [!NOTE]
> This is the original Phase 6 audit report. Phase 6.1 independently verified these findings and issued
> technical corrections to P6-002 (index count), P6-005 (double-sort is wrong), P6-008 (Buffer precision),
> and P6-009 (severity). Refer to `phase06.1.md` for the authoritative corrected roadmap.

---

## Audit Scope

Files inspected (read-only):

| Layer | Files |
|---|---|
| Backend entry | `backend/src/index.js` |
| Auth | `auth.controller.js`, `auth.route.js`, `auth.middleware.js` |
| Messages | `message.controller.js`, `message.route.js`, `message.model.js` |
| Socket | `lib/socket.js` |
| Lib | `lib/db.js`, `lib/cloudinary.js`, `lib/utils.js` |
| Models | `user.model.js`, `message.model.js` |
| Frontend store | `useChatStore.js`, `useAuthStore.js` |
| Frontend components | `ChatContainer.jsx`, `Sidebar.jsx`, `MessageInput.jsx`, `HomePage.jsx`, `App.jsx` |
| Config | `.env.example`, `backend/.env.example`, `backend/package.json`, `frontend/package.json` |

---

## Audit Area 1 — Authentication and API Security

### P6-001: No Rate Limiting on Auth Endpoints

**Severity: HIGH**

`backend/src/routes/auth.route.js` exposes `/login` and `/signup` with no rate limiting.
`express-rate-limit` is not present in `backend/package.json`.
An attacker can submit unlimited credential-stuffing or brute-force requests.

**Recommendation:**
```js
// backend/src/index.js
import rateLimit from "express-rate-limit";

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,  // 15 minutes
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
});
app.use("/api/auth", authLimiter);
```

Install: `npm install express-rate-limit`

**Trust proxy:** Do not blindly set `app.set("trust proxy", 1)`. Verify your deployment proxy (Render, Railway, Fly.io) is forwarding `X-Forwarded-For` reliably before enabling it. Otherwise `req.ip` can be spoofed.

---

### P6-007: No HTTP Security Headers (Helmet)

**Severity: MEDIUM**

`helmet` is not installed. `index.js` sets no security headers.
Responses lack `Content-Security-Policy`, `X-Frame-Options`, `X-Content-Type-Options`, and `Strict-Transport-Security`.

**Recommendation:**
```js
// backend/src/index.js
import helmet from "helmet";
app.use(helmet());  // before all routes
```

Install: `npm install helmet`

---

### P6-008: Server-Side Image Validation

**Severity: MEDIUM**

`message.controller.js` validates uploaded images using:
```js
Buffer.byteLength(image, 'base64')
```
where `image` is the full data URI including the `data:image/jpeg;base64,` prefix. This slightly overcounts decoded size but does not create an exploitable bypass at the 5 MB boundary.

MIME check (`image.startsWith("data:image/")`) is correct. Cloudinary validates actual file content server-side.

**Recommendation:** Strip the prefix before measuring for precision:
```js
const b64data = image.includes(",") ? image.split(",")[1] : image;
if (Buffer.byteLength(b64data, "base64") > 5 * 1024 * 1024) {
  return res.status(400).json({ error: "Image must be under 5 MB" });
}
```

---

### P6-009: CORS Allowlist Includes localhost in Production

**Severity: LOW**

`index.js` CORS origin list includes `http://localhost:5173`. In a production deployment no browser would present this origin, so this is dead configuration rather than an exploitable hole. Remove it for cleanliness.

---

## Audit Area 2 — Background Messages and Notifications

### P6-003: Messages from Non-Selected Contacts Are Silently Dropped

**Severity: MEDIUM — UX**

`useChatStore.js` → `subscribeToMessages`:
```js
if (newMessage.senderId !== selectedUser._id) return;  // messages discarded here
```

`ChatContainer` only mounts when `selectedUser` is truthy (`HomePage.jsx`), so when no contact is open, **no socket listener exists at all**.

Messages are not permanently lost — MongoDB persists them and `getMessages` retrieves them when the conversation is opened. However, users receive no real-time signal (no badge, no sound) that a message arrived.

**Smallest fix:**

1. Add `unreadCounts: {}` to `useChatStore` state.
2. Attach a persistent `newMessage` listener inside `useAuthStore.connectSocket()` that increments `unreadCounts[senderId]` for messages not from the currently selected contact.
3. Display a badge dot per contact in `Sidebar`.
4. Clear the unread count when that conversation is opened.

---

## Audit Area 3 — MongoDB Indexes

### P6-002: No Indexes on the Messages Collection

**Severity: HIGH**

`message.model.js` has only `timestamps: true` — no custom indexes.

The history query:
```js
Message.find({
  $or: [
    { senderId: myId, receiverId: otherId },
    { senderId: otherId, receiverId: myId }
  ]
}).sort({ createdAt: 1 })
```

Without indexes this is a full collection scan (`COLLSCAN`). Performance degrades as message volume grows.

**Recommendation:** Add two indexes (one per `$or` branch) to guarantee index usage under OR planning:
```js
// backend/src/models/message.model.js
messageSchema.index({ senderId: 1, receiverId: 1, createdAt: 1 });
messageSchema.index({ receiverId: 1, senderId: 1, createdAt: 1 });
```

> Verify with `explain("executionStats")` on a live dataset to confirm `IXSCAN`.

---

### P6-005: No Message History Limit

**Severity: MEDIUM**

`message.controller.js` returns all messages for a conversation without a limit. A long-running conversation will return an unbounded payload, increasing response time and frontend rendering cost.

**Recommendation — most recent 100 messages:**
```js
const messages = await Message.find({ $or: [...] })
  .sort({ createdAt: -1 })
  .limit(100)
  .sort({ createdAt: 1 });  // restore ascending order for display
res.status(200).json(messages);
```

---

## Audit Area 4 — Real-Time and Socket Architecture

### P6-006: Sent Messages Not Delivered to Sender's Other Tabs

**Severity: LOW — UX**

`socket.js` groups all sockets for a user into a room named by `userId`. When the sender posts a message, the backend emits only to the **receiver**:
```js
io.to(receiverSocketId).emit("newMessage", newMessage);
```

The sender's other open tabs do not receive the event. The active tab sees the message via `appendMessage` after the REST response, but a second tab is out of sync until the user reopens the conversation.

**Fix — add one line to `sendMessage` controller:**
```js
const senderSocketId = getReceiverSocketId(newMessage.senderId.toString());
if (senderSocketId) io.to(senderSocketId).emit("newMessage", newMessage);
```

`appendMessage` deduplication (`_id` check) discards the duplicate on the active tab.

---

## Audit Area 5 — Environment Validation

### P6-004: No Startup Validation of Required Environment Variables

**Severity: MEDIUM**

`index.js` starts the server without verifying that required environment variables are present.

- `MONGODB_URI` — Mongoose throws at connection time; `process.exit(1)` runs at `db.js:9`. Caught late.
- `JWT_SECRET` — missing value handled at request time by Phase 3 fix (500 response).
- `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` — no validation; first image upload silently fails with an unactionable 500.

**Minimal fix — add before `connectDB()` in `index.js`:**
```js
const required = [
  "MONGODB_URI", "JWT_SECRET",
  "CLOUDINARY_CLOUD_NAME", "CLOUDINARY_API_KEY", "CLOUDINARY_API_SECRET",
];
const missing = required.filter(k => !process.env[k]);
if (missing.length) {
  console.error("Missing required environment variables:", missing.join(", "));
  process.exit(1);
}
```

---

## Audit Area 6 — Code Quality and Testing

### P6-010: No Automated Tests

**Severity: LOW — Improvement**

Neither `backend/package.json` nor `frontend/package.json` has a `"test"` script. No test files exist in the repository. All defects found in Phases 4–6 would have been caught earlier with minimal unit or integration tests.

Not a production blocker. Recommended before the codebase grows further.

---

## Prioritized Implementation Roadmap

### Must-fix before production

| Priority | Finding | File(s) | Effort |
|---|---|---|---|
| 1 | P6-001 Rate limiting | `backend/src/index.js` | ~5 lines + `npm install` |
| 2 | P6-002 Message indexes | `backend/src/models/message.model.js` | 2 lines |
| 3 | P6-004 Env validation | `backend/src/index.js` | ~4 lines |
| 4 | P6-008 Image size check precision | `backend/src/controllers/message.controller.js` | 2 lines |

### Should-fix before production

| Priority | Finding | File(s) | Effort |
|---|---|---|---|
| 5 | P6-006 Multi-tab sender sync | `backend/src/controllers/message.controller.js` | 1 line |
| 6 | P6-003 Unread message counts | `useChatStore.js`, `useAuthStore.js`, `Sidebar.jsx` | ~20 lines |
| 7 | P6-005 Message history limit | `backend/src/controllers/message.controller.js` | 3 lines |
| 8 | P6-007 Helmet | `backend/src/index.js` | 2 lines + `npm install` |

### Can defer

| Priority | Finding |
|---|---|
| 9 | P6-009 CORS localhost cleanup |
| 10 | P6-010 Automated tests |

---

## Runtime Verification Required

The following cannot be confirmed from source inspection alone:

| Item | Method |
|---|---|
| Index effectiveness (`IXSCAN` vs `COLLSCAN`) | `explain("executionStats")` on live data |
| Rate limit shared-IP behavior | Load test from two clients behind same NAT |
| Cloudinary CORS on `fl_attachment` download | Live browser fetch test |
| Helmet header delivery | `curl -I https://<production-domain>/api/auth/check` |
| Socket reconnect stability | Kill/restart socket server while client connected |

---

## Findings Summary

| ID | Area | Severity | Status |
|---|---|---|---|
| P6-001 | Rate limiting | HIGH | Not implemented |
| P6-002 | MongoDB indexes | HIGH | Not implemented |
| P6-003 | Background messages | MEDIUM | Not implemented |
| P6-004 | Env validation | MEDIUM | Not implemented |
| P6-005 | History limit | MEDIUM | Not implemented |
| P6-006 | Multi-tab sync | LOW | Not implemented |
| P6-007 | Helmet | MEDIUM | Not implemented |
| P6-008 | Image validation precision | MEDIUM | Partial (MIME check present) |
| P6-009 | CORS localhost | LOW | Present, not exploitable |
| P6-010 | No tests | LOW | Not implemented |

> [!WARNING]
> See `phase06.1.md` for technical corrections before implementing: P6-002 requires ONE index not two;
> P6-005's double `.sort()` is incorrect and replaced with `.reverse()`; P6-001 limit raised to 20 req/15 min.
