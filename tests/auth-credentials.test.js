import test from 'node:test';
import assert from 'node:assert/strict';
import { scrypt as scryptCallback, randomBytes } from 'node:crypto';
import { promisify } from 'node:util';

import {
  hashPassword,
  verifyPassword,
  createPasswordSetupToken,
  hashPasswordSetupToken
} from '../lib/auth/credentials.js';

const scrypt = promisify(scryptCallback);

test('creates Laravel-compatible bcrypt hashes for new shared passwords', async () => {
  const password = 'A-long-test-password-2026!';
  const first = await hashPassword(password);
  const second = await hashPassword(password);

  assert.notEqual(first, second);
  assert.match(first, /^\$2[aby]\$12\$[./A-Za-z0-9]{53}$/);
  assert.equal(await verifyPassword(password, first), true);
  assert.equal(await verifyPassword('wrong-password', first), false);
});

test('verifies PHP Laravel $2y bcrypt hashes', async () => {
  const password = 'A-long-test-password-2026!';
  const bcryptHash = await hashPassword(password);
  const phpHash = '$2y$' + bcryptHash.slice(4);

  assert.equal(await verifyPassword(password, phpHash), true);
  assert.equal(await verifyPassword('wrong-password', phpHash), false);
});

test('continues verifying legacy website scrypt hashes during migration', async () => {
  const password = 'Legacy-password-2026!';
  const salt = randomBytes(16);
  const derived = await scrypt(password, salt, 64, {
    N: 1 << 14, r: 8, p: 1, maxmem: 64 * 1024 * 1024
  });
  const legacyHash = [
    'scrypt', 1 << 14, 8, 1,
    salt.toString('base64url'),
    Buffer.from(derived).toString('base64url')
  ].join('$');

  assert.equal(await verifyPassword(password, legacyHash), true);
  assert.equal(await verifyPassword('wrong-password', legacyHash), false);
});

test('rejects invalid password input and bcrypt passwords longer than 72 UTF-8 bytes', async () => {
  await assert.rejects(
    hashPassword('short'),
    error => error.message === 'INVALID_PASSWORD' && error.statusCode === 400
  );
  await assert.rejects(hashPassword(null), error => error.message === 'INVALID_PASSWORD');
  await assert.rejects(
    hashPassword('a'.repeat(73)),
    error => error.message === 'INVALID_PASSWORD' && error.statusCode === 400
  );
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
