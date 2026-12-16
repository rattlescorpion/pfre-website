import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const VERSION = 1;
const IV_BYTES = 12;
const TAG_BYTES = 16;
const KEY_ENV = 'PFRE_IDENTITY_ENCRYPTION_KEY';

function getKey(encodedKey = process.env[KEY_ENV]) {
  if (typeof encodedKey !== 'string' || !encodedKey.trim()) {
    throw new Error('IDENTITY_ENCRYPTION_NOT_CONFIGURED');
  }
  const normalized = encodedKey.trim();
  const key = Buffer.from(normalized, 'base64');
  if (key.length !== 32 || key.toString('base64') !== normalized) {
    throw new Error('IDENTITY_ENCRYPTION_KEY_INVALID');
  }
  return key;
}

/** AES-256-GCM envelope: version byte | 12-byte IV | 16-byte tag | ciphertext. */
export function encryptIdentityNumber(value, encodedKey) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error('IDENTITY_NUMBER_REQUIRED');
  }
  const key = getKey(encodedKey);
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from('PFRE:identity-document:v1', 'utf8'));
  const ciphertext = Buffer.concat([cipher.update(value.trim(), 'utf8'), cipher.final()]);
  return Buffer.concat([Buffer.from([VERSION]), iv, cipher.getAuthTag(), ciphertext]);
}

/**
 * Server-side decryption primitive only. The caller MUST authorize the user
 * and scope the document lookup to the active organization before calling.
 */
export function decryptIdentityNumber(envelope, encodedKey) {
  if (!Buffer.isBuffer(envelope) || envelope.length < 1 + IV_BYTES + TAG_BYTES + 1) {
    throw new Error('IDENTITY_CIPHERTEXT_INVALID');
  }
  if (envelope[0] !== VERSION) throw new Error('IDENTITY_CIPHERTEXT_VERSION_UNSUPPORTED');
  const key = getKey(encodedKey);
  const iv = envelope.subarray(1, 1 + IV_BYTES);
  const tag = envelope.subarray(1 + IV_BYTES, 1 + IV_BYTES + TAG_BYTES);
  const ciphertext = envelope.subarray(1 + IV_BYTES + TAG_BYTES);
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAAD(Buffer.from('PFRE:identity-document:v1', 'utf8'));
  decipher.setAuthTag(tag);
  try {
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
  } catch {
    throw new Error('IDENTITY_CIPHERTEXT_AUTHENTICATION_FAILED');
  }
}

export function maskIdentityNumber(value) {
  if (typeof value !== 'string' || !value.trim()) return '';
  const normalized = value.trim();
  if (normalized.length <= 4) return '•'.repeat(normalized.length);
  return '•'.repeat(Math.min(10, normalized.length - 4)) + normalized.slice(-4);
}
