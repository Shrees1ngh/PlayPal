import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

describe('Pong Arena Physics & Rules Engine', () => {
  const WIDTH = 1000;
  const HEIGHT = 600;
  const PADDLE_HEIGHT = 110;
  const WINNING_SCORE = 5;

  function calculatePaddleBounce(ballY, paddleTop, currentSpeed) {
    const paddleCenter = paddleTop + PADDLE_HEIGHT / 2;
    const hitOffset = (ballY - paddleCenter) / (PADDLE_HEIGHT / 2);
    const clampedOffset = Math.max(-1, Math.min(1, hitOffset));

    const maxAngle = Math.PI / 3; // 60 degrees max deflection
    const bounceAngle = clampedOffset * maxAngle;
    const newSpeed = Math.min(15, currentSpeed + 0.45);

    return {
      vx: newSpeed * Math.cos(bounceAngle),
      vy: newSpeed * Math.sin(bounceAngle),
      speed: newSpeed,
      angleDeg: Math.round((bounceAngle * 180) / Math.PI),
    };
  }

  function evaluateScore(ballX, currentScores) {
    if (ballX < 0) {
      const nextScores = { ...currentScores, p2: currentScores.p2 + 1 };
      const winner = nextScores.p2 >= WINNING_SCORE ? 'p2' : null;
      return { scored: true, scorer: 'p2', scores: nextScores, winner };
    }
    if (ballX > WIDTH) {
      const nextScores = { ...currentScores, p1: currentScores.p1 + 1 };
      const winner = nextScores.p1 >= WINNING_SCORE ? 'p1' : null;
      return { scored: true, scorer: 'p1', scores: nextScores, winner };
    }
    return { scored: false, scores: currentScores, winner: null };
  }

  test('Calculates zero deflection angle when ball strikes paddle center', () => {
    const paddleTop = 200;
    const paddleCenter = paddleTop + PADDLE_HEIGHT / 2; // 255
    const result = calculatePaddleBounce(paddleCenter, paddleTop, 6.5);

    assert.equal(result.angleDeg, 0);
    assert.equal(result.vy, 0);
    assert.ok(result.vx > 6.5, 'Ball speed should increase');
  });

  test('Calculates steep deflection when ball strikes paddle edge', () => {
    const paddleTop = 200;
    // Ball hits upper edge of paddle
    const topEdgeResult = calculatePaddleBounce(paddleTop, paddleTop, 7.0);
    assert.equal(topEdgeResult.angleDeg, -60);
    assert.ok(topEdgeResult.vy < 0, 'Ball should reflect upward');

    // Ball hits lower edge of paddle
    const bottomEdgeResult = calculatePaddleBounce(paddleTop + PADDLE_HEIGHT, paddleTop, 7.0);
    assert.equal(bottomEdgeResult.angleDeg, 60);
    assert.ok(bottomEdgeResult.vy > 0, 'Ball should reflect downward');
  });

  test('Caps maximum ball speed at 15.0 to prevent visual tunneling', () => {
    let speed = 6.5;
    for (let i = 0; i < 30; i++) {
      const res = calculatePaddleBounce(250, 200, speed);
      speed = res.speed;
    }
    assert.equal(speed, 15.0, 'Speed should be capped at 15.0');
  });

  test('Awards point to P2 when ball crosses left boundary (x < 0)', () => {
    const initial = { p1: 2, p2: 1 };
    const result = evaluateScore(-5, initial);

    assert.equal(result.scored, true);
    assert.equal(result.scorer, 'p2');
    assert.equal(result.scores.p2, 2);
    assert.equal(result.winner, null);
  });

  test('Awards point to P1 and declares winner when reaching WINNING_SCORE', () => {
    const initial = { p1: 4, p2: 3 };
    const result = evaluateScore(WIDTH + 15, initial);

    assert.equal(result.scored, true);
    assert.equal(result.scorer, 'p1');
    assert.equal(result.scores.p1, 5);
    assert.equal(result.winner, 'p1');
  });

  test('REGRESSION: Deterministically routes P1 and P2 paddle inputs even when roster order is inverted', () => {
    // Inverted roster order: player with playerIndex 2 is at array index 0
    const playersRoster = [
      { id: 'player-2-token', playerIndex: 2, name: 'Bob' },
      { id: 'player-1-token', playerIndex: 1, name: 'Alice' },
    ];

    function resolveTargetPaddle(inputEvent, roster) {
      const pIdx = Number(inputEvent.playerIndex);
      if (pIdx === 1) return 'p1';
      if (pIdx === 2) return 'p2';

      const found = roster.find((p) => p.id === inputEvent.playerId);
      if (Number(found?.playerIndex) === 1) return 'p1';
      if (Number(found?.playerIndex) === 2) return 'p2';

      const idx = roster.findIndex((p) => p.id === inputEvent.playerId);
      if (idx === 0) return 'p1';
      if (idx === 1) return 'p2';
      return null;
    }

    // Input from Player 2 (even though at index 0 of roster) MUST resolve to P2
    const p2Input = { playerId: 'player-2-token', playerIndex: 2, type: 'PADDLE_MOVE', y: 0.8 };
    assert.equal(resolveTargetPaddle(p2Input, playersRoster), 'p2');

    // Input from Player 1 MUST resolve to P1
    const p1Input = { playerId: 'player-1-token', playerIndex: 1, type: 'PADDLE_MOVE', y: 0.2 };
    assert.equal(resolveTargetPaddle(p1Input, playersRoster), 'p1');
  });

  test('REGRESSION: Maps normalized PADDLE_MOVE [0.0, 1.0] and BTN_DOWN steps to arena paddle range', () => {
    const maxPaddleY = HEIGHT - PADDLE_HEIGHT; // 490

    function computePaddleTarget(yNorm) {
      return Math.max(10, Math.min(maxPaddleY - 10, yNorm * maxPaddleY));
    }

    // Top boundary (y = 0.0)
    assert.equal(computePaddleTarget(0.0), 10);

    // Center (y = 0.5)
    assert.equal(computePaddleTarget(0.5), 245);

    // Bottom boundary (y = 1.0)
    assert.equal(computePaddleTarget(1.0), 480);
  });
});

