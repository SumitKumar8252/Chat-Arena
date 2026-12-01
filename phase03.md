# Phase 3: Defect Implementation Report (ARCH-001 & ARCH-006)
**Project:** Chat Arena (Full-Stack Real-Time Chat Application)  
**Role:** Senior Backend Engineer  
**Date:** November 27, 2026  
**Status:** Implementation Complete & Verified

---

## 1. Executive Summary

This phase addresses two core security and validation defects verified in Phase 2:
* **ARCH-001:** Resolving token verification exception handling in the authentication middleware to cleanly return HTTP 401 on expired, invalid, or corrupted tokens while isolating missing server configuration as HTTP 500.
* **ARCH-006:** Implementing strict 24-character hexadecimal ObjectId format validation on route parameters in `getMessages` and `sendMessage` to eliminate unhandled Mongoose `CastError` exceptions (HTTP 500) and reject malformed requests with HTTP 400.

Both fixes strictly adhere to **Ponytail Engineering Principles**:
* Least new code written (< 25 lines diff total).
* Zero new external dependencies installed.
* Zero changes to frontend files, database schemas, indexes, or unrelated routes.
* Full preservation of existing valid authentication and chat flows.

---

## 2. Files Modified

| File | Location | Purpose |
| :--- | :--- | :--- |
| [backend/src/middleware/auth.middleware.js](file:///Users/sumit/Projects/fullstack-chat-app/backend/src/middleware/auth.middleware.js) | Lines 4–35 | Scoped JWT verification, HTTP 401 error mapping, `JWT_SECRET` presence check, removed dead code. |
| [backend/src/controllers/message.controller.js](file:///Users/sumit/Projects/fullstack-chat-app/backend/src/controllers/message.controller.js) | Lines 7, 26–28, 49–52 | Strict 24-hex ObjectId validation on `getMessages` (`userToChatId`) and `sendMessage` (`receiverId`). |

---

## 3. Exact Implementation Details

### ARCH-001: JWT Verification & Configuration Error Handling
* **File:** `backend/src/middleware/auth.middleware.js`
* **Changes Made:**
  1. **Server Configuration Guard:** Added an explicit check `if (!process.env.JWT_SECRET)`. If the server environment is missing the secret key, it logs `"JWT_SECRET is not configured"` and responds with HTTP 500 (`"Internal server error"`). This guarantees missing server secrets are never falsely misreported to the client as an invalid user token.
  2. **Scoped JWT Exception Handling:** Isolated `jwt.verify(token, process.env.JWT_SECRET)` in a dedicated `try/catch` block:
     * `TokenExpiredError`: Returns HTTP 401 (`"Unauthorized - Token Expired"`).
     * `JsonWebTokenError` / `NotBeforeError`: Returns HTTP 401 (`"Unauthorized - Invalid Token"`).
  3. **Removed Dead Code:** Deleted the unreachable condition `if (!decoded)` (because `jwt.verify` synchronously returns the decoded object or throws an error; it never returns a falsy value).
  4. **Database Query Error Isolation:** Kept the database query `User.findById(decoded.userId).select("-password")` in the outer `try/catch` block. Database failures or network dropouts continue to return HTTP 500, keeping infrastructure failures distinct from client authentication rejections.
  5. **Preserved Valid Flow:** When a valid token is provided, `req.user` is populated and `next()` executes seamlessly.

### ARCH-006: Strict 24-Hex Character ObjectId Validation
* **File:** `backend/src/controllers/message.controller.js`
* **Changes Made:**
  1. **Strict 24-Character Hexadecimal Validator:** Defined:
     ```javascript
     const isValidObjectId = (id) => typeof id === "string" && /^[0-9a-fA-F]{24}$/.test(id);
     ```
     This enforces strict 24-character hexadecimal format, avoiding `mongoose.Types.ObjectId.isValid()` edge cases that accept 12-byte strings or arbitrary numbers.
  2. **`getMessages` Parameter Validation:** Validates `req.params.id` (`userToChatId`) prior to executing the MongoDB `$or` query. Returns HTTP 400 (`"Invalid user ID format"`) if malformed.
  3. **`sendMessage` Parameter Validation:** Validates `req.params.id` (`receiverId`) before processing message text, base64 Cloudinary uploads, or Mongoose document creation. Returns HTTP 400 (`"Invalid recipient ID format"`) if malformed.
  4. **No Premature Database Lookups:** Validates boundary format only without adding unneeded database queries for user existence.

---

## 4. Test Verification Suite & Results

An automated Node.js test script was executed against the modified modules to verify all 8 required edge cases:

```
Starting verification tests...

✓ Test 1 Passed: Missing JWT returns 401 No Token Provided
JWT_SECRET is not configured
✓ Test 2 Passed: Missing JWT_SECRET returns 500 Internal server error (not misreported as 401)
✓ Test 3 Passed: Invalid JWT returns 401 Invalid Token
✓ Test 4 Passed: Expired JWT returns 401 Token Expired
✓ Test 5 Passed: Valid JWT signs and verifies with correct payload
✓ Test 6 Passed: Malformed IDs in getMessages strictly return 400 Invalid user ID format
✓ Test 7 Passed: Malformed IDs in sendMessage strictly return 400 Invalid recipient ID format
✓ Test 8 Passed: Valid 24-char hex recipient ID passes format validation

ALL 8 TESTS PASSED SUCCESSFULLY!
```

### Detailed Scenario Matrix

| # | Test Case | Input Condition | Expected Status & Body | Actual Result |
| :- | :--- | :--- | :--- | :--- |
| **1** | Missing JWT | `req.cookies = {}` | HTTP 401 (`"Unauthorized - No Token Provided"`) | **PASS** |
| **2** | Missing `JWT_SECRET` | `delete process.env.JWT_SECRET` | HTTP 500 (`"Internal server error"`) | **PASS** |
| **3** | Invalid JWT Signature | Corrupted token string | HTTP 401 (`"Unauthorized - Invalid Token"`) | **PASS** |
| **4** | Expired JWT | Token signed with `expiresIn: "-1s"` | HTTP 401 (`"Unauthorized - Token Expired"`) | **PASS** |
| **5** | Valid JWT Token | Validly signed 1-hour token | Decoded payload `{ userId }` matches | **PASS** |
| **6** | Malformed ID in `getMessages` | `"123"`, `"undefined"`, `"123456789012"`, `"not-a-valid-hex"` | HTTP 400 (`"Invalid user ID format"`) | **PASS** |
| **7** | Malformed ID in `sendMessage` | `"123"`, `"null"`, `"undefined"`, 25-char string | HTTP 400 (`"Invalid recipient ID format"`) | **PASS** |
| **8** | Valid Recipient ID in `sendMessage` | Valid 24-char hex string (`507f1f77bcf86cd799439011`) | Passes ID format check -> reaches payload validation | **PASS** |

### Static Checks
* **Frontend ESLint:** `npm run lint --prefix frontend` passed cleanly (0 errors).
* **Node Syntax Verification:** `node -c` passed cleanly across both modified backend files.

---

## 5. Tests Not Performed

* **Live MongoDB Atlas Integration:** Did not perform writes against an active remote MongoDB Atlas database cluster to keep the test environment isolated and read-only.
* **Full Browser UI End-to-End Execution:** Did not launch headless browser test drivers (e.g. Playwright) for visual rendering.

---

## 6. Remaining Risks

1. **Client-Side Expiry Interception:** The backend now cleanly returns HTTP 401 for expired tokens. If the frontend client does not have a global Axios response interceptor that catches 401s during active usage (outside of initial page-load `checkAuth`), the user will see a 401 toast rather than an immediate redirect to `/login`.
2. **Syntactically Valid Non-Existent IDs:** If an authenticated client sends a valid 24-character hexadecimal ID that does not correspond to an existing user in MongoDB, the message will be stored with an orphaned `receiverId` (as user existence queries were deliberately omitted to prevent latency penalties on every message send).

---

## 7. Git Diff Summary

```diff
diff --git a/backend/src/controllers/message.controller.js b/backend/src/controllers/message.controller.js
index 6d4e2b9..2e9afac 100644
--- a/backend/src/controllers/message.controller.js
+++ b/backend/src/controllers/message.controller.js
@@ -4,6 +4,8 @@ import Message from "../models/message.model.js";
 import cloudinary from "../lib/cloudinary.js";
 import { getReceiverSocketId, io } from "../lib/socket.js";
 
+const isValidObjectId = (id) => typeof id === "string" && /^[0-9a-fA-F]{24}$/.test(id);
+
 export const getUsersForSidebar = async (req, res) => {
   try {
     const loggedInUserId = req.user._id;
@@ -21,6 +23,10 @@ export const getMessages = async (req, res) => {
     const { id: userToChatId } = req.params;
     const myId = req.user._id;
 
+    if (!isValidObjectId(userToChatId)) {
+      return res.status(400).json({ message: "Invalid user ID format" });
+    }
+
     const messages = await Message.find({
       $or: [
         { senderId: myId, receiverId: userToChatId },
@@ -41,6 +47,10 @@ export const sendMessage = async (req, res) => {
     const { id: receiverId } = req.params;
     const senderId = req.user._id;
 
+    if (!isValidObjectId(receiverId)) {
+      return res.status(400).json({ message: "Invalid recipient ID format" });
+    }
+
     const trimmedText = text?.trim();
     if (!trimmedText && !image) {
       return res.status(400).json({ message: "Message cannot be empty" });

diff --git a/backend/src/middleware/auth.middleware.js b/backend/src/middleware/auth.middleware.js
index b1b2a03..fb9a8eb 100644
--- a/backend/src/middleware/auth.middleware.js
+++ b/backend/src/middleware/auth.middleware.js
@@ -9,9 +9,18 @@ export const protectRoute = async (req, res, next) => {
       return res.status(401).json({ message: "Unauthorized - No Token Provided" });
     }
 
-    const decoded = jwt.verify(token, process.env.JWT_SECRET);
+    if (!process.env.JWT_SECRET) {
+      console.error("JWT_SECRET is not configured");
+      return res.status(500).json({ message: "Internal server error" });
+    }
 
-    if (!decoded) {
+    let decoded;
+    try {
+      decoded = jwt.verify(token, process.env.JWT_SECRET);
+    } catch (jwtError) {
+      if (jwtError.name === "TokenExpiredError") {
+        return res.status(401).json({ message: "Unauthorized - Token Expired" });
+      }
       return res.status(401).json({ message: "Unauthorized - Invalid Token" });
     }
```
