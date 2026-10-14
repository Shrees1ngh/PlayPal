import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

describe('Quiz Clash Lifecycle & Scoring Integrity', () => {
  const QUESTION_DURATION = 15;

  function calculatePoints(timeTaken, isCorrect, currentStreak = 0) {
    if (!isCorrect) {
      return { points: 0, streak: 0 };
    }
    const speedBonus = Math.max(200, Math.round(1000 * ((QUESTION_DURATION - timeTaken) / QUESTION_DURATION)));
    const newStreak = currentStreak + 1;
    const streakBonus = newStreak > 1 ? (newStreak - 1) * 100 : 0;
    return { points: speedBonus + streakBonus, streak: newStreak };
  }

  function shouldRevealAnswers(playerAnswers, players) {
    // Check if all connected (active) players have answered
    const activePlayers = players.filter((p) => p.connected !== false);
    const answeredCount = Object.keys(playerAnswers).length;
    return answeredCount >= activePlayers.length && activePlayers.length > 0;
  }

  test('Calculates higher score for fast answers with streak multipliers', () => {
    // Fast answer (1.5s taken on 15s timer)
    const fast = calculatePoints(1.5, true, 0);
    assert.ok(fast.points >= 900, 'Fast answer should yield >= 900 points');
    assert.equal(fast.streak, 1);

    // Second consecutive correct answer (streak 2 gives +100 bonus)
    const fastStreak2 = calculatePoints(1.5, true, 1);
    assert.equal(fastStreak2.streak, 2);
    assert.ok(fastStreak2.points > fast.points, 'Streak 2 should add bonus points');

    // Slow answer (14.8s taken on 15s timer)
    const slow = calculatePoints(14.8, true, 0);
    assert.equal(slow.points, 200, 'Floor bonus should be 200 points');

    // Incorrect answer resets streak and yields 0 points
    const wrong = calculatePoints(2.0, false, 5);
    assert.equal(wrong.points, 0);
    assert.equal(wrong.streak, 0);
  });

  test('REGRESSION: Disconnected player does not block early reveal when all active players answered', () => {
    const players = [
      { id: 'p1', name: 'P1', connected: true },
      { id: 'p2', name: 'P2', connected: true },
      { id: 'p3', name: 'P3', connected: false }, // Disconnected player
    ];

    const answers = {
      p1: { optionIndex: 1, timeTaken: 2.1 },
    };

    // Only 1 of 2 active players answered
    assert.equal(shouldRevealAnswers(answers, players), false);

    // Second active player answers
    answers.p2 = { optionIndex: 2, timeTaken: 3.5 };

    // All active players answered -> reveal early without waiting for disconnected p3!
    assert.equal(shouldRevealAnswers(answers, players), true);
  });
});
