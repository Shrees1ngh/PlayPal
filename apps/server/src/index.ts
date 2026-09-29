import express from 'express';
import http from 'http';
import { Server, Socket } from 'socket.io';
import cors from 'cors';
import crypto from 'crypto';
import type {
  ServerToClientEvents,
  ClientToServerEvents,
  PlayerInfo,
  PlayerJoinPayload,
  PlayerReconnectPayload,
  InputUpdatePayload,
  GameStartPayload
} from '@playpal/shared';

interface InternalPlayer {
  id: string;
  name: string;
  socketId: string;
  reconnectToken: string;
  connected: boolean;
  joinedAt: number;
}

interface InternalRoom {
  code: string;
  hostSocketId: string;
  players: Map<string, InternalPlayer>; // playerId -> InternalPlayer
  createdAt: number;
}

interface SocketSession {
  code: string;
  isHost: boolean;
  playerId?: string;
}

const app = express();
app.use(cors());
app.use(express.json());

const server = http.createServer(app);

const io = new Server<ClientToServerEvents, ServerToClientEvents>(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST']
  }
});

// In-memory room state using Maps
const rooms = new Map<string, InternalRoom>();
const socketSessions = new Map<string, SocketSession>();

// Generate a readable 4-character room code (avoiding easily confused chars like 0, O, 1, I)
function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  // Ensure uniqueness
  if (rooms.has(code)) {
    return generateRoomCode();
  }
  return code;
}

// Convert internal room players to public PlayerInfo array
function getPublicPlayerList(room: InternalRoom): PlayerInfo[] {
  return Array.from(room.players.values()).map(p => ({
    id: p.id,
    name: p.name,
    connected: p.connected,
    joinedAt: p.joinedAt
  }));
}

// Health check endpoint (helpful for Render deployment and uptime checks)
app.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    timestamp: Date.now(),
    activeRooms: rooms.size
  });
});

app.get('/', (_req, res) => {
  res.send('PlayPal Relay Server is running.');
});

