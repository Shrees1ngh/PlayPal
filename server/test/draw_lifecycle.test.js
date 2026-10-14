import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

describe('Draw & Guess Round Lifecycle & Mutex Synchronization', () => {
  function createDrawMatch(players) {
    return {
      gameState: 'DRAWING',
      round: 1,
      drawerIndex: 0,
      roundEnding: false,
      endRoundCallCount: 0,
    };
  }

  function endRound(match, reason) {
    // Mutex guard: prevents double round advancement
    if (match.roundEnding) {
      return { triggered: false, reason: 'ALREADY_ENDING' };
    }
    match.roundEnding = true;
    match.endRoundCallCount += 1;
    match.gameState = 'ROUND_RESULT';
    return { triggered: true, reason };
  }

  function validateStroke(rawStroke) {
    if (!rawStroke || typeof rawStroke !== 'object') return null;
    return {
      x0: Math.max(0, Math.min(1, Number(rawStroke.x0) || 0)),
      y0: Math.max(0, Math.min(1, Number(rawStroke.y0) || 0)),
      x1: Math.max(0, Math.min(1, Number(rawStroke.x1) || 0)),
      y1: Math.max(0, Math.min(1, Number(rawStroke.y1) || 0)),
      color: typeof rawStroke.color === 'string' ? rawStroke.color.slice(0, 20) : '#00F0FF',
      size: Math.max(2, Math.min(40, Number(rawStroke.size) || 6)),
    };
  }

  test('REGRESSION: Mutex lock prevents double round-end when timer expires and all players guess simultaneously', () => {
    const match = createDrawMatch([
      { id: 'p1', name: 'Drawer' },
      { id: 'p2', name: 'Guesser' },
    ]);

    // Guesser finishes
    const call1 = endRound(match, 'All players guessed');
    assert.equal(call1.triggered, true);
    assert.equal(match.endRoundCallCount, 1);

    // Timer simultaneously hits 0
    const call2 = endRound(match, "Time's up");
    assert.equal(call2.triggered, false);
    assert.equal(call2.reason, 'ALREADY_ENDING');
    assert.equal(match.endRoundCallCount, 1, 'endRound must only execute once per round');
  });

  test('Validates and clamps stroke coordinates to normalized canvas viewport [0.0, 1.0]', () => {
    const clamped = validateStroke({
      x0: -0.25,
      y0: 1.5,
      x1: 0.8,
      y1: -0.1,
      color: '#FF007F',
      size: 999,
    });

    assert.equal(clamped.x0, 0);
    assert.equal(clamped.y0, 1);
    assert.equal(clamped.x1, 0.8);
    assert.equal(clamped.y1, 0);
    assert.equal(clamped.color, '#FF007F');
    assert.equal(clamped.size, 40, 'Brush size should be capped at 40');
  });
});
