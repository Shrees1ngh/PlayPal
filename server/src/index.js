import express from 'express';
import { createServer } from 'http';
import { Server } from 'socket.io';
import cors from 'cors';
import os from 'os';
import crypto from 'crypto';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';
import { PongEngine } from './pong_engine.js';

const PORT = process.env.PORT || 3001;
const MAX_PLAYERS_PER_ROOM = 6;
const ALLOWED_GAMES = new Set(['lobby', 'playground', 'reaction', 'tank', 'draw', 'quiz', 'pong', 'nitro']);

const app = express();
app.use(cors());
app.use(express.json());


const httpServer = createServer(app);
const io = new Server(httpServer, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST']
  }
});

// Helper to retrieve primary LAN IPv4 address safely
function getLanIp() {
  const interfaces = os.networkInterfaces();
  const candidates = [];
  
  for (const name of Object.keys(interfaces)) {
    // Exclude virtual/docker/WSL adapters if possible
    if (/virtual|vethernet|docker|wsl/i.test(name)) continue;

    for (const iface of interfaces[name] || []) {
      if (iface.family === 'IPv4' && !iface.internal) {
        const isWiFiOrEthernet = /wi-?fi|ethernet|en\d|wlan/i.test(name);
        candidates.push({ ip: iface.address, priority: isWiFiOrEthernet ? 1 : 2 });
      }
    }
  }
  
  candidates.sort((a, b) => a.priority - b.priority);
  return candidates.length > 0 ? candidates[0].ip : 'localhost';
}

// In-memory room storage
const rooms = new Map(); // roomCode -> RoomObject
const socketToRoom = new Map(); // socketId -> roomCode
const socketToMeta = new Map(); // socketId -> { role, sessionId, playerIndex }

// Rate limiting map: socketId -> { lastReset, count }
const rateLimits = new Map();
function isRateLimited(socketId, maxPerSec = 75) {
  const now = Date.now();
  let record = rateLimits.get(socketId);
  if (!record || now - record.lastReset > 1000) {
    record = { lastReset: now, count: 1 };
    rateLimits.set(socketId, record);
    return false;
  }
  record.count += 1;
  return record.count > maxPerSec;
}

// Vibrant player palette
const PLAYER_CONFIGS = [
  { color: '#FF0055', bg: 'rgba(255, 0, 85, 0.15)', name: 'Red Rocket', avatar: '🚀' },
  { color: '#00F0FF', bg: 'rgba(0, 240, 255, 0.15)', name: 'Cyber Blue', avatar: '⚡' },
  { color: '#00FF66', bg: 'rgba(0, 255, 102, 0.15)', name: 'Neon Lime', avatar: '🦖' },
  { color: '#FFE600', bg: 'rgba(255, 230, 0, 0.15)', name: 'Solar Flash', avatar: '👑' },
  { color: '#B5179E', bg: 'rgba(181, 23, 158, 0.15)', name: 'Hyper Violet', avatar: '🔮' },
  { color: '#FF7700', bg: 'rgba(255, 119, 0, 0.15)', name: 'Blaze Tiger', avatar: '🐯' },
];

function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(4);
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += chars[bytes[i] % chars.length];
  }
  if (rooms.has(code)) return generateRoomCode();
  return code;
}

function getRoomLeaderId(room) {
  if (!room || !room.players) return null;
  let leader = null;
  for (const p of room.players.values()) {
    if (p.connected) {
      if (!leader || p.playerIndex < leader.playerIndex) {
        leader = p;
      }
    }
  }
  return leader ? leader.id : null;
}

// Helper to return public player DTO without leaking socketId or private tokens
function toPublicPlayer(p, room = null) {
  const leaderId = room ? getRoomLeaderId(room) : null;
  return {
    id: p.id,
    playerIndex: p.playerIndex,
    name: p.name,
    color: p.color,
    bg: p.bg,
    avatar: p.avatar,
    connected: p.connected,
    isLeader: leaderId ? p.id === leaderId : p.playerIndex === 1
  };
}

// Helper to broadcast an event to all connected displays of a room
function broadcastToDisplays(room, event, data, skipSocketId = null) {
  if (!room || !room.displaySockets) return;
  for (const displayId of room.displaySockets) {
    if (skipSocketId && displayId === skipSocketId) continue;
    io.to(displayId).emit(event, data);
  }
}

// Helper to broadcast player roster updates to all displays and controllers in a room
function broadcastPlayersUpdated(room, eventType, targetPlayer = null) {
  if (!room) return;
  const publicPlayerList = Array.from(room.players.values()).map((p) => toPublicPlayer(p, room));
  io.to(room.code).emit('room:players_updated', {
    players: publicPlayerList,
    event: eventType,
    targetPlayer: targetPlayer ? toPublicPlayer(targetPlayer, room) : null
  });
}

