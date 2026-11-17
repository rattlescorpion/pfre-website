import crypto from 'node:crypto';

export const SESSION_COOKIE_NAME = '__Host-pfre_session';

function getCookie(req, name) {
  for (const part of String(req.headers?.cookie || '').split(';')) {
    const index = part.indexOf('=');
    if (index < 0) continue;
    if (part.slice(0, index).trim() === name) return part.slice(index + 1).trim();
  }
  return null;
}

function safeEqual(first, second) {
  const a = Buffer.from(String(first));
  const b = Buffer.from(String(second));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function verifySignedSession(req) {
  const secret = process.env.SESSION_SECRET || '';
  if (secret.length < 32) {
    const error = new Error('SESSION_CONFIGURATION_ERROR');
    error.statusCode = 503;
    throw error;
  }

  const token = getCookie(req, SESSION_COOKIE_NAME);
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;

  const [encodedPayload, suppliedSignature] = parts;
  const expectedSignature = crypto.createHmac('sha256', secret)
    .update(encodedPayload)
    .digest('base64url');

  if (!safeEqual(suppliedSignature, expectedSignature)) return null;

  try {
    const session = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8'));
    if (
      !session ||
      typeof session.email !== 'string' ||
      !session.email.trim() ||
      !Number.isFinite(session.exp) ||
      session.exp <= Math.floor(Date.now() / 1000) ||
      !['owner', 'admin'].includes(session.role)
    ) return null;
    return { email: session.email.trim().toLowerCase(), legacyRole: session.role, expiresAt: session.exp };
  } catch {
    return null;
  }
}
