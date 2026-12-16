import test from 'node:test';
import assert from 'node:assert/strict';

import {
  hashPassword,
  verifyPassword,
  createPasswordSetupToken,
  hashPasswordSetupToken
} from '../lib/auth/credentials.js';

test('hashes passwords with a unique salted scrypt encoding', async () => {
  const first = await hashPassword('A-long-test-password-2026!');
  const second = await hashPassword('A-long-test-password-2026!');

  assert.notEqual(first, second);
  assert.match(first, /^scrypt\$16384\$8\$1\$[A-Za-z0-9_-]{22}\$[A-Za-z0-9_-]{86}$/);
  assert.equal(await verifyPassword('A-long-test-password-2026!', first), true);
  assert.equal(await verifyPassword('wrong-password', first), false);
});

test('rejects invalid password input during hashing', async () => {
  await assert.rejects(
    hashPassword('short'),
    error => error.message === 'INVALID_PASSWORD' && error.statusCode === 400
  );
  await assert.rejects(hashPassword(null), error => error.message === 'INVALID_PASSWORD');
});

test('fails closed for malformed or unsupported password hashes', async () => {
  assert.equal(await verifyPassword('password', ''), false);
  assert.equal(await verifyPassword('password', 'bcrypt$invalid'), false);
  assert.equal(await verifyPassword('password', 'scrypt$999999999$8$1$x$y'), false);
  assert.equal(await verifyPassword('password', null), false);
});

test('generates high-entropy one-time setup tokens and stores only a SHA-256 digest', () => {
  const first = createPasswordSetupToken();
  const second = createPasswordSetupToken();

  assert.match(first.token, /^[A-Za-z0-9_-]{43}$/);
  assert.match(first.tokenHash, /^[a-f0-9]{64}$/);
  assert.notEqual(first.token, first.tokenHash);
  assert.notEqual(first.token, second.token);
  assert.equal(hashPasswordSetupToken(first.token), first.tokenHash);
});

test('rejects malformed setup tokens before hashing', () => {
  assert.equal(hashPasswordSetupToken(''), null);
  assert.equal(hashPasswordSetupToken('not-a-token'), null);
  assert.equal(hashPasswordSetupToken('x'.repeat(44)), null);
  assert.equal(hashPasswordSetupToken(null), null);
});
