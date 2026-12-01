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

- Real-time messaging and online status with Socket.io.
- Authentication & Authorization with JWT stored in HTTP-only cookies.
- Profile picture and image message uploads via Cloudinary.
- 32 switchable themes powered by DaisyUI.
- Global state management with Zustand.

---

## Tech Stack

- **Frontend:** React.js, Vite, TailwindCSS, DaisyUI, Zustand, Lucide React, Axios
- **Backend:** Node.js, Express.js, Socket.io, Mongoose, JWT, Cloudinary, Cookie-parser
- **Database:** MongoDB

---

## Getting Started

### 1. Setup Environment Variables

Create a `.env` file inside the `backend/` directory (or use `.env.example` as a template):

```env
PORT=5001
MONGODB_URI=your_mongodb_uri
JWT_SECRET=your_jwt_secret_key

CLOUDINARY_CLOUD_NAME=your_cloudinary_cloud_name
CLOUDINARY_API_KEY=your_cloudinary_api_key
CLOUDINARY_API_SECRET=your_cloudinary_api_secret

NODE_ENV=development
CLIENT_URL=http://localhost:5173
```

> **Tip:** To generate a secure random 32-byte JWT secret:
> ```shell
> openssl rand -base64 32
> ```

### 2. Install Dependencies

```shell
npm run build
```

### 3. Seed Demo Users (Optional)

```shell
node backend/src/seeds/user.seed.js
```

### 4. Run Locally

* Run backend:
  ```shell
  npm run dev --prefix backend
  ```
* Run frontend:
  ```shell
  npm run dev --prefix frontend
  ```

### 5. Production Build & Run

```shell
npm run build
npm start
```
