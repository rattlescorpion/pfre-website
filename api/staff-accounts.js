import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { Pool } from 'pg';

const scrypt = promisify(crypto.scrypt);
const COOKIE = '__Host-pfre_session';
const SECRET = process.env.SESSION_SECRET || '';
const dbUrl = process.env.POSTGRES_URL || process.env.DATABASE_URL;
const pool = dbUrl ? new Pool({
  connectionString: dbUrl,
  ssl: process.env.PGSSLMODE === 'disable' ? false : { rejectUnauthorized: true },
  max: 2, idleTimeoutMillis: 10000, connectionTimeoutMillis: 5000
}) : null;

function reply(res, status, body) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return res.status(status).json(body);
}
function readSession(req) {
  if (SECRET.length < 32) return null;
  let token = '';
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === COOKIE) token = part.slice(i + 1).trim();
  }
  const pieces = token.split('.');
  if (pieces.length !== 2) return null;
  const expected = crypto.createHmac('sha256', SECRET).update(pieces[0]).digest();
  const supplied = Buffer.from(pieces[1], 'base64url');
  if (supplied.length !== expected.length || !crypto.timingSafeEqual(supplied, expected)) return null;
  try {
    const p = JSON.parse(Buffer.from(pieces[0], 'base64url').toString('utf8'));
    if (!p || typeof p.email !== 'string' || !['owner', 'admin'].includes(p.role) ||
        !Number.isInteger(p.exp) || p.exp <= Math.floor(Date.now() / 1000)) return null;
    return {
      email: p.email.trim().toLowerCase(),
      role: p.role,
      ...(Number.isSafeInteger(p.staffAccountId) && Number.isSafeInteger(p.teamMemberId)
        ? { staffAccountId: p.staffAccountId, teamMemberId: p.teamMemberId }
        : {})
    };
  } catch { return null; }
}
function sameOrigin(req) {
  try {
    const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim().toLowerCase();
    const origin = new URL(req.headers.origin || '');
    return origin.protocol === 'https:' && origin.host.toLowerCase() === host;
  } catch { return false; }
}
function parseBody(req) {
  if (typeof req.body === 'string') {
    try { return JSON.parse(req.body); } catch { return null; }
  }
  return req.body;
}
function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}
async function makePasswordHash(password) {
  const salt = crypto.randomBytes(16);
  const derived = await scrypt(password, salt, 64, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  return 'scrypt$32768$8$1$' + salt.toString('base64url') + '$' + derived.toString('base64url');
}
async function createInvite(req, res, actor, body) {
  const memberId = Number(body?.teamMemberId);
  const role = body?.roleKey === 'admin' ? 'admin' : body?.roleKey === 'agent' ? 'agent' : '';
  if (!Number.isSafeInteger(memberId) || memberId < 1 || !role) {
    return reply(res, 400, { success: false, error: 'Choose a valid team member and staff role.' });
  }
  if (actor.role === 'admin' && role !== 'agent') {
    return reply(res, 403, { success: false, error: 'Admins may invite agents only. Only the Owner may invite an Admin.' });
  }
  const memberResult = await pool.query(
    "SELECT id, full_name, email, status FROM pfre_team_members WHERE id=$1 LIMIT 1",
    [memberId]
  );
  const member = memberResult.rows[0];
  if (!member || member.status !== 'active' || !member.email) {
    return reply(res, 400, { success: false, error: 'The selected team member must be active and have a valid email address.' });
  }
  const email = String(member.email).trim().toLowerCase();
  if (!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email)) {
    return reply(res, 400, { success: false, error: 'The team member email address is invalid.' });
  }
  const token = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashToken(token);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      "UPDATE pfre_staff_invites SET revoked_at=CURRENT_TIMESTAMP WHERE team_member_id=$1 AND used_at IS NULL AND revoked_at IS NULL",
      [memberId]
    );
    await client.query(
      `INSERT INTO pfre_staff_invites
        (team_member_id,email,role_key,token_hash,expires_at,created_by)
       VALUES ($1,$2,$3,$4,CURRENT_TIMESTAMP + INTERVAL '24 hours',$5)`,
      [memberId, email, role, tokenHash, actor.email]
    );
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
  const inviteUrl = 'https://' + host + '/staff-activate.html?token=' + encodeURIComponent(token);
  return reply(res, 201, {
    success: true,
    message: 'Invitation created. Copy the link and send it to the team member using a verified channel.',
    invite: { teamMemberId: String(member.id), name: member.full_name, email, role, expiresInHours: 24, url: inviteUrl }
  });
}
async function acceptInvite(res, body) {
  const token = typeof body?.token === 'string' ? body.token.trim() : '';
  const password = typeof body?.password === 'string' ? body.password : '';
  if (!/^[A-Za-z0-9_-]{40,60}$/.test(token)) return reply(res, 400, { success: false, error: 'The invitation link is invalid or expired.' });
  if (password.length < 12 || password.length > 128) {
    return reply(res, 400, { success: false, error: 'Choose a password between 12 and 128 characters.' });
  }
  const tokenHash = hashToken(token);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await client.query(
      `SELECT i.id, i.team_member_id, i.email, i.role_key, m.status AS member_status,
              LOWER(BTRIM(m.email)) AS member_email
         FROM pfre_staff_invites i
         JOIN pfre_team_members m ON m.id=i.team_member_id
        WHERE i.token_hash=$1 AND i.used_at IS NULL AND i.revoked_at IS NULL
          AND i.expires_at > CURRENT_TIMESTAMP
        FOR UPDATE OF i`,
      [tokenHash]
    );
    const invite = result.rows[0];
    if (!invite || invite.member_status !== 'active' || invite.member_email !== invite.email) {
      await client.query('ROLLBACK');
      return reply(res, 400, { success: false, error: 'The invitation link is invalid, expired, or the team member is inactive.' });
    }

    // Perform the expensive password derivation only after a valid, unused invite
    // has been locked, preventing arbitrary invalid tokens from consuming scrypt CPU.
    const passwordHash = await makePasswordHash(password);
    const emailOwner = await client.query(
      'SELECT team_member_id FROM pfre_staff_accounts WHERE LOWER(BTRIM(email))=$1 AND team_member_id<>$2 LIMIT 1',
      [invite.email, invite.team_member_id]
    );
    if (emailOwner.rows.length) {
      await client.query('ROLLBACK');
      return reply(res, 409, { success: false, error: 'This email address is already linked to another staff account. Contact the administrator.' });
    }
    await client.query(
      `INSERT INTO pfre_staff_accounts
        (team_member_id,email,password_hash,role_key,status,password_changed_at,failed_login_count,locked_until,created_by,updated_by)
       VALUES ($1,$2,$3,$4,'active',CURRENT_TIMESTAMP,0,NULL,'invitation','invitation')
       ON CONFLICT (team_member_id) DO UPDATE SET
         email=EXCLUDED.email, password_hash=EXCLUDED.password_hash, role_key=EXCLUDED.role_key,
         status='active', password_changed_at=CURRENT_TIMESTAMP, failed_login_count=0,
         locked_until=NULL, updated_at=CURRENT_TIMESTAMP, updated_by='invitation'`,
      [invite.team_member_id, invite.email, passwordHash, invite.role_key]
    );
    await client.query('UPDATE pfre_staff_invites SET used_at=CURRENT_TIMESTAMP WHERE id=$1', [invite.id]);
    await client.query('COMMIT');
    return reply(res, 200, { success: true, message: 'Staff account activated. You can now sign in.' });
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
export default async function handler(req, res) {
  if (!pool) return reply(res, 503, { success: false, error: 'PostgreSQL is not configured.' });
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return reply(res, 405, { success: false, error: 'Method not allowed.' });
  }
  const body = parseBody(req);
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return reply(res, 400, { success: false, error: 'A valid JSON request is required.' });
  }
  const action = String(body.action || '');
  if (action === 'accept') {
    try { return await acceptInvite(res, body); }
    catch (error) {
      console.error('PFRE staff invitation acceptance failed:', error?.message || 'unknown');
      return reply(res, 500, { success: false, error: 'The invitation could not be completed. Please contact the administrator.' });
    }
  }
  if (action !== 'create') return reply(res, 400, { success: false, error: 'Unknown staff account action.' });
  const actor = readSession(req);
  if (!actor) return reply(res, 401, { success: false, error: 'Owner or Admin sign-in is required.' });
  if (!sameOrigin(req)) return reply(res, 403, { success: false, error: 'Cross-origin requests are not allowed.' });
  if (actor.role === 'admin') {
    if (!pool || !actor.staffAccountId || !actor.teamMemberId) {
      return reply(res, 401, { success: false, error: 'Admin staff session is no longer valid.' });
    }
    try {
      const liveAdmin = await pool.query(
        `SELECT a.id FROM pfre_staff_accounts a
           JOIN pfre_team_members m ON m.id=a.team_member_id
          WHERE a.id=$1 AND a.team_member_id=$2
            AND LOWER(BTRIM(a.email))=$3 AND a.role_key='admin'
            AND a.status='active' AND m.status='active'
          LIMIT 1`,
        [actor.staffAccountId, actor.teamMemberId, actor.email]
      );
      if (!liveAdmin.rows.length) {
        return reply(res, 401, { success: false, error: 'Admin account is inactive or has changed. Please sign in again.' });
      }
    } catch (error) {
      console.error('PFRE staff inviter verification failed:', error?.message || 'unknown');
      return reply(res, 503, { success: false, error: 'Admin account verification is temporarily unavailable.' });
    }
  }
  try { return await createInvite(req, res, actor, body); }
  catch (error) {
    console.error('PFRE staff invitation creation failed:', error?.message || 'unknown');
    return reply(res, 500, { success: false, error: 'The invitation could not be created. Check the Team Directory and database migrations.' });
  }
}
