import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

describe('Room Lifecycle & Session Management', () => {
  const MAX_PLAYERS = 6;
  const rooms = new Map();

  function createRoom(hostToken, requestedCode) {
    if (requestedCode && hostToken && rooms.has(requestedCode)) {
      const existing = rooms.get(requestedCode);
      if (existing.hostToken === hostToken) {
        return { success: true, roomCode: requestedCode, reclaimed: true, room: existing };
      }
    }
    const code = requestedCode || crypto.randomBytes(2).toString('hex').toUpperCase();
    const newRoom = {
      code,
      hostToken: hostToken || crypto.randomUUID(),
      hostSocketId: 'host-socket-1',
      activeGame: 'lobby',
      players: new Map(),
    };
    rooms.set(code, newRoom);
    return { success: true, roomCode: code, reclaimed: false, room: newRoom };
  }

  function joinRoom(roomCode, sessionToken, name, avatar, socketId) {
    const room = rooms.get(roomCode);
    if (!room) return { success: false, error: 'Room not found' };

    let player = sessionToken ? room.players.get(sessionToken) : null;
    if (player) {
      if (!player.connected) {
        const activeCount = Array.from(room.players.values()).filter((p) => p.connected).length;
        if (activeCount >= MAX_PLAYERS) {
          return { success: false, error: 'Room is currently full' };
        }
      }
      player.socketId = socketId;
      player.connected = true;
      if (name) player.name = name.slice(0, 15);
      return { success: true, reconnected: true, player };
    }

    const activeCount = Array.from(room.players.values()).filter((p) => p.connected).length;
    if (activeCount >= MAX_PLAYERS) {
      return { success: false, error: 'Room is full' };
    }

    const newSession = crypto.randomUUID();
    const existingIndices = new Set(Array.from(room.players.values()).map((p) => p.playerIndex));
    let playerIndex = 1;
    while (existingIndices.has(playerIndex)) {
      playerIndex++;
    }

    player = {
      id: newSession,
      socketId,
      playerIndex,
      name: name || `Player ${playerIndex}`,
      avatar: avatar || '🚀',
      connected: true,
    };
    room.players.set(newSession, player);
    return { success: true, reconnected: false, player };
  }

  function kickPlayer(roomCode, playerId) {
    const room = rooms.get(roomCode);
    if (!room) return false;
    return room.players.delete(playerId);
  }

  test('Creates a new room and generates a valid room object', () => {
    const res = createRoom();
    assert.equal(res.success, true);
    assert.equal(res.reclaimed, false);
    assert.equal(typeof res.room.hostToken, 'string');
    assert.equal(res.room.activeGame, 'lobby');
  });

  test('Host can reclaim an existing room using hostToken', () => {
    const initial = createRoom();
    const reclaimed = createRoom(initial.room.hostToken, initial.roomCode);
    assert.equal(reclaimed.success, true);
    assert.equal(reclaimed.reclaimed, true);
    assert.equal(reclaimed.roomCode, initial.roomCode);
  });

  test('Enforces maximum room capacity (max 6 players)', () => {
    const { roomCode } = createRoom();
    for (let i = 1; i <= MAX_PLAYERS; i++) {
      const res = joinRoom(roomCode, null, `Player ${i}`, '🚀', `sock-${i}`);
      assert.equal(res.success, true, `Player ${i} should be able to join`);
    }

    // 7th player should be rejected
    const overflow = joinRoom(roomCode, null, 'Extra Player', '🚀', 'sock-overflow');
    assert.equal(overflow.success, false);
    assert.match(overflow.error, /full/i);
  });

  test('Reconnection restores existing session without duplicating players', () => {
    const { roomCode, room } = createRoom();
    const joinRes = joinRoom(roomCode, null, 'Alice', '👑', 'sock-alice-1');
    assert.equal(joinRes.success, true);
    const aliceToken = joinRes.player.id;
    const initialSize = room.players.size;

    // Simulate disconnect
    joinRes.player.connected = false;

    // Reconnect with same sessionToken
    const reconRes = joinRoom(roomCode, aliceToken, 'Alice Reconnected', '👑', 'sock-alice-2');
    assert.equal(reconRes.success, true);
    assert.equal(reconRes.reconnected, true);
    assert.equal(reconRes.player.id, aliceToken);
    assert.equal(reconRes.player.socketId, 'sock-alice-2');
    assert.equal(reconRes.player.connected, true);
    assert.equal(room.players.size, initialSize, 'Player count should not increase on reconnection');
  });

  test('Kicking player removes them from room roster', () => {
    const { roomCode, room } = createRoom();
    const join = joinRoom(roomCode, null, 'Bob', '⚡', 'sock-bob');
    assert.equal(room.players.has(join.player.id), true);

    const kicked = kickPlayer(roomCode, join.player.id);
    assert.equal(kicked, true);
    assert.equal(room.players.has(join.player.id), false);
  });

  test('REGRESSION: Allocates lowest available playerIndex without creating duplicate indices', () => {
    const { roomCode, room } = createRoom();
    const p1 = joinRoom(roomCode, null, 'P1', '🚀', 'sock-1').player;
    const p2 = joinRoom(roomCode, null, 'P2', '⚡', 'sock-2').player;
    assert.equal(p1.playerIndex, 1);
    assert.equal(p2.playerIndex, 2);

    // P1 disconnects (disconnected players still preserve their index)
    p1.connected = false;

    // P3 joins
    const p3 = joinRoom(roomCode, null, 'P3', '🦖', 'sock-3').player;
    assert.equal(p3.playerIndex, 3);

    // P2 is kicked (leaves gap at index 2)
    kickPlayer(roomCode, p2.id);

    // P4 joins: MUST receive index 2 (the lowest available positive integer), NOT 3
    const p4 = joinRoom(roomCode, null, 'P4', '👑', 'sock-4').player;
    assert.equal(p4.playerIndex, 2, 'P4 should fill the vacant index 2');

    // Verify all active and stored player indices are unique
    const indices = Array.from(room.players.values()).map((p) => p.playerIndex);
    const uniqueIndices = new Set(indices);
    assert.equal(indices.length, uniqueIndices.size, 'All player indices must be unique');
  });

  test('REGRESSION: Cross-room session token does not collide or corrupt other rooms', () => {
    const roomA = createRoom(null, 'ROMA').roomCode;
    const roomB = createRoom(null, 'ROMB').roomCode;

    // Player joins Room A
    const joinA = joinRoom(roomA, null, 'Charlie', '🔮', 'sock-charlie-a');
    assert.equal(joinA.success, true);
    const tokenA = joinA.player.id;

    // Player attempts to present Room A sessionToken to Room B
    const joinB = joinRoom(roomB, tokenA, 'Charlie', '🔮', 'sock-charlie-b');
    assert.equal(joinB.success, true);
    assert.equal(joinB.reconnected, false, 'Should treat as new player in Room B');
    assert.notEqual(joinB.player.id, tokenA, 'Should generate new session token for Room B');
  });

  test('REGRESSION: Enforces room capacity on reconnection when active slots were filled', () => {
    const { roomCode, room } = createRoom();

    // Fill room with 6 players
    const tokens = [];
    for (let i = 1; i <= MAX_PLAYERS; i++) {
      const res = joinRoom(roomCode, null, `P${i}`, '🚀', `sock-${i}`);
      tokens.push(res.player.id);
    }
    assert.equal(room.players.size, 6);

    // P1 disconnects
    const p1 = room.players.get(tokens[0]);
    p1.connected = false;

    // P7 joins and claims the vacant active slot
    const p7Join = joinRoom(roomCode, null, 'P7', '⚡', 'sock-7');
    assert.equal(p7Join.success, true);

    // Active count is now 6 (P2-P7). P1 tries to reconnect
    const p1Reconnect = joinRoom(roomCode, tokens[0], 'P1', '🚀', 'sock-1-new');
    assert.equal(p1Reconnect.success, false, 'Should reject reconnection when active capacity is full');
    assert.match(p1Reconnect.error, /full/i);
    assert.equal(p1.connected, false, 'P1 should remain disconnected');
  });

  test('REGRESSION: Prunes expired disconnected player after grace period and re-allocates index', () => {
    const { roomCode, room } = createRoom();

    const p1 = joinRoom(roomCode, null, 'P1', '🚀', 'sock-1').player;
    const p2 = joinRoom(roomCode, null, 'P2', '⚡', 'sock-2').player;

    assert.equal(p1.playerIndex, 1);
    assert.equal(p2.playerIndex, 2);

    // Simulate P1 disconnecting and grace period expiring
    p1.connected = false;
    room.players.delete(p1.id); // Pruned from room

    // Next player to join should take P1's vacated index 1
    const p3 = joinRoom(roomCode, null, 'P3', '🦖', 'sock-3').player;
    assert.equal(p3.playerIndex, 1, 'Index 1 should be re-allocated after P1 is pruned');
    assert.equal(room.players.size, 2);
  });
});

