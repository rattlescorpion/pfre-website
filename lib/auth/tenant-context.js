import { getPool } from '../db/pool.js';
import { verifySignedSession } from './session-verifier.js';

export async function getTenantContext(req) {
  const session = verifySignedSession(req);
  if (!session) {
    const error = new Error('AUTHENTICATION_REQUIRED');
    error.statusCode = 401;
    throw error;
  }

  const pool = getPool();
  if (!pool) {
    const error = new Error('DATABASE_NOT_CONFIGURED');
    error.statusCode = 503;
    throw error;
  }

  const result = await pool.query(
    `
      SELECT
        au.id AS user_id,
        au.email,
        au.full_name,
        om.id AS membership_id,
        om.organization_id,
        o.name AS organization_name,
        o.slug AS organization_slug,
        array_remove(array_agg(DISTINCT r.role_key), NULL) AS role_keys,
        COALESCE(
          array_agg(DISTINCT p.permission_key)
            FILTER (WHERE p.permission_key IS NOT NULL),
          ARRAY[]::varchar[]
        ) AS permissions
      FROM app_users au
      JOIN organization_memberships om
        ON om.user_id = au.id
       AND om.status = 'active'
      JOIN organizations o
        ON o.id = om.organization_id
       AND o.status = 'active'
      LEFT JOIN membership_roles mr
        ON mr.membership_id = om.id
       AND mr.organization_id = om.organization_id
      LEFT JOIN roles r
        ON r.id = mr.role_id
       AND r.organization_id = om.organization_id
      LEFT JOIN role_permissions rp
        ON rp.role_id = r.id
      LEFT JOIN permissions p
        ON p.id = rp.permission_id
       AND (
         p.module_key IS NULL
         OR EXISTS (
           SELECT 1
           FROM organization_modules org_module
           JOIN platform_modules platform_module
             ON platform_module.id = org_module.module_id
           WHERE org_module.organization_id = om.organization_id
             AND org_module.is_enabled = TRUE
             AND platform_module.is_active = TRUE
             AND platform_module.module_key = p.module_key
         )
       )
      WHERE lower(au.email) = $1
        AND au.status = 'active'
      GROUP BY au.id, au.email, au.full_name, om.id, om.organization_id,
               o.name, o.slug
      ORDER BY om.created_at ASC
    `,
    [session.email]
  );

  if (!result.rowCount) {
    const error = new Error('ACTIVE_ORGANIZATION_MEMBERSHIP_REQUIRED');
    error.statusCode = 403;
    throw error;
  }

  if (result.rowCount > 1) {
    const error = new Error('ORGANIZATION_SELECTION_REQUIRED');
    error.statusCode = 409;
    throw error;
  }

  const row = result.rows[0];
  const roleKeys = Array.isArray(row.role_keys) ? row.role_keys : [];
  const roleKey = roleKeys.includes('owner') ? 'owner'
    : roleKeys.includes('admin') ? 'admin'
    : roleKeys[0] || 'member';
  return {
    userId: row.user_id,
    email: row.email,
    name: row.full_name,
    membershipId: row.membership_id,
    organizationId: row.organization_id,
    organizationName: row.organization_name,
    organizationSlug: row.organization_slug,
    roleKey,
    legacyRole: roleKey === 'owner' ? 'super_admin' : roleKey === 'admin' ? 'admin' : 'agent',
    permissions: Array.isArray(row.permissions) ? row.permissions : []
  };
}
