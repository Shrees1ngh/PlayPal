import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

describe('Reaction Blitz Timing, Mutex Lock & State Transitions', () => {
  function createReactionMatch(players) {
    const scores = {};
    players.forEach((p) => {
      scores[p.id] = 0;
    });

    return {
      gameState: 'IDLE', // IDLE, COUNTDOWN, WAITING, ACTIVE, ROUND_RESULT, MATCH_OVER
      round: 1,
      maxRounds: 5,
      scores,
      roundLocked: false,
      signalStartTime: 0,
      roundResult: null,
      matchWinner: null,
    };
  }

  function handleReactionTap(match, playerId, players) {
    if (match.roundLocked) return { accepted: false, reason: 'ROUND_LOCKED' };

    const player = players.find((p) => p.id === playerId);
    if (!player) return { accepted: false, reason: 'UNKNOWN_PLAYER' };

    if (match.gameState === 'WAITING') {
      // FALSE START - Lock round immediately
      match.roundLocked = true;
      match.scores[playerId] = Math.max(0, (match.scores[playerId] || 0) - 100);
      match.roundResult = { type: 'FALSE_START', playerId, penalty: 100 };
      match.gameState = 'ROUND_RESULT';
      return { accepted: true, event: 'FALSE_START', playerId };
    }

    if (match.gameState === 'ACTIVE') {
      // VALID TAP - Lock round immediately to ensure single winner
      match.roundLocked = true;
      const reactionMs = Math.max(10, Date.now() - match.signalStartTime);
      const points = 500 + Math.max(0, 1000 - reactionMs);
      match.scores[playerId] = (match.scores[playerId] || 0) + points;
      match.roundResult = { type: 'WINNER', playerId, reactionMs, points };
      match.gameState = 'ROUND_RESULT';
      return { accepted: true, event: 'WINNER', playerId, reactionMs, points };
    }

    return { accepted: false, reason: 'INVALID_STATE' };
  }

  function advanceRound(match, players, onWin) {
    if (match.round < match.maxRounds) {
      match.round += 1;
      match.roundLocked = false;
      match.roundResult = null;
      match.gameState = 'COUNTDOWN';
      return { matchOver: false, nextRound: match.round };
    } else {
      match.gameState = 'MATCH_OVER';
      const sorted = [...players].sort((a, b) => (match.scores[b.id] || 0) - (match.scores[a.id] || 0));
      const winner = sorted[0] || null;
      match.matchWinner = winner;
      if (winner && onWin) {
        onWin(winner);
      }
      return { matchOver: true, winner };
    }
  }

  function resetMatch(match, players) {
    match.round = 1;
    match.roundLocked = false;
    match.roundResult = null;
    match.matchWinner = null;
    match.scores = {};
    players.forEach((p) => {
      match.scores[p.id] = 0;
    });
    match.gameState = 'COUNTDOWN';
  }

  test('REGRESSION: Single-winner mutex lock prevents duplicate winners in one round', () => {
    const players = [
      { id: 'p1', name: 'Player 1' },
      { id: 'p2', name: 'Player 2' },
    ];
    const match = createReactionMatch(players);
    match.gameState = 'ACTIVE';
    match.signalStartTime = Date.now() - 250;

    // Player 1 taps first
    const tap1 = handleReactionTap(match, 'p1', players);
    assert.equal(tap1.accepted, true);
    assert.equal(tap1.event, 'WINNER');
    assert.equal(match.scores['p1'] > 0, true);

    // Player 2 taps 1ms later
    const tap2 = handleReactionTap(match, 'p2', players);
    assert.equal(tap2.accepted, false);
    assert.equal(tap2.reason, 'ROUND_LOCKED', 'Subsequent taps in active round must be rejected');
    assert.equal(match.scores['p2'], 0, 'Second tapper must receive zero points');
  });

  test('REGRESSION: False start locks round and applies penalty without awarding winner', () => {
    const players = [
      { id: 'p1', name: 'Player 1' },
      { id: 'p2', name: 'Player 2' },
    ];
    const match = createReactionMatch(players);
    match.scores['p1'] = 200;
    match.gameState = 'WAITING'; // Screen says WAIT FOR IT

    // Player 1 jumps the gun
    const tap = handleReactionTap(match, 'p1', players);
    assert.equal(tap.accepted, true);
    assert.equal(tap.event, 'FALSE_START');
    assert.equal(match.scores['p1'], 100, '-100 penalty applied');
    assert.equal(match.roundLocked, true);

    // Player 2 taps after false start
    const tap2 = handleReactionTap(match, 'p2', players);
    assert.equal(tap2.accepted, false, 'Cannot tap after false start locked round');
  });

  test('REGRESSION: Completes all 5 rounds and crowns tournament winner without side-effect leaks', () => {
    const players = [
      { id: 'p1', name: 'Alice' },
      { id: 'p2', name: 'Bob' },
    ];
    const match = createReactionMatch(players);
    let winCallbackTriggered = null;
    const onWin = (winner) => {
      winCallbackTriggered = winner;
    };

    // Simulate 5 rounds where Alice wins each
    for (let r = 1; r <= 5; r++) {
      match.gameState = 'ACTIVE';
      match.signalStartTime = Date.now() - 200;
      handleReactionTap(match, 'p1', players);

      const adv = advanceRound(match, players, onWin);
      if (r < 5) {
        assert.equal(adv.matchOver, false);
        assert.equal(adv.nextRound, r + 1);
      } else {
        assert.equal(adv.matchOver, true);
        assert.equal(adv.winner.id, 'p1');
      }
    }

    assert.equal(match.gameState, 'MATCH_OVER');
    assert.equal(winCallbackTriggered.id, 'p1');
    assert.equal(winCallbackTriggered.name, 'Alice');
  });

  test('REGRESSION: Resetting match mid-game zeroes scores and restarts round 1 cleanly', () => {
    const players = [
      { id: 'p1', name: 'Alice' },
      { id: 'p2', name: 'Bob' },
    ];
    const match = createReactionMatch(players);
    match.scores['p1'] = 750;
    match.round = 3;

    resetMatch(match, players);
    assert.equal(match.round, 1);
    assert.equal(match.scores['p1'], 0);
    assert.equal(match.scores['p2'], 0);
    assert.equal(match.roundLocked, false);
    assert.equal(match.gameState, 'COUNTDOWN');
  });
});
