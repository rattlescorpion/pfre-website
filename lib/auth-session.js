
/**
 * api/auth/session.js
 * PFRE — Verify the signed authentication cookie
 */

import { getPool } from './db/pool.js';
import { getTenantContext } from './auth/tenant-context.js';
import { verifySignedSession } from './auth/session-verifier.js';

const pool = getPool();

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

  let session;
  try {
    session = verifySignedSession(req);
  } catch {
    return res.status(503).json({
      success: false,
      message: 'Authentication is not configured on the server.'
    });
  }

  if (!session) {
    return res.status(401).json({
      success: false,
      message: 'Your session is invalid or has expired.'
    });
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

  // Keep the existing Production account flow until Production Neon receives the SaaS schema migration.
  if (process.env.VERCEL_ENV === 'production' && process.env.PFRE_SAAS_TENANT_AUTH_ENABLED !== 'true') {
    return res.status(200).json({
      success: true,
      user: {
        email: session.email,
        name: session.legacyRole === 'owner' ? 'PFRE Owner' : session.email,
        role: session.legacyRole === 'owner' ? 'super_admin' : 'admin',
        permissions: session.legacyRole === 'owner' ? ['*'] : []
      }
    });
  }

  try {
    const tenant = await getTenantContext(req);
    return res.status(200).json({
      success: true,
      user: {
        email: tenant.email,
        name: tenant.name || tenant.email,
        role: tenant.legacyRole,
        permissions: tenant.permissions,
        organization: {
          id: tenant.organizationId,
          name: tenant.organizationName,
          slug: tenant.organizationSlug
        }
      }
    });
  } catch (error) {
    const status = error?.statusCode || (
      error?.message === 'DATABASE_NOT_CONFIGURED' ? 503 : 500
    );
    const messages = {
      AUTHENTICATION_REQUIRED: 'Authentication required.',
      ACTIVE_ORGANIZATION_MEMBERSHIP_REQUIRED: 'No active organisation membership was found.',
      ORGANIZATION_SELECTION_REQUIRED: 'Select an organisation to continue.',
      DATABASE_NOT_CONFIGURED: 'PostgreSQL is not configured.'
    };
    return res.status(status).json({
      success: false,
      message: messages[error?.message] || 'Unable to resolve organisation access.'
    });
  }
}