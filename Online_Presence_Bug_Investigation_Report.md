# Online/Offline Presence Bug Investigation Report

**Project:** Chat Arena
**Role:** Senior Backend & Real-Time Systems Engineer
**Mode:** STRICT READ-ONLY INVESTIGATION
**Date:** 2026-12-01

---

## 1. Exact Files Inspected

- [socket.js](file:///Users/sumit/Projects/fullstack-chat-app/backend/src/lib/socket.js)
- [utils.js](file:///Users/sumit/Projects/fullstack-chat-app/backend/src/lib/utils.js)
- [index.js](file:///Users/sumit/Projects/fullstack-chat-app/backend/src/index.js)
- [auth.controller.js](file:///Users/sumit/Projects/fullstack-chat-app/backend/src/controllers/auth.controller.js)
- [auth.middleware.js](file:///Users/sumit/Projects/fullstack-chat-app/backend/src/middleware/auth.middleware.js)
- [message.controller.js](file:///Users/sumit/Projects/fullstack-chat-app/backend/src/controllers/message.controller.js)
- [useAuthStore.js](file:///Users/sumit/Projects/fullstack-chat-app/frontend/src/store/useAuthStore.js)
- [axios.js](file:///Users/sumit/Projects/fullstack-chat-app/frontend/src/lib/axios.js)
- [Sidebar.jsx](file:///Users/sumit/Projects/fullstack-chat-app/frontend/src/components/Sidebar.jsx)
- [ChatHeader.jsx](file:///Users/sumit/Projects/fullstack-chat-app/frontend/src/components/ChatHeader.jsx)
- [Navbar.jsx](file:///Users/sumit/Projects/fullstack-chat-app/frontend/src/components/Navbar.jsx)
- [App.jsx](file:///Users/sumit/Projects/fullstack-chat-app/frontend/src/App.jsx)
- [main.jsx](file:///Users/sumit/Projects/fullstack-chat-app/frontend/src/main.jsx)

---

## 2. Current Presence Architecture

- **Backend Socket.IO server ([socket.js](file:///Users/sumit/Projects/fullstack-chat-app/backend/src/lib/socket.js)):**
  - Single Express + HTTP + Socket.IO server (`cors` with `credentials: true` for `http://localhost:5173` and optional `process.env.CLIENT_URL`).
  - Handshake middleware (`io.use`, lines 33–65) extracts `cookies.jwt` (via `parseCookies`) or `socket.handshake.auth?.token`, verifies JWT and `tokenVersion` against MongoDB `User`, and sets `socket.userId = user._id.toString()`.
  - Process-local `userSocketMap` (`{ [userId]: Set<socketId> }`, line 68) tracks active sockets per user.
  - Each socket joins room `userId` (`socket.join(userId)`, line 78).
  - Server broadcasts `io.emit("getOnlineUsers", Object.keys(userSocketMap))` on every `connection` (line 86) and `disconnect` (line 96).
- **Frontend Zustand & UI ([useAuthStore.js](file:///Users/sumit/Projects/fullstack-chat-app/frontend/src/store/useAuthStore.js), [Sidebar.jsx](file:///Users/sumit/Projects/fullstack-chat-app/frontend/src/components/Sidebar.jsx), [ChatHeader.jsx](file:///Users/sumit/Projects/fullstack-chat-app/frontend/src/components/ChatHeader.jsx)):**
  - `checkAuth`, `signup`, and `login` call `get().connectSocket()`.
  - `connectSocket` connects `io(BASE_URL, { withCredentials: true, query: { userId: authUser._id } })` and listens to `"getOnlineUsers"`, updating `onlineUsers`.
  - `Sidebar` and `ChatHeader` render online status via `onlineUsers.includes(user._id)`.

---

## 3. Complete Connection, Disconnection & Scenario Trace

| Scenario | Source-Level Behavior Observed |
|---|---|
| **User A logs in -> B sees A online** | `login()` stores `httpOnly` `jwt` cookie (`sameSite: "strict"`, `secure: NODE_ENV !== "development"`), then calls `connectSocket()`. Server verifies cookie in `io.use`, adds `socket.id` to `userSocketMap[A]`, emits `getOnlineUsers`. Works **provided** `jwt` cookie is accepted/sent and CORS allows origin. |
| **User A opens 2 tabs; closes 1 tab** | On a **single backend instance**, `userSocketMap[A]` holds `Set([s1, s2])`. Closing Tab 1 runs `userSocketMap[A].delete(s1)`, leaving `size === 1`, so `A` stays in `Object.keys(userSocketMap)`. Set management in [socket.js](file:///Users/sumit/Projects/fullstack-chat-app/backend/src/lib/socket.js#L80-L96) does **not** prematurely remove single-instance multi-tab users. |
| **User A refreshes browser** | Old socket closes and `App.jsx` runs `checkAuth()` -> `connectSocket()`. In dev `<StrictMode>`, `checkAuth()` runs twice concurrently (see Defect 1 below). |
| **User A loses internet & reconnects** | Server marks A offline after Socket.IO ping timeout (`disconnect`). On network recovery, `socket.io-client` auto-reconnects, `io.on("connection")` re-adds `socket.id` and emits `getOnlineUsers`. However, A's client never clears `onlineUsers` on `disconnect` and has no `connect_error` handler. |
| **User A logs out** | `logout()` posts `/api/auth/logout`, clears `authUser`, and calls `disconnectSocket()`. If `socket.connected` is `false` (connecting/reconnecting) or a second socket was leaked by `StrictMode`, the socket is **not** disconnected cleanly (see Defect 1). |
| **User A's JWT expires** | Already-open sockets stay connected until dropped; on reconnect or refresh, `io.use` rejects with `"Authentication error: Invalid token"`. Client has no `connect_error` handler; socket repeatedly fails silently while `authUser` remains non-null until an HTTP `401` occurs. |
| **User A opens another browser session** | Same as 2 tabs on single instance (`Set` adds new `socket.id`). Across multiple backend instances, `userSocketMap` is isolated per process (see Defect 4). |

---

## 4. Confirmed Defects (With File Paths & Line Numbers)

### Defect 1 — Socket lifecycle race & duplicate/orphaned connections in `useAuthStore.js`
- **Evidence:** [useAuthStore.js](file:///Users/sumit/Projects/fullstack-chat-app/frontend/src/store/useAuthStore.js#L102-L123), [main.jsx](file:///Users/sumit/Projects/fullstack-chat-app/frontend/src/main.jsx#L9), [App.jsx](file:///Users/sumit/Projects/fullstack-chat-app/frontend/src/App.jsx#L21-L23)
- **Details:**
  1. `connectSocket` guards `if (!authUser || get().socket?.connected) return;` (line 104). Because `socket.connected` is `false` during the asynchronous handshake, concurrent calls (such as React 18 `StrictMode` double-invoking `useEffect` in `App.jsx` on mount, or calling `connectSocket` before handshake finishes) create **two** sockets and overwrite `set({ socket })`, orphaning the first socket.
  2. Line 112 calls `socket.connect()` redundantly on an `autoConnect: true` client.
  3. `disconnectSocket` (lines 120–123) guards `if (get().socket?.connected) get().socket.disconnect();`, failing to disconnect sockets in `connecting` or `reconnecting` state and failing to clear `onlineUsers: []`.
  4. Missing `disconnect` and `connect_error` listeners leave `onlineUsers` stale when the client drops offline and hide handshake failures (`Authentication error`, CORS failures).

### Defect 2 — Unprotected `decodeURIComponent` in `parseCookies` inside `io.use`
- **Evidence:** [socket.js](file:///Users/sumit/Projects/fullstack-chat-app/backend/src/lib/socket.js#L22-L36)
- **Details:** `parseCookies` executes `decodeURIComponent(v.join("="))` outside any `try/catch` at line 27, and `io.use` calls `parseCookies(socket.request.headers.cookie)` outside its `try/catch` blocks at line 34. If **any** cookie present on the origin contains a malformed `%` escape sequence, `decodeURIComponent` throws `URIError`, aborting Socket.IO authentication for that user so they appear **offline** even while logged in via REST (`cookie-parser` tolerates malformed percent-encoding).

### Defect 3 — Env variable mismatch & strict cookie/CORS constraints causing failed Socket.IO handshakes
- **Evidence:**
  - [useAuthStore.js](file:///Users/sumit/Projects/fullstack-chat-app/frontend/src/store/useAuthStore.js#L6-L8) (`VITE_BACKEND_URL`) vs [axios.js](file:///Users/sumit/Projects/fullstack-chat-app/frontend/src/lib/axios.js#L4-L6) (`VITE_API_URL`)
  - [utils.js](file:///Users/sumit/Projects/fullstack-chat-app/backend/src/lib/utils.js#L11-L12) (`sameSite: "strict"`, `secure: process.env.NODE_ENV !== "development"`)
  - [socket.js](file:///Users/sumit/Projects/fullstack-chat-app/backend/src/lib/socket.js#L10-L20) (`allowedOrigins`)
- **Details:**
  - If deployed with split frontend/backend origins setting only `VITE_API_URL`, Axios works while `io(BASE_URL)` connects to `"/"` (wrong host), leaving every user offline.
  - `sameSite: "strict"` blocks `jwt` cookies on cross-site Socket.IO handshakes even when `withCredentials: true` is set; `secure: NODE_ENV !== "development"` drops cookies over non-HTTPS non-localhost URLs or when `NODE_ENV` is unset.
  - `allowedOrigins` only allows `"http://localhost:5173"` and exact `process.env.CLIENT_URL` (no trailing-slash normalization; `CLIENT_URL` is absent in local `backend/.env`), rejecting `127.0.0.1:5173`, `localhost:4173` (`vite preview`), or trailing-slash `CLIENT_URL` configs.

### Defect 4 — Process-local `userSocketMap` in multi-instance deployments
- **Evidence:** [socket.js](file:///Users/sumit/Projects/fullstack-chat-app/backend/src/lib/socket.js#L68-L97)
- **Details:** `userSocketMap` is stored only in Node process memory. If Render or any host scales to `> 1` instance (or runs multiple worker processes), a user connected to Instance 1 is absent from Instance 2's `userSocketMap`, so users connected to Instance 2 see them as **Offline**.

### Defect 5 — `Sidebar` online counter assumes current user is always in `onlineUsers`
- **Evidence:** [Sidebar.jsx](file:///Users/sumit/Projects/fullstack-chat-app/frontend/src/components/Sidebar.jsx#L41)
- **Details:** `{Math.max(0, onlineUsers.length - 1)} online` subtracts `1` unconditionally. If the viewer's own socket is still connecting or failed to authenticate while 1 contact is online, the UI displays `0 online` even though that contact's row is marked online.

---

## 5. Root Cause Analysis

From static inspection of the current codebase:

- **Primary single-instance code root cause for a user showing offline when logged in:** Any failure in the Socket.IO handshake (most notably uncaught `URIError` in `parseCookies` [Defect 2], `VITE_BACKEND_URL` vs `VITE_API_URL` / `CLIENT_URL` CORS / `sameSite: "strict"` cookie mismatch [Defect 3], or stale/unhandled `connect_error` & duplicate-socket races in `useAuthStore.js` [Defect 1]) leaves HTTP REST endpoints (`/auth/check`, `/messages/users`) working normally while `userSocketMap` never receives the user's socket — causing them to appear **Offline**.
- **Primary multi-instance root cause (if >1 backend instance runs):** Process-local `userSocketMap` [Defect 4] isolates presence state per process.
- **Note on `userSocketMap` multi-tab logic:** Unlike earlier versions of similar apps, `socket.js` currently uses `new Set()` per `userId` and checks `size === 0` before deleting, so single-instance multi-tab disconnection is **not** the cause.

### Missing Runtime Evidence (Cannot Confirm Without Live Inspection)

Static inspection alone cannot tell which specific trigger is occurring in your running environment without checking:
1. **Browser DevTools (Network → WS / `socket.io` requests & Console):** Whether the `socket.io` handshake returns `101 Switching Protocols` vs CORS error, `Authentication error: No token provided`, or `URIError` / server `500`.
2. **Backend stdout logs:** Whether `"A user connected <socketId> userId: <id>"` and `"A user disconnected"` fire as expected or show rapid disconnect/missing connect.
3. **Production Render Dashboard:** Whether the deployed service runs `1` instance or `> 1` instances, and whether `CLIENT_URL` is configured without a trailing slash.

---

## 6. Reproduction Steps

1. **Duplicate-socket / stale disconnect race (dev):** Open app under `React.StrictMode`, watch two `/auth/check` requests resolve and inspect server logs for two `"A user connected"` entries for a single browser tab; log out before handshake finishes or watch orphaned socket behavior.
2. **Malformed cookie `URIError`:** Set an unrelated cookie with invalid percent encoding (e.g. `document.cookie = "bad=%E0%A4%A"`), refresh Chat Arena — `/auth/check` succeeds while Socket.IO fails in `parseCookies`, making the user appear **Offline**.
3. **Origin / env mismatch:** Run `npm run preview --prefix frontend` (`http://localhost:4173`) or access via `http://127.0.0.1:5173` — `/api` or Socket.IO CORS blocks the connection and presence stays **Offline**.
4. **Multi-instance split (if applicable):** Connect User A to Process 1 and User B to Process 2; User B receives `getOnlineUsers` containing only Process 2 users and sees User A as **Offline**.

---

## 7. Proposed Minimal Fixes (For Approval Later — NOT Implemented)

1. **Harden `parseCookies` in [socket.js](file:///Users/sumit/Projects/fullstack-chat-app/backend/src/lib/socket.js#L22-L30):** Wrap `decodeURIComponent` in `try/catch` (returning raw value or skipping invalid non-`jwt` cookie) so unrelated malformed cookies cannot break Socket.IO auth.
2. **Fix `connectSocket` & `disconnectSocket` in [useAuthStore.js](file:///Users/sumit/Projects/fullstack-chat-app/frontend/src/store/useAuthStore.js#L102-L123):**
   - Guard `if (!authUser || get().socket) return;` (checks socket existence, not just `.connected`, preventing `StrictMode` / concurrent duplicate sockets), and remove the redundant `socket.connect()` call.
   - In `disconnectSocket`, always call `get().socket?.disconnect()`, clear `onlineUsers: []`, and `set({ socket: null })`.
   - Attach `socket.on("disconnect", ...)` / `socket.on("connect_error", ...)` to log handshake errors safely and clear stale `onlineUsers` when disconnected.
   - Align `BASE_URL` fallback with `VITE_API_URL` (stripping trailing `/api`) if `VITE_BACKEND_URL` is unset, and normalize trailing slashes on `CLIENT_URL`.
3. **Fix online count in [Sidebar.jsx](file:///Users/sumit/Projects/fullstack-chat-app/frontend/src/components/Sidebar.jsx#L41):** Compute `users.filter((user) => onlineUsers.includes(user._id)).length` (accurate regardless of whether `authUser` has connected yet).
4. **If running >1 backend instance:** Require single-instance scaling or shared pub/sub + presence store (only if Render Dashboard confirms >1 instance).

---

## 8. Potential Regression Risks

- Changing `if (get().socket?.connected)` to `if (get().socket)` requires ensuring `disconnectSocket()` and auth failure paths reliably clear `socket: null` so the client doesn't get stuck unable to reconnect after logout/re-login.
- Modifying `sameSite` or CORS settings must not weaken CSRF protection on cookie-authenticated endpoints without evaluating origin exposure.

---

## 9. Tests Required to Verify Fixes (Once Approved)

1. React `StrictMode` mount test confirming only **one** Socket.IO connection is created per tab.
2. Disconnect/logout while socket is `connecting` (`connected === false`) confirms socket is aborted and `onlineUsers` is cleared.
3. Malformed unrelated cookie (`bad=%E0%A4%A`) does not block Socket.IO `jwt` cookie authentication.
4. Multi-tab test (2 tabs for User A): closing Tab 1 keeps User A **Online** for User B; closing Tab 2 marks User A **Offline**.
5. Network drop & reconnect test confirms User A reappears **Online** for User B and receives fresh `getOnlineUsers` on reconnect.
6. Sidebar online counter matches the actual count of online contacts even before `authUser`'s socket finishes connecting.

**STOP — Read-only investigation complete. No files were modified.**
