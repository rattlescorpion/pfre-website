import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const VERSION = 1;
const IV_BYTES = 12;
const TAG_BYTES = 16;
const KEY_ENV = 'OMNI_IMPORT_ENCRYPTION_KEY';
const KEY_VERSION_ENV = 'OMNI_IMPORT_ENCRYPTION_KEY_VERSION';

function readKey(encodedKey = process.env[KEY_ENV]) {
  if (typeof encodedKey !== 'string' || !encodedKey.trim()) {
    throw new Error('OMNI_IMPORT_ENCRYPTION_NOT_CONFIGURED');
  }
  const normalized = encodedKey.trim();
  const key = Buffer.from(normalized, 'base64');
  if (key.length !== 32 || key.toString('base64') !== normalized) {
    throw new Error('OMNI_IMPORT_ENCRYPTION_KEY_INVALID');
  }
  return key;
}

function associatedData(context) {
  const { organizationId, sourceType, itemType, fingerprint, keyVersion } = context || {};
  if (![organizationId, sourceType, itemType, fingerprint, keyVersion].every(v => typeof v === 'string' && v.length > 0)) {
    throw new Error('OMNI_IMPORT_ENCRYPTION_CONTEXT_INVALID');
  }
  return Buffer.from(
    `OMNI:import:v${VERSION}:${keyVersion}:${organizationId}:${sourceType}:${itemType}:${fingerprint}`,
    'utf8'
  );
}

export function getOmniImportKeyVersion(value = process.env[KEY_VERSION_ENV]) {
  const version = typeof value === 'string' && value.trim() ? value.trim() : 'v1';
  if (!/^[A-Za-z0-9._-]{1,80}$/.test(version)) {
    throw new Error('OMNI_IMPORT_ENCRYPTION_KEY_VERSION_INVALID');
  }
  return version;
}

/** AES-256-GCM envelope: version byte | 12-byte nonce | 16-byte tag | ciphertext. */
export function encryptOmniImportPayload(payload, context, encodedKey) {
  const key = readKey(encodedKey);
  const keyVersion = context?.keyVersion || getOmniImportKeyVersion();
  const aadContext = { ...context, keyVersion };
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(associatedData(aadContext));
  const plaintext = Buffer.from(JSON.stringify(payload), 'utf8');
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  return {
    envelope: Buffer.concat([Buffer.from([VERSION]), iv, cipher.getAuthTag(), ciphertext]),
    keyVersion
  };
}

/** Server-side review/commit primitive. Authorize and tenant-scope the row first. */
export function decryptOmniImportPayload(envelope, context, encodedKey) {
  if (!Buffer.isBuffer(envelope) || envelope.length < 1 + IV_BYTES + TAG_BYTES + 1) {
    throw new Error('OMNI_IMPORT_CIPHERTEXT_INVALID');
  }
  if (envelope[0] !== VERSION) throw new Error('OMNI_IMPORT_CIPHERTEXT_VERSION_UNSUPPORTED');
  const key = readKey(encodedKey);
  const iv = envelope.subarray(1, 1 + IV_BYTES);
  const tag = envelope.subarray(1 + IV_BYTES, 1 + IV_BYTES + TAG_BYTES);
  const ciphertext = envelope.subarray(1 + IV_BYTES + TAG_BYTES);
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAAD(associatedData(context));
  decipher.setAuthTag(tag);
  try {
    const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
    return JSON.parse(plaintext);
  } catch {
    throw new Error('OMNI_IMPORT_CIPHERTEXT_AUTHENTICATION_FAILED');
  }
}
