# WhatsApp Clone

A full-stack real-time messaging application built with React, Express, MongoDB, and Socket.IO. It includes email-verified accounts, direct and group chats, end-to-end encrypted messages, encrypted voice messages, reactions, and replies.

## Features

- User registration, email verification, and authentication
- Direct message requests that recipients can accept or decline
- Real-time direct and group messaging
- Browser-side end-to-end encryption for message content and attachments
- Encrypted voice messages, message reactions, and quoted replies
- Persistent chat history and group membership checks

## Requirements

For the recommended Docker setup:

- [Docker Desktop](https://www.docker.com/products/docker-desktop/) (or Docker Engine)
- Docker Compose v2 (`docker compose`)
- A Gmail account configured for an app password, for account verification emails

For running the frontend and backend directly on your computer, you also need Node.js 20 or later and npm.

## Quick start with Docker

1. Clone the repository and enter the project directory:

   ```bash
   git clone https://github.com/NarekXachatryan410/Project.git
   cd Project
   ```

2. Create the backend environment file:

   ```bash
   cp back/.env.example back/.env
   ```

3. Edit `back/.env`:

   - Set `JWT_SECRET` to a new, long random value. You can generate one with `openssl rand -hex 32`.
   - Set `MY_EMAIL` to the Gmail address that will send verification emails.
   - Set `PASSWORD_TOKEN` to a Google App Password for that account, not its regular password. Google requires 2-Step Verification to create an app password.
   - Keep the local development origins and `NODE_ENV=development` for local Docker use.

   Email credentials are required to register and verify an account. Never commit `back/.env` or share its secrets.

4. Build and start the services:

   ```bash
   docker compose up --build -d
   ```

5. Open [http://localhost:5173](http://localhost:5173), register, and follow the verification link sent to your email.

The stack includes MongoDB, the REST API, the Socket.IO server, and the frontend. The API is available at `http://localhost:4002` and Socket.IO at `http://localhost:4010`. To check service status and API health:

```bash
docker compose ps
curl http://localhost:4002/health
```

View service logs with:

```bash
docker compose logs -f
```

Stop the services without deleting saved data:

```bash
docker compose down
```

MongoDB and uploaded files are stored in Docker volumes and survive a normal stop. **`docker compose down -v` deletes those volumes and permanently removes the local database and uploads.**

## Run in local development mode

This option runs MongoDB in Docker and the API, Socket.IO server, and Vite frontend as local Node processes.

1. Complete steps 1–3 in [Quick start with Docker](#quick-start-with-docker) to create and configure `back/.env`.
2. In `back/.env`, set `DATABASE=mongodb://localhost:27017/whatsapp_clone` and `SOCKET_SERVER_URL=http://localhost:4010`. Keep `NODE_ENV=development`.
3. Create the frontend environment file:

   ```bash
   cp front/.env.example front/.env
   ```

4. Start MongoDB:

   ```bash
   docker compose up -d mongo
   ```

5. Install dependencies:

   ```bash
   cd back
   npm install
   cd ../front
   npm ci
   cd ..
   ```

6. Start each process in a separate terminal from the project root:

   ```bash
   cd back && npm run dev
   ```

   ```bash
   cd back && npm run socket
   ```

   ```bash
   cd front && npm run dev
   ```

   Vite serves the frontend at `http://localhost:5173`. The backend and Socket.IO URLs are configured in `front/.env`.

## Important data and security notes

- On startup, the API permanently removes legacy plaintext messages and old `attachment-*` files. Back up any data you need before running this version against an existing database.
- Encryption keys are stored in each browser's IndexedDB, and each browser is registered as a separate device. New messages are encrypted for all devices registered at send time; open the app in a new browser before sending messages to it. Messages sent before that browser was registered can only be read on a device that already has their key. Clearing browser storage or losing a device can make messages encrypted for that device unreadable.
- Voice recordings are encrypted in the browser before upload. Local file storage is enabled only in development. Configure a production storage provider before enabling voice messaging in production.
- The sample environment values are for local development only. For deployment, use HTTPS, unique secrets, production-grade email and storage configuration, and appropriately restricted CORS origins.

## Troubleshooting

- **A port is already in use:** stop the other process or change the published ports in `docker-compose.yml` and the corresponding frontend URLs.
- **Verification email is not sent:** check `MY_EMAIL` and `PASSWORD_TOKEN` in `back/.env`; use a Google App Password, and inspect logs with `docker compose logs -f api`.
- **A service does not start:** inspect `docker compose ps` and `docker compose logs -f`.
- **Reset local data:** `docker compose down -v` removes all Compose volumes, including the MongoDB database and voice uploads.

## Project layout

```text
Project/
├── back/       Express API, Socket.IO server, MongoDB access, and tests
├── front/      React + TypeScript application
└── docker-compose.yml
```
