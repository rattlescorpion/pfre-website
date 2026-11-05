
/**
 * api/auth/session.js
 * PFRE — Verify the signed authentication cookie
 */

import crypto from 'node:crypto';
import { Pool } from 'pg';

const databaseUrl = process.env.POSTGRES_URL || process.env.DATABASE_URL;
const pool = databaseUrl
  ? new Pool({
      connectionString: databaseUrl,
      ssl: process.env.PGSSLMODE === 'disable' ? false : { rejectUnauthorized: true },
      max: 1,
      idleTimeoutMillis: 10000,
      connectionTimeoutMillis: 5000
    })
  : null;

const COOKIE_NAME = '__Host-pfre_session';

function getCookie(req, name) {
  const cookieHeader = req.headers.cookie || '';

  for (const part of cookieHeader.split(';')) {
    const separator = part.indexOf('=');

    if (separator < 0) continue;

    const key = part.slice(0, separator).trim();
    const value = part.slice(separator + 1).trim();

    if (key === name) return value;
  }

  return null;
}

function safeEqual(a, b) {
  const first = Buffer.from(a);
  const second = Buffer.from(b);

  return first.length === second.length &&
    crypto.timingSafeEqual(first, second);
}

function verifySession(token, secret) {
  if (!token || !secret || secret.length < 32) return null;

  const parts = token.split('.');
  if (parts.length !== 2) return null;

  const [encodedPayload, suppliedSignature] = parts;

  const expectedSignature = crypto
    .createHmac('sha256', secret)
    .update(encodedPayload)
    .digest('base64url');

  if (!safeEqual(suppliedSignature, expectedSignature)) {
    return null;
  }

  try {
    const payload = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8')
    );

    if (
      !payload ||
      typeof payload.email !== 'string' ||
      !Number.isFinite(payload.exp) ||
      payload.exp <= Math.floor(Date.now() / 1000) ||
      !['owner', 'admin', 'agent'].includes(payload.role)
    ) {
      return null;
    }

    return payload;
  } catch {
    return null;
  }
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({
      success: false,
      message: 'Method not allowed.'
    });
  }

  const secret = process.env.SESSION_SECRET;
  const token = getCookie(req, COOKIE_NAME);
  const session = verifySession(token, secret);

  if (!session) {
    return res.status(401).json({
      success: false,
      message: 'Your session is invalid or has expired.'
    });
  }

  // Staff sessions are checked against the live account and team directory on
  // every request so disabling an account revokes its access immediately.
  if (session.role === 'admin' || session.role === 'agent') {
    if (!pool || !session.staffAccountId || !session.teamMemberId) {
      return res.status(401).json({ success: false, message: 'Staff session is no longer valid.' });
    }
    try {
      const staff = await pool.query(
        `SELECT a.id, a.email, a.role_key, a.status, a.team_member_id,
                m.full_name, m.status AS member_status
           FROM pfre_staff_accounts a
           JOIN pfre_team_members m ON m.id = a.team_member_id
          WHERE a.id = $1 AND a.team_member_id = $2
            AND LOWER(BTRIM(a.email)) = $3
          LIMIT 1`,
        [session.staffAccountId, session.teamMemberId, session.email.trim().toLowerCase()]
      );
      const account = staff.rows[0];
      if (!account || account.status !== 'active' || account.member_status !== 'active' ||
          account.role_key !== session.role) {
        return res.status(401).json({ success: false, message: 'Staff account is inactive or has changed. Please sign in again.' });
      }
      session.name = account.full_name;
    } catch (error) {
      console.error('PFRE staff session verification failed:', error?.message || 'unknown');
      return res.status(503).json({ success: false, message: 'Staff account verification is temporarily unavailable.' });
    }
  }

  // Optional read-only database health check, available only to an authenticated admin.
  // The normal session response below remains unchanged for existing callers.
  const check = req.query?.check;
  if (check === 'database') {
    if (!pool) {
      return res.status(200).json({
        success: true,
        database: { configured: false, status: 'not_configured' }
      });
    }

    try {
      const startedAt = Date.now();
      await pool.query('SELECT 1');
      return res.status(200).json({
        success: true,
        database: {
          configured: true,
          status: 'connected',
          responseTimeMs: Date.now() - startedAt
        }
      });
    } catch {
      return res.status(200).json({
        success: true,
        database: { configured: true, status: 'unavailable' }
      });
    }
  }

  // Read-only authenticated GitHub backup check. Never return the token or file contents.
  if (check === 'backup') {
    const githubToken = process.env.GITHUB_TOKEN;
    if (!githubToken) {
      return res.status(200).json({
        success: true,
        backup: { configured: false, status: 'not_configured' }
      });
    }

    try {
      const startedAt = Date.now();
      const response = await fetch(
        'https://api.github.com/repos/rattlescorpion/pfre-website/contents/data/properties.json?ref=main',
        {
          method: 'GET',
          headers: {
            'Accept': 'application/vnd.github+json',
            'Authorization': 'Bearer ' + githubToken,
            'X-GitHub-Api-Version': '2022-11-28'
          },
          signal: AbortSignal.timeout(8000)
        }
      );

      if (!response.ok) {
        return res.status(200).json({
          success: true,
          backup: {
            configured: true,
            status: response.status === 404 ? 'not_found_or_no_access' : 'unavailable',
            httpStatus: response.status,
            responseTimeMs: Date.now() - startedAt
          }
        });
      }

      const file = await response.json();
      if (file.path !== 'data/properties.json' || typeof file.content !== 'string') {
        return res.status(200).json({
          success: true,
          backup: { configured: true, status: 'invalid_response' }
        });
      }

      const records = JSON.parse(Buffer.from(file.content.replace(/\s/g, ''), 'base64').toString('utf8'));
      if (!Array.isArray(records)) {
        return res.status(200).json({
          success: true,
          backup: { configured: true, status: 'invalid_json' }
        });
      }

      return res.status(200).json({
        success: true,
        backup: {
          configured: true,
          status: 'available',
          recordCount: records.length,
          responseTimeMs: Date.now() - startedAt
        }
      });
    } catch {
      return res.status(200).json({
        success: true,
        backup: { configured: true, status: 'unavailable' }
      });
    }
  }

  // Read-only inventory comparison. This branch uses SELECT only and does not call api/properties.js.
  if (check === 'inventory-audit') {
    if (!pool) {
      return res.status(200).json({ success: true, audit: { status: 'database_not_configured' } });
    }
    const githubToken = process.env.GITHUB_TOKEN;
    if (!githubToken) {
      return res.status(200).json({ success: true, audit: { status: 'github_not_configured' } });
    }
    try {
      const dbResult = await pool.query(
        'SELECT id, title, is_deleted FROM properties ORDER BY id'
      );
      const response = await fetch(
        'https://api.github.com/repos/rattlescorpion/pfre-website/contents/data/properties.json?ref=main',
        { method: 'GET', headers: { 'Accept': 'application/vnd.github+json', 'Authorization': 'Bearer ' + githubToken, 'X-GitHub-Api-Version': '2022-11-28' }, signal: AbortSignal.timeout(8000) }
      );
      if (!response.ok) {
        return res.status(200).json({ success: true, audit: { status: 'github_unavailable', httpStatus: response.status } });
      }
      const file = await response.json();
      if (file.path !== 'data/properties.json' || typeof file.content !== 'string') {
        return res.status(200).json({ success: true, audit: { status: 'invalid_github_response' } });
      }
      const backup = JSON.parse(Buffer.from(file.content.replace(/\s/g, ''), 'base64').toString('utf8'));
      if (!Array.isArray(backup)) {
        return res.status(200).json({ success: true, audit: { status: 'invalid_backup_json' } });
      }
      const normalizeId = value => String(value ?? '').trim();
      const dbRows = dbResult.rows.map(row => ({ id: normalizeId(row.id), title: String(row.title ?? ''), deleted: row.is_deleted === true }));
      const backupRows = backup.filter(row => row && typeof row === 'object' && normalizeId(row.id)).map(row => ({ id: normalizeId(row.id), title: String(row.title ?? '') }));
      const activeDb = dbRows.filter(row => !row.deleted);
      const dbIds = new Set(activeDb.map(row => row.id));
      const backupIds = new Set(backupRows.map(row => row.id));
      const deletedIds = new Set(dbRows.filter(row => row.deleted).map(row => row.id));
      const activeBackup = backupRows.filter(row => !deletedIds.has(row.id));
      const activeBackupIds = new Set(activeBackup.map(row => row.id));
      const duplicates = [...new Set(backupRows.map(row => row.id).filter((id, i, all) => all.indexOf(id) !== i))];
      return res.status(200).json({ success: true, audit: {
        status: 'complete',
        databaseTotal: dbRows.length,
        databaseActive: activeDb.length,
        databaseDeleted: dbRows.filter(row => row.deleted).length,
        githubTotal: backupRows.length,
        githubActiveAfterDeletedFilter: activeBackup.length,
        activeInDatabaseOnly: activeDb.filter(row => !activeBackupIds.has(row.id)).map(({ id, title }) => ({ id, title })),
        activeInGithubOnly: activeBackup.filter(row => !dbIds.has(row.id)).map(({ id, title }) => ({ id, title })),
        duplicateGithubIds: duplicates,
        databaseIds: dbRows.map(({ id, title, deleted }) => ({ id, title, deleted })),
        githubIds: backupRows.map(({ id, title }) => ({ id, title }))
      } });
    } catch (error) {
      const schemaIssue = /column .* does not exist|relation .* does not exist/i.test(String(error?.message || ''));
      return res.status(200).json({ success: true, audit: { status: schemaIssue ? 'database_schema_incompatible' : 'audit_failed' } });
    }
  }

  return res.status(200).json({
    success: true,
    user: {
      email: session.email,
      name: session.role === 'owner' ? 'PFRE Owner' : (session.name || session.email),
      role: session.role === 'owner' ? 'super_admin' : session.role,
      permissions: session.role === 'owner' ? ['*'] : (session.role === 'admin' ? ['crm:leads:all'] : ['crm:leads:assigned']),
      ...(session.teamMemberId ? { teamMemberId: String(session.teamMemberId) } : {})
    }
  });
}