io.on('connection', (socket: Socket<ClientToServerEvents, ServerToClientEvents>) => {
  console.log(`[Socket Connected] id: ${socket.id}`);

  // 1. Host creates a new room
  socket.on('host:createRoom', () => {
    // If host was previously attached to a room, clean it up
    const existingSession = socketSessions.get(socket.id);
    if (existingSession && existingSession.isHost) {
      rooms.delete(existingSession.code);
    }

    const code = generateRoomCode();
    const newRoom: InternalRoom = {
      code,
      hostSocketId: socket.id,
      players: new Map(),
      createdAt: Date.now()
    };

    rooms.set(code, newRoom);
    socketSessions.set(socket.id, {
      code,
      isHost: true
    });

    socket.join(code);
    console.log(`[Room Created] code: ${code}, hostSocketId: ${socket.id}`);

    socket.emit('room:created', { code });
    socket.emit('player:list', { players: [] });
  });

  // 2. Player joins room with code and name
  socket.on('player:join', (payload: PlayerJoinPayload) => {
    const rawCode = payload?.code ? payload.code.trim().toUpperCase() : '';
    const rawName = payload?.name ? payload.name.trim() : 'Player';

    if (!rawCode) {
      socket.emit('error:joinFailed', { message: 'Room code is required' });
      return;
    }

    const room = rooms.get(rawCode);
    if (!room) {
      socket.emit('error:joinFailed', { message: `Room "${rawCode}" not found` });
      return;
    }

    const playerId = crypto.randomUUID();
    const reconnectToken = crypto.randomUUID();

    const player: InternalPlayer = {
      id: playerId,
      name: rawName || `Player ${room.players.size + 1}`,
      socketId: socket.id,
      reconnectToken,
      connected: true,
      joinedAt: Date.now()
    };

    room.players.set(playerId, player);
    socketSessions.set(socket.id, {
      code: rawCode,
      isHost: false,
      playerId
    });

    socket.join(rawCode);
    console.log(`[Player Joined] room: ${rawCode}, name: ${player.name}, id: ${playerId}`);

    // Confirm join to player with reconnect token
    socket.emit('player:joinSuccess', {
      playerId,
      reconnectToken,
      name: player.name,
      code: rawCode
    });

    // Notify host
    io.to(room.hostSocketId).emit('player:joined', {
      id: playerId,
      name: player.name
    });

    // Broadcast updated player list to host
    io.to(room.hostSocketId).emit('player:list', {
      players: getPublicPlayerList(room)
    });
  });

  // 3. Player reconnects using room code + reconnectToken
  socket.on('player:reconnect', (payload: PlayerReconnectPayload) => {
    const rawCode = payload?.code ? payload.code.trim().toUpperCase() : '';
    const token = payload?.reconnectToken;

    if (!rawCode || !token) {
      socket.emit('error:joinFailed', { message: 'Missing room code or reconnect token' });
      return;
    }

    const room = rooms.get(rawCode);
    if (!room) {
      socket.emit('error:joinFailed', { message: `Room "${rawCode}" no longer exists` });
      return;
    }

    // Find player with matching reconnectToken
    let matchedPlayer: InternalPlayer | undefined;
    for (const p of room.players.values()) {
      if (p.reconnectToken === token) {
        matchedPlayer = p;
        break;
      }
    }

    if (!matchedPlayer) {
      socket.emit('error:joinFailed', { message: 'Invalid reconnect session' });
      return;
    }

    // Reattach player
    matchedPlayer.socketId = socket.id;
    matchedPlayer.connected = true;

    socketSessions.set(socket.id, {
      code: rawCode,
      isHost: false,
      playerId: matchedPlayer.id
    });

    socket.join(rawCode);
    console.log(`[Player Reconnected] room: ${rawCode}, name: ${matchedPlayer.name}, id: ${matchedPlayer.id}`);

    socket.emit('player:reconnected', {
      playerId: matchedPlayer.id,
      reconnectToken: matchedPlayer.reconnectToken,
      name: matchedPlayer.name,
      code: rawCode
    });

    // Notify host with updated player list
    io.to(room.hostSocketId).emit('player:list', {
      players: getPublicPlayerList(room)
    });
  });

  // 4. Input update: Player -> Server -> Host
  socket.on('input:update', (payload: InputUpdatePayload) => {
    const session = socketSessions.get(socket.id);
    if (!session || session.isHost) return;

    const room = rooms.get(session.code);
    if (!room) return;

    // Relay directly to host
    io.to(room.hostSocketId).emit('input:update', payload);
  });

  // 5. Game start: Host -> Server -> Players
  socket.on('game:start', (payload?: GameStartPayload) => {
    const session = socketSessions.get(socket.id);
    if (!session || !session.isHost) return;

    console.log(`[Game Start] room: ${session.code}`);
    io.to(session.code).emit('game:start', payload);
  });

  // 6. Handle Disconnect
  socket.on('disconnect', () => {
    console.log(`[Socket Disconnected] id: ${socket.id}`);
    const session = socketSessions.get(socket.id);
    if (!session) return;

    const room = rooms.get(session.code);
    if (session.isHost) {
      console.log(`[Host Left] room: ${session.code} closed`);
      if (room) {
        // Inform players in room
        io.to(session.code).emit('room:closed', { reason: 'Host has closed or disconnected from the room.' });
        rooms.delete(session.code);
      }
    } else if (session.playerId && room) {
      const player = room.players.get(session.playerId);
      if (player) {
        player.connected = false;
        console.log(`[Player Disconnected] room: ${session.code}, playerId: ${session.playerId}`);

        // Notify host that player disconnected
        io.to(room.hostSocketId).emit('player:disconnect', {
          playerId: session.playerId
        });

        // Update player list on host
        io.to(room.hostSocketId).emit('player:list', {
          players: getPublicPlayerList(room)
        });
      }
    }

    socketSessions.delete(socket.id);
  });
});

const PORT = Number(process.env.PORT) || 3001;
server.listen(PORT, '0.0.0.0', () => {
  console.log(`PlayPal Relay Server running on port ${PORT}`);
});
