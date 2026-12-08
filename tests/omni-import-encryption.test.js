import test from 'node:test';
import assert from 'node:assert/strict';
import {
  decryptOmniImportPayload,
  encryptOmniImportPayload,
  getOmniImportKeyVersion
} from '../lib/security/omni-import-encryption.js';

const key = Buffer.alloc(32, 19).toString('base64');
const context = {
  organizationId: '11111111-1111-4111-8111-111111111111',
  sourceType: 'android_contacts_vcf',
  itemType: 'contact',
  fingerprint: 'a'.repeat(64),
  keyVersion: 'test-v1'
};

test('encrypts and decrypts a staged payload using authenticated tenant/source context', () => {
  const payload = { name: 'Private Contact', phones: [{ number: '+919876543210' }] };
  const { envelope, keyVersion } = encryptOmniImportPayload(payload, context, key);
  assert.equal(keyVersion, 'test-v1');
  assert.ok(Buffer.isBuffer(envelope));
  assert.equal(envelope.includes(Buffer.from('Private Contact')), false);
  assert.deepEqual(decryptOmniImportPayload(envelope, context, key), payload);
});

test('rejects ciphertext if the organisation, source or fingerprint context changes', () => {
  const { envelope } = encryptOmniImportPayload({ message: 'private' }, context, key);
  assert.throws(() => decryptOmniImportPayload(envelope, {
    ...context,
    organizationId: '22222222-2222-4222-8222-222222222222'
  }, key), /AUTHENTICATION_FAILED/);
  assert.throws(() => decryptOmniImportPayload(envelope, {
    ...context,
    fingerprint: 'b'.repeat(64)
  }, key), /AUTHENTICATION_FAILED/);
});

test('uses fresh nonces and fails closed when the dedicated import key is absent or invalid', () => {
  const first = encryptOmniImportPayload({ value: 1 }, context, key).envelope;
  const second = encryptOmniImportPayload({ value: 1 }, context, key).envelope;
  assert.notDeepEqual(first, second);
  assert.throws(() => encryptOmniImportPayload({ value: 1 }, context, ''), /NOT_CONFIGURED/);
  assert.throws(() => encryptOmniImportPayload({ value: 1 }, context, 'not-a-key'), /KEY_INVALID/);
});

test('validates the configured key-version label', () => {
  assert.equal(getOmniImportKeyVersion('key-2026-12'), 'key-2026-12');
  assert.throws(() => getOmniImportKeyVersion('bad version'), /KEY_VERSION_INVALID/);
});
