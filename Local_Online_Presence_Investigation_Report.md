# Local Development Online Presence Investigation Report

**Project:** Chat Arena
**Environment:** Local Development (`http://localhost:5173` frontend ↔ `http://localhost:5001` backend)
**Mode:** STRICT READ-ONLY
**Date:** 2026-12-01

---

## 1. Local Configuration & URL/Cookie Verification

Inspected [vite.config.js](file:///Users/sumit/Projects/fullstack-chat-app/frontend/vite.config.js), [axios.js](file:///Users/sumit/Projects/fullstack-chat-app/frontend/src/lib/axios.js), [useAuthStore.js](file:///Users/sumit/Projects/fullstack-chat-app/frontend/src/store/useAuthStore.js), [index.js](file:///Users/sumit/Projects/fullstack-chat-app/backend/src/index.js), [socket.js](file:///Users/sumit/Projects/fullstack-chat-app/backend/src/lib/socket.js), [utils.js](file:///Users/sumit/Projects/fullstack-chat-app/backend/src/lib/utils.js), [Sidebar.jsx](file:///Users/sumit/Projects/fullstack-chat-app/frontend/src/components/Sidebar.jsx), [ChatHeader.jsx](file:///Users/sumit/Projects/fullstack-chat-app/frontend/src/components/ChatHeader.jsx), [App.jsx](file:///Users/sumit/Projects/fullstack-chat-app/frontend/src/App.jsx), [main.jsx](file:///Users/sumit/Projects/fullstack-chat-app/frontend/src/main.jsx), and non-secret keys in `backend/.env`.

| Check | Source Evidence | Status |
|---|---|---|
| **HTTP API URL** | [axios.js](file:///Users/sumit/Projects/fullstack-chat-app/frontend/src/lib/axios.js#L4-L7): `http://localhost:5001/api`, `withCredentials: true` | Consistent (`localhost:5001`) |
| **Socket.IO URL** | [useAuthStore.js](file:///Users/sumit/Projects/fullstack-chat-app/frontend/src/store/useAuthStore.js#L6-L8,L106-L107): `http://localhost:5001`, `withCredentials: true` | Consistent (`localhost:5001`) |
| **Backend port & CORS** | [index.js](file:///Users/sumit/Projects/fullstack-chat-app/backend/src/index.js#L20,L28-L35) & [socket.js](file:///Users/sumit/Projects/fullstack-chat-app/backend/src/lib/socket.js#L10-L20): `PORT=5001`, `origin: ["http://localhost:5173", ...]`, `credentials: true` | Consistent (`localhost:5173` allowed) |
| **Local `NODE_ENV` & cookie flags** | `backend/.env` has `PORT=5001`, `NODE_ENV= development`. Verified via `dotenv` v16 that `process.env.NODE_ENV` parses to `"development"`, so [utils.js](file:///Users/sumit/Projects/fullstack-chat-app/backend/src/lib/utils.js#L8-L13) sets `httpOnly: true`, `sameSite: "strict"`, `secure: false`. | Valid for HTTP `localhost:5173` ↔ `localhost:5001` (same site) |
| **Socket auth, Set & room join** | [socket.js](file:///Users/sumit/Projects/fullstack-chat-app/backend/src/lib/socket.js#L33-L98): verifies JWT + `tokenVersion`, sets `socket.userId = user._id.toString()`, calls `socket.join(userId)`, manages `userSocketMap[userId]` as a `Set`, emits `io.emit("getOnlineUsers", Object.keys(userSocketMap))`. | Verified working in Node mock test for 2 users & 2 tabs |

---

## 2. Confirmed Source-Code Defects Affecting Local Development

### Defect 1 — React `StrictMode` double `connectSocket()` race & incomplete `disconnectSocket()` / missing error listeners
- **Files:** [useAuthStore.js](file:///Users/sumit/Projects/fullstack-chat-app/frontend/src/store/useAuthStore.js#L102-L123), [main.jsx](file:///Users/sumit/Projects/fullstack-chat-app/frontend/src/main.jsx#L9), [App.jsx](file:///Users/sumit/Projects/fullstack-chat-app/frontend/src/App.jsx#L21-L23)
- **Mechanism:**
  1. In local dev, `<StrictMode>` runs `App.jsx`'s `useEffect(() => { checkAuth(); }, [checkAuth])` **twice**, causing two concurrent `checkAuth()` -> `connectSocket()` calls.
  2. `connectSocket()` checks `if (!authUser || get().socket?.connected) return;` (line 104). While the first socket is still handshaking (`connected === false`), the second call passes the guard, creates a **second** `io(...)` connection, and overwrites `set({ socket })`, orphaning the first socket.
  3. Line 112 calls `socket.connect()` redundantly on an `autoConnect: true` instance.
  4. `disconnectSocket()` (lines 120–123) only calls `.disconnect()` when `socket.connected` is `true`, leaving connecting/reconnecting sockets alive on logout, and never resets `onlineUsers: []`.
  5. There are **no** `socket.on("disconnect")` or `socket.on("connect_error")` handlers in `useAuthStore.js`: if the local backend fails the handshake (expired/revoked `jwt`, CORS, or `URIError`), `authUser` stays logged in and contacts load via HTTP while Socket.IO silently fails and users appear **Offline**.

### Defect 2 — Unprotected `decodeURIComponent` in `parseCookies` inside `io.use`
- **File:** [socket.js](file:///Users/sumit/Projects/fullstack-chat-app/backend/src/lib/socket.js#L22-L36)
- **Mechanism:** `parseCookies` calls `decodeURIComponent(v.join("="))` without `try/catch` (line 27), outside `io.use`'s `try/catch` blocks (line 34). Any unrelated cookie stored on `localhost` containing a malformed `%` sequence causes `parseCookies` to throw `URIError`, aborting Socket.IO auth while REST `cookie-parser` still succeeds — leaving that user logged in on the UI but permanently **Offline**. (Verified with `assert.throws(..., URIError)` in Node.)

### Defect 3 — `Sidebar` online count assumes current user is already in `onlineUsers`
- **File:** [Sidebar.jsx](file:///Users/sumit/Projects/fullstack-chat-app/frontend/src/components/Sidebar.jsx#L41)
- **Mechanism:** `{Math.max(0, onlineUsers.length - 1)} online` subtracts `1` unconditionally. When 1 contact is online before the viewer's socket registers in `onlineUsers` (or if the viewer's handshake fails), the header shows `(0 online)`.

---

## 3. Live Two-User Browser Reproduction Status

- **Live Chrome reproduction:** **BLOCKED / NOT EXECUTED.**
  - Delegated to the `browser` subagent to open `http://localhost:5173` and test two accounts; Chrome DevTools MCP failed because Chrome remote debugging is not enabled (`ENOENT: .../Google/Chrome/DevToolsActivePort`, `chrome://inspect/#remote-debugging` required).
- **Local port status observed:** `lsof` confirmed Vite (`localhost:5173`) and Node backend (`*:5001`) are running locally with active browser connections.
- **Node-level two-user verification executed:**
  - Verified `backend/src/lib/socket.js` middleware (`io.use`), `Set` tracking, room join, and `getOnlineUsers` emissions for two users (`User A` with 2 tabs + `User B`) using mocked `User.findById` and `Origin: http://localhost:5173`. Closing 1 of User A's 2 tabs kept User A online; closing both marked User A offline.
- **Common local runtime triggers to check in Chrome DevTools (not directly observable without remote debugging):**
  1. **Testing two accounts in two regular tabs of the same Chrome profile:** `localhost` shares one cookie jar across tabs — logging into User B in Tab 2 overwrites User A's `jwt` cookie; on refresh/reconnect Tab 1 authenticates as User B and User A disappears offline. **Two separate browser profiles or Incognito + Normal Chrome windows** must be used.
  2. **Accessing `http://127.0.0.1:5173` instead of `http://localhost:5173`:** Blocked by `socket.js` / `index.js` CORS and treated as a different cookie site.
  3. **Browser DevTools Network → WS `/socket.io/` error or stale `jwt` cookie (`tokenVersion` mismatch after password reset):** Fails `io.use` silently because `useAuthStore.js` lacks a `connect_error` listener.

---

## 4. Minimal Proposed Fixes (Not Applied — Read-Only)

1. **`frontend/src/store/useAuthStore.js` (`connectSocket` / `disconnectSocket`):**
   - Guard `if (!authUser || get().socket) return;` (prevent `StrictMode` duplicate sockets while connecting) and remove redundant `socket.connect()`.
   - In `disconnectSocket`, call `get().socket?.disconnect()` unconditionally and reset `onlineUsers: []`, `socket: null`.
   - Attach `socket.on("connect_error", ...)` (surface/log error safely) and `socket.on("disconnect", ...)` (clear stale `onlineUsers`).
2. **`backend/src/lib/socket.js` (`parseCookies`):**
   - Wrap `decodeURIComponent` in `try/catch` per cookie so unrelated malformed `localhost` cookies cannot crash `io.use`.
3. **`frontend/src/components/Sidebar.jsx` (`line 41`):**
   - Count online contacts directly (`users.filter((u) => onlineUsers.includes(u._id)).length`) instead of `Math.max(0, onlineUsers.length - 1)`.

**STOP — Read-only investigation complete. No files were modified.**
