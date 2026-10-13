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

