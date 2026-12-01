# ✨ Full Stack Chat App (Chat Arena) ✨

![Banner](./frontend/public/Banner.png)

---
## About
A modern and responsive Real-Time Chat Application built using the MERN Stack (MongoDB, Express.js, React.js, Node.js), featuring seamless messaging, secure user authentication, and live updates via Socket.io. Communicate instantly with a clean UI and a fast, efficient backend architecture.

---

## 🚀 Live Demo

🔗 [View Live Demo](https://chat-arena.onrender.com/)

---

## Highlights:

- Real-time messaging, online status, and soft-delete for everyone (`Message Deleted !!`) with Socket.io.
- Authentication & Authorization with JWT stored in HTTP-only cookies and `tokenVersion` session revocation.
- Forgot Password recovery via 6-digit email OTP verification powered by Resend.
- Emoji picker in the message composer synced with all 32 DaisyUI themes.
- Validated profile picture and image message uploads via Cloudinary, with enlarged image preview and download.
- Security hardening with Helmet headers, strict image MIME/magic-byte validation, and startup env validation.
- Global state management with Zustand.

---

## Tech Stack

- **Frontend:** React.js, Vite, TailwindCSS, DaisyUI, Zustand, Lucide React, Emoji Picker React, Axios
- **Backend:** Node.js, Express.js, Socket.io, Mongoose, JWT, Helmet, Resend, Cloudinary, bcryptjs, Cookie-parser
- **Database:** MongoDB

---

## Getting Started

### 1. Setup Environment Variables

Create a `.env` file inside the `backend/` directory (you can copy `backend/.env.example`):

```env
PORT=5001
MONGODB_URI=your_mongodb_uri
JWT_SECRET=your_jwt_secret_key

CLOUDINARY_CLOUD_NAME=your_cloudinary_cloud_name
CLOUDINARY_API_KEY=your_cloudinary_api_key
CLOUDINARY_API_SECRET=your_cloudinary_api_secret

NODE_ENV=development
CLIENT_URL=http://localhost:5173

RESEND_API_KEY=your_resend_api_key
EMAIL_FROM=Chat Arena <onboarding@resend.dev>
```

> **Notes:**
> - `MONGODB_URI`, `JWT_SECRET`, `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET` are mandatory at startup.
> - In `NODE_ENV=production`, `RESEND_API_KEY` (or `RESEND_API`), `EMAIL_FROM`, and `CLIENT_URL` are also required at startup.
> - In development, `EMAIL_FROM` defaults to `Chat Arena <onboarding@resend.dev>` if omitted (Resend sandbox delivers only to your verified Resend account email unless using a verified domain).

> **Tip:** To generate a secure random 32-byte JWT secret:
> ```shell
> openssl rand -base64 32
> ```

### 2. Install Dependencies

```shell
npm install --prefix backend && npm install --prefix frontend
```

*(Or run `npm run build` from the root directory to install both and build the frontend.)*

### 3. Seed Demo Users (Optional)

```shell
node backend/src/seeds/user.seed.js
```

### 4. Run Locally (Two Terminals)

* **Terminal 1 — Start Backend** (`http://localhost:5001`):
  ```shell
  npm run dev --prefix backend
  ```
* **Terminal 2 — Start Frontend** (`http://localhost:5173`):
  ```shell
  npm run dev --prefix frontend
  ```

Open [http://localhost:5173](http://localhost:5173) in your browser.

### 5. Production Build & Run

```shell
npm run build
npm start
```
