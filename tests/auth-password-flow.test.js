import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const flow = await readFile(new URL('../lib/auth/password-flow.js', import.meta.url), 'utf8');
const routes = await readFile(new URL('../api/auth/[action].js', import.meta.url), 'utf8');
const credentials = await readFile(new URL('../lib/auth/credentials.js', import.meta.url), 'utf8');
const packageJson = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));

test('password setup uses existing active accounts and opaque one-time links', () => {
  assert.match(flow, /FROM app_users[\s\S]*status = 'active'/);
  assert.match(flow, /app_user_password_setup_tokens/);
  assert.match(flow, /INTERVAL '30 minutes'/);
  assert.match(flow, /hashPasswordSetupToken/);
  assert.match(flow, /email_verified_at = COALESCE\(email_verified_at, NOW\(\)\)/);
  assert.doesNotMatch(flow, /INSERT INTO app_users/);
});

test('new password hashes are interoperable with Laravel bcrypt while legacy scrypt remains verifiable', () => {
  assert.equal(typeof packageJson.dependencies.bcryptjs, 'string');
  assert.match(credentials, /bcrypt\.hash\(password, BCRYPT_ROUNDS\)/);
  assert.match(credentials, /bcrypt\.compare\(password, compatibleHash\)/);
  assert.match(credentials, /verifyLegacyScryptPassword/);
  assert.match(credentials, /\$2y\$/);
  assert.match(flow, /password_hash = \$1/);
  assert.match(flow, /token_hash/);
});

test('password setup never stores plaintext password or raw setup token', () => {
  assert.match(credentials, /createHash\('sha256'\)/);
  assert.match(flow, /password_hash = \$1/);
  assert.match(flow, /token_hash/);
});

test('consolidated authentication function exposes setup and completion actions', () => {
  assert.match(routes, /request-password-setup/);
  assert.match(routes, /complete-password-setup/);
  assert.match(routes, /login: loginHandler/);
});

test('password flow module resolves its database and mail dependencies', async () => {
  const module = await import('../lib/auth/password-flow.js');
  assert.equal(typeof module.requestPasswordSetup, 'function');
  assert.equal(typeof module.completePasswordSetup, 'function');
  assert.equal(typeof module.loginWithPassword, 'function');
});
