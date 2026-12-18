import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  encryptIdentityValue,
  decryptIdentityValue,
  maskAccountNumber,
  maskHolderName,
  getIdentityEncryptionStatus
} from '../lib/security/identity-encryption.js';

test('identity encryption authenticates ciphertext and binds it to a field context', () => {
  const previous = {
    keys: process.env.PFRE_IDENTITY_ENCRYPTION_KEYS,
    active: process.env.PFRE_IDENTITY_ENCRYPTION_ACTIVE_KEY_ID
  };
  try {
    const key = crypto.randomBytes(32).toString('base64');
    process.env.PFRE_IDENTITY_ENCRYPTION_KEYS = JSON.stringify({ 'test-2026': key });
    process.env.PFRE_IDENTITY_ENCRYPTION_ACTIVE_KEY_ID = 'test-2026';

    const encrypted = encryptIdentityValue('0123456789012345', 'financial_accounts.account_number');
    assert.ok(Buffer.isBuffer(encrypted));
    assert.notEqual(encrypted.toString('utf8').includes('0123456789012345'), true);
    assert.equal(decryptIdentityValue(encrypted, 'financial_accounts.account_number'), '0123456789012345');
    assert.throws(
      () => decryptIdentityValue(encrypted, 'financial_account_holders.holder_name'),
      /AUTHENTICATION_FAILED/
    );

    const tampered = Buffer.from(encrypted);
    tampered[tampered.length - 1] ^= 1;
    assert.throws(
      () => decryptIdentityValue(tampered, 'financial_accounts.account_number'),
      /AUTHENTICATION_FAILED/
    );
  } finally {
    if (previous.keys === undefined) delete process.env.PFRE_IDENTITY_ENCRYPTION_KEYS;
    else process.env.PFRE_IDENTITY_ENCRYPTION_KEYS = previous.keys;
    if (previous.active === undefined) delete process.env.PFRE_IDENTITY_ENCRYPTION_ACTIVE_KEY_ID;
    else process.env.PFRE_IDENTITY_ENCRYPTION_ACTIVE_KEY_ID = previous.active;
  }
});

test('identity encryption supports decrypting with a retained old key after rotation', () => {
  const previous = {
    keys: process.env.PFRE_IDENTITY_ENCRYPTION_KEYS,
    active: process.env.PFRE_IDENTITY_ENCRYPTION_ACTIVE_KEY_ID
  };
  try {
    const oldKey = crypto.randomBytes(32).toString('base64');
    const newKey = crypto.randomBytes(32).toString('base64');
    process.env.PFRE_IDENTITY_ENCRYPTION_KEYS = JSON.stringify({ old: oldKey, current: newKey });
    process.env.PFRE_IDENTITY_ENCRYPTION_ACTIVE_KEY_ID = 'old';
    const encrypted = encryptIdentityValue('Holder Name', 'sim_subscriptions.registered_holder_name');
    process.env.PFRE_IDENTITY_ENCRYPTION_ACTIVE_KEY_ID = 'current';
    assert.equal(decryptIdentityValue(encrypted, 'sim_subscriptions.registered_holder_name'), 'Holder Name');
    assert.equal(decryptIdentityValue(
      encryptIdentityValue('New Holder', 'sim_subscriptions.registered_holder_name'),
      'sim_subscriptions.registered_holder_name'
    ), 'New Holder');
  } finally {
    if (previous.keys === undefined) delete process.env.PFRE_IDENTITY_ENCRYPTION_KEYS;
    else process.env.PFRE_IDENTITY_ENCRYPTION_KEYS = previous.keys;
    if (previous.active === undefined) delete process.env.PFRE_IDENTITY_ENCRYPTION_ACTIVE_KEY_ID;
    else process.env.PFRE_IDENTITY_ENCRYPTION_ACTIVE_KEY_ID = previous.active;
  }
});

test('sensitive identity masking never returns the full account number or holder name', () => {
  assert.equal(maskAccountNumber('1234 5678 9012'), '••••••••9012');
  assert.equal(maskHolderName('Saurav Ganesh Chowdhury'), 'S••••');
  assert.equal(getIdentityEncryptionStatus().configured, false);
});

test('identity encryption rejects missing context and malformed values', () => {
  assert.throws(() => encryptIdentityValue('123456', ''), /CONTEXT_REQUIRED/);
  assert.throws(() => encryptIdentityValue('   ', 'financial_accounts.account_number'), /VALUE_INVALID/);
});
