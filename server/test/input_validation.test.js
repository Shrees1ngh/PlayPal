import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

describe('Server Input Validation & Event Sanitization', () => {
  function validateInput(inputData) {
    if (!inputData || typeof inputData !== 'object') return null;
    const type = inputData.type;

    if (type === 'JOYSTICK') {
      const rawX = Number(inputData.x);
      const rawY = Number(inputData.y);
      if (isNaN(rawX) || isNaN(rawY)) return null;
      return {
        type: 'JOYSTICK',
        x: Math.max(-1, Math.min(1, rawX)),
        y: Math.max(-1, Math.min(1, rawY)),
      };
    }

    if (type === 'PADDLE_MOVE') {
      const rawY = Number(inputData.y);
      if (isNaN(rawY)) return null;
      return {
        type: 'PADDLE_MOVE',
        y: Math.max(0, Math.min(1, rawY)),
      };
    }

    if (type === 'BTN_DOWN' || type === 'BTN_UP') {
      if (typeof inputData.btn !== 'string') return null;
      return {
        type,
        btn: inputData.btn.slice(0, 10),
      };
    }

    if (type === 'REACTION_TAP') {
      return {
        type: 'REACTION_TAP',
        clientTapTime: Number(inputData.clientTapTime) || Date.now(),
      };
    }

    if (type === 'QUIZ_ANSWER') {
      const optIdx = Number(inputData.optionIndex);
      if (isNaN(optIdx) || optIdx < 0 || optIdx > 3) return null;
      return {
        type: 'QUIZ_ANSWER',
        optionIndex: optIdx,
      };
    }

    return null; // Unknown or malicious type
  }

  test('Clamps extreme joystick inputs to [-1.0, 1.0]', () => {
    const overflow = validateInput({ type: 'JOYSTICK', x: 99.5, y: -45.2 });
    assert.deepEqual(overflow, { type: 'JOYSTICK', x: 1, y: -1 });

    const normal = validateInput({ type: 'JOYSTICK', x: 0.35, y: -0.72 });
    assert.deepEqual(normal, { type: 'JOYSTICK', x: 0.35, y: -0.72 });

    const invalid = validateInput({ type: 'JOYSTICK', x: 'abc', y: null });
    assert.equal(invalid, null);
  });

  test('Validates and clamps Pong PADDLE_MOVE to [0.0, 1.0]', () => {
    const top = validateInput({ type: 'PADDLE_MOVE', y: -0.5 });
    assert.deepEqual(top, { type: 'PADDLE_MOVE', y: 0 });

    const bottom = validateInput({ type: 'PADDLE_MOVE', y: 1.8 });
    assert.deepEqual(bottom, { type: 'PADDLE_MOVE', y: 1 });

    const mid = validateInput({ type: 'PADDLE_MOVE', y: 0.42 });
    assert.deepEqual(mid, { type: 'PADDLE_MOVE', y: 0.42 });

    const malformed = validateInput({ type: 'PADDLE_MOVE', y: 'NaN' });
    assert.equal(malformed, null);
  });

  test('Sanitizes BTN_DOWN and BTN_UP strings', () => {
    const valid = validateInput({ type: 'BTN_DOWN', btn: 'A' });
    assert.deepEqual(valid, { type: 'BTN_DOWN', btn: 'A' });

    const trimmed = validateInput({ type: 'BTN_DOWN', btn: 'VERY_LONG_BUTTON_NAME_EXCEEDING_LIMIT' });
    assert.equal(trimmed.btn.length, 10);

    const nonString = validateInput({ type: 'BTN_DOWN', btn: 123 });
    assert.equal(nonString, null);
  });

  test('Rejects unrecognized and injected input types', () => {
    assert.equal(validateInput({ type: 'INJECT_COMMAND', code: 'malicious' }), null);
    assert.equal(validateInput({ type: '__proto__' }), null);
    assert.equal(validateInput('not an object'), null);
    assert.equal(validateInput(null), null);
  });
});
