import test from 'node:test';
import assert from 'node:assert/strict';
import {
  IDENTITY_REVEAL_MAX_SUCCESSES,
  IDENTITY_REVEAL_WINDOW_MINUTES,
  isIdentityRevealRateLimited
} from '../lib/security/identity-reveal-rate-limit.js';

test('identity reveal policy is five successful reveals per ten minutes', () => {
  assert.equal(IDENTITY_REVEAL_MAX_SUCCESSES, 5);
  assert.equal(IDENTITY_REVEAL_WINDOW_MINUTES, 10);
});

test('allows the first four successful reveals', () => {
  for (let count = 0; count < 5; count += 1) {
    assert.equal(isIdentityRevealRateLimited(count), false);
  }
});

test('blocks the next reveal after five successful reveals in the window', () => {
  assert.equal(isIdentityRevealRateLimited(5), true);
  assert.equal(isIdentityRevealRateLimited(6), true);
});
