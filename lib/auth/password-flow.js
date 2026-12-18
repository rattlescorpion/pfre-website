import crypto from 'node:crypto';
import { getPool } from '../db/pool.js';
import {
  createPasswordSetupToken,
  hashPasswordSetupToken,
  hashPassword,
  verifyPassword
} from './auth/credentials.js';

const COOKIE_NAME = '__Host-pfre_session';
const SESSION_SECONDS = 12 * 60 * 60;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function secureHeaders(res) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
}

function parseBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') {
    try { return JSON.parse(req.body); } catch { return {}; }
  }
  return {};
}

function createSession(email, role = 'admin') {
  const secret = process.env.SESSION_SECRET || '';
  if (secret.length < 32) {
    const error = new Error('SESSION_CONFIGURATION_ERROR');
    error.statusCode = 503;
    throw error;
  }
  const payload = {
    email,
    role: role === 'owner' ? 'owner' : 'admin',
    exp: Math.floor(Date.now() / 1000) + SESSION_SECONDS
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = crypto.createHmac('sha256', secret).update(encoded).digest('base64url');
  return encoded + '.' + signature;
}

function setSessionCookie(res, token) {
  res.setHeader('Set-Cookie', [
    `${COOKIE_NAME}=${token}`,
    'HttpOnly',
    'Secure',
    'SameSite=Lax',
    'Path=/',
    `Max-Age=${SESSION_SECONDS}`
  ].join('; '));
}

async function getMailer() {
  const host = process.env.SMTP_HOST || 'smtp.gmail.com';
  const port = Number(process.env.SMTP_PORT || 587);
  const user = process.env.SMTP_USER || '';
  const pass = String(process.env.SMTP_PASS || '').replace(/\s/g, '');
  if (!user || !pass || !Number.isInteger(port) || port < 1 || port > 65535) return null;
  let nodemailer;
  try { ({ default: nodemailer } = await import('nodemailer')); }
  catch { return null; }
  return nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass },
    connectionTimeout: 8000,
    greetingTimeout: 8000,
    socketTimeout: 12000
  });
}

function baseUrl() {
  const configured = process.env.APP_BASE_URL || process.env.NEXT_PUBLIC_APP_URL;
  if (configured) {
    const parsed = new URL(configured);
    if (parsed.protocol !== 'https:' && parsed.hostname !== 'localhost') {
      throw new Error('APP_BASE_URL_MUST_USE_HTTPS');
    }
    return parsed.origin;
  }
  if (process.env.VERCEL_URL) return 'https://' + process.env.VERCEL_URL;
  throw new Error('APP_BASE_URL_NOT_CONFIGURED');
}

export async function requestPasswordSetup(req, res) {
  secureHeaders(res);
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ success: false, message: 'Method not allowed.' });
  }

  const body = parseBody(req);
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  if (!EMAIL_RE.test(email) || email.length > 254) {
    return res.status(400).json({ success: false, message: 'Enter a valid email address.' });
  }

  const pool = getPool();
  const mailer = await getMailer();
  if (!pool) return res.status(503).json({ success: false, message: 'Account setup is temporarily unavailable.' });
  if (!mailer) return res.status(503).json({ success: false, message: 'Email delivery is not configured yet. Please try again later.' });

  const token = createPasswordSetupToken();
  let user;
  let throttled = false;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const found = await client.query(
      `SELECT id, email, full_name
         FROM app_users
        WHERE lower(email) = $1 AND status = 'active'
        LIMIT 1 FOR UPDATE`,
      [email]
    );
    user = found.rows[0];
    if (user) {
      const recent = await client.query(
        `SELECT created_at FROM app_user_password_setup_tokens
          WHERE user_id=$1 ORDER BY created_at DESC LIMIT 1`,
        [user.id]
      );
      throttled = Boolean(recent.rows[0] && Date.now() - new Date(recent.rows[0].created_at).getTime() < 60000);
    }
    if (user && !throttled) {
      await client.query('DELETE FROM app_user_password_setup_tokens WHERE user_id = $1', [user.id]);
      await client.query(
        `INSERT INTO app_user_password_setup_tokens (user_id, token_hash, expires_at)
         VALUES ($1, $2, NOW() + INTERVAL '30 minutes')`,
        [user.id, token.tokenHash]
      );
    }
    await client.query('COMMIT');
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch {}
    client.release();
    return res.status(503).json({ success: false, message: 'Unable to start account setup.' });
  }
  client.release();

  // Do not reveal whether an email belongs to an account.
  if (!user || throttled) return res.status(200).json({ success: true, message: 'If the account is eligible, setup instructions will be emailed.' });

  try {
    const link = new URL('/set-password.html', baseUrl());
    link.searchParams.set('token', token.token);
    const from = process.env.SMTP_FROM || process.env.SMTP_USER;
    await mailer.sendMail({
      from: { name: process.env.SMTP_FROM_NAME || 'Property Finder Real Estate', address: from },
      to: user.email,
      subject: 'Set your PFRE dashboard password',
      text: `Hello ${user.full_name || 'there'},\n\nUse this one-time link to set your PFRE dashboard password. It expires in 30 minutes:\n${link.toString()}\n\nIf you did not request this, you can ignore this email.`,
      html: `<p>Hello ${String(user.full_name || 'there').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]))},</p><p>Use the secure one-time link below to set your PFRE dashboard password. It expires in 30 minutes.</p><p><a href="${link.toString()}">Set PFRE dashboard password</a></p><p>If you did not request this, you can ignore this email.</p>`
    });
    return res.status(200).json({ success: true, message: 'If the account is eligible, setup instructions will be emailed.' });
  } catch {
    try { await pool.query('DELETE FROM app_user_password_setup_tokens WHERE user_id = $1 AND token_hash = $2', [user.id, token.tokenHash]); } catch {}
    return res.status(503).json({ success: false, message: 'Email delivery is temporarily unavailable.' });
  }
}