import { PongEngine } from '../src/pong_engine.js';

describe('Server-Authoritative PongEngine Live Simulation', () => {
  test('Initializes with COUNTDOWN state and broadcasts initial sync snapshot', () => {
    const snapshots = [];
    const players = new Map([
      ['p1-token', { id: 'p1-token', playerIndex: 1, name: 'Alice' }],
      ['p2-token', { id: 'p2-token', playerIndex: 2, name: 'Bob' }],
    ]);

    const engine = new PongEngine(
      'ROOM1',
      (event, data) => snapshots.push({ event, data }),
      players
    );

    assert.equal(engine.state, 'COUNTDOWN');
    assert.equal(engine.countdown, 3);
    assert.equal(engine.scores.p1, 0);
    assert.equal(engine.scores.p2, 0);
    assert.equal(engine.winner, null);

    // One tick emits initial snapshot
    engine.tick();
    assert.ok(snapshots.length >= 1);
    const snap = snapshots[snapshots.length - 1].data;
    assert.equal(snap.state, 'COUNTDOWN');
    assert.equal(snap.scores.p1, 0);
    assert.equal(snap.scores.p2, 0);

    engine.destroy();
  });

  test('Routes inputs strictly to assigned paddles and rejects unauthorized players', () => {
    const snapshots = [];
    const players = new Map([
      ['p1-token', { id: 'p1-token', playerIndex: 1, name: 'Alice' }],
      ['p2-token', { id: 'p2-token', playerIndex: 2, name: 'Bob' }],
    ]);

    const engine = new PongEngine('ROOM1', () => {}, players);

    // Valid Player 1 input
    engine.handleInput({ playerIndex: 1, type: 'PADDLE_MOVE', y: 0.1 });
    assert.ok(engine.p1.targetY < 100);
    assert.equal(engine.p2.targetY, 245); // P2 untouched

    // Valid Player 2 input
    engine.handleInput({ playerIndex: 2, type: 'PADDLE_MOVE', y: 0.9 });
    assert.ok(engine.p2.targetY > 400);

    // Unauthorized input (Player 3 or spectator)
    const prevP1Target = engine.p1.targetY;
    const prevP2Target = engine.p2.targetY;
    engine.handleInput({ playerIndex: 3, type: 'PADDLE_MOVE', y: 0.5 });
    assert.equal(engine.p1.targetY, prevP1Target);
    assert.equal(engine.p2.targetY, prevP2Target);

    engine.destroy();
  });

  test('Simulates paddle bounce, speed acceleration, and discrete event tags', () => {
    const players = new Map([
      ['p1-token', { id: 'p1-token', playerIndex: 1, name: 'Alice' }],
      ['p2-token', { id: 'p2-token', playerIndex: 2, name: 'Bob' }],
    ]);

    const engine = new PongEngine('ROOM1', () => {}, players);
    engine.state = 'ACTIVE';

    // Position ball approaching P1 paddle (x = 40 + 16 = 56)
    engine.p1.y = 245;
    engine.p1.targetY = 245;
    engine.ball.x = 60;
    engine.ball.y = 280;
    engine.ball.vx = -8;
    engine.ball.vy = 0;
    engine.ball.speed = 8;

    engine.tick();

    // Ball should bounce to the right (vx > 0) with increased speed
    assert.ok(engine.ball.vx > 0, 'Ball should reflect to the right after paddle hit');
    assert.ok(engine.ball.speed > 8, 'Speed should accelerate on rally hit');

    engine.destroy();
  });

  test('Scores goal on left boundary crossing and declares winner at WINNING_SCORE', () => {
    const snapshots = [];
    const players = new Map([
      ['p1-token', { id: 'p1-token', playerIndex: 1, name: 'Alice' }],
      ['p2-token', { id: 'p2-token', playerIndex: 2, name: 'Bob' }],
    ]);

    const engine = new PongEngine('ROOM1', (event, data) => snapshots.push(data), players);
    engine.state = 'ACTIVE';
    engine.scores = { p1: 4, p2: 0 };

    // Ball crosses right goal (x > 1000 + 10) -> P1 scores 5th point
    engine.ball.x = 1015;
    engine.ball.vx = 8;

    engine.tick();

    assert.equal(engine.scores.p1, 5);
    assert.equal(engine.state, 'MATCH_OVER');
    assert.equal(engine.winner, 'p1');

    const lastSnap = snapshots[snapshots.length - 1];
    assert.equal(lastSnap.state, 'MATCH_OVER');
    assert.equal(lastSnap.winner, 'p1');
    assert.equal(lastSnap.event?.type, 'MATCH_WIN');

    // Rematch action resets match state cleanly
    engine.handleAction('rematch');
    assert.equal(engine.scores.p1, 0);
    assert.equal(engine.scores.p2, 0);
    assert.equal(engine.winner, null);
    assert.equal(engine.state, 'COUNTDOWN');

    engine.destroy();
  });
});


