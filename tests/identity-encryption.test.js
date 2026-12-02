import test from 'node:test';
import assert from 'node:assert/strict';
import {
  decryptIdentityNumber,
  encryptIdentityNumber,
  maskIdentityNumber
} from '../lib/security/identity-encryption.js';

const key = Buffer.alloc(32, 7).toString('base64');

test('encrypts and decrypts identity numbers without storing plaintext in the envelope', () => {
  const value = 'ABCDE1234F';
  const encrypted = encryptIdentityNumber(value, key);
  assert.ok(Buffer.isBuffer(encrypted));
  assert.equal(encrypted.includes(Buffer.from(value)), false);
  assert.equal(decryptIdentityNumber(encrypted, key), value);
});

test('uses a fresh nonce for each encryption', () => {
  const first = encryptIdentityNumber('ABCDE1234F', key);
  const second = encryptIdentityNumber('ABCDE1234F', key);
  assert.notDeepEqual(first, second);
});

test('rejects ciphertext tampering and wrong keys', () => {
  const encrypted = encryptIdentityNumber('ABCDE1234F', key);
  const tampered = Buffer.from(encrypted);
  tampered[tampered.length - 1] ^= 1;
  assert.throws(() => decryptIdentityNumber(tampered, key), /AUTHENTICATION_FAILED/);
  assert.throws(() => decryptIdentityNumber(encrypted, Buffer.alloc(32, 8).toString('base64')), /AUTHENTICATION_FAILED/);
});

test('fails closed for missing or malformed keys and empty values', () => {
  assert.throws(() => encryptIdentityNumber('ABCDE1234F', ''), /NOT_CONFIGURED/);
  assert.throws(() => encryptIdentityNumber('ABCDE1234F', 'not-a-key'), /KEY_INVALID/);
  assert.throws(() => encryptIdentityNumber('  ', key), /NUMBER_REQUIRED/);
  assert.throws(() => decryptIdentityNumber(Buffer.from('bad'), key), /CIPHERTEXT_INVALID/);
});

test('masks identity numbers without exposing all digits', () => {
  assert.equal(maskIdentityNumber('ABCDE1234F'), '••••••1234F');
  assert.equal(maskIdentityNumber('123'), '•••');
  assert.equal(maskIdentityNumber(''), '');
});
