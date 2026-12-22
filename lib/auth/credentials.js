import {
  createHash,
  randomBytes,
  scrypt as scryptCallback,
  timingSafeEqual
} from 'node:crypto';
import { promisify } from 'node:util';
import bcrypt from 'bcryptjs';

const scrypt = promisify(scryptCallback);

const SCRYPT_N = 1 << 14;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const KEY_LENGTH = 64;
const MAX_PASSWORD_LENGTH = 1024;
const MAX_BCRYPT_PASSWORD_BYTES = 72;
const MIN_PASSWORD_LENGTH = 12;
const MAX_MEMORY = 64 * 1024 * 1024;
const BCRYPT_ROUNDS = 12;

function assertPassword(password) {
  if (
    typeof password !== 'string' ||
    password.length < MIN_PASSWORD_LENGTH ||
    password.length > MAX_PASSWORD_LENGTH ||
    Buffer.byteLength(password, 'utf8') > MAX_BCRYPT_PASSWORD_BYTES
  ) {
    const error = new Error('INVALID_PASSWORD');
    error.statusCode = 400;
    throw error;
  }
}

export async function hashPassword(password) {
  assertPassword(password);
  // PHP/Laravel's Hash::check accepts standard bcrypt hashes. Use the same
  // interoperable format for every new password written by the website app.
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}

async function verifyLegacyScryptPassword(password, encodedHash) {
  const parts = encodedHash.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;

  const [, nText, rText, pText, saltText, hashText] = parts;
  if (
    nText !== String(SCRYPT_N) ||
    rText !== String(SCRYPT_R) ||
    pText !== String(SCRYPT_P) ||
    !/^[A-Za-z0-9_-]{22}$/.test(saltText) ||
    !/^[A-Za-z0-9_-]{86}$/.test(hashText)
  ) return false;

  try {
    const salt = Buffer.from(saltText, 'base64url');
    const expected = Buffer.from(hashText, 'base64url');
    if (salt.length !== 16 || expected.length !== KEY_LENGTH) return false;

    const actual = Buffer.from(await scrypt(password, salt, KEY_LENGTH, {
      N: SCRYPT_N,
      r: SCRYPT_R,
      p: SCRYPT_P,
      maxmem: MAX_MEMORY
    }));

    return actual.length === expected.length && timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

export async function verifyPassword(password, encodedHash) {
  if (
    typeof password !== 'string' ||
    password.length < 1 ||
    password.length > MAX_PASSWORD_LENGTH ||
    typeof encodedHash !== 'string'
  ) return false;

  // Preserve access for existing website-only scrypt hashes during migration.
  if (encodedHash.startsWith('scrypt$')) {
    return verifyLegacyScryptPassword(password, encodedHash);
  }

  // PHP emits $2y$; bcryptjs expects the equivalent $2b$ identifier.
  if (!/^\$2[aby]\$12\$[./A-Za-z0-9]{53}$/.test(encodedHash) ||
      Buffer.byteLength(password, 'utf8') > MAX_BCRYPT_PASSWORD_BYTES) {
    return false;
  }

  try {
    const compatibleHash = encodedHash.startsWith('$2y$')
      ? '$2b$' + encodedHash.slice(4)
      : encodedHash;
    return await bcrypt.compare(password, compatibleHash);
  } catch {
    return false;
  }
}

export function createPasswordSetupToken() {
  const token = randomBytes(32).toString('base64url');
  const tokenHash = createHash('sha256').update(token, 'utf8').digest('hex');
  return { token, tokenHash };
}

export function hashPasswordSetupToken(token) {
  if (
    typeof token !== 'string' ||
    !/^[A-Za-z0-9_-]{43}$/.test(token)
  ) return null;

  return createHash('sha256').update(token, 'utf8').digest('hex');
}
