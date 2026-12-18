import crypto from 'node:crypto';

const MAGIC = Buffer.from('PFREID01', 'ascii');
const NONCE_BYTES = 12;
const TAG_BYTES = 16;
const MAX_KEY_ID_BYTES = 32;
const VERSION = 1;

function configurationError(code) {
  const error = new Error(code);
  error.code = code;
  error.statusCode = 503;
  return error;
}

function readKeyring() {
  let parsed;
  try {
    parsed = JSON.parse(process.env.PFRE_IDENTITY_ENCRYPTION_KEYS || '{}');
  } catch {
    throw configurationError('IDENTITY_ENCRYPTION_KEYRING_INVALID');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw configurationError('IDENTITY_ENCRYPTION_KEYRING_INVALID');
  }

  const keys = new Map();
  for (const [keyId, encoded] of Object.entries(parsed)) {
    if (!keyId || Buffer.byteLength(keyId, 'utf8') > MAX_KEY_ID_BYTES || typeof encoded !== 'string') {
      throw configurationError('IDENTITY_ENCRYPTION_KEYRING_INVALID');
    }
    const key = Buffer.from(encoded, 'base64');
    if (key.length !== 32 || key.toString('base64').replace(/=+$/, '') !== encoded.replace(/=+$/, '')) {
      throw configurationError('IDENTITY_ENCRYPTION_KEYRING_INVALID');
    }
    keys.set(keyId, key);
  }
  return keys;
}

function getActiveKey() {
  const keyId = String(process.env.PFRE_IDENTITY_ENCRYPTION_ACTIVE_KEY_ID || '').trim();
  const keys = readKeyring();
  const key = keys.get(keyId);
  if (!keyId || !key) throw configurationError('IDENTITY_ENCRYPTION_NOT_CONFIGURED');
  return { keyId, key };
}

function associatedData(context) {
  if (typeof context !== 'string' || !/^[a-z][a-z0-9_.-]{2,120}$/i.test(context)) {
    const error = new Error('IDENTITY_ENCRYPTION_CONTEXT_REQUIRED');
    error.code = 'IDENTITY_ENCRYPTION_CONTEXT_REQUIRED';
    error.statusCode = 400;
    throw error;
  }
  return Buffer.from('PFRE_IDENTITY_V1|' + context, 'utf8');
}

/**
 * Encrypts a sensitive identity value using AES-256-GCM.
 * Store the returned bytes only in a BYTEA column. Context must be a stable,
 * non-PII table/column purpose and must be identical during decryption.
 */
export function encryptIdentityValue(value, context) {
  if (typeof value !== 'string' || !value.trim() || value.length > 4096) {
    const error = new Error('IDENTITY_VALUE_INVALID');
    error.code = 'IDENTITY_VALUE_INVALID';
    error.statusCode = 400;
    throw error;
  }
  const aad = associatedData(context);
  const { keyId, key } = getActiveKey();
  const keyIdBytes = Buffer.from(keyId, 'utf8');
  const nonce = crypto.randomBytes(NONCE_BYTES);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, nonce);
  cipher.setAAD(aad);
  const ciphertext = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([
    MAGIC,
    Buffer.from([VERSION, keyIdBytes.length]),
    keyIdBytes,
    nonce,
    tag,
    ciphertext
  ]);
}

/**
 * Decrypts a versioned AES-256-GCM envelope. Keep old key IDs in the keyring
 * until every record encrypted with them has been re-encrypted and verified.
 */
export function decryptIdentityValue(envelope, context) {
  if (!Buffer.isBuffer(envelope) || envelope.length < MAGIC.length + 2 + 1 + NONCE_BYTES + TAG_BYTES) {
    const error = new Error('IDENTITY_CIPHERTEXT_INVALID');
    error.code = 'IDENTITY_CIPHERTEXT_INVALID';
    error.statusCode = 400;
    throw error;
  }
  if (!envelope.subarray(0, MAGIC.length).equals(MAGIC) || envelope[MAGIC.length] !== VERSION) {
    const error = new Error('IDENTITY_CIPHERTEXT_VERSION_UNSUPPORTED');
    error.code = 'IDENTITY_CIPHERTEXT_VERSION_UNSUPPORTED';
    error.statusCode = 400;
    throw error;
  }

  const keyIdLength = envelope[MAGIC.length + 1];
  if (!keyIdLength || keyIdLength > MAX_KEY_ID_BYTES) {
    const error = new Error('IDENTITY_CIPHERTEXT_INVALID');
    error.code = 'IDENTITY_CIPHERTEXT_INVALID';
    error.statusCode = 400;
    throw error;
  }
  const keyIdStart = MAGIC.length + 2;
  const nonceStart = keyIdStart + keyIdLength;
  const tagStart = nonceStart + NONCE_BYTES;
  const ciphertextStart = tagStart + TAG_BYTES;
  if (envelope.length < ciphertextStart) {
    const error = new Error('IDENTITY_CIPHERTEXT_INVALID');
    error.code = 'IDENTITY_CIPHERTEXT_INVALID';
    error.statusCode = 400;
    throw error;
  }

  const keyId = envelope.subarray(keyIdStart, nonceStart).toString('utf8');
  const key = readKeyring().get(keyId);
  if (!key) throw configurationError('IDENTITY_ENCRYPTION_KEY_UNAVAILABLE');

  const nonce = envelope.subarray(nonceStart, tagStart);
  const tag = envelope.subarray(tagStart, ciphertextStart);
  const ciphertext = envelope.subarray(ciphertextStart);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, nonce);
  decipher.setAAD(associatedData(context));
  decipher.setAuthTag(tag);
  try {
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
  } catch {
    const error = new Error('IDENTITY_CIPHERTEXT_AUTHENTICATION_FAILED');
    error.code = 'IDENTITY_CIPHERTEXT_AUTHENTICATION_FAILED';
    error.statusCode = 400;
    throw error;
  }
}

export function maskAccountNumber(value) {
  const digits = String(value || '').replace(/\D/g, '');
  if (!digits) return '';
  return '•'.repeat(Math.max(4, digits.length - 4)) + digits.slice(-4);
}

export function maskHolderName(value) {
  const name = String(value || '').trim().replace(/\\s+/g, ' ');
  if (!name) return '';
  const first = Array.from(name)[0];
  return first + '••••';
}

export function getIdentityEncryptionStatus() {
  try {
    const { keyId } = getActiveKey();
    return { configured: true, activeKeyId: keyId };
  } catch {
    return { configured: false, activeKeyId: null };
  }
}
