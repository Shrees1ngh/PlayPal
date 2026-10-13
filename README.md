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

4. **🕹️ Controls & Latency Playground**:
   - Interactive physics sandbox.
   - Test virtual analog joystick gliding, pulse ripples (`Button A`), and turbo spins (`Button B`).
   - Live millisecond ping meter and event counters to feel real-time latency.

---

## 📁 Project Architecture

```
PlayPal/
├── server/                 # Node.js + Express + Socket.IO
│   └── src/index.js        # Room registry, LAN auto-discovery, input relay
├── client/                 # Vite + React (Host Screen + Mobile Controller)
│   ├── src/
│   │   ├── pages/
│   │   │   ├── HostScreen.jsx        # Big screen lobby, QR, dynamic games grid
│   │   │   └── ControllerScreen.jsx  # Mobile gamepad & dynamic layout host
│   │   ├── games/
│   │   │   ├── registry.js           # Centralized pluggable Game Registry
│   │   │   ├── DrawGame.jsx          # Draw & Guess host canvas engine
│   │   │   ├── TankArenaGame.jsx     # Neon Tank Arena 2D physics combat
│   │   │   ├── ReactionGame.jsx      # Reaction Blitz game engine
│   │   │   └── PlaygroundGame.jsx    # Latency test sandbox
│   │   ├── components/
│   │   │   ├── VirtualJoystick.jsx   # Touch analog joystick
│   │   │   └── controllers/
│   │   │       └── DrawController.jsx # Mobile drawing canvas & guess submitter
│   │   └── socket.js                 # Dynamic socket connection
├── package.json            # Unified dev scripts
└── README.md
```

---

## 🌐 Playing Remotely Over the Internet

To play with friends in other houses/locations:
1. Run a tunnel like [Cloudflare Tunnel](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/) or [ngrok](https://ngrok.com/):
   ```bash
   ngrok http 5173
   ```
2. Or deploy the `server/` to Render/Fly.io/Railway and `client/` to Vercel.
