/**
 * PFRE canonical account login.
 * Passwords are Laravel bcrypt hashes in public.app_users.password_hash.
 * Authorization is resolved from active organization memberships and roles.
 */
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { getPool } from './db/pool.js';

const COOKIE_NAME = '__Host-pfre_session';
const SESSION_SECONDS = 12 * 60 * 60;

function safeEqual(a, b) {
  const first = Buffer.from(String(a));
  const second = Buffer.from(String(b));
  return first.length === second.length && crypto.timingSafeEqual(first, second);
}

function setSecurityHeaders(res) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
}

function createSignedSession(email, role, secret) {
  const payload = {
    email,
    role,
    exp: Math.floor(Date.now() / 1000) + SESSION_SECONDS
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = crypto.createHmac('sha256', secret).update(encodedPayload).digest('base64url');
  return `${encodedPayload}.${signature}`;
}

export default async function handler(req, res) {
  setSecurityHeaders(res);

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ success: false, message: 'Method not allowed.' });
  }

  const sessionSecret = process.env.SESSION_SECRET || '';
  const databaseUrl = process.env.POSTGRES_URL || process.env.DATABASE_URL || '';
  if (sessionSecret.length < 32 || !databaseUrl) {
    return res.status(503).json({ success: false, message: 'Authentication service is not configured.' });
  }

  let body = req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch { body = null; }
  }

  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body?.password === 'string' ? body.password : '';
  if (!email || !password || email.length > 254 || password.length > 1024) {
    return res.status(400).json({ success: false, message: 'Enter a valid email and password.' });
  }

  const pool = getPool();
  if (!pool) {
    return res.status(503).json({ success: false, message: 'Authentication database is unavailable.' });
  }

  try {
    const userResult = await pool.query(
      `SELECT id, email, full_name, password_hash
         FROM public.app_users
        WHERE lower(btrim(email)) = $1 AND status = 'active'
        LIMIT 1`,
      [email]
    );
    const user = userResult.rows[0];

    // Keep failure responses identical for unknown users, inactive users and wrong passwords.
    const hash = typeof user?.password_hash === 'string' ? user.password_hash : '';
    const bcryptHash = /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/.test(hash);
    const comparableHash = hash.startsWith('$2y
    if (!user || !passwordMatches) {
      return res.status(401).json({ success: false, message: 'Invalid email or password.' });
    }

    const membershipResult = await pool.query(
      `SELECT om.id AS membership_id, om.organization_id,
              o.name AS organization_name, o.slug AS organization_slug,
              array_remove(array_agg(DISTINCT r.role_key), NULL) AS role_keys
         FROM public.organization_memberships om
         JOIN public.organizations o ON o.id = om.organization_id AND o.status = 'active'
         LEFT JOIN public.membership_roles mr
           ON mr.membership_id = om.id AND mr.organization_id = om.organization_id
         LEFT JOIN public.roles r
           ON r.id = mr.role_id AND r.organization_id = om.organization_id
        WHERE om.user_id = $1 AND om.status = 'active'
        GROUP BY om.id, om.organization_id, o.name, o.slug
        ORDER BY om.created_at ASC`,
      [user.id]
    );

    if (membershipResult.rowCount !== 1) {
      return res.status(401).json({ success: false, message: 'Invalid email or password.' });
    }

    const membership = membershipResult.rows[0];
    const roleKeys = Array.isArray(membership.role_keys) ? membership.role_keys : [];
    const isOwner = roleKeys.includes('owner') || roleKeys.includes('super_admin');
    const isAdmin = roleKeys.includes('admin');
    if (!isOwner && !isAdmin) {
      return res.status(403).json({ success: false, message: 'This account is not authorized for the PFRE workspace.' });
    }

    const permissionResult = await pool.query(
      `SELECT DISTINCT p.permission_key
         FROM public.membership_roles mr
         JOIN public.role_permissions rp ON rp.role_id = mr.role_id
         JOIN public.permissions p ON p.id = rp.permission_id
        WHERE mr.organization_id = $1 AND mr.membership_id = $2
          AND (
            p.module_key IS NULL OR EXISTS (
              SELECT 1
                FROM public.organization_modules omod
                JOIN public.platform_modules pm ON pm.id = omod.module_id
               WHERE omod.organization_id = mr.organization_id
                 AND omod.is_enabled = TRUE AND pm.is_active = TRUE
                 AND pm.module_key = p.module_key
            )
          )`,
      [membership.organization_id, membership.membership_id]
    );
    const permissions = permissionResult.rows.map(row => row.permission_key);

    await pool.query(
      'UPDATE public.app_users SET last_login_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = $1',
      [user.id]
    );

    // The role claim is only a compatibility marker for older verifiers.
    // Actual roles and permissions are always reloaded from the database.
    const sessionRole = isOwner ? 'owner' : 'admin';
    const token = createSignedSession(email, sessionRole, sessionSecret);
    res.setHeader('Set-Cookie', [
      `${COOKIE_NAME}=${token}`, 'HttpOnly', 'Secure', 'SameSite=Lax',
      'Path=/', `Max-Age=${SESSION_SECONDS}`
    ].join('; '));

    return res.status(200).json({
      success: true,
      user: {
        id: user.id,
        name: user.full_name || email,
        email,
        role: isOwner ? 'super_admin' : 'admin',
        permissions,
        organization: {
          id: membership.organization_id,
          name: membership.organization_name,
          slug: membership.organization_slug
        }
      }
    });
  } catch (error) {
    // Do not expose database errors or account details to the client.
    const message = String(error?.message || '');
    const schemaError = /relation .* does not exist|column .* does not exist/i.test(message);
    return res.status(schemaError ? 503 : 503).json({
      success: false,
      message: 'Authentication service is temporarily unavailable.'
    });
  }
}
) ? '$2b
    if (!user || !passwordMatches) {
      return res.status(401).json({ success: false, message: 'Invalid email or password.' });
    }

    const membershipResult = await pool.query(
      `SELECT om.id AS membership_id, om.organization_id,
              o.name AS organization_name, o.slug AS organization_slug,
              array_remove(array_agg(DISTINCT r.role_key), NULL) AS role_keys
         FROM public.organization_memberships om
         JOIN public.organizations o ON o.id = om.organization_id AND o.status = 'active'
         LEFT JOIN public.membership_roles mr
           ON mr.membership_id = om.id AND mr.organization_id = om.organization_id
         LEFT JOIN public.roles r
           ON r.id = mr.role_id AND r.organization_id = om.organization_id
        WHERE om.user_id = $1 AND om.status = 'active'
        GROUP BY om.id, om.organization_id, o.name, o.slug
        ORDER BY om.created_at ASC`,
      [user.id]
    );

    if (membershipResult.rowCount !== 1) {
      return res.status(401).json({ success: false, message: 'Invalid email or password.' });
    }

    const membership = membershipResult.rows[0];
    const roleKeys = Array.isArray(membership.role_keys) ? membership.role_keys : [];
    const isOwner = roleKeys.includes('owner') || roleKeys.includes('super_admin');
    const isAdmin = roleKeys.includes('admin');
    if (!isOwner && !isAdmin) {
      return res.status(403).json({ success: false, message: 'This account is not authorized for the PFRE workspace.' });
    }

    const permissionResult = await pool.query(
      `SELECT DISTINCT p.permission_key
         FROM public.membership_roles mr
         JOIN public.role_permissions rp ON rp.role_id = mr.role_id
         JOIN public.permissions p ON p.id = rp.permission_id
        WHERE mr.organization_id = $1 AND mr.membership_id = $2
          AND (
            p.module_key IS NULL OR EXISTS (
              SELECT 1
                FROM public.organization_modules omod
                JOIN public.platform_modules pm ON pm.id = omod.module_id
               WHERE omod.organization_id = mr.organization_id
                 AND omod.is_enabled = TRUE AND pm.is_active = TRUE
                 AND pm.module_key = p.module_key
            )
          )`,
      [membership.organization_id, membership.membership_id]
    );
    const permissions = permissionResult.rows.map(row => row.permission_key);

    await pool.query(
      'UPDATE public.app_users SET last_login_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = $1',
      [user.id]
    );

    // The role claim is only a compatibility marker for older verifiers.
    // Actual roles and permissions are always reloaded from the database.
    const sessionRole = isOwner ? 'owner' : 'admin';
    const token = createSignedSession(email, sessionRole, sessionSecret);
    res.setHeader('Set-Cookie', [
      `${COOKIE_NAME}=${token}`, 'HttpOnly', 'Secure', 'SameSite=Lax',
      'Path=/', `Max-Age=${SESSION_SECONDS}`
    ].join('; '));

    return res.status(200).json({
      success: true,
      user: {
        id: user.id,
        name: user.full_name || email,
        email,
        role: isOwner ? 'super_admin' : 'admin',
        permissions,
        organization: {
          id: membership.organization_id,
          name: membership.organization_name,
          slug: membership.organization_slug
        }
      }
    });
  } catch (error) {
    // Do not expose database errors or account details to the client.
    const message = String(error?.message || '');
    const schemaError = /relation .* does not exist|column .* does not exist/i.test(message);
    return res.status(schemaError ? 503 : 503).json({
      success: false,
      message: 'Authentication service is temporarily unavailable.'
    });
  }
}
 + hash.slice(4) : hash;
    const passwordMatches = bcryptHash ? await bcrypt.compare(password, comparableHash) : false;
    if (!user || !passwordMatches) {
      return res.status(401).json({ success: false, message: 'Invalid email or password.' });
    }

    const membershipResult = await pool.query(
      `SELECT om.id AS membership_id, om.organization_id,
              o.name AS organization_name, o.slug AS organization_slug,
              array_remove(array_agg(DISTINCT r.role_key), NULL) AS role_keys
         FROM public.organization_memberships om
         JOIN public.organizations o ON o.id = om.organization_id AND o.status = 'active'
         LEFT JOIN public.membership_roles mr
           ON mr.membership_id = om.id AND mr.organization_id = om.organization_id
         LEFT JOIN public.roles r
           ON r.id = mr.role_id AND r.organization_id = om.organization_id
        WHERE om.user_id = $1 AND om.status = 'active'
        GROUP BY om.id, om.organization_id, o.name, o.slug
        ORDER BY om.created_at ASC`,
      [user.id]
    );

    if (membershipResult.rowCount !== 1) {
      return res.status(401).json({ success: false, message: 'Invalid email or password.' });
    }

    const membership = membershipResult.rows[0];
    const roleKeys = Array.isArray(membership.role_keys) ? membership.role_keys : [];
    const isOwner = roleKeys.includes('owner') || roleKeys.includes('super_admin');
    const isAdmin = roleKeys.includes('admin');
    if (!isOwner && !isAdmin) {
      return res.status(403).json({ success: false, message: 'This account is not authorized for the PFRE workspace.' });
    }

    const permissionResult = await pool.query(
      `SELECT DISTINCT p.permission_key
         FROM public.membership_roles mr
         JOIN public.role_permissions rp ON rp.role_id = mr.role_id
         JOIN public.permissions p ON p.id = rp.permission_id
        WHERE mr.organization_id = $1 AND mr.membership_id = $2
          AND (
            p.module_key IS NULL OR EXISTS (
              SELECT 1
                FROM public.organization_modules omod
                JOIN public.platform_modules pm ON pm.id = omod.module_id
               WHERE omod.organization_id = mr.organization_id
                 AND omod.is_enabled = TRUE AND pm.is_active = TRUE
                 AND pm.module_key = p.module_key
            )
          )`,
      [membership.organization_id, membership.membership_id]
    );
    const permissions = permissionResult.rows.map(row => row.permission_key);

    await pool.query(
      'UPDATE public.app_users SET last_login_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = $1',
      [user.id]
    );

    // The role claim is only a compatibility marker for older verifiers.
    // Actual roles and permissions are always reloaded from the database.
    const sessionRole = isOwner ? 'owner' : 'admin';
    const token = createSignedSession(email, sessionRole, sessionSecret);
    res.setHeader('Set-Cookie', [
      `${COOKIE_NAME}=${token}`, 'HttpOnly', 'Secure', 'SameSite=Lax',
      'Path=/', `Max-Age=${SESSION_SECONDS}`
    ].join('; '));

    return res.status(200).json({
      success: true,
      user: {
        id: user.id,
        name: user.full_name || email,
        email,
        role: isOwner ? 'super_admin' : 'admin',
        permissions,
        organization: {
          id: membership.organization_id,
          name: membership.organization_name,
          slug: membership.organization_slug
        }
      }
    });
  } catch (error) {
    // Do not expose database errors or account details to the client.
    const message = String(error?.message || '');
    const schemaError = /relation .* does not exist|column .* does not exist/i.test(message);
    return res.status(schemaError ? 503 : 503).json({
      success: false,
      message: 'Authentication service is temporarily unavailable.'
    });
  }
}
