# 🎮 PlayPal — Real-Time Party Gaming Platform

PlayPal is a browser-based party gaming platform inspired by AirConsole. Use your **laptop/TV as the main game display** and your **friends' smartphones as real-time controllers**. No app downloads required!

---

## ⚡ How It Works

- 💻 **Laptop (Host Screen)**: Renders the game lobby, auto-detects your local Wi-Fi IP, displays a 4-letter room code & QR code, and runs games at 60 FPS.
- 📱 **Mobile (Controller)**: Players scan the QR code to open the controller in their mobile browser. Renders dynamic controls (virtual analog joystick, action buttons, or buzzer) with haptic feedback & screen wake lock.
- ⚡ **PlayPal Relay Server**: Node.js + Socket.IO server running low-latency room pairing, session management, and instant input routing.

---

## 🚀 Quick Start (Local Play with Friends)

### 1. Start Both Server & Client
In the root directory, run:
```bash
npm run dev
```
*(Or in separate terminals: `npm run server` and `npm run client`)*

### 2. Connect Your Devices
1. Ensure your laptop and your friends' phones are on the **same Wi-Fi network**.
2. On your laptop, open:
   ```
   http://localhost:5173/host
   ```
3. Have your friends scan the **QR code** on the screen using their phone camera (or open the displayed URL: `http://<your-laptop-ip>:5173/controller?room=CODE`).
4. Watch them appear instantly in the lobby!

---

## 🕹️ Included Modes

1. **⚡ Reaction Blitz (Complete 2-4 Player Game)**:
   - Competitive lightning-fast reaction test.
   - Screen counts down and says "WAIT FOR IT...".
   - Suddenly flashes NEON GREEN with `⚡ TAP NOW! ⚡`.
   - Features **False Start Penalties** (-100 pts), **Millisecond Timing**, confetti victory animations, and a podium leaderboard.

2. **🎯 Neon Tank Arena (Real-Time 2D Combat Arena)**:
   - 360° top-down arcade tank warfare for 2–4 players.
   - **Bouncing Shells**: Cannon projectiles ricochet off arena walls before detonating.
   - **Tactical Power-Ups**: Energy Shield (`🛡️`), Nitro Speed Boost (`⚡`), Triple Spread Shot (`💥`), and Health Repair Kits (`❤️`).
   - **Dynamic Mobile Gamepad**: Phone automatically transforms into a military tank controller with an Armor Health Bar, 360° steering joystick, Nitro boost, and Cannon fire trigger.
   - **Damage Haptics**: Phone vibrates on getting hit, grabbing power-ups, or firing!
   - Built-in Web Audio API sound synthesizers for instant laser fire, explosions, and impacts.

3. **🎨 Draw & Guess (Party Pictionary)**:
   - Asymmetric multiplayer party game for 2–6 players.
   - **Secret Drawer**: One player secretly receives a word (e.g. 🍕 Pizza, 🚀 Rocket) and draws on their smartphone touch canvas.
   - **Live Vector Replay**: Host screen streams the drawing strokes in real-time at 60 FPS with secret word blanks and gradual letter reveals.
   - **Live Guess Chat**: Other players type guesses from their phones; correct guesses trigger celebratory animations and speed bonuses!

4. **🧠 Quiz Clash (Fast-Paced Trivia Battle)**:
   - Kahoot & Jackbox style multiplayer party quiz for 1–6 players.
   - Questions and 15-second timer bar appear on the big host display.
   - Phones turn into 4 colorful touch buttons (🟥 Red ▲, 🟦 Cyan ◆, 🟨 Yellow ●, 🟩 Green ■).
   - Fast answers earn more points; streak multipliers reward consecutive right picks!

5. **🏓 Pong Arena (Two-Player Retro Cyber Tennis)**:
   - High-speed 60 FPS competitive arcade duel for 2 players.
   - **Dynamic Mobile Paddle Slider**: Smartphone touch screen transforms into a vertical paddle slider with tactile haptics.
   - **Accelerating Rallies**: Progressive ball speed acceleration after each successful paddle deflection.
   - **Steep Reflection Angles**: Ball trajectory changes based on strike point on the paddle.
   - **Host Keyboard Fallback**: `W`/`S` (Player 1 Left) and `▲`/`▼` (Player 2 Right).
   - Features match-point celebrations, sound synthesizers, and seamless rematches.

6. **🕹️ Controls & Latency Playground**:
   - Interactive physics sandbox.
   - Test virtual analog joystick gliding, pulse ripples (`Button A`), and turbo spins (`Button B`).
   - Live millisecond ping meter and event counters to feel real-time latency.

---

## ☁️ Deployment Guide (Vercel + Render)

You can deploy PlayPal with **Frontend on Vercel** and **Backend on Render**:

### Step 1: Deploy Backend to Render (Socket.IO Server)
1. Go to [Render.com](https://render.com) and click **New +** → **Web Service**.
2. Connect your GitHub repository (`PlayPal`).
3. Settings:
   - **Name**: `playpal-server`
   - **Environment**: `Node`
   - **Build Command**: `npm run install:all && npm run build`
   - **Start Command**: `npm start`
   - **Health Check Path**: `/api/health`
4. Click **Create Web Service**. Once deployed, copy your Render URL (e.g., `https://playpal-server.onrender.com`).

### Step 2: Deploy Frontend to Vercel
1. Go to [Vercel.com](https://vercel.com) and click **Add New...** → **Project**.
2. Import your GitHub repository (`PlayPal`).
3. In Project Settings:
   - **Build Command**: `npm run build --prefix client` (or leave default if `vercel.json` is detected)
   - **Output Directory**: `client/dist`
4. Add **Environment Variable**:
   - `VITE_SOCKET_URL` = `https://playpal-server.onrender.com` *(your Render server URL)*
5. Click **Deploy**.

Done! Your game will be live with full HTTPS, Screen Wake Lock, and instant QR pairing for friends anywhere in the world!

---

## 📁 Project Architecture

```
PlayPal/
├── vercel.json             # Vercel SPA routing rewrites & client build
├── render.yaml             # Render 1-click cloud specification
├── server/                 # Node.js + Express + Socket.IO
│   └── src/index.js        # Room registry, LAN auto-discovery, input relay, /api/health
├── client/                 # Vite + React (Host Screen + Mobile Controller)
│   ├── src/
│   │   ├── pages/
│   │   │   ├── HostScreen.jsx        # Big screen lobby, QR, dynamic games grid, Crowns
│   │   │   └── ControllerScreen.jsx  # Mobile gamepad & dynamic layout host
│   │   ├── games/
│   │   │   ├── registry.js           # Centralized pluggable Game Registry
│   │   │   ├── QuizGame.jsx          # Quiz Clash trivia battle engine
│   │   │   ├── DrawGame.jsx          # Draw & Guess host canvas engine
│   │   │   ├── TankArenaGame.jsx     # Neon Tank Arena 2D physics combat
│   │   │   ├── ReactionGame.jsx      # Reaction Blitz game engine
│   │   │   └── PlaygroundGame.jsx    # Latency test sandbox
│   │   ├── components/
│   │   │   ├── VirtualJoystick.jsx   # Touch analog joystick
│   │   │   └── controllers/
│   │   │       ├── QuizController.jsx # 4-choice mobile buzzer pad
│   │   │       └── DrawController.jsx # Mobile drawing canvas & guess submitter
│   │   ├── utils/
│   │   │   └── sfx.js                # Web Audio API sound synthesizer
│   │   └── socket.js                 # Dynamic socket connection
├── package.json            # Unified scripts (build, start, dev, install:all)
└── README.md
```
