# Phase 01: Technical Architecture Discovery & Baseline Audit Report
**Project:** Chat Arena (Full-Stack Real-Time Chat Application)  
**Role:** Senior Software Architect, Senior Full-Stack Engineer & Technical Auditor  
**Date:** November 27, 2026  
**Scope:** Phase 0 & Phase 1 Planning — Complete Read-Only Discovery, Architecture Map, and Risk Audit

---

## Table of Contents
1. [Executive Summary](#a-executive-summary)
2. [Repository Map & Component Responsibilities](#b-repository-map--component-responsibilities)
3. [Technology & Dependency Inventory](#c-technology--dependency-inventory)
4. [Architecture & Data Flow](#d-architecture--data-flow)
   - [Frontend Architecture](#1-frontend-architecture)
   - [Backend Architecture](#2-backend-architecture)
   - [Authentication Lifecycle](#3-authentication-lifecycle)
   - [Real-Time Messaging & Presence Lifecycle](#4-real-time-messaging--presence-lifecycle)
   - [MongoDB Models, Relationships & Queries](#5-mongodb-models-relationships--queries)
   - [Cloudinary Media Upload Flow](#6-cloudinary-media-upload-flow)
   - [End-to-End User Journeys](#7-end-to-end-user-journeys)
5. [Feature Inventory](#e-feature-inventory)
6. [Confirmed Issues](#f-confirmed-issues)
7. [Suspected Risks & Unknowns](#g-suspected-risks--unknowns)
8. [Existing Quality Gates](#h-existing-quality-gates)
9. [Files & Modules Excluded from Inspection](#i-files--modules-excluded-from-inspection)
10. [Recommended Next Audit & Implementation Phase](#j-recommended-next-audit--implementation-phase)

---

## A) Executive Summary

Chat Arena is a full-stack, real-time messaging application designed for one-to-one communication. The architecture utilizes a decoupled **React (Vite)** single-page application (SPA) frontend and a **Node.js (Express + Socket.IO)** backend backed by **MongoDB (Mongoose)** and **Cloudinary**.

### Architectural Characterization
* **Monorepo Structure:** Structured as a dual-package repository with an orchestrating root `package.json` that coordinates installation, build, and execution for `./backend` and `./frontend`.
* **Client Architecture:** React 18 functional components utilizing **Zustand** for centralized atomic state management, **Axios** with HTTP-only cookie credentials for REST communication, and **Socket.io-client** for bi-directional WebSocket messaging. UI layout and theming are handled via **TailwindCSS** and **DaisyUI** (supporting 32 runtime themes).
* **Server Architecture:** Express.js REST API coupled with an embedded Socket.IO server sharing a single HTTP server instance. Authentication utilizes JSON Web Tokens (JWT) stored in HTTP-only, `sameSite: "strict"` cookies. Cloudinary handles binary image uploads via base64 JSON payload ingestion.
* **Maturity & Readiness:** The application contains complete end-to-end user journeys for authentication, real-time messaging, presence tracking, and profile management. Core security fixes have been introduced (token verification on WebSockets, password exclusion on profile updates, and multi-session socket rooms). The system is production-oriented for moderate single-instance traffic, but lacks automated test coverage, database indexing, cursor-based pagination, and horizontal Socket.IO scaling infrastructure.

---

## B) Repository Map & Component Responsibilities

```
fullstack-chat-app/
├── package.json                          # Root orchestration manifest (scripts for build, dev, start)
├── .gitignore                            # Git exclusion rules (node_modules, dist, .env, .DS_Store)
├── .env.example                          # Root environment template
├── README.md                             # Project overview, tech stack, and setup instructions
├── AGENTS.md                             # Agent operating rules and Ponytail guidelines
├── Phase01.md                            # Comprehensive Phase 0 discovery and Phase 1 roadmap
│
├── backend/                              # Express REST API & Socket.IO backend service
│   ├── package.json                      # Backend dependency manifest & execution scripts
│   ├── .env.example                      # Backend-specific environment template
│   └── src/
│       ├── index.js                      # Application entry point: Express app, middleware, routes, static serve, DB connect
│       ├── controllers/
│       │   ├── auth.controller.js        # Business logic for signup, login, logout, profile update, checkAuth
│       │   └── message.controller.js     # Business logic for sidebar user list, message history, sendMessage
│       ├── lib/
│       │   ├── cloudinary.js             # Cloudinary SDK v2 configuration
│       │   ├── db.js                     # Mongoose connection setup with fatal error exit
│       │   ├── socket.js                 # HTTP server, Socket.IO instance, JWT handshake auth, presence map
│       │   └── utils.js                  # JWT token generator and HTTP-only cookie dispenser
│       ├── middleware/
│       │   └── auth.middleware.js        # protectRoute: verifies JWT from cookies, attaches user to req
│       ├── models/
│       │   ├── message.model.js          # Mongoose schema for messages (senderId, receiverId, text, image)
│       │   └── user.model.js             # Mongoose schema for users (email, fullName, password, profilePic)
│       ├── routes/
│       │   ├── auth.route.js             # Express router mounting auth endpoints
│       │   └── message.route.js          # Express router mounting chat & user endpoints
│       └── seeds/
│           └── user.seed.js              # Database seeder (creates 15 users with hashed passwords)
│
└── frontend/                             # React 18 SPA built with Vite
    ├── index.html                        # HTML entry shell mounting #root
    ├── package.json                      # Frontend dependency manifest & scripts
    ├── vite.config.js                    # Vite configuration with @vitejs/plugin-react
    ├── tailwind.config.js                # Tailwind CSS configuration with DaisyUI plugin and 32 themes
    ├── postcss.config.js                 # PostCSS setup with Tailwind and Autoprefixer
    ├── eslint.config.js                  # ESLint 9 flat configuration (React, Hooks, Refresh)
    ├── public/
    │   ├── Banner.png                    # Repository banner image
    │   ├── avatar.png                    # Default fallback avatar asset
    │   └── vite.svg                      # Vite logo asset
    └── src/
        ├── main.jsx                      # React DOM root render with BrowserRouter and StrictMode
        ├── App.jsx                       # Top-level router, theme provider, global Toaster, auth bootstrap
        ├── index.css                     # Tailwind directives (@tailwind base, components, utilities)
        ├── constants/
        │   └── index.js                  # THEMES array (32 DaisyUI theme identifiers)
        ├── lib/
        │   ├── axios.js                  # Pre-configured Axios instance (withCredentials: true, dynamic baseURL)
        │   └── utils.js                  # formatMessageTime: formats ISO timestamp to HH:mm (24h)
        ├── components/
        │   ├── AuthImagePattern.jsx      # Marketing grid pattern for split-screen auth pages
        │   ├── ChatContainer.jsx         # Active chat thread view, message bubbles, scroll-to-bottom sentinel
        │   ├── ChatHeader.jsx            # Active conversation header (avatar, contact name, online badge, close)
        │   ├── MessageInput.jsx          # Input form with text input, 5MB file-validated image upload, send button
        │   ├── Navbar.jsx                # Fixed header with brand logo, settings, profile link, logout button
        │   ├── NoChatSelected.jsx        # Empty state placeholder when no active conversation is selected
        │   ├── Sidebar.jsx               # Left sidebar with contact list, online status dot, online-only filter
        │   └── skeletons/
        │       ├── MessageSkeleton.jsx   # Animated shimmer skeleton for message history loading state
        │       └── SidebarSkeleton.jsx   # Animated shimmer skeleton for contact list loading state
        ├── pages/
        │   ├── HomePage.jsx              # Main dashboard hosting Sidebar and ChatContainer/NoChatSelected
        │   ├── LoginPage.jsx             # User authentication form with client validation
        │   ├── ProfilePage.jsx           # Account details and avatar camera upload
        │   ├── SettingsPage.jsx          # Theme picker grid with interactive live chat preview
        │   └── SignUpPage.jsx            # Registration form with email format & password length validation
        └── store/
            ├── useAuthStore.js           # Zustand store: user session, login/signup/logout, socket lifecycle
            ├── useChatStore.js           # Zustand store: contacts, message history, active chat, real-time listener
            └── useThemeStore.js          # Zustand store: active theme with localStorage persistence
```

---

## C) Technology & Dependency Inventory

### Root (`package.json`)
* **Package Name:** `chat-app` (v1.0.0, private/unspecified)
* **Scripts:**
  * `dev`: `"npm run dev --prefix backend"`
  * `build`: `"npm install --prefix backend && npm install --prefix frontend && npm run build --prefix frontend"`
  * `start`: `"npm run start --prefix backend"`

### Backend Service (`backend/package.json`)
* **Module System:** ES Modules (`"type": "module"`)
* **Runtime Dependencies:**
  * `express` (`^4.21.2`): Minimalist web framework handling routing and JSON parsing.
  * `mongoose` (`^8.20.1`): Object Data Modeling (ODM) for MongoDB.
  * `socket.io` (`^4.8.1`): Real-time, bidirectional, event-based WebSocket communication engine.
  * `jsonwebtoken` (`^9.0.2`): Cryptographic signing and verification of HMAC-SHA256 bearer tokens.
  * `bcryptjs` (`^2.4.3`): Pure JavaScript password hashing and key-stretching function.
  * `cookie-parser` (`^1.4.7`): Express middleware for parsing cookie headers.
  * `cors` (`^2.8.5`): Express middleware for Cross-Origin Resource Sharing control.
  * `dotenv` (`^16.6.1`): Environment variable loader from `.env`.
  * `cloudinary` (`^2.8.0`): Official Node SDK for Cloudinary cloud image storage.
* **Development Dependencies:**
  * `nodemon` (`^3.1.11`): File-watcher development server.

### Frontend Service (`frontend/package.json`)
* **Module System:** ES Modules (`"type": "module"`)
* **Runtime Dependencies:**
  * `react` (`^18.3.1`) & `react-dom` (`^18.3.1`): Core React library.
  * `react-router-dom` (`^6.28.0`): Client-side declarative routing and navigation guards.
  * `zustand` (`^5.0.1`): Minimalist, hook-based global state management.
  * `axios` (`^1.7.7`): Promise-based HTTP client.
  * `socket.io-client` (`^4.8.1`): Client library for Socket.IO WebSocket communication.
  * `lucide-react` (`^0.459.0`): SVG icon suite.
  * `react-hot-toast` (`^2.4.1`): Lightweight toast notification library.
* **Development Dependencies:**
  * `vite` (`^5.4.10`): Bundler and HMR dev server.
  * `@vitejs/plugin-react` (`^4.3.3`): Official Vite plugin for React (Fast Refresh / Babel).
  * `tailwindcss` (`^3.4.15`), `postcss` (`^8.4.49`), `autoprefixer` (`^10.4.20`): Utility-first CSS pipeline.
  * `daisyui` (`^4.12.14`): Tailwind CSS component library providing theme support.
  * `eslint` (`^9.13.0`), `@eslint/js` (`^9.13.0`), `eslint-plugin-react`, `eslint-plugin-react-hooks`, `eslint-plugin-react-refresh`: Static linting suite.

---

## D) Architecture & Data Flow

### 1. Frontend Architecture
* **Entry & Bootstrap:** `main.jsx` initializes `ReactDOM.createRoot` wrapping `App` in `<BrowserRouter>` and `<StrictMode>`.
* **State Management:**
  * `useAuthStore`: Holds `authUser`, `onlineUsers`, `isCheckingAuth`, `isSigningUp`, `isLoggingIn`, `isUpdatingProfile`, and the live `socket` instance.
  * `useChatStore`: Holds `messages`, `users`, `selectedUser`, `isUsersLoading`, `isMessagesLoading`.
  * `useThemeStore`: Synchronizes selected DaisyUI theme to `localStorage.getItem("chat-theme")` with `"autumn"` fallback.
* **Client-Side Routing (`App.jsx`):**
  * `/`: Protected (`authUser ? <HomePage /> : <Navigate to="/login" />`)
  * `/signup`: Guest only (`!authUser ? <SignUpPage /> : <Navigate to="/" />`)
  * `/login`: Guest only (`!authUser ? <LoginPage /> : <Navigate to="/" />`)
  * `/settings`: Public (`<SettingsPage />`)
  * `/profile`: Protected (`authUser ? <ProfilePage /> : <Navigate to="/login" />`)
* **API Layer (`axios.js`):** Creates an instance with `withCredentials: true` and dynamic `baseURL` resolving to `import.meta.env.VITE_API_URL || (MODE === "development" ? "http://localhost:5001/api" : "/api")`.

### 2. Backend Architecture
* **HTTP & WebSocket Unification (`backend/src/index.js` & `backend/src/lib/socket.js`):**
  * Express creates `app`, which is wrapped in Node's native `http.createServer(app)`.
  * Socket.IO binds directly to the HTTP server instance.
  * Express parses JSON bodies with a `10mb` limit (`app.use(express.json({ limit: "10mb" }))`) to accommodate base64 image strings.
  * Static file hosting serves `frontend/dist` when `NODE_ENV === "production"`.
* **Database Connection (`backend/src/lib/db.js`):**
  * Invokes `mongoose.connect(process.env.MONGODB_URI)`.
  * If connection fails, logs error and halts process via `process.exit(1)`.

### 3. Authentication Lifecycle
```
[Client UI] ──(credentials)──> [POST /api/auth/signup or login]
                                       │
                                       ▼
                       [Validate types & normalize email]
                                       │
                                       ▼
                       [bcrypt.compare or hash password]
                                       │
                                       ▼
                           [jwt.sign({ userId }, 7d)]
                                       │
                                       ▼
                    [Set-Cookie: jwt=token; HttpOnly; SameSite=Strict; Path=/]
                                       │
                                       ▼
[Client State: authUser] <───(200/201 JSON safe user)
```
* **Cookie Flags:** `httpOnly: true`, `sameSite: "strict"`, `secure: process.env.NODE_ENV !== "development"`, `maxAge: 7 days`.
* **Route Protection (`auth.middleware.js`):** Reads `req.cookies.jwt`. Validates token using `jwt.verify(token, process.env.JWT_SECRET)`. Finds user via `User.findById(decoded.userId).select("-password")` and attaches to `req.user`.
* **Session Termination (`POST /api/auth/logout`):** Overwrites `jwt` cookie with empty value, `maxAge: 0`, and identical security attributes.

### 4. Real-Time Messaging & Presence Lifecycle
```
[Client App] ──(Auth Cookie)──> [Socket.IO Handshake io.use()]
                                       │
                                       ▼
                            [jwt.verify(token)]
                                       │
                                       ▼
                       [socket.join(userId)] ──> joins personal room
                                       │
                                       ▼
                       [userSocketMap[userId].add(socket.id)]
                                       │
                                       ▼
                       [io.emit("getOnlineUsers", [userIds])]
```
* **Message Delivery Pattern:**
  1. Sender sends REST payload `POST /api/messages/send/:receiverId` with `{ text, image }`.
  2. Controller validates that at least one of `text` or `image` exists. If `image` is present, uploads to Cloudinary.
  3. Controller saves `new Message({...})` to MongoDB.
  4. Controller queries `getReceiverSocketId(receiverId)`. If recipient is online, emits `io.to(receiverId.toString()).emit("newMessage", newMessage)`.
  5. Controller responds with `201 Created` returning the saved message object to the sender.
  6. Recipient's client socket receives `newMessage`. If `newMessage.senderId === selectedUser._id`, appends to Zustand `messages` state.
* **Disconnect Cleanup:** On `disconnect`, removes `socket.id` from `userSocketMap[userId]`. When the `Set` becomes empty, deletes `userSocketMap[userId]` and emits the updated user list to all clients.

### 5. MongoDB Models, Relationships & Queries
* **User Collection (`users`):**
  * `email`: String, required, unique, validated.
  * `fullName`: String, required.
  * `password`: String, required, minlength 6.
  * `profilePic`: String, default `""`.
  * `timestamps`: `createdAt`, `updatedAt`.
* **Message Collection (`messages`):**
  * `senderId`: ObjectId, ref `"User"`, required.
  * `receiverId`: ObjectId, ref `"User"`, required.
  * `text`: String (optional).
  * `image`: String URL (optional).
  * `timestamps`: `createdAt`, `updatedAt`.
* **Query Patterns:**
  * Contact list: `User.find({ _id: { $ne: loggedInUserId } }).select("-password")`
  * Conversation history: `Message.find({ $or: [{ senderId: myId, receiverId }, { senderId: receiverId, receiverId: myId }] }).sort({ createdAt: 1 })`

### 6. Cloudinary Media Upload Flow
* **Trigger Points:** Profile avatar change (`ProfilePage.jsx`) and message image attachments (`MessageInput.jsx`).
* **Ingestion Method:** Client reads `File` via `FileReader.readAsDataURL(file)` generating a base64 Data URI.
* **Client Guard:** Validates file type (`file.type.startsWith("image/")`) and size (`file.size <= 5 * 1024 * 1024`).
* **Server Upload:** Backend passes base64 string directly to `await cloudinary.uploader.upload(base64String)`. The resulting `uploadResponse.secure_url` is stored in MongoDB.

### 7. End-to-End User Journeys
1. **User Signup & Authentication:**
   * User fills `SignUpPage` -> client validates inputs -> `POST /api/auth/signup` -> backend hashes password with bcrypt -> saves user -> sets HTTP-only JWT cookie -> responds with safe user -> `useAuthStore` stores user -> triggers `connectSocket()` -> connects to Socket.IO with credentials -> Socket.IO verifies JWT cookie -> registers user presence -> redirects to `/`.
2. **Conversation & Real-Time Messaging:**
   * User navigates to `/` -> `HomePage` loads -> `Sidebar` triggers `getUsers()` -> `GET /api/messages/users` populates contacts -> User clicks a contact -> `setSelectedUser(user)` -> `ChatContainer` mounts -> triggers `getMessages(userId)` via `GET /api/messages/:id` -> attaches `socket.on("newMessage")` -> User types message and clicks Send -> `POST /api/messages/send/:id` -> saved in MongoDB -> emitted over Socket.IO to receiver room -> Sender receives 201 HTTP response and appends to UI -> Receiver socket receives event and appends to UI -> sentinel scrolls into view.

---

## E) Feature Inventory

| Feature | State | Key Files | Description |
| :--- | :--- | :--- | :--- |
| **User Registration** | Fully Functional | `SignUpPage.jsx`, `auth.controller.js` | Form validation, bcrypt password hashing, JWT generation. |
| **User Login & Session** | Fully Functional | `LoginPage.jsx`, `auth.controller.js` | Credential check, JWT generation, HTTP-only cookie auth. |
| **Session Persistence** | Fully Functional | `App.jsx`, `auth.middleware.js` | On mount `checkAuth` verifies active session via `/api/auth/check`. |
| **Logout** | Fully Functional | `Navbar.jsx`, `auth.controller.js` | Invalidate cookie with matching flags, disconnects socket. |
| **Contact Directory** | Fully Functional | `Sidebar.jsx`, `message.controller.js` | Lists all registered accounts except self. |
| **Real-Time Presence** | Fully Functional | `socket.js`, `Sidebar.jsx` | Broadcasts active online user IDs via Socket.IO events. |
| **Presence Filtering** | Fully Functional | `Sidebar.jsx` | Checkbox toggles filtering contact list to online-only users. |
| **1-to-1 Chat History** | Fully Functional | `ChatContainer.jsx`, `message.controller.js`| Loads historical messages sorted by creation time. |
| **Real-Time Text Messaging** | Fully Functional | `MessageInput.jsx`, `socket.js` | Instant message delivery using room-based socket dispatch. |
| **Image Attachments** | Fully Functional | `MessageInput.jsx`, `cloudinary.js` | Base64 conversion, 5MB client check, Cloudinary hosting. |
| **Profile Photo Management**| Fully Functional | `ProfilePage.jsx`, `auth.controller.js`| Camera upload, Cloudinary upload, User profile update. |
| **Theming System** | Fully Functional | `SettingsPage.jsx`, `useThemeStore.js` | 32 DaisyUI themes, interactive preview, localStorage sync. |

---

## F) Confirmed Issues

### 1. `protectRoute` Returns 500 on Expired or Invalid JWT Tokens
* **Severity:** Medium
* **Category:** Authentication / Error Handling
* **Evidence:** `backend/src/middleware/auth.middleware.js#L12-L30`
* **Impact:** When a user's 7-day token expires, `jwt.verify` throws `TokenExpiredError`. The catch block catches this and returns `500 Internal server error` rather than `401 Unauthorized`. The frontend Axios client or interceptor cannot differentiate between an expired session and an internal server crash.
* **Confidence:** Confirmed.
* **Remediation:** Explicitly handle `TokenExpiredError` / `JsonWebTokenError` and return `res.status(401).json({ message: "Unauthorized - Invalid or expired token" })`.

### 2. Missing Compound Indexes on `messages` Collection
* **Severity:** Medium
* **Category:** Database Performance / Scalability
* **Evidence:** `backend/src/models/message.model.js#L3-L27` and `backend/src/controllers/message.controller.js#L24-L31`
* **Impact:** `Message.find({ $or: [{ senderId: myId, receiverId }, { senderId: receiverId, receiverId: myId }] }).sort({ createdAt: 1 })` runs with no indexes on `senderId`, `receiverId`, or `createdAt`. Every conversation view requires a full collection scan (`COLLSCAN`). In production with thousands of messages, query latency will degrade severely.
* **Confidence:** Confirmed.
* **Remediation:** Add compound indexes: `messageSchema.index({ senderId: 1, receiverId: 1, createdAt: 1 })` and `messageSchema.index({ receiverId: 1, senderId: 1, createdAt: 1 })`.

### 3. Absence of Rate Limiting on Authentication Routes
* **Severity:** Medium
* **Category:** Security / Denial of Service
* **Evidence:** `backend/src/routes/auth.route.js#L7-L9` and `backend/src/index.js`
* **Impact:** There is no rate limiter (e.g. `express-rate-limit`) on `/api/auth/login` or `/api/auth/signup`. An attacker can execute high-volume password dictionary attacks or flood the MongoDB database with automated fake user registrations.
* **Confidence:** Confirmed.
* **Remediation:** Mount `express-rate-limit` on `/api/auth/login` and `/api/auth/signup` limiting requests to e.g. 5–10 attempts per minute per IP.

### 4. Zero Automated Test Coverage
* **Severity:** Low (Architectural / Maintainability)
* **Category:** Quality Assurance
* **Evidence:** `package.json`, `backend/package.json`, `frontend/package.json`
* **Impact:** No unit, integration, or end-to-end tests exist anywhere in the repository. Refactoring or dependency updates risk introducing silent regressions.
* **Confidence:** Confirmed.
* **Remediation:** Introduce a lightweight test harness (e.g., Vitest + Supertest) for authentication endpoints and chat store state.

---

## G) Suspected Risks & Unknowns

### 1. In-Memory Presence and Socket Routing Prevents Multi-Instance Scaling
* **Severity:** Medium
* **Category:** Architecture & Scalability
* **Evidence:** `backend/src/lib/socket.js#L44`: `const userSocketMap = {};`
* **Suspected Risk:** Because presence and rooms are stored in local Node.js process memory, running multiple backend replicas behind a load balancer (e.g. AWS ECS, Kubernetes, Render zero-downtime rolling deploys) will partition users across instances. A user connected to Instance A cannot send messages to a user connected to Instance B without a Socket.IO Redis pub/sub adapter (`@socket.io/redis-adapter`).
* **Confidence:** Likely.
* **Evidence Needed:** Infrastructure deployment configuration or multi-instance load testing.

### 2. Unbounded Message History Payloads (Lack of Pagination)
* **Severity:** Low to Medium
* **Category:** Performance & Memory
* **Evidence:** `backend/src/controllers/message.controller.js#L24-L31`: Queries all matching messages without `limit()` or cursor pagination.
* **Suspected Risk:** If two users exchange 10,000 messages, opening their chat loads the entire history into memory and transfers a multi-megabyte JSON payload, degrading DOM rendering performance.
* **Confidence:** Likely.
* **Evidence Needed:** Profiling memory and rendering when chat threads exceed 1,000+ messages.

### 3. Server Event-Loop Blocking via Base64 Image Processing
* **Severity:** Low
* **Category:** Node.js Event Loop Performance
* **Evidence:** `backend/src/controllers/auth.controller.js#L99` & `backend/src/controllers/message.controller.js#L49`
* **Suspected Risk:** Ingesting 5MB base64 strings in JSON payloads inflates raw data sizes by ~33% and forces Node's V8 engine to allocate and copy large strings. Passing them directly into the Cloudinary SDK buffers the entire binary in server memory. Under concurrent image-upload traffic, this can lead to Node.js event-loop latency spikes compared to client-side direct-to-Cloudinary uploads via signed presets.
* **Confidence:** Likely.
* **Evidence Needed:** Load testing concurrent image uploads against the Node process.

---

## H) Existing Quality Gates

1. **Linting:**
   * Frontend: ESLint 9 configuration in `frontend/eslint.config.js`. Runs clean (`npm run lint --prefix frontend`).
   * Backend: No linter configured in `backend/package.json`.
2. **Type Checking:**
   * Neither frontend nor backend uses TypeScript; all codebase files are pure JavaScript/JSX with standard JSDoc.
3. **Automated Testing:**
   * No unit test framework (Jest, Vitest, Mocha) is installed.
   * No end-to-end framework (Playwright, Cypress) is configured.
4. **Build & Bundling Pipeline:**
   * Frontend builds into `frontend/dist` via Vite (`npm run build --prefix frontend`).
   * Production mode (`NODE_ENV === "production"`) serves `frontend/dist` directly through Express static middleware.
5. **Deployment Configuration:**
   * App is structured to deploy as a unified monolith on platform providers like Render (as indicated in `README.md`).

---

## I) Files & Modules Excluded from Inspection

* **Excluded per instructions:**
  * `node_modules/` in root, frontend, and backend.
  * `frontend/dist/` build output and asset bundles.
  * `.git/` internal objects and refs.
* **Coverage:**
  * 100% of all active application source files (`backend/src/**/*.js`, `frontend/src/**/*.{jsx,js,css}`, configuration manifests, and documentation) were inspected. No application modules remain uninspected.

---

## J) Recommended Next Audit & Implementation Phase

When you are ready to proceed with implementation, the recommended sequence adhering to Ponytail principles (smallest code, minimal abstractions) is:

1. **Phase 1A: Auth & Error Contract Alignment (Smallest diff)**
   * Update `backend/src/middleware/auth.middleware.js` to catch `TokenExpiredError` / `JsonWebTokenError` and return HTTP 401 instead of 500.
2. **Phase 1B: Database Index Optimization**
   * Add a compound index to `backend/src/models/message.model.js`: `messageSchema.index({ senderId: 1, receiverId: 1, createdAt: 1 })` to eliminate full table scans.
3. **Phase 1C: Brute-Force & Abuse Mitigation**
   * Introduce lightweight rate limiting (`express-rate-limit`) on `/api/auth/login` and `/api/auth/signup`.
4. **Phase 1D: Baseline Unit & Smoke Tests**
   * Introduce a lightweight test harness (e.g. Vitest) for critical authentication paths and store logic.
