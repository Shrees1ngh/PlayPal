import express from 'express';
import { createServer } from 'http';
import { Server } from 'socket.io';
import { io as Client } from 'socket.io-client';

const app = express();
const httpServer = createServer(app);
const ioServer = new Server(httpServer);

const rooms = new Map();
const socketToRoom = new Map();
const socketToMeta = new Map();
const ALLOWED_GAMES = new Set(['lobby', 'playground', 'reaction', 'tank', 'draw', 'quiz', 'pong']);

ioServer.on('connection', (socket) => {
  socket.on('room:create', (payload, cb) => {
    const code = 'TEST';
    const room = { code, hostSocketId: socket.id, activeGame: 'lobby', players: new Map() };
    rooms.set(code, room);
    socketToRoom.set(socket.id, code);
    socket.join(code);
    cb({ success: true, roomCode: code, activeGame: 'lobby' });
  });

  socket.on('room:join', ({ roomCode }, cb) => {
    const room = rooms.get(roomCode);
    if (!room) return cb({ success: false });
    const p = { id: socket.id, playerIndex: room.players.size + 1 };
    room.players.set(socket.id, p);
    socketToRoom.set(socket.id, roomCode);
    socket.join(roomCode);
    cb({ success: true, player: p, activeGame: room.activeGame });
  });

  socket.on('room:set_game', ({ gameId }) => {
    const roomCode = socketToRoom.get(socket.id);
    const room = rooms.get(roomCode);
    console.log('[SERVER LOG] room:set_game received:', { socketId: socket.id, roomCode, roomFound: !!room, host: room?.hostSocketId, gameId });
    if (!room || room.hostSocketId !== socket.id) return;
    if (!ALLOWED_GAMES.has(gameId)) return;
    room.activeGame = gameId;
    console.log('[SERVER LOG] Emitting game:changed to room:', roomCode, 'with gameId:', gameId);
    ioServer.to(roomCode).emit('game:changed', { gameId });
  });
});

await new Promise(r => httpServer.listen(4005, r));
console.log('Test server listening on 4005');

const hostClient = Client('http://localhost:4005');
const ctrlClient = Client('http://localhost:4005');

const createRes = await new Promise(r => hostClient.emit('room:create', {}, r));
console.log('Host created room:', createRes);

let gameChangedPayload = null;
ctrlClient.on('game:changed', (data) => {
  console.log('[CLIENT LOG] Controller received game:changed:', data);
  gameChangedPayload = data;
});

const joinRes = await new Promise(r => ctrlClient.emit('room:join', { roomCode: 'TEST' }, r));
console.log('Controller joined room:', joinRes);

hostClient.emit('room:set_game', { gameId: 'pong' });

await new Promise(r => setTimeout(r, 600));

console.log('Test result gameChangedPayload:', gameChangedPayload);

hostClient.disconnect();
ctrlClient.disconnect();
httpServer.close();
process.exit(0);