// Authoritative Consolidated API Endpoints
app.get('/api/config', (req, res) => {
  const address = httpServer.address();
  const currentPort = (address && typeof address === 'object' && address.port) ? address.port : PORT;
  res.json({
    lanIp: getLanIp(),
    port: currentPort,
    serverPort: currentPort,
    clientPort: 5173,
    env: process.env.NODE_ENV || 'development'
  });
});

app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    uptime: process.uptime(),
    activeRooms: rooms.size,
    timestamp: Date.now()
  });
});

// Rate limiting map for room join attempts (brute-force mitigation)
const joinAttempts = new Map();
function isJoinRateLimited(key) {
  const now = Date.now();
  const record = joinAttempts.get(key) || { count: 0, resetAt: now + 60000 };
  if (now > record.resetAt) {
    record.count = 0;
    record.resetAt = now + 60000;
  }
  record.count += 1;
  joinAttempts.set(key, record);
  return record.count > 20; // 20 attempts/min threshold
}

io.on('connection', (socket) => {
  // --- HOST / DISPLAY HANDLERS ---
  
  // Create or Reclaim existing host room (Owner role)
  socket.on('room:create', ({ hostToken, roomCode: requestedCode } = {}, callback) => {
    // Check if host is re-claiming an existing room during refresh or reconnect
    if (requestedCode && hostToken && rooms.has(requestedCode)) {
      const existingRoom = rooms.get(requestedCode);
      if (existingRoom.hostToken === hostToken) {
        // Clear any scheduled room destruction timer
        if (existingRoom.destroyTimeout) {
          clearTimeout(existingRoom.destroyTimeout);
          existingRoom.destroyTimeout = null;
        }

        existingRoom.ownerSocketId = socket.id;
        existingRoom.hostSocketId = socket.id; // backward-compatibility
        if (!existingRoom.displaySockets) {
          existingRoom.displaySockets = new Set();
        }
        existingRoom.displaySockets.add(socket.id);

        socketToRoom.set(socket.id, requestedCode);
        socketToMeta.set(socket.id, { role: 'display', isOwner: true });
        socket.join(requestedCode);

        console.log(`[HOST RECLAIMED] Room ${requestedCode} re-linked to owner socket ${socket.id}`);

        if (typeof callback === 'function') {
          callback({
            success: true,
            roomCode: requestedCode,
            hostToken: existingRoom.hostToken,
            isOwner: true,
            lanIp: getLanIp(),
            activeGame: existingRoom.activeGame,
            players: Array.from(existingRoom.players.values()).map(toPublicPlayer)
          });
        }
        return;
      }
    }

    // Otherwise create brand new room
    const roomCode = generateRoomCode();
    const newHostToken = crypto.randomUUID();
    const lanIp = getLanIp();

    const newRoom = {
      code: roomCode,
      hostToken: newHostToken,
      ownerSocketId: socket.id,
      hostSocketId: socket.id, // backward-compatibility
      displaySockets: new Set([socket.id]),
      createdAt: Date.now(),
      activeGame: 'lobby',
      destroyTimeout: null,
      players: new Map(), // sessionId -> PlayerObj
      pong: null
    };

    rooms.set(roomCode, newRoom);
    socketToRoom.set(socket.id, roomCode);
    socketToMeta.set(socket.id, { role: 'display', isOwner: true });
    socket.join(roomCode);

    console.log(`[ROOM CREATED] Code: ${roomCode} | Owner Display: ${socket.id} | LAN IP: ${lanIp}`);

    if (typeof callback === 'function') {
      callback({
        success: true,
        roomCode,
        hostToken: newHostToken,
        isOwner: true,
        lanIp,
        activeGame: newRoom.activeGame,
        players: []
      });
    }
  });

  // Secondary display joining an existing room by roomCode
  socket.on('room:join_display', ({ roomCode } = {}, callback) => {
    const clientKey = socket.handshake?.address || socket.id;
    if (isJoinRateLimited(clientKey)) {
      if (typeof callback === 'function') {
        callback({ success: false, error: 'Too many join attempts. Please wait 1 minute.' });
      }
      return;
    }

    const cleanCode = typeof roomCode === 'string' ? roomCode.toUpperCase().trim() : '';
    const room = rooms.get(cleanCode);

    if (!room) {
      if (typeof callback === 'function') {
        callback({ success: false, error: 'Room not found. Check the code on the host screen.' });
      }
      return;
    }

    // Clear rate limit on successful room find
    joinAttempts.delete(clientKey);

    if (!room.displaySockets) {
      room.displaySockets = new Set();
    }
    room.displaySockets.add(socket.id);

    socketToRoom.set(socket.id, cleanCode);
    socketToMeta.set(socket.id, { role: 'display', isOwner: false });
    socket.join(cleanCode);

    console.log(`[SECONDARY DISPLAY JOINED] Socket ${socket.id} joined Room ${cleanCode} (Total displays: ${room.displaySockets.size})`);

    // If pong is currently active, immediately send latest snapshot to the newly joined display
    if (room.activeGame === 'pong' && room.pong) {
      socket.emit('pong:sync', {
        seq: room.pong.seq,
        state: room.pong.state,
        countdown: room.pong.countdown,
        scores: { ...room.pong.scores },
        winner: room.pong.winner,
        ball: {
          x: Math.round(room.pong.ball.x * 10) / 10,
          y: Math.round(room.pong.ball.y * 10) / 10,
          vx: Math.round(room.pong.ball.vx * 10) / 10,
          vy: Math.round(room.pong.ball.vy * 10) / 10,
        },
        p1: { y: Math.round(room.pong.p1.y * 10) / 10 },
        p2: { y: Math.round(room.pong.p2.y * 10) / 10 },
        event: null,
      });
    }

    if (typeof callback === 'function') {
      callback({
        success: true,
        roomCode: cleanCode,
        isOwner: false,
        lanIp: getLanIp(),
        activeGame: room.activeGame,
        players: Array.from(room.players.values()).map(toPublicPlayer)
      });
    }
  });

  socket.on('room:set_game', ({ gameId }, callback) => {
    const roomCode = socketToRoom.get(socket.id);
    const room = rooms.get(roomCode);
    const meta = socketToMeta.get(socket.id);

    // Only authorized room owner OR room leader (Player 1 / lowest active player) can change game mode
    const isOwner = meta?.isOwner || room?.ownerSocketId === socket.id || room?.hostSocketId === socket.id;
    const isLeader = meta?.role === 'player' && (getRoomLeaderId(room) === meta?.sessionId || meta?.playerIndex === 1);
    if (!room || (!isOwner && !isLeader)) {
      if (typeof callback === 'function') callback({ success: false, error: 'Not room owner or room not found' });
      return;
    }

    // Validate gameId against whitelist
    if (!ALLOWED_GAMES.has(gameId)) {
      console.warn(`[REJECTED] Invalid gameId: ${gameId}`);
      if (typeof callback === 'function') callback({ success: false, error: 'Invalid gameId' });
      return;
    }

    // If leaving pong, destroy active pong simulation
    if (room.activeGame === 'pong' && gameId !== 'pong' && room.pong) {
      room.pong.destroy();
      room.pong = null;
    }

    room.activeGame = gameId;
    console.log(`[GAME SWITCH] Room ${roomCode} set to ${gameId}`);

    // If launching pong, instantiate authoritative PongEngine
    if (gameId === 'pong') {
      if (room.pong) room.pong.destroy();
      room.pong = new PongEngine(
        roomCode,
        (event, data) => broadcastToDisplays(room, event, data),
        room.players,
        (event, data) => io.to(roomCode).emit(event, data)
      );
    }
    
    // Flush any latched inputs across all displays for players in this room
    if (room.players) {
      for (const p of room.players.values()) {
        broadcastToDisplays(room, 'controller:input', {
          type: 'JOYSTICK',
          x: 0,
          y: 0,
          playerId: p.id,
          playerIndex: p.playerIndex,
          serverTimestamp: Date.now()
        });
        ['A', 'B', 'ACCEL', 'BRAKE', 'NITRO', 'DRIFT'].forEach((btn) => {
          broadcastToDisplays(room, 'controller:input', {
            type: 'BTN_UP',
            btn,
            playerId: p.id,
            playerIndex: p.playerIndex,
            serverTimestamp: Date.now()
          });
        });
      }
    }

    // Broadcast to all controllers and displays in room
    io.to(roomCode).emit('game:changed', { gameId });
    if (typeof callback === 'function') callback({ success: true, activeGame: gameId });
  });

  // AirConsole-style Phone-Driven TV Navigation
  socket.on('room:navigate_menu', ({ action, gameId } = {}, callback) => {
    const roomCode = socketToRoom.get(socket.id);
    const room = rooms.get(roomCode);
    const meta = socketToMeta.get(socket.id);
    if (!room) {
      if (typeof callback === 'function') callback({ success: false, error: 'Room not found' });
      return;
    }

    const isOwner = meta?.isOwner || room?.ownerSocketId === socket.id;
    const isLeader = meta?.role === 'player' && (getRoomLeaderId(room) === meta?.sessionId || meta?.playerIndex === 1);

    if (action === 'HIGHLIGHT' || action === 'SELECT') {
      if (gameId && ALLOWED_GAMES.has(gameId)) {
        room.highlightedGame = gameId;
        const sender = meta?.role === 'player' ? room.players.get(meta.sessionId) : null;
        io.to(roomCode).emit('room:menu_navigated', {
          action: 'HIGHLIGHT',
          gameId,
          byPlayer: sender ? toPublicPlayer(sender, room) : null
        });
        if (typeof callback === 'function') callback({ success: true, gameId });
      }
      return;
    }

    if (action === 'LAUNCH') {
      if (!isOwner && !isLeader) {
        if (typeof callback === 'function') callback({ success: false, error: 'Only VIP room leader or host can launch games' });
        return;
      }
      if (!gameId || !ALLOWED_GAMES.has(gameId)) {
        if (typeof callback === 'function') callback({ success: false, error: 'Invalid gameId' });
        return;
      }

      if (room.activeGame === 'pong' && gameId !== 'pong' && room.pong) {
        room.pong.destroy();
        room.pong = null;
      }

      room.activeGame = gameId;
      console.log(`[GAME SWITCH VIA PHONE] Room ${roomCode} launched ${gameId} by ${meta?.sessionId || socket.id}`);

      if (gameId === 'pong') {
        if (room.pong) room.pong.destroy();
        room.pong = new PongEngine(
          roomCode,
          (event, data) => broadcastToDisplays(room, event, data),
          room.players,
          (event, data) => io.to(roomCode).emit(event, data)
        );
      }

      if (room.players) {
        for (const p of room.players.values()) {
          broadcastToDisplays(room, 'controller:input', {
            type: 'JOYSTICK',
            x: 0,
            y: 0,
            playerId: p.id,
            playerIndex: p.playerIndex,
            serverTimestamp: Date.now()
          });
          ['A', 'B', 'ACCEL', 'BRAKE', 'NITRO', 'DRIFT'].forEach((btn) => {
            broadcastToDisplays(room, 'controller:input', {
              type: 'BTN_UP',
              btn,
              playerId: p.id,
              playerIndex: p.playerIndex,
              serverTimestamp: Date.now()
            });
          });
        }
      }

      io.to(roomCode).emit('game:changed', { gameId });
      if (typeof callback === 'function') callback({ success: true, activeGame: gameId });
      return;
    }

    if (action === 'RETURN_TO_LOBBY') {
      if (!isOwner && !isLeader) {
        if (typeof callback === 'function') callback({ success: false, error: 'Only VIP room leader or host can return to lobby' });
        return;
      }
      if (room.activeGame === 'pong' && room.pong) {
        room.pong.destroy();
        room.pong = null;
      }
      room.activeGame = 'lobby';
      io.to(roomCode).emit('game:changed', { gameId: 'lobby' });
      if (typeof callback === 'function') callback({ success: true, activeGame: 'lobby' });
      return;
    }
  });

  // Interactive Couch Reaction Emojis
  socket.on('party:reaction', ({ emoji } = {}) => {
    const roomCode = socketToRoom.get(socket.id);
    const room = rooms.get(roomCode);
    const meta = socketToMeta.get(socket.id);
    if (!room || !emoji || typeof emoji !== 'string') return;

    // Rate-limit reactions: max 6 per 2 seconds per socket
    if (isRateLimited(socket.id + ':react', 6)) return;

    const sender = meta?.role === 'player' ? room.players.get(meta.sessionId) : null;
    const cleanEmoji = emoji.slice(0, 4);

    io.to(roomCode).emit('party:reaction', {
      id: crypto.randomUUID(),
      emoji: cleanEmoji,
      player: sender ? toPublicPlayer(sender, room) : { name: 'Player', color: '#00F0FF' },
      x: 10 + Math.random() * 80, // percentage 10% - 90% across screen width
      timestamp: Date.now()
    });
  });

  // Interactive Honk / Buzzer from waiting friends (AirConsole Honk)
  socket.on('party:honk', () => {
    const roomCode = socketToRoom.get(socket.id);
    const room = rooms.get(roomCode);
    const meta = socketToMeta.get(socket.id);
    if (!room) return;

    // Rate-limit honks: max 4 per 2 seconds
    if (isRateLimited(socket.id + ':honk', 4)) return;

    const sender = meta?.role === 'player' ? room.players.get(meta.sessionId) : null;
    io.to(roomCode).emit('party:honk', {
      id: crypto.randomUUID(),
      player: sender ? toPublicPlayer(sender, room) : { name: 'Friend', color: '#00F0FF' },
      timestamp: Date.now()
    });
  });

  // Profile update from mobile controller (AirConsole profile edit)
  socket.on('player:update_profile', ({ name, avatar } = {}, callback) => {
    const roomCode = socketToRoom.get(socket.id);
    const room = rooms.get(roomCode);
    const meta = socketToMeta.get(socket.id);
    if (!room || meta?.role !== 'player') {
      if (typeof callback === 'function') callback({ success: false, error: 'Not in a room' });
      return;
    }
    const player = room.players.get(meta.sessionId);
    if (!player) {
      if (typeof callback === 'function') callback({ success: false, error: 'Player not found' });
      return;
    }
    if (typeof name === 'string' && name.trim()) {
      player.name = name.trim().slice(0, 15);
    }
    if (typeof avatar === 'string' && avatar.trim()) {
      player.avatar = avatar.trim().slice(0, 4);
    }
    broadcastPlayersUpdated(room, 'profile_updated', player);
    if (typeof callback === 'function') {
      callback({ success: true, player: toPublicPlayer(player, room) });
    }
  });

  socket.on('pong:action', ({ action } = {}) => {
    const roomCode = socketToRoom.get(socket.id);
    const room = rooms.get(roomCode);
    const meta = socketToMeta.get(socket.id);
    const isOwner = meta?.isOwner || room?.ownerSocketId === socket.id;
    // Only authorized owner display in this room can trigger pong actions (e.g. rematch)
    if (!room?.pong || !isOwner) return;
    room.pong.handleAction(action);
  });

  socket.on('pong:input', (data) => {
    const roomCode = socketToRoom.get(socket.id);
    const room = rooms.get(roomCode);
    const meta = socketToMeta.get(socket.id);
    // ONLY authorized displays in this room can send keyboard fallback inputs!
    // Mobile controller players MUST send inputs through verified controller:input
    if (!room?.pong || meta?.role !== 'display' || !room.displaySockets?.has(socket.id)) return;
    const pIdx = Number(data?.playerIndex);
    if (pIdx !== 1 && pIdx !== 2) return;
    if (data?.type !== 'BTN_DOWN' && data?.type !== 'BTN_UP') return;

    room.pong.handleInput({
      type: data.type,
      btn: String(data.btn || '').slice(0, 10),
      playerIndex: pIdx,
      isDisplayFallback: true
    });
  });

  socket.on('game:event', (payload) => {
    const roomCode = socketToRoom.get(socket.id);
    const room = rooms.get(roomCode);
    const meta = socketToMeta.get(socket.id);
    if (!room || !payload || typeof payload !== 'object') return;

    // ONLY the room owner display is authorized to broadcast game:event!
    // Secondary displays are read-only observers
    const isOwner = meta?.isOwner || room.ownerSocketId === socket.id || room.hostSocketId === socket.id;
    if (!isOwner) return;

    // Task 1: NITRO_SNAPSHOT (20 Hz) frames only go to secondary displays, skipping owner and phone controllers
    if (payload.type === 'NITRO_SNAPSHOT') {
      broadcastToDisplays(room, 'game:event', payload, socket.id);
      return;
    }

    // If targeted to a specific player (e.g. TANK_HIT or TANK_POWERUP or NITRO_TELEMETRY)
    if (payload.targetPlayerId) {
      const targetPlayer = room.players.get(payload.targetPlayerId);
      if (targetPlayer && targetPlayer.socketId) {
        io.to(targetPlayer.socketId).emit('game:event', payload);
        return;
      }
      // Task 2: For NITRO_TELEMETRY, if target player not found or no socketId, drop payload without room-wide broadcast
      if (payload.type === 'NITRO_TELEMETRY') {
        return;
      }
    }

    // Otherwise broadcast to entire room (controllers + displays)
    io.to(roomCode).emit('game:event', payload);
  });

  socket.on('room:kick_player', ({ targetPlayerId }) => {
    const roomCode = socketToRoom.get(socket.id);
    const room = rooms.get(roomCode);
    const meta = socketToMeta.get(socket.id);
    const isOwner = meta?.isOwner || room?.ownerSocketId === socket.id || room?.hostSocketId === socket.id;
    if (!room || !isOwner) return;

    const player = room.players.get(targetPlayerId);
    if (!player) return;

    if (player.disconnectTimeout) {
      clearTimeout(player.disconnectTimeout);
      player.disconnectTimeout = null;
    }

    if (player.socketId) {
      io.to(player.socketId).emit('room:kicked', { message: 'You were kicked from the room by the host.' });
      const kickedSocket = io.sockets.sockets.get(player.socketId);
      if (kickedSocket) {
        kickedSocket.leave(roomCode);
      }
      socketToRoom.delete(player.socketId);
      socketToMeta.delete(player.socketId);
    }

    room.players.delete(targetPlayerId);
    console.log(`[PLAYER KICKED] ${player.name} from Room ${roomCode}`);

    broadcastPlayersUpdated(room, 'kick');
  });

  // --- CONTROLLER HANDLERS ---

  socket.on('room:join', ({ roomCode, sessionToken, name, avatar }, callback) => {
    const cleanCode = typeof roomCode === 'string' ? roomCode.toUpperCase().trim() : '';
    const room = rooms.get(cleanCode);

    if (!room) {
      if (typeof callback === 'function') {
        callback({ success: false, error: 'Room not found. Check the code on the laptop screen.' });
      }
      return;
    }

    // 1. Reconnecting existing player with valid session token
    let player = sessionToken ? room.players.get(sessionToken) : null;

    if (player) {
      // If reconnecting an inactive session, ensure active room capacity is not exceeded
      if (!player.connected) {
        const activeCount = Array.from(room.players.values()).filter(p => p.connected).length;
        if (activeCount >= MAX_PLAYERS_PER_ROOM) {
          if (typeof callback === 'function') {
            callback({ success: false, error: `Room is currently full (max ${MAX_PLAYERS_PER_ROOM} active players).` });
          }
          return;
        }
      }

      // Clear scheduled disconnect grace period timeout
      if (player.disconnectTimeout) {
        clearTimeout(player.disconnectTimeout);
        player.disconnectTimeout = null;
      }

      player.socketId = socket.id;
      player.connected = true;
      if (name && typeof name === 'string' && name.trim()) {
        player.name = name.trim().slice(0, 15);
      }
      if (avatar && typeof avatar === 'string') {
        player.avatar = avatar.slice(0, 4);
      }
      console.log(`[PLAYER RECONNECTED] ${player.name} (P${player.playerIndex}) -> Room ${cleanCode}`);
    } else {
      // 2. New player joining - enforce room capacity
      const activeCount = Array.from(room.players.values()).filter(p => p.connected).length;
      if (activeCount >= MAX_PLAYERS_PER_ROOM) {
        if (typeof callback === 'function') {
          callback({ success: false, error: `Room is full (max ${MAX_PLAYERS_PER_ROOM} players).` });
        }
        return;
      }

      // Generate secure server-owned session token
      const newSessionToken = crypto.randomUUID();

      // Allocate lowest available positive index not taken by any active or stored player
      const existingIndices = new Set(Array.from(room.players.values()).map((p) => p.playerIndex));
      let playerIndex = 1;
      while (existingIndices.has(playerIndex)) {
        playerIndex++;
      }
      const config = PLAYER_CONFIGS[(playerIndex - 1) % PLAYER_CONFIGS.length];
      const sanitizedName = typeof name === 'string' && name.trim() ? name.trim().slice(0, 15) : `Player ${playerIndex}`;
      const chosenAvatar = typeof avatar === 'string' && avatar.trim() ? avatar.slice(0, 4) : config.avatar;

      player = {
        id: newSessionToken,
        socketId: socket.id,
        playerIndex,
        name: sanitizedName,
        color: config.color,
        bg: config.bg,
        avatar: chosenAvatar,
        connected: true,
        joinedAt: Date.now()
      };

      room.players.set(newSessionToken, player);
      console.log(`[PLAYER JOINED] ${player.name} (P${playerIndex}) -> Room ${cleanCode}`);
    }

    socketToRoom.set(socket.id, cleanCode);
    socketToMeta.set(socket.id, { role: 'player', sessionId: player.id, playerIndex: player.playerIndex });
    socket.join(cleanCode);

    // Notify all room displays and controllers with sanitized public player DTOs
    broadcastPlayersUpdated(room, 'join', player);

    if (typeof callback === 'function') {
      callback({
        success: true,
        roomCode: cleanCode,
        sessionToken: player.id,
        player: toPublicPlayer(player, room),
        activeGame: room.activeGame
      });
    }
  });

  // Low latency controller input forwarder with strict rate limiting & bounds validation
  socket.on('controller:input', (inputData) => {
    const inputType = inputData?.type;
    // Apply rate limiting specifically to continuous joystick/tilt streams (60/s); discrete button events use separate bucket
    if (inputType === 'JOYSTICK' || inputType === 'TILT_STEER' || inputType === 'STEER') {
      if (isRateLimited(socket.id + ':joy', 60)) return;
    } else if (isRateLimited(socket.id + ':btn', 100)) {
      return;
    }

    const meta = socketToMeta.get(socket.id);
    if (!meta || meta.role !== 'player' || !inputData || typeof inputData !== 'object') return;

    const roomCode = socketToRoom.get(socket.id);
    const room = rooms.get(roomCode);
    if (!room) return;

    // Verify player is an active member of this room
    const player = room.players.get(meta.sessionId);
    if (!player || !player.connected) return;

    const type = inputData.type;
    let validatedPayload = {};

    if (type === 'JOYSTICK') {
      // Enforce numeric bounds [-1.0, 1.0]
      const rawX = Number(inputData.x);
      const rawY = Number(inputData.y);
      if (isNaN(rawX) || isNaN(rawY)) return;

      validatedPayload = {
        type: 'JOYSTICK',
        x: Math.max(-1, Math.min(1, rawX)),
        y: Math.max(-1, Math.min(1, rawY))
      };
    } else if (type === 'TILT_STEER' || type === 'STEER') {
      const rawX = Number(inputData.x);
      if (isNaN(rawX)) return;
      validatedPayload = {
        type,
        x: Math.max(-1, Math.min(1, rawX))
      };
    } else if (type === 'BTN_DOWN' || type === 'BTN_UP') {
      if (typeof inputData.btn !== 'string') return;
      validatedPayload = {
        type,
        btn: inputData.btn.slice(0, 10)
      };
    } else if (type === 'REACTION_TAP') {
      validatedPayload = {
        type: 'REACTION_TAP',
        clientTapTime: Number(inputData.clientTapTime) || Date.now()
      };
    } else if (type === 'DRAW_STROKE') {
      if (!inputData.stroke || typeof inputData.stroke !== 'object') return;
      validatedPayload = {
        type: 'DRAW_STROKE',
        stroke: {
          x0: Math.max(0, Math.min(1, Number(inputData.stroke.x0) || 0)),
          y0: Math.max(0, Math.min(1, Number(inputData.stroke.y0) || 0)),
          x1: Math.max(0, Math.min(1, Number(inputData.stroke.x1) || 0)),
          y1: Math.max(0, Math.min(1, Number(inputData.stroke.y1) || 0)),
          color: typeof inputData.stroke.color === 'string' ? inputData.stroke.color.slice(0, 20) : '#00F0FF',
          size: Math.max(2, Math.min(40, Number(inputData.stroke.size) || 6)),
        }
      };
    } else if (type === 'DRAW_CLEAR') {
      validatedPayload = { type: 'DRAW_CLEAR' };
    } else if (type === 'DRAW_GUESS') {
      if (typeof inputData.guess !== 'string') return;
      validatedPayload = {
        type: 'DRAW_GUESS',
        guess: inputData.guess.trim().slice(0, 40)
      };
    } else if (type === 'QUIZ_ANSWER') {
      const optIdx = Number(inputData.optionIndex);
      if (isNaN(optIdx) || optIdx < 0 || optIdx > 3) return;
      validatedPayload = {
        type: 'QUIZ_ANSWER',
        optionIndex: optIdx
      };
    } else if (type === 'PADDLE_MOVE') {
      const rawY = Number(inputData.y);
      if (isNaN(rawY)) return;
      validatedPayload = {
        type: 'PADDLE_MOVE',
        y: Math.max(0, Math.min(1, rawY))
      };
    } else {
      return; // Ignore unrecognized input types
    }

    // Attach verified server-side identity
    const verifiedEvent = {
      ...validatedPayload,
      playerId: meta.sessionId,
      playerIndex: meta.playerIndex,
      serverTimestamp: Date.now()
    };

    // Forward to Pong server engine if active in Phase 2
    if (room.pong && typeof room.pong.handleInput === 'function') {
      room.pong.handleInput(verifiedEvent);
    }

    // Broadcast to all connected displays in this room
    broadcastToDisplays(room, 'controller:input', verifiedEvent);
  });

  // Ping / latency measurement (rate limited)
  socket.on('ping:measure', (data, callback) => {
    if (isRateLimited(socket.id, 10)) return;
    if (typeof callback === 'function') {
      callback({ clientTime: data?.clientTime, serverTime: Date.now() });
    }
  });

  // --- DISCONNECTION HANDLING ---

  socket.on('disconnect', () => {
    rateLimits.delete(socket.id);
    const meta = socketToMeta.get(socket.id);
    const roomCode = socketToRoom.get(socket.id);

    if (!roomCode || !rooms.has(roomCode)) {
      socketToRoom.delete(socket.id);
      socketToMeta.delete(socket.id);
      return;
    }

    const room = rooms.get(roomCode);

    if (meta?.role === 'display' || meta?.role === 'host') {
      if (room.displaySockets) {
        room.displaySockets.delete(socket.id);
      }

      const wasOwner = meta.isOwner || room.ownerSocketId === socket.id || room.hostSocketId === socket.id;

      if (wasOwner) {
        console.log(`[HOST OWNER DISCONNECTED] Room ${roomCode} entered 90s grace period.`);
        io.to(roomCode).emit('room:host_disconnected', { message: 'Host disconnected. Waiting for reconnect...' });

        // Clean up room after 90 seconds if owner doesn't re-link
        if (room.destroyTimeout) clearTimeout(room.destroyTimeout);
        room.destroyTimeout = setTimeout(() => {
          const targetRoom = rooms.get(roomCode);
          if (targetRoom && (targetRoom.ownerSocketId === socket.id || targetRoom.hostSocketId === socket.id)) {
            // Clean up pong engine if active
            if (targetRoom.pong && typeof targetRoom.pong.destroy === 'function') {
              targetRoom.pong.destroy();
            }
            // Clear any pending player disconnect timeouts
            for (const p of targetRoom.players.values()) {
              if (p.disconnectTimeout) clearTimeout(p.disconnectTimeout);
            }
            rooms.delete(roomCode);
            console.log(`[ROOM DELETED] Cleaned up inactive room ${roomCode}`);
          }
        }, 90000);
      } else {
        console.log(`[SECONDARY DISPLAY DISCONNECTED] Socket ${socket.id} left Room ${roomCode} (Remaining displays: ${room.displaySockets?.size || 0})`);
        // If all displays have disconnected and owner is also disconnected, start room destroy timer
        if ((!room.displaySockets || room.displaySockets.size === 0) && !room.destroyTimeout) {
          room.destroyTimeout = setTimeout(() => {
            const targetRoom = rooms.get(roomCode);
            if (targetRoom && (!targetRoom.displaySockets || targetRoom.displaySockets.size === 0)) {
              if (targetRoom.pong && typeof targetRoom.pong.destroy === 'function') {
                targetRoom.pong.destroy();
              }
              for (const p of targetRoom.players.values()) {
                if (p.disconnectTimeout) clearTimeout(p.disconnectTimeout);
              }
              rooms.delete(roomCode);
              console.log(`[ROOM DELETED] Cleaned up empty room ${roomCode}`);
            }
          }, 90000);
        }
      }
    } else if (meta?.role === 'player') {
      const player = room.players.get(meta.sessionId);
      if (player && player.socketId === socket.id) {
        player.connected = false;
        console.log(`[PLAYER DISCONNECTED] ${player.name} (P${player.playerIndex}) from Room ${roomCode}`);

        // Wipe any stale held buttons or movement on all displays
        broadcastToDisplays(room, 'controller:input', {
          type: 'JOYSTICK',
          x: 0,
          y: 0,
          playerId: player.id,
          playerIndex: player.playerIndex
        });
        broadcastToDisplays(room, 'controller:input', {
          type: 'BTN_UP',
          btn: 'A',
          playerId: player.id,
          playerIndex: player.playerIndex
        });
        broadcastToDisplays(room, 'controller:input', {
          type: 'BTN_UP',
          btn: 'B',
          playerId: player.id,
          playerIndex: player.playerIndex
        });
        ['ACCEL', 'BRAKE', 'NITRO', 'DRIFT'].forEach((btn) => {
          broadcastToDisplays(room, 'controller:input', {
            type: 'BTN_UP',
            btn,
            playerId: player.id,
            playerIndex: player.playerIndex
          });
        });

        // Broadcast updated roster to all displays and controllers
        broadcastPlayersUpdated(room, 'leave', player);

        // Start 60-second player disconnect grace period
        if (player.disconnectTimeout) clearTimeout(player.disconnectTimeout);
        player.disconnectTimeout = setTimeout(() => {
          const currentRoom = rooms.get(roomCode);
          if (currentRoom && currentRoom.players.has(player.id)) {
            const p = currentRoom.players.get(player.id);
            if (!p.connected) {
              currentRoom.players.delete(player.id);
              console.log(`[PLAYER PRUNED] Pruned expired disconnected player ${p.name} (P${p.playerIndex}) from Room ${roomCode}`);
              broadcastPlayersUpdated(currentRoom, 'prune', p);
            }
          }
        }, 60000);
      }
    }

    socketToRoom.delete(socket.id);
    socketToMeta.delete(socket.id);
  });
});

// Serve built React client in production if client/dist exists
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const distPath = path.resolve(__dirname, '../../client/dist');

if (fs.existsSync(distPath)) {
  app.use(express.static(distPath));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/socket.io')) return next();
    res.sendFile(path.join(distPath, 'index.html'));
  });
}

export { app, httpServer, io, rooms };

const isTestEnv = process.env.NODE_ENV === 'test' || process.argv.some((arg) => arg.includes('test'));

if (!isTestEnv) {
  httpServer.listen(PORT, '0.0.0.0', () => {
    const lanIp = getLanIp();
    console.log(`\n======================================================`);
    console.log(`🚀 PlayPal Server running at http://localhost:${PORT}`);
    console.log(`📡 Local Network (LAN): http://${lanIp}:${PORT}`);
    console.log(`📱 Connect phones to http://${lanIp}:5173/controller`);
    console.log(`======================================================\n`);
  });
}
