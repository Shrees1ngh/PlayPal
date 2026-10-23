import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { io as Client } from 'socket.io-client';
import { httpServer, io, rooms } from '../src/index.js';
import { PongEngine } from '../src/pong_engine.js';

describe('Multi-Display Room Architecture & Live Socket Integration Tests', () => {
  let serverPort;
  let serverUrl;
  const activeClients = [];

  const createClient = () => {
    const client = Client(serverUrl, {
      transports: ['websocket'],
      forceNew: true,
      reconnection: false,
    });
    activeClients.push(client);
    return client;
  };

  const waitConnect = (socket) => {
    if (socket.connected) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Connection timeout')), 4000);
      socket.once('connect', () => {
        clearTimeout(timer);
        resolve();
      });
      socket.once('connect_error', (err) => {
        clearTimeout(timer);
        reject(err);
      });
    });
  };

  before(async () => {
    await new Promise((resolve) => {
      httpServer.listen(0, '127.0.0.1', () => {
        serverPort = httpServer.address().port;
        serverUrl = `http://127.0.0.1:${serverPort}`;
        resolve();
      });
    });
  });

  after(async () => {
    for (const c of activeClients) {
      try {
        c.disconnect();
        c.close();
      } catch (e) {}
    }
    for (const r of rooms.values()) {
      if (r.destroyTimeout) clearTimeout(r.destroyTimeout);
      if (r.pong) r.pong.destroy();
      for (const p of r.players.values()) {
        if (p.disconnectTimeout) clearTimeout(p.disconnectTimeout);
      }
    }
    rooms.clear();
    if (io) {
      try {
        io.disconnectSockets(true);
      } catch (e) {}
      await new Promise((resolve) => io.close(resolve));
    }
  });

  test('Owner creates room and secondary display joins with roomCode: both tracked in displaySockets', async () => {
    const host = createClient();
    await waitConnect(host);

    const createRes = await new Promise((r) => host.emit('room:create', {}, r));
    assert.equal(createRes.success, true);
    assert.equal(createRes.isOwner, true);
    const roomCode = createRes.roomCode;

    const display = createClient();
    await waitConnect(display);

    const joinRes = await new Promise((r) => display.emit('room:join_display', { roomCode }, r));
    assert.equal(joinRes.success, true);
    assert.equal(joinRes.isOwner, false);

    const liveRoom = rooms.get(roomCode);
    assert.ok(liveRoom.displaySockets.has(host.id));
    assert.ok(liveRoom.displaySockets.has(display.id));
    assert.equal(liveRoom.displaySockets.size, 2);
  });

  test('Non-owner secondary display cannot change game mode', async () => {
    const host = createClient();
    await waitConnect(host);
    const createRes = await new Promise((r) => host.emit('room:create', {}, r));
    const roomCode = createRes.roomCode;

    const display = createClient();
    await waitConnect(display);
    await new Promise((r) => display.emit('room:join_display', { roomCode }, r));

    // Secondary display attempts to switch game mode
    const setGameRes = await new Promise((r) => display.emit('room:set_game', { gameId: 'pong' }, r));
    assert.equal(setGameRes.success, false);
    assert.match(setGameRes.error, /Not room owner/);

    const liveRoom = rooms.get(roomCode);
    assert.equal(liveRoom.activeGame, 'lobby'); // Remains unchanged
  });

  test('Owner changes game to pong: all displays receive game:changed and pong:sync', async () => {
    const host = createClient();
    await waitConnect(host);
    const createRes = await new Promise((r) => host.emit('room:create', {}, r));
    const roomCode = createRes.roomCode;

    const display = createClient();
    await waitConnect(display);
    await new Promise((r) => display.emit('room:join_display', { roomCode }, r));

    let displayGotGameChanged = false;
    display.once('game:changed', ({ gameId }) => {
      if (gameId === 'pong') displayGotGameChanged = true;
    });

    const hostSyncPromise = new Promise((resolve) => host.once('pong:sync', resolve));
    const displaySyncPromise = new Promise((resolve) => display.once('pong:sync', resolve));

    const launchRes = await new Promise((r) => host.emit('room:set_game', { gameId: 'pong' }, r));
    assert.equal(launchRes.success, true);

    const [hostSnap, displaySnap] = await Promise.all([hostSyncPromise, displaySyncPromise]);
    assert.equal(displayGotGameChanged, true);
    assert.ok(hostSnap.seq >= 1);
    assert.ok(displaySnap.seq >= 1);
    assert.equal(hostSnap.state, 'COUNTDOWN');
    assert.equal(displaySnap.state, 'COUNTDOWN');
  });

  test('SECURITY FIX #1: Mobile player cannot forge paddle inputs via pong:input', async () => {
    const host = createClient();
    await waitConnect(host);
    const createRes = await new Promise((r) => host.emit('room:create', {}, r));
    const roomCode = createRes.roomCode;

    // Launch pong
    await new Promise((r) => host.emit('room:set_game', { gameId: 'pong' }, r));

    // Player 2 (Bob) joins as mobile controller
    const p2 = createClient();
    await waitConnect(p2);
    await new Promise((r) => p2.emit('room:join', { roomCode, name: 'Bob' }, r));

    const liveRoom = rooms.get(roomCode);
    const engine = liveRoom.pong;
    const initialP1Y = engine.p1.targetY; // 245

    // Bob tries to forge input for Player 1 via pong:input
    p2.emit('pong:input', { playerIndex: 1, type: 'BTN_DOWN', btn: 'UP' });

    // Wait a brief moment to confirm rejection
    await new Promise((r) => setTimeout(r, 80));

    // P1 targetY must NOT change because p2 is not a display role!
    assert.equal(engine.p1.targetY, initialP1Y, 'Player cannot forge P1 paddle via pong:input');
  });

  test('SECURITY FIX #1: Controller inputs are strictly isolated by session identity', async () => {
    const host = createClient();
    await waitConnect(host);
    const createRes = await new Promise((r) => host.emit('room:create', {}, r));
    const roomCode = createRes.roomCode;

    await new Promise((r) => host.emit('room:set_game', { gameId: 'pong' }, r));

    // Alice joins as P1
    const p1 = createClient();
    await waitConnect(p1);
    await new Promise((r) => p1.emit('room:join', { roomCode, name: 'Alice' }, r));

    // Bob joins as P2
    const p2 = createClient();
    await waitConnect(p2);
    await new Promise((r) => p2.emit('room:join', { roomCode, name: 'Bob' }, r));

    const liveRoom = rooms.get(roomCode);
    const engine = liveRoom.pong;

    // Bob moves his paddle (P2)
    p2.emit('controller:input', { type: 'PADDLE_MOVE', y: 0.9 });
    await new Promise((r) => setTimeout(r, 60));

    assert.ok(engine.p2.targetY > 400, 'Bob should move P2 paddle');
    assert.equal(engine.p1.targetY, 245, 'Alice (P1) paddle must remain unaffected');

    // Bob tries to send PADDLE_MOVE with forged playerIndex: 1
    p2.emit('controller:input', { type: 'PADDLE_MOVE', y: 0.05, playerIndex: 1 });
    await new Promise((r) => setTimeout(r, 60));

    // Because Bob's server session maps to P2, P1 paddle MUST NOT be moved to 0.05!
    assert.equal(engine.p1.targetY, 245, 'Alice (P1) paddle must not move when Bob forges playerIndex');
  });

  test('SECURITY FIX #2: Rematch cannot be triggered mid-match or by mobile players', async () => {
    const host = createClient();
    await waitConnect(host);
    const createRes = await new Promise((r) => host.emit('room:create', {}, r));
    const roomCode = createRes.roomCode;

    await new Promise((r) => host.emit('room:set_game', { gameId: 'pong' }, r));

    const p1 = createClient();
    await waitConnect(p1);
    await new Promise((r) => p1.emit('room:join', { roomCode, name: 'Alice' }, r));

    const liveRoom = rooms.get(roomCode);
    const engine = liveRoom.pong;
    engine.state = 'ACTIVE';
    engine.scores = { p1: 3, p2: 2 };

    // Mobile player tries to send rematch
    p1.emit('pong:action', { action: 'rematch' });
    await new Promise((r) => setTimeout(r, 60));

    assert.equal(engine.scores.p1, 3, 'Mobile player cannot trigger rematch');
    assert.equal(engine.state, 'ACTIVE');

    // Host tries to send rematch while match is ACTIVE (mid-match)
    host.emit('pong:action', { action: 'rematch' });
    await new Promise((r) => setTimeout(r, 60));

    assert.equal(engine.scores.p1, 3, 'Rematch is blocked while match is ACTIVE');
    assert.equal(engine.state, 'ACTIVE');

    // Once match has concluded (MATCH_OVER), host rematch succeeds
    engine.state = 'MATCH_OVER';
    host.emit('pong:action', { action: 'rematch' });
    await new Promise((r) => setTimeout(r, 60));

    assert.equal(engine.scores.p1, 0, 'Rematch succeeds only when MATCH_OVER');
    assert.equal(engine.state, 'COUNTDOWN');
  });

  test('SECURITY FIX #5: Secondary display cannot broadcast arbitrary game:event to controllers', async () => {
    const host = createClient();
    await waitConnect(host);
    const createRes = await new Promise((r) => host.emit('room:create', {}, r));
    const roomCode = createRes.roomCode;

    const display = createClient();
    await waitConnect(display);
    await new Promise((r) => display.emit('room:join_display', { roomCode }, r));

    const p1 = createClient();
    await waitConnect(p1);
    await new Promise((r) => p1.emit('room:join', { roomCode, name: 'Alice' }, r));

    let phoneGotFakeEvent = false;
    p1.on('game:event', (ev) => {
      if (ev.type === 'FAKE_SECONDARY_EVENT') phoneGotFakeEvent = true;
    });

    // Secondary display sends fake game:event
    display.emit('game:event', { type: 'FAKE_SECONDARY_EVENT' });
    await new Promise((r) => setTimeout(r, 100));

    assert.equal(phoneGotFakeEvent, false, 'Secondary display cannot emit game:event to controllers');
  });

  test('PHYSICS SPEED FIX #3: PongEngine uses dt stepping preserving ~390 px/s arena speed', () => {
    const engine = new PongEngine('SPEED_TEST', () => {}, new Map());
    engine.state = 'ACTIVE';
    engine.ball.x = 500;
    engine.ball.vx = 6.5; // Initial horizontal speed
    engine.ball.vy = 0;

    // Simulate 33.3ms tick (30 Hz interval)
    engine.lastTick = performance.now() - 33.333;
    engine.tick();

    // At 30 Hz (dt = 33.333 / 16.667 = 2.0), displacement per tick should be approx 13px (390 px/s)
    const displacement = engine.ball.x - 500;
    assert.ok(
      displacement >= 12.0 && displacement <= 14.5,
      `Expected ~13px per 33ms tick, got ${displacement.toFixed(2)}px`
    );

    engine.destroy();
  });

  test('Consolidated API endpoints: /api/config and /api/health return full expected contracts', async () => {
    const configRes = await fetch(`${serverUrl}/api/config`);
    assert.equal(configRes.status, 200);
    const configData = await configRes.json();
    assert.ok(configData.lanIp, 'configData must include lanIp');
    assert.equal(configData.serverPort, serverPort);
    assert.equal(configData.port, serverPort);
    assert.equal(configData.clientPort, 5173);
    assert.ok(configData.env, 'configData must include env');

    const healthRes = await fetch(`${serverUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const healthData = await healthRes.json();
    assert.equal(healthData.status, 'ok');
    assert.equal(typeof healthData.uptime, 'number');
    assert.equal(typeof healthData.activeRooms, 'number');
    assert.ok(healthData.timestamp > 0);
  });

  test('Switching game mode flushes latched inputs for room players to displays', async () => {
    const host = createClient();
    await waitConnect(host);
    const createRes = await new Promise((r) => host.emit('room:create', {}, r));
    const roomCode = createRes.roomCode;

    const player = createClient();
    await waitConnect(player);
    await new Promise((r) => player.emit('room:join', { roomCode, name: 'Alice' }, r));

    // Player sends held inputs (joystick + acceleration)
    player.emit('controller:input', { type: 'JOYSTICK', x: 0.8, y: -0.5 });
    player.emit('controller:input', { type: 'BTN_DOWN', btn: 'ACCEL' });
    await new Promise((r) => setTimeout(r, 100));

    // Collect flushed events when game is switched
    const flushedInputs = [];
    host.on('controller:input', (ev) => {
      flushedInputs.push(ev);
    });

    const setGameRes = await new Promise((r) => host.emit('room:set_game', { gameId: 'tank' }, r));
    assert.equal(setGameRes.success, true);
    await new Promise((r) => setTimeout(r, 150));

    // Verify host received zero joystick and BTN_UP reset for ACCEL
    const zeroJoy = flushedInputs.find((ev) => ev.type === 'JOYSTICK' && ev.x === 0 && ev.y === 0);
    assert.ok(zeroJoy, 'Host display must receive zeroed joystick input on game switch');

    const btnUpAccel = flushedInputs.find((ev) => ev.type === 'BTN_UP' && ev.btn === 'ACCEL');
    assert.ok(btnUpAccel, 'Host display must receive BTN_UP on game switch for held buttons');
  });

  test('VIP Room Leader (P1) can highlight and launch game from smartphone', async () => {
    const host = createClient();
    await waitConnect(host);
    const createRes = await new Promise((r) => host.emit('room:create', {}, r));
    const roomCode = createRes.roomCode;

    const p1 = createClient();
    await waitConnect(p1);
    const p1Join = await new Promise((r) => p1.emit('room:join', { roomCode, name: 'Leader Alice' }, r));
    assert.equal(p1Join.success, true);
    assert.equal(p1Join.player.isLeader, true);

    // 1. P1 highlights a game
    const navPromise = new Promise((resolve) => {
      host.once('room:menu_navigated', (data) => resolve(data));
    });
    const highlightRes = await new Promise((r) => p1.emit('room:navigate_menu', { action: 'HIGHLIGHT', gameId: 'pong' }, r));
    assert.equal(highlightRes.success, true);

    const navEvent = await navPromise;
    assert.equal(navEvent.action, 'HIGHLIGHT');
    assert.equal(navEvent.gameId, 'pong');
    assert.equal(navEvent.byPlayer.name, 'Leader Alice');

    // 2. P1 launches the game from phone
    const gameChangedPromise = new Promise((resolve) => {
      host.once('game:changed', (data) => resolve(data));
    });
    const launchRes = await new Promise((r) => p1.emit('room:navigate_menu', { action: 'LAUNCH', gameId: 'tank' }, r));
    assert.equal(launchRes.success, true);

    const changedEvent = await gameChangedPromise;
    assert.equal(changedEvent.gameId, 'tank');

    const room = rooms.get(roomCode);
    assert.equal(room.activeGame, 'tank');
  });

  test('Non-leader player (P2) cannot launch games via phone navigation', async () => {
    const host = createClient();
    await waitConnect(host);
    const createRes = await new Promise((r) => host.emit('room:create', {}, r));
    const roomCode = createRes.roomCode;

    const p1 = createClient();
    await waitConnect(p1);
    await new Promise((r) => p1.emit('room:join', { roomCode, name: 'P1' }, r));

    const p2 = createClient();
    await waitConnect(p2);
    const p2Join = await new Promise((r) => p2.emit('room:join', { roomCode, name: 'P2' }, r));
    assert.equal(p2Join.player.isLeader, false);

    // P2 attempts to launch game
    const launchRes = await new Promise((r) => p2.emit('room:navigate_menu', { action: 'LAUNCH', gameId: 'quiz' }, r));
    assert.equal(launchRes.success, false);
    assert.match(launchRes.error, /Only VIP room leader/);
  });

  test('Players can broadcast party reactions to TV screen with player info', async () => {
    const host = createClient();
    await waitConnect(host);
    const createRes = await new Promise((r) => host.emit('room:create', {}, r));
    const roomCode = createRes.roomCode;

    const p1 = createClient();
    await waitConnect(p1);
    await new Promise((r) => p1.emit('room:join', { roomCode, name: 'Reactor' }, r));

    const reactionPromise = new Promise((resolve) => {
      host.once('party:reaction', (data) => resolve(data));
    });

    p1.emit('party:reaction', { emoji: '🔥' });
    const reaction = await reactionPromise;

    assert.equal(reaction.emoji, '🔥');
    assert.equal(reaction.player.name, 'Reactor');
    assert.ok(reaction.x >= 10 && reaction.x <= 90);
  });
});