export async function completePasswordSetup(req, res) {
  secureHeaders(res);
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ success: false, message: 'Method not allowed.' });
  }
  const body = parseBody(req);
  const tokenHash = hashPasswordSetupToken(body.token);
  if (!tokenHash) return res.status(400).json({ success: false, message: 'The setup link is invalid or expired.' });

  let passwordHash;
  try { passwordHash = await hashPassword(body.password); }
  catch (error) {
    return res.status(error.statusCode || 400).json({
      success: false,
      message: error.message === 'INVALID_PASSWORD'
        ? 'Password must be between 12 and 1024 characters.'
        : 'Unable to set password.'
    });
  }

  const pool = getPool();
  if (!pool) return res.status(503).json({ success: false, message: 'Account setup is temporarily unavailable.' });
  let user;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const found = await client.query(
      `SELECT u.id, u.email
         FROM app_user_password_setup_tokens t
         JOIN app_users u ON u.id = t.user_id
        WHERE t.token_hash = $1
          AND t.expires_at > NOW()
          AND u.status = 'active'
        FOR UPDATE OF t, u`,
      [tokenHash]
    );
    user = found.rows[0];
    if (!user) {
      await client.query('ROLLBACK');
      client.release();
      return res.status(400).json({ success: false, message: 'The setup link is invalid or expired.' });
    }
    await client.query(
      `UPDATE app_users
          SET password_hash = $1,
              email_verified_at = COALESCE(email_verified_at, NOW()),
              updated_at = NOW()
        WHERE id = $2`,
      [passwordHash, user.id]
    );
    await client.query('DELETE FROM app_user_password_setup_tokens WHERE user_id = $1', [user.id]);
    await client.query('COMMIT');
    client.release();
    return res.status(200).json({ success: true, message: 'Password created. You can now sign in.' });
  } catch {
    try { await client.query('ROLLBACK'); } catch {}
    client.release();
    return res.status(503).json({ success: false, message: 'Unable to complete password setup.' });
  }
}

export async function loginWithPassword(req, res) {
  secureHeaders(res);
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ success: false, message: 'Method not allowed.' });
  }
  const body = parseBody(req);
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  if (!EMAIL_RE.test(email) || email.length > 254 || !password || password.length > 1024) {
    return res.status(400).json({ success: false, message: 'Enter a valid email and password.' });
  }

  const pool = getPool();
  if (!pool) return res.status(503).json({ success: false, message: 'Authentication is not configured.' });
  try {
    const found = await pool.query(
      `SELECT id, email, password_hash, status, email_verified_at
         FROM app_users
        WHERE lower(email) = $1
        LIMIT 1`,
      [email]
    );
    const user = found.rows[0];
    if (!user || user.status !== 'active' || !user.password_hash ||
        !user.email_verified_at || !(await verifyPassword(password, user.password_hash))) {
      return res.status(401).json({ success: false, message: 'Invalid email or password.' });
    }

    const membership = await pool.query(
      `SELECT r.role_key
         FROM organization_memberships om
         LEFT JOIN membership_roles mr
           ON mr.membership_id = om.id AND mr.organization_id = om.organization_id
         LEFT JOIN roles r ON r.id = mr.role_id AND r.organization_id = om.organization_id
        WHERE om.user_id = $1 AND om.status = 'active'
        ORDER BY om.created_at ASC`,
      [user.id]
    );
    if (!membership.rowCount) {
      return res.status(403).json({ success: false, message: 'No active organisation access is assigned to this account.' });
    }
    const role = membership.rows.some(row => row.role_key === 'owner') ? 'owner' : 'admin';
    const token = createSession(user.email, role);
    await pool.query('UPDATE app_users SET last_login_at = NOW(), updated_at = NOW() WHERE id = $1', [user.id]);
    setSessionCookie(res, token);
    return res.status(200).json({
      success: true,
      user: { email: user.email, role: role === 'owner' ? 'super_admin' : 'admin' }
    });
  } catch {
    return res.status(503).json({ success: false, message: 'Unable to sign in right now.' });
  }
}
