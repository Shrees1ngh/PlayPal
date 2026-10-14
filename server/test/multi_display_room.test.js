import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

describe('Multi-Display Room Architecture & Session Synchronization', () => {
  const rooms = new Map();
  const socketToRoom = new Map();
  const socketToMeta = new Map();

  function createRoom(socketId, hostToken, requestedCode) {
    if (requestedCode && hostToken && rooms.has(requestedCode)) {
      const existing = rooms.get(requestedCode);
      if (existing.hostToken === hostToken) {
        if (existing.destroyTimeout) {
          clearTimeout(existing.destroyTimeout);
          existing.destroyTimeout = null;
        }
        existing.ownerSocketId = socketId;
        existing.hostSocketId = socketId;
        if (!existing.displaySockets) existing.displaySockets = new Set();
        existing.displaySockets.add(socketId);

        socketToRoom.set(socketId, requestedCode);
        socketToMeta.set(socketId, { role: 'display', isOwner: true });
        return { success: true, roomCode: requestedCode, isOwner: true, room: existing, reclaimed: true };
      }
    }

    const code = requestedCode || crypto.randomBytes(2).toString('hex').toUpperCase();
    const newHostToken = hostToken || crypto.randomUUID();
    const newRoom = {
      code,
      hostToken: newHostToken,
      ownerSocketId: socketId,
      hostSocketId: socketId,
      displaySockets: new Set([socketId]),
      activeGame: 'lobby',
      destroyTimeout: null,
      players: new Map(),
    };

    rooms.set(code, newRoom);
    socketToRoom.set(socketId, code);
    socketToMeta.set(socketId, { role: 'display', isOwner: true });

    return { success: true, roomCode: code, hostToken: newHostToken, isOwner: true, room: newRoom, reclaimed: false };
  }

  function joinSecondaryDisplay(socketId, roomCode) {
    const cleanCode = typeof roomCode === 'string' ? roomCode.toUpperCase().trim() : '';
    const room = rooms.get(cleanCode);
    if (!room) {
      return { success: false, error: 'Room not found' };
    }

    if (!room.displaySockets) room.displaySockets = new Set();
    room.displaySockets.add(socketId);

    socketToRoom.set(socketId, cleanCode);
    socketToMeta.set(socketId, { role: 'display', isOwner: false });

    return {
      success: true,
      roomCode: cleanCode,
      isOwner: false,
      activeGame: room.activeGame,
      players: Array.from(room.players.values()),
    };
  }

  function setGame(socketId, gameId) {
    const roomCode = socketToRoom.get(socketId);
    const room = rooms.get(roomCode);
    const meta = socketToMeta.get(socketId);
    const isOwner = meta?.isOwner || room?.ownerSocketId === socketId;

    if (!room || !isOwner) {
      return { success: false, error: 'Not room owner or room not found' };
    }

    const ALLOWED = new Set(['lobby', 'playground', 'reaction', 'tank', 'draw', 'quiz', 'pong']);
    if (!ALLOWED.has(gameId)) {
      return { success: false, error: 'Invalid gameId' };
    }

    room.activeGame = gameId;
    return { success: true, activeGame: gameId, broadcastTargets: Array.from(room.displaySockets) };
  }

  function kickPlayer(socketId, targetPlayerId) {
    const roomCode = socketToRoom.get(socketId);
    const room = rooms.get(roomCode);
    const meta = socketToMeta.get(socketId);
    const isOwner = meta?.isOwner || room?.ownerSocketId === socketId;

    if (!room || !isOwner) {
      return { success: false, error: 'Unauthorized' };
    }

    const player = room.players.get(targetPlayerId);
    if (!player) return { success: false, error: 'Player not found' };

    room.players.delete(targetPlayerId);
    return {
      success: true,
      remainingPlayers: Array.from(room.players.values()),
      broadcastDisplays: Array.from(room.displaySockets),
    };
  }

  function handleDisconnect(socketId) {
    const meta = socketToMeta.get(socketId);
    const roomCode = socketToRoom.get(socketId);
    const room = rooms.get(roomCode);
    if (!room) return { roomDeleted: false };

    if (meta?.role === 'display') {
      room.displaySockets.delete(socketId);
      const wasOwner = meta.isOwner || room.ownerSocketId === socketId;

      if (wasOwner) {
        // Owner disconnected -> start grace period
        room.destroyTimeout = 'PENDING_OWNER_TIMEOUT';
        return { roomDeleted: false, ownerDisconnected: true, remainingDisplays: room.displaySockets.size };
      } else {
        // Secondary display disconnected
        return { roomDeleted: false, ownerDisconnected: false, remainingDisplays: room.displaySockets.size };
      }
    }
    return { roomDeleted: false };
  }

  test('Owner creates room: assigned ownerSocketId and added to displaySockets', () => {
    const res = createRoom('laptop-A-socket', null, 'TEST1');
    assert.equal(res.success, true);
    assert.equal(res.isOwner, true);
    assert.equal(res.room.ownerSocketId, 'laptop-A-socket');
    assert.ok(res.room.displaySockets.has('laptop-A-socket'));
    assert.equal(res.room.displaySockets.size, 1);
  });

  test('Secondary display joins existing room: added to displaySockets with isOwner: false', () => {
    const res = joinSecondaryDisplay('laptop-B-socket', 'TEST1');
    assert.equal(res.success, true);
    assert.equal(res.isOwner, false);

    const room = rooms.get('TEST1');
    assert.equal(room.displaySockets.size, 2);
    assert.ok(room.displaySockets.has('laptop-A-socket'));
    assert.ok(room.displaySockets.has('laptop-B-socket'));
  });

  test('Secondary display fails to join non-existent room', () => {
    const res = joinSecondaryDisplay('laptop-C-socket', 'NON_EXISTENT');
    assert.equal(res.success, false);
    assert.equal(res.error, 'Room not found');
  });

  test('Non-owner secondary display cannot change game mode', () => {
    const res = setGame('laptop-B-socket', 'pong');
    assert.equal(res.success, false);
    assert.match(res.error, /Not room owner/);

    const room = rooms.get('TEST1');
    assert.equal(room.activeGame, 'lobby'); // Unchanged
  });

  test('Room owner can change game mode and change targets all displays', () => {
    const res = setGame('laptop-A-socket', 'pong');
    assert.equal(res.success, true);
    assert.equal(res.activeGame, 'pong');
    assert.deepEqual(res.broadcastTargets.sort(), ['laptop-A-socket', 'laptop-B-socket'].sort());
  });

  test('Non-owner secondary display cannot kick player', () => {
    const room = rooms.get('TEST1');
    room.players.set('p1-token', { id: 'p1-token', name: 'Alice', playerIndex: 1 });

    const res = kickPlayer('laptop-B-socket', 'p1-token');
    assert.equal(res.success, false);
    assert.equal(room.players.has('p1-token'), true);
  });

  test('Room owner can kick player and broadcast update to all displays', () => {
    const res = kickPlayer('laptop-A-socket', 'p1-token');
    assert.equal(res.success, true);
    assert.equal(res.remainingPlayers.length, 0);
    assert.deepEqual(res.broadcastDisplays.sort(), ['laptop-A-socket', 'laptop-B-socket'].sort());
  });

  test('Secondary display disconnect does not kill room or owner status', () => {
    const res = handleDisconnect('laptop-B-socket');
    assert.equal(res.ownerDisconnected, false);
    assert.equal(res.remainingDisplays, 1);

    const room = rooms.get('TEST1');
    assert.ok(room.displaySockets.has('laptop-A-socket'));
    assert.ok(!room.displaySockets.has('laptop-B-socket'));
    assert.equal(room.destroyTimeout, null);
  });

  test('Owner disconnect triggers grace period, and owner reconnect restores ownership and re-links displays', () => {
    const discRes = handleDisconnect('laptop-A-socket');
    assert.equal(discRes.ownerDisconnected, true);

    const room = rooms.get('TEST1');
    assert.ok(room.destroyTimeout !== null);

    // Laptop A re-opens or reconnects with hostToken
    const reclaimRes = createRoom('laptop-A-reconnected', room.hostToken, 'TEST1');
    assert.equal(reclaimRes.success, true);
    assert.equal(reclaimRes.reclaimed, true);
    assert.equal(reclaimRes.isOwner, true);
    assert.equal(room.ownerSocketId, 'laptop-A-reconnected');
    assert.equal(room.destroyTimeout, null); // Timeout cancelled
    assert.ok(room.displaySockets.has('laptop-A-reconnected'));
  });
});
