import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';

import {
  SESSION_COOKIE_NAME,
  verifySignedSession
} from '../lib/auth/session-verifier.js';

const SECRET = 'test-only-session-secret-with-at-least-32-characters';

function makeRequest(payload, secret = SECRET) {
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = createHmac('sha256', secret)
    .update(encoded)
    .digest('base64url');

  return {
    headers: {
      cookie: `${SESSION_COOKIE_NAME}=${encoded}.${signature}`
    }
  };
}

test('accepts a correctly signed, unexpired owner session', () => {
  process.env.SESSION_SECRET = SECRET;
  const session = verifySignedSession(makeRequest({
    email: 'Owner@Example.com',
    role: 'owner',
    exp: Math.floor(Date.now() / 1000) + 300
  }));

  assert.deepEqual(session, {
    email: 'owner@example.com',
    legacyRole: 'owner',
    expiresAt: session.expiresAt
  });
  assert.ok(session.expiresAt > Math.floor(Date.now() / 1000));
});

test('accepts a correctly signed administrator session', () => {
  process.env.SESSION_SECRET = SECRET;
  const session = verifySignedSession(makeRequest({
    email: 'admin@example.com',
    role: 'admin',
    exp: Math.floor(Date.now() / 1000) + 300
  }));

  assert.equal(session.email, 'admin@example.com');
  assert.equal(session.legacyRole, 'admin');
});

test('rejects a missing session cookie', () => {
  process.env.SESSION_SECRET = SECRET;
  assert.equal(verifySignedSession({ headers: { cookie: '' } }), null);
});

test('rejects a tampered signature', () => {
  process.env.SESSION_SECRET = SECRET;
  const req = makeRequest({
    email: 'owner@example.com',
    role: 'owner',
    exp: Math.floor(Date.now() / 1000) + 300
  });
  req.headers.cookie = req.headers.cookie.replace(/.$/, 'x');

  assert.equal(verifySignedSession(req), null);
});

test('rejects an expired session', () => {
  process.env.SESSION_SECRET = SECRET;
  assert.equal(verifySignedSession(makeRequest({
    email: 'owner@example.com',
    role: 'owner',
    exp: Math.floor(Date.now() / 1000) - 1
  })), null);
});

test('rejects unsupported roles even with a valid signature', () => {
  process.env.SESSION_SECRET = SECRET;
  assert.equal(verifySignedSession(makeRequest({
    email: 'member@example.com',
    role: 'super_admin',
    exp: Math.floor(Date.now() / 1000) + 300
  })), null);
});

test('rejects malformed signed payloads', () => {
  process.env.SESSION_SECRET = SECRET;
  const encoded = Buffer.from('not-json').toString('base64url');
  const signature = createHmac('sha256', SECRET)
    .update(encoded)
    .digest('base64url');

  assert.equal(verifySignedSession({
    headers: { cookie: `${SESSION_COOKIE_NAME}=${encoded}.${signature}` }
  }), null);
});

test('fails closed when the session secret is missing or too short', () => {
  const previous = process.env.SESSION_SECRET;
  try {
    process.env.SESSION_SECRET = 'too-short';
    assert.throws(
      () => verifySignedSession({ headers: { cookie: '' } }),
      error => error.message === 'SESSION_CONFIGURATION_ERROR' && error.statusCode === 503
    );
  } finally {
    if (previous === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = previous;
  }
});
