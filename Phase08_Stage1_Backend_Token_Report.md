# Phase 8 Stage 1 — Forgot Password Backend Token Architecture Report

**Project:** Chat Arena
**Role:** Senior Full-Stack Engineer
**Mode:** Controlled Implementation (Stage 1 Approved Only)
**Date:** 2026-12-01

---

## 1. Pre-Implementation Checklist & Files Inspected

### Files Inspected
- [user.model.js](file:///Users/sumit/Projects/fullstack-chat-app/backend/src/models/user.model.js) — confirmed no pre-save password hashing hook and confirmed `minlength: 6`.
- [auth.controller.js](file:///Users/sumit/Projects/fullstack-chat-app/backend/src/controllers/auth.controller.js) — confirmed `bcryptjs` (`genSalt(10)`), email normalization (`toLowerCase().trim()`), and existing `signup`/`login`/`logout`/`updateProfile`/`checkAuth`.
- [auth.route.js](file:///Users/sumit/Projects/fullstack-chat-app/backend/src/routes/auth.route.js) — verified auth routes.
- [utils.js](file:///Users/sumit/Projects/fullstack-chat-app/backend/src/lib/utils.js) — inspected `generateToken` JWT payload (`{ userId }`) and cookie configuration.
- [auth.middleware.js](file:///Users/sumit/Projects/fullstack-chat-app/backend/src/middleware/auth.middleware.js) — inspected `protectRoute` user lookup (`select("-password")`).
- [socket.js](file:///Users/sumit/Projects/fullstack-chat-app/backend/src/lib/socket.js) — inspected `io.use` JWT verification and `socket.join(userId)` room architecture.
- [message.controller.js](file:///Users/sumit/Projects/fullstack-chat-app/backend/src/controllers/message.controller.js) and [user.seed.js](file:///Users/sumit/Projects/fullstack-chat-app/backend/src/seeds/user.seed.js) — verified all `User.` queries and `req.user` usages across `backend/src`.
- [package.json](file:///Users/sumit/Projects/fullstack-chat-app/backend/package.json) — confirmed no existing backend test runner or email SDK.

---

## 2. Files Created or Modified

### Created
- [resetPassword.js](file:///Users/sumit/Projects/fullstack-chat-app/backend/src/lib/resetPassword.js)

### Modified
- [user.model.js](file:///Users/sumit/Projects/fullstack-chat-app/backend/src/models/user.model.js)
- [utils.js](file:///Users/sumit/Projects/fullstack-chat-app/backend/src/lib/utils.js)
- [auth.middleware.js](file:///Users/sumit/Projects/fullstack-chat-app/backend/src/middleware/auth.middleware.js)
- [socket.js](file:///Users/sumit/Projects/fullstack-chat-app/backend/src/lib/socket.js)
- [auth.controller.js](file:///Users/sumit/Projects/fullstack-chat-app/backend/src/controllers/auth.controller.js)
- [auth.route.js](file:///Users/sumit/Projects/fullstack-chat-app/backend/src/routes/auth.route.js)

---

## 3. Dependencies Added

- **None.** Uses Node.js built-in `crypto` and existing `bcryptjs`, `jsonwebtoken`, `mongoose`, and `socket.io`.
- `resend` was **not** installed (Stage 2 excluded from this task). `express-rate-limit` was **not** installed (Phase 7.2 excluded).

---

## 4. Exact Implementation Details

1. **User Model ([user.model.js](file:///Users/sumit/Projects/fullstack-chat-app/backend/src/models/user.model.js#L23-L40)):**
   - Added `resetPasswordTokenHash` (`String`, `select: false`, `index: true`), `resetPasswordExpiresAt` (`Date`, `select: false`), `resetPasswordRequestedAt` (`Date`, `select: false`), and `tokenVersion` (`Number`, `default: 0`, `select: false`).
   - Verified no user-defined `pre("save")` password-hashing hook exists, avoiding double-hashing.

2. **Token & URL Helpers ([resetPassword.js](file:///Users/sumit/Projects/fullstack-chat-app/backend/src/lib/resetPassword.js#L1-L34)):**
   - `RESET_TOKEN_TTL_MS = 15 * 60 * 1000` (15 minutes) and `RESET_COOLDOWN_MS = 60 * 1000` (60 seconds).
   - `createResetTokenPair()` generates `crypto.randomBytes(32).toString("hex")` and computes its SHA-256 hex digest via `hashResetToken()`.
   - `buildResetPasswordUrl(rawToken)` builds `<CLIENT_URL>/reset-password#token=<rawToken>` strictly from `process.env.CLIENT_URL` (falling back to `http://localhost:5173` only outside production), never from request headers.

3. **`POST /api/auth/forgot-password` ([auth.controller.js](file:///Users/sumit/Projects/fullstack-chat-app/backend/src/controllers/auth.controller.js#L155-L216), [auth.route.js](file:///Users/sumit/Projects/fullstack-chat-app/backend/src/routes/auth.route.js#L19)):**
   - Validates email string/format and normalizes with `.trim().toLowerCase()`.
   - Executes one atomic `User.findOneAndUpdate` requiring `resetPasswordRequestedAt` to be absent, `null`, or `<= now - 60s`, preventing concurrent cooldown bypasses and preserving active tokens on cooldown rejection.
   - Prepares `resetUrl` for Stage 2's Resend dispatcher via `createForgotPasswordHandler(sendResetEmail = null)` without sending or pretending to send email in Stage 1, and without logging `rawToken` or `resetUrl`.
   - Rolls back only `{ _id: updatedUser._id, resetPasswordTokenHash: tokenHash }` if URL construction or an injected dispatcher fails.
   - Always returns HTTP `200`: `"If an account exists for that email, a reset link has been sent."`.

4. **`POST /api/auth/reset-password` ([auth.controller.js](file:///Users/sumit/Projects/fullstack-chat-app/backend/src/controllers/auth.controller.js#L220-L265), [auth.route.js](file:///Users/sumit/Projects/fullstack-chat-app/backend/src/routes/auth.route.js#L20)):**
   - Validates `token` is a 64-character hex string and `newPassword` is a string with `length >= 6`.
   - Hashes `token.toLowerCase()` with SHA-256 and `newPassword` with `bcryptjs` (`genSalt(10)`).
   - Executes one atomic `User.findOneAndUpdate` matching both `resetPasswordTokenHash` and `resetPasswordExpiresAt > now`, updating `password`, incrementing `tokenVersion` via `$inc: { tokenVersion: 1 }`, and unsetting `resetPasswordTokenHash`, `resetPasswordExpiresAt`, and `resetPasswordRequestedAt`.
   - Returns HTTP `400` on invalid/expired/used tokens and HTTP `200` on success without setting any auth cookie.
   - Calls `io.in(updatedUser._id.toString()).disconnectSockets(true)` inside `try/catch` to drop active sockets safely.

5. **JWT & Session Invalidation:**
   - [utils.js](file:///Users/sumit/Projects/fullstack-chat-app/backend/src/lib/utils.js#L3-L16): `generateToken(userId, res, tokenVersion = 0)` embeds `tokenVersion` in the JWT payload.
   - [auth.controller.js](file:///Users/sumit/Projects/fullstack-chat-app/backend/src/controllers/auth.controller.js#L47-L84): `signup` and `login` (`.select("+tokenVersion")`) pass `tokenVersion` when signing JWTs without returning `tokenVersion` in response JSON.
   - [auth.middleware.js](file:///Users/sumit/Projects/fullstack-chat-app/backend/src/middleware/auth.middleware.js#L27-L41): `protectRoute` loads `-password +tokenVersion`, treats missing `decoded.tokenVersion` as `0`, returns `401` on mismatch, and strips `tokenVersion` before assigning `req.user`.
   - [socket.js](file:///Users/sumit/Projects/fullstack-chat-app/backend/src/lib/socket.js#L33-L65): `io.use` verifies JWT, queries `User.findById(decoded.userId).select("+tokenVersion")`, treats missing `decoded.tokenVersion` as `0`, and rejects mismatched/missing users.

---

## 5. Tests Executed and Actual Results

1. **Backend syntax checks (`node --check`):**
   - Checked `user.model.js`, `utils.js`, `resetPassword.js`, `auth.middleware.js`, `socket.js`, `auth.controller.js`, and `auth.route.js` → exited `0` (`BACKEND_SYNTAX_OK`).
2. **Automated Stage 1 verification suite (`verify_phase08_09.mjs`, using in-memory Mongoose `User` mock and spied `io.in`):**
   - Verified schema `select: false` fields, `tokenVersion` default `0`, `resetPasswordTokenHash` index, and absence of custom `pre("save")` bcrypt hook.
   - Verified `signup`, `login`, `checkAuth` (`protectRoute`), and `logout` preserve existing behavior and never expose `tokenVersion`.
   - Verified email normalization, identical generic `200` responses for unknown/known emails, SHA-256 hash storage (raw token absent from DB), 15-minute expiration, 60-second cooldown preservation of active tokens, and concurrent cooldown rejection.
   - Verified simulated delivery failure hides account existence and atomically unsets only its own `tokenHash`.
   - Verified rejection of malformed, incorrect, expired, and reused tokens with `400`, single-winner atomic concurrency on `resetPassword`, single bcrypt hashing, `tokenVersion` increment `0 -> 1`, no auto-login cookie, and `io.in(userId).disconnectSockets(true)`.
   - Verified old REST JWTs and old Socket.IO handshake tokens are rejected after reset, legacy JWTs without `tokenVersion` succeed for `tokenVersion === 0` (and fail after reset), and new post-reset login JWTs (`tokenVersion: 1`) succeed on both REST and Socket.IO.
   - Result: `PASS: All 18 Phase 8 Stage 1 backend security & session invalidation tests passed` (exit `0`).

---

## 6. Security Considerations & Known Limitations

- **No email delivery in Stage 1:** Resend SDK integration is deferred to Stage 2; `forgotPassword` prepares the reset URL and atomic token record without sending emails yet.
- **Per-IP rate limiting pending (Phase 7.2):** Database-backed per-email cooldown (`60s`) does not replace per-IP rate limiting (`express-rate-limit`), which remains blocked until Render deployment hop count and instance count are verified.
- **Mocked DB verification:** Automated checks verified controller/middleware/socket behavior against an in-memory Mongoose mock rather than live MongoDB Atlas.
- **No `.env` changes:** Local `.env` was not read, printed, or modified.

---

## 7. Manual Verification Steps Still Required

1. Verify against a live MongoDB instance that `resetPasswordTokenHash` index builds and atomic `findOneAndUpdate` queries operate cleanly.
2. Complete Phase 8 Stage 2 (`resend` email helper) and Stage 4 (frontend `/forgot-password` and `/reset-password` pages) before testing end-to-end password recovery in a browser.
3. Resolve Phase 7.2 (`trust proxy` + `express-rate-limit`) prior to public production launch.
