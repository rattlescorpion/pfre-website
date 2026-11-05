/**
 * PFRE owner and staff login.
 * Staff password format: scrypt$N$r$p$saltBase64url$hashBase64url
 */
import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { Pool } from 'pg';

const scrypt = promisify(crypto.scrypt);
const COOKIE_NAME = '__Host-pfre_session';
const SESSION_SECONDS = 12 * 60 * 60;
const pool = (process.env.POSTGRES_URL || process.env.DATABASE_URL)
  ? new Pool({ connectionString: process.env.POSTGRES_URL || process.env.DATABASE_URL,
      ssl: process.env.PGSSLMODE === 'disable' ? false : { rejectUnauthorized: true },
      max: 1, idleTimeoutMillis: 10000, connectionTimeoutMillis: 5000 })
  : null;

function safeEqual(a, b) {
  const first = Buffer.from(String(a));
  const second = Buffer.from(String(b));
  return first.length === second.length && crypto.timingSafeEqual(first, second);
}
function setSecurityHeaders(res) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
}
function createSignedSession(user, secret) {
  const payload = {
    email: user.email,
    role: user.role,
    ...(user.teamMemberId ? { teamMemberId: user.teamMemberId } : {}),
    ...(user.staffAccountId ? { staffAccountId: user.staffAccountId } : {}),
    exp: Math.floor(Date.now() / 1000) + SESSION_SECONDS
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = crypto.createHmac('sha256', secret).update(encodedPayload).digest('base64url');
  return encodedPayload + '.' + signature;
}
async function verifyScrypt(password, encoded) {
  if (typeof encoded !== 'string' || encoded.length > 512) return false;
  const parts = encoded.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const N = Number(parts[1]), r = Number(parts[2]), p = Number(parts[3]);
  if (!Number.isInteger(N) || N < 16384 || N > 65536 || (N & (N - 1)) !== 0 ||
      !Number.isInteger(r) || r < 1 || r > 8 || !Number.isInteger(p) || p < 1 || p > 2) return false;
  let salt, expected;
  try {
    salt = Buffer.from(parts[4], 'base64url');
    expected = Buffer.from(parts[5], 'base64url');
  } catch { return false; }
  if (salt.length < 16 || salt.length > 64 || expected.length < 32 || expected.length > 64) return false;
  try {
    const actual = await scrypt(password, salt, expected.length, { N, r, p, maxmem: 128 * N * r + 1024 * 1024 });
    return crypto.timingSafeEqual(actual, expected);
  } catch { return false; }
}
function setSessionCookie(res, user, secret) {
  const token = createSignedSession(user, secret);
  res.setHeader('Set-Cookie', [
    COOKIE_NAME + '=' + token, 'HttpOnly', 'Secure', 'SameSite=Lax', 'Path=/', 'Max-Age=' + SESSION_SECONDS
  ].join('; '));
}
async function staffLogin(email, password) {
  if (!pool) return null;
  const result = await pool.query(
    `SELECT a.id, a.team_member_id, a.email, a.password_hash, a.role_key, a.status,
            a.failed_login_count, a.locked_until, m.full_name, m.status AS member_status
       FROM pfre_staff_accounts a
       JOIN pfre_team_members m ON m.id = a.team_member_id
      WHERE LOWER(BTRIM(a.email)) = $1
      LIMIT 1`,
    [email]
  );
  const account = result.rows[0];
  if (!account || account.status !== 'active' || account.member_status !== 'active') return null;
  if (account.locked_until && new Date(account.locked_until).getTime() > Date.now()) return null;
  const valid = await verifyScrypt(password, account.password_hash);
  if (!valid) {
    const failures = Number(account.failed_login_count || 0) + 1;
    await pool.query(
      `UPDATE pfre_staff_accounts
          SET failed_login_count = CASE WHEN $2 >= 5 THEN 0 ELSE $2 END,
              locked_until = CASE WHEN $2 >= 5 THEN CURRENT_TIMESTAMP + INTERVAL '15 minutes' ELSE locked_until END,
              updated_at = CURRENT_TIMESTAMP
        WHERE id = $1`,
      [account.id, failures]
    );
    return null;
  }
  await pool.query(
    `UPDATE pfre_staff_accounts
        SET failed_login_count = 0, locked_until = NULL, last_login_at = CURRENT_TIMESTAMP,
            updated_at = CURRENT_TIMESTAMP
      WHERE id = $1`,
    [account.id]
  );
  return {
    email: String(account.email).trim().toLowerCase(),
    name: account.full_name,
    role: account.role_key,
    teamMemberId: String(account.team_member_id),
    staffAccountId: String(account.id)
  };
}

export default async function handler(req, res) {
  setSecurityHeaders(res);
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ success: false, message: 'Method not allowed.' });
  }
  const sessionSecret = process.env.SESSION_SECRET;
  if (!sessionSecret || sessionSecret.length < 32) {
    return res.status(503).json({ success: false, message: 'Server authentication is not configured.' });
  }
  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = null; } }
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body?.password === 'string' ? body.password : '';
  if (!email || !password || email.length > 254 || password.length > 1024) {
    return res.status(400).json({ success: false, message: 'Enter a valid email and password.' });
  }

  // Preserve the existing owner login; staff credentials are checked only after owner mismatch.
  const adminEmail = process.env.ADMIN_EMAIL || '';
  const adminPassword = process.env.ADMIN_PASSWORD || '';
  if (adminEmail && adminPassword && safeEqual(email, adminEmail.trim().toLowerCase()) && safeEqual(password, adminPassword)) {
    const user = { email, name: 'PFRE Owner', role: 'owner' };
    setSessionCookie(res, user, sessionSecret);
    return res.status(200).json({ success: true, user: { name: user.name, email, role: 'super_admin', permissions: ['*'] } });
  }

  if (!pool) return res.status(401).json({ success: false, message: 'Invalid email or password.' });
  try {
    const user = await staffLogin(email, password);
    if (!user) return res.status(401).json({ success: false, message: 'Invalid email or password.' });
    setSessionCookie(res, user, sessionSecret);
    return res.status(200).json({
      success: true,
      user: {
        name: user.name, email: user.email,
        role: user.role === 'admin' ? 'admin' : 'agent',
        permissions: user.role === 'admin' ? ['crm:leads:all'] : ['crm:leads:assigned'],
        teamMemberId: user.teamMemberId
      }
    });
  } catch (error) {
    console.error('PFRE staff login unavailable:', error?.message || 'unknown');
    return res.status(503).json({ success: false, message: 'Staff login is temporarily unavailable. Contact the system administrator.' });
  }
}
