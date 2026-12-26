# 📱 WhatsApp Clone – Real-Time Chat Application (MERN + Socket.io)

A full-stack real-time messaging application inspired by WhatsApp.  
Supports **secure authentication, email verification, private 1-to-1 chats, and group chats** with live message updates.

---

## 🚀 Features

### 🔐 Authentication & Security
- User registration & login  
- Email verification  
- JWT authentication  
- Protected routes  

### 💬 Messaging System
- **Two-way private chats** (1:1)  
- **Group chats**  
- Real-time messaging via Socket.io  
- Encrypted voice messages
- Emoji reactions and quoted replies
- Online/offline status (optional)  

### 📡 Real-Time Features
- Socket.io for live message updates  
- Instant chat list updates  
- Real-time notifications  

### 🗄️ Backend Logic
- Node.js + Express  
- MongoDB database with Mongoose  
- Models: Users, Conversations, Messages  
- REST API for CRUD operations  

### 🖥️ Frontend
- React  
- Chat interface with real-time updates  

---

## 🛠️ Tech Stack

### **Frontend**
- React  
- Axios  
- Socket.io-client  
- CSS / Tailwind / styled-components  

### **Backend**
- Node.js + Express  
- Socket.io  
- JWT authentication  
- Nodemailer for email verification  

### **Database**
- MongoDB (with Mongoose)

---

## 📦 Installation & Setup

### **1. Clone the repository**
```bash
git clone https://github.com/NarekXachatryan410/Project.git
cd whatsapp-clone


### **2. Install Dependencies**
```bash
Backend:
  npm install
  npm run socket
  npm run dev
Frontend
  npm install
  npm run dev

### **3. File structure**
/backend
  /controllers
  /db
  /middlewares
  /models
  /routes
  /schemas
  /socket-connection
  index.js

/frontend
  /src
    /api
    /auth
    /general
    /lib
    /modals
    main.tsx

## Docker

The project includes Docker configuration for MongoDB, the REST API, the Socket.IO server, and the frontend.

1. Copy `back/.env.example` to `back/.env` and configure the JWT and email values.
2. Start the stack:
   ```bash
   docker compose up --build
   ```
3. Open `http://localhost:5173`.

Frontend: `http://localhost:5173`
REST API: `http://localhost:4002`
Socket.IO: `http://localhost:4010`

## End-to-end encrypted messaging

Direct and group message bodies and attachments are encrypted in the browser with AES-256-GCM. Each random message key is wrapped with RSA-OAEP for every registered participant device. The API and database receive ciphertext only. Socket.IO connections require a verified JWT, direct message operations are scoped to the authenticated sender/recipient, and group APIs and rooms require membership.

A new direct conversation starts with an encrypted message request. The recipient can accept or decline it; only an accepted request opens the conversation for further messages, and a declined conversation remains closed. Pending and declined outgoing requests are visible in the Requests inbox, while accepted conversations appear in chat history with the latest message from either participant.

On the first authenticated visit, the browser creates a non-extractable private key and stores it in IndexedDB. The server stores only its public key. Clearing browser storage or losing a device can make messages encrypted for that device permanently unreadable. Up to five devices can be registered per account; revocation prevents future messages from being addressed to that device but cannot erase messages it already received.

Starting the API after this update removes legacy plaintext message records and legacy `attachment-*` uploads. Back up anything you need before starting the updated API; this cleanup cannot be undone.

This protects message content from other users and database-only exposure, but the server still controls public-key distribution and the browser code. It also retains conversation metadata such as participants and timestamps. Use HTTPS in production; do not treat this implementation as protection against a compromised server, compromised account, or malicious browser script.

### Voice messages, reactions, and replies

Voice recordings are encrypted in the browser before upload. Only encrypted bytes are stored, and voice downloads require authentication plus direct-conversation participation or current group membership. The development Compose stack uses private local storage in the API container's persistent `api_uploads` volume; local disk storage is disabled unless `NODE_ENV=development`. Configure a production storage provider before enabling voice messages in production. Uploads are limited to 5 MB and 5 minutes, and abandoned uploads are expired and cleaned up.

Reactions are stored on each message and can be toggled by conversation participants or group members. Reply sender/type/duration metadata is returned by the API and Socket.IO; text snippets stay inside the end-to-end encrypted message body and are shown after client decryption. Message type, audio URL, duration, reply target, and reactions are backward-compatible Mongoose schema additions; no destructive database migration is required.
