# PlayPal 🕹️

PlayPal turns a laptop into a shared game screen and phones into controllers, so friends can play local multiplayer games together over the internet — whether they're on the same WiFi or in completely different locations — no app install needed.

---

## 🏗️ Architecture

- **Host (Laptop)**: Authoritative game display. Creates a room, displays a short room code and QR code, connects to the relay server, and listens for player inputs and connections.
- **Player (Phone)**: Opens a browser page, joins via short code or QR scan, and becomes a touch controller. No game logic runs on the phone.
- **Relay Server (Node + Express + Socket.IO)**: Deployed on the public internet. Relays events between players and the host. The server maintains in-memory room state using JavaScript `Map` structures and does **not** run game logic.
- **Shared Types (`@playpal/shared`)**: Shared TypeScript contracts used by both backend and frontend for type safety across all Socket.IO events.

> **Latency Note**: Network latency is assumed to be 50–150ms over the internet. Events and state updates are designed without assuming LAN-level instant synchronization.

---

## 📁 Project Structure

```text
playpal/
├── apps/
│   ├── web/          # React + Vite + Tailwind CSS frontend (/host and /controller)
│   └── server/       # Node.js + Express + Socket.IO relay backend
├── packages/
│   └── shared/       # Shared TypeScript interfaces & Socket.IO event types
├── package.json      # Root npm workspaces configuration
└── README.md
```

---

## ⚡ Core Socket.IO Events (v1)

| Event | Direction | Payload | Description |
|---|---|---|---|
| `host:createRoom` | Host → Server | `{}` | Requests creation of a new room |
| `room:created` | Server → Host | `{ code: string }` | Returns 4-character room code |
| `player:join` | Player → Server | `{ code: string, name: string }` | Player requests to join a room |
| `player:joinSuccess` | Server → Player | `{ playerId, reconnectToken, name, code }` | Confirms join & grants reconnect token |
| `player:reconnect` | Player → Server | `{ code, reconnectToken }` | Reconnects existing player using saved token |
| `player:joined` | Server → Host | `{ id: string, name: string }` | Notifies host that a player joined |
| `player:list` | Server → Host | `{ players: PlayerInfo[] }` | Full live player roster sent on changes |
| `player:disconnect` | Server → Host | `{ playerId: string }` | Notifies host of player disconnect |
| `input:update` | Player → Server → Host | `{ playerId, joystick, buttons }` | Controller inputs relayed to host |
| `game:start` | Host → Server → Players | `{}` | Signal from host to start game session |

---

## 🔄 Reconnection Handling

Mobile connections frequently fluctuate between cellular data and WiFi. To prevent players from losing their session:
1. When a player joins a room, the server issues a unique `reconnectToken`.
2. The controller stores this token in browser `localStorage`.
3. If disconnected or if the browser refreshes, the controller automatically transmits `player:reconnect` with the saved token.
4. The server re-associates the player with their existing player ID and marks them online in the host's roster.

---

## 💻 Local Development

### 1. Prerequisites
- Node.js (v18+)
- npm (v9+)

### 2. Installation
From the repository root:
```bash
npm install
```

### 3. Build Shared Types
```bash
npm run build:shared
```

### 4. Running the Dev Servers
You can run both concurrently:
```bash
npm run dev
```

Or run each in dedicated terminals:
- **Relay Server**:
  ```bash
  npm run dev:server
  ```
  Runs on `http://localhost:3001` (Health check at `http://localhost:3001/health`)

- **Web Frontend**:
  ```bash
  npm run dev:web
  ```
  Runs on `http://localhost:3000`

### 5. Testing Locally
1. Open `http://localhost:3000/host` on your desktop/laptop. Click **Create New Room**.
2. Open `http://localhost:3000/controller` in a separate tab, mobile emulator, or phone on the same network.
3. Enter the 4-letter room code and a name. Click **Join Game**.
4. Observe the host screen update with the live player name and connection status.

---

## 🚀 Deployment Guide

### Deploying the Backend (`apps/server`) to Render

1. Sign in to [Render](https://render.com/).
2. Click **New +** → **Web Service**.
3. Connect your GitHub / GitLab repository.
4. Configure the service settings:
   - **Name**: `playpal-server` (or chosen name)
   - **Root Directory**: Leave blank (monorepo root) or specify `apps/server` (if building from root, use Root Directory: `.`)
   - **Environment**: `Node`
   - **Build Command**:
     ```bash
     npm install && npm run build:shared && npm run build:server
     ```
   - **Start Command**:
     ```bash
     npm run start --workspace=@playpal/server
     ```
5. **Environment Variables**:
   | Variable | Value | Description |
   |---|---|---|
   | `NODE_ENV` | `production` | Production mode |
   *(Note: Render automatically sets `PORT`, which our server binds to via `process.env.PORT || 3001`)*
6. Click **Create Web Service**.
7. Once deployed, copy your backend URL (e.g., `https://playpal-server.onrender.com`). You can test it by visiting `https://playpal-server.onrender.com/health`.

> ⚠️ **Render Free Tier Note**: Render's free web service tier spins down (sleeps) after 15 minutes of inactivity. When a new user requests a connection after it has spun down, the first request may take 30–60 seconds to cold start.

---

### Deploying the Frontend (`apps/web`) to Vercel

1. Sign in to [Vercel](https://vercel.com/).
2. Click **Add New...** → **Project** and import your repository.
3. Configure the Project:
   - **Framework Preset**: `Vite`
   - **Root Directory**: Edit and select `apps/web`.
   - **Build Command**:
     ```bash
     cd ../.. && npm install && npm run build:shared && npm run build:web
     ```
     *(Or if Vercel detects root workspaces: `npm run build:shared && npm run build`)*
   - **Output Directory**: `dist`
4. **Environment Variables**:
   Add the following environment variables in the Vercel dashboard:
   | Variable | Value | Description |
   |---|---|---|
   | `VITE_SERVER_URL` | `https://playpal-server.onrender.com` | Deployed Render backend Socket.IO URL |
   | `VITE_CONTROLLER_URL` | `https://your-playpal-frontend.vercel.app/controller` | Public controller URL embedded into Host QR codes |
5. Click **Deploy**.
6. After deployment completes, copy your live Vercel URL and update `VITE_CONTROLLER_URL` with your actual domain if needed, then trigger a redeploy.
