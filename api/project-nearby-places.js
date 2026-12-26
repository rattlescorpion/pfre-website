
import { createHmac, timingSafeEqual } from 'node:crypto';
import { Pool } from 'pg';
import { getTenantContext } from '../lib/auth/tenant-context.js';
import { permissionErrorResponse } from '../lib/auth/permissions.js';
import { withTenantTransaction } from '../lib/db/tenant-transaction.js';

const COOKIE_NAME = '__Host-pfre_session';
const ALLOWED_ROLES = new Set(['owner', 'admin', 'super_admin']);

let pool;

if (process.env.POSTGRES_URL || process.env.DATABASE_URL) {
  pool = new Pool({
    connectionString: process.env.POSTGRES_URL || process.env.DATABASE_URL,
    ssl: process.env.PGSSLMODE === 'disable'
      ? false
      : { rejectUnauthorized: true },
    max: 3,
    idleTimeoutMillis: 10000,
    connectionTimeoutMillis: 5000
  });
}

function respond(res, status, data) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return res.status(status).json(data);
}

function getCookie(req, name) {
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i < 1) continue;

    if (part.slice(0, i).trim() === name) {
      return part.slice(i + 1).trim();
    }
  }

  return '';
}

function verifySession(req) {
  const secret = process.env.SESSION_SECRET;
  const token = getCookie(req, COOKIE_NAME);

  if (!secret || secret.length < 32 || !token || token.length > 4096) {
    return false;
  }

  const separator = token.lastIndexOf('.');
  if (separator < 1 || separator === token.length - 1) return false;

  const payloadPart = token.slice(0, separator);
  const supplied = Buffer.from(token.slice(separator + 1));
  const expected = Buffer.from(
    createHmac('sha256', secret)
      .update(payloadPart)
      .digest('base64url')
  );

  if (
    supplied.length !== expected.length ||
    !timingSafeEqual(supplied, expected)
  ) {
    return false;
  }

  try {
    const payload = JSON.parse(
      Buffer.from(payloadPart, 'base64url').toString('utf8')
    );

    return Boolean(
      payload &&
      typeof payload.email === 'string' &&
      ALLOWED_ROLES.has(payload.role) &&
      Number.isInteger(payload.exp) &&
      payload.exp > Math.floor(Date.now() / 1000)
    );
  } catch {
    return false;
  }
}

function sameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return false;

  try {
    const parsed = new URL(origin);
    const host = String(
      req.headers['x-forwarded-host'] || req.headers.host || ''
    ).split(',')[0].trim().toLowerCase();

    return parsed.protocol === 'https:' &&
      Boolean(host) &&
      parsed.host.toLowerCase() === host;
  } catch {
    return false;
  }
}

function getProjectId(req) {
  const id = typeof req.query?.projectId === 'string'
    ? req.query.projectId
    : '';

  return /^prj-[A-Za-z0-9-]{10,80}$/.test(id) ? id : '';
}

function getRecordId(req) {
  const id = typeof req.query?.id === 'string'
    ? req.query.id
    : '';

  // PostgreSQL BIGINT identity values are handled as strings.
  return /^[1-9][0-9]{0,18}$/.test(id) ? id : '';
}

function textValue(value, field, max, required = false) {
  if (value === undefined && !required) return undefined;

  if (typeof value !== 'string') {
    throw new Error(`${field} must be text.`);
  }

  const cleaned = value.trim();

  if (required && !cleaned) {
    throw new Error(`${field} is required.`);
  }

  if (cleaned.length > max) {
    throw new Error(`${field} is too long.`);
  }

  return cleaned || (required ? '' : null);
}

function distanceValue(value) {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;

  const number = Number(value);

  if (!Number.isFinite(number) || number < 0 || number > 1000000) {
    throw new Error('Distance must be a non-negative valid number.');
  }

  return number;
}

function validatePlace(input, partial = false) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new Error('A nearby place object is required.');
  }

  const result = {};

  const fields = [
    ['category', 'category', 50],
    ['place_name', 'placeName', 255],
    ['distance_unit', 'distanceUnit', 20],
    ['notes', 'notes', 2000]
  ];

  for (const [column, key, max] of fields) {
    if (partial && !(key in input)) continue;

    if (key === 'category' || key === 'placeName') {
      result[column] = textValue(input[key], key, max, true);
    } else if (key === 'distanceUnit') {
      const unit = input[key] === undefined && !partial
        ? 'km'
        : input[key];

      result[column] = textValue(unit, key, max, true);
    } else {
      result[column] = textValue(
        input[key] === undefined && !partial ? '' : input[key],
        key,
        max
      );
    }
  }

  if (!partial || 'distance' in input) {
    result.distance_value = distanceValue(input.distance);
  }

  return result;
}

function toShape(row) {
  return {
    id: String(row.id),
    projectId: row.project_id,
    category: row.category,
    placeName: row.place_name,
    distance: row.distance_value,
    distanceUnit: row.distance_unit,
    notes: row.notes,
    createdAt: row.created_at
  };
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  if (!['GET', 'POST', 'PATCH'].includes(req.method)) {
    res.setHeader('Allow', 'GET, POST, PATCH');
    return respond(res, 405, {
      success: false,
      message: 'Method not allowed.'
    });
  }

  if (!verifySession(req)) {
    return respond(res, 401, {
      success: false,
      message: 'Sign in with an authorised PFRE account.'
    });
  }

  if (req.method !== 'GET' && !sameOrigin(req)) {
    return respond(res, 403, {
      success: false,
      message: 'Cross-origin requests are not allowed.'
    });
  }

  if (!pool) {
    return respond(res, 503, {
      success: false,
      message: 'PostgreSQL is not configured.'
    });
  }

  const projectId = getProjectId(req);

  if (!projectId) {
    return respond(res, 400, {
      success: false,
      message: 'A valid projectId query parameter is required.'
    });
  }

  try {
    const tenant = await getTenantContext(req);
    if (!['owner', 'admin'].includes(tenant.roleKey)) {
      const error = new Error('PERMISSION_DENIED');
      error.statusCode = 403;
      throw error;
    }
    if (req.method === 'GET') {
      const result = await withTenantTransaction(pool, tenant, (client) => client.query(
        `SELECT np.*
         FROM project_nearby_places np
         JOIN projects p ON p.id = np.project_id
         WHERE p.organization_id = $1 AND np.project_id = $2
         ORDER BY np.category ASC, np.place_name ASC
         LIMIT 500`,
        [tenant.organizationId, projectId]
      ));

      return respond(res, 200, {
        success: true,
        count: result.rows.length,
        nearbyPlaces: result.rows.map(toShape)
      });
    }

    let body = req.body;

    if (typeof body === 'string') {
      try {
        body = JSON.parse(body);
      } catch {
        return respond(res, 400, {
          success: false,
          message: 'Request body must be valid JSON.'
        });
      }
    }

    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return respond(res, 400, {
        success: false,
        message: 'Request body must be a JSON object.'
      });
    }

    if (req.method === 'POST') {
      const place = validatePlace(body.place, false);
      const columns = Object.keys(place);
      const values = Object.values(place);
      const placeholders = values.map((_, i) => `$${i + 1}`);

      const result = await withTenantTransaction(pool, tenant, (client) => client.query(
        `INSERT INTO project_nearby_places
          (project_id, ${columns.join(', ')})
         SELECT p.id, ${placeholders.join(', ')}
         FROM projects p
         WHERE p.id = $${values.length + 1} AND p.organization_id = $${values.length + 2}
         RETURNING *`,
        [...values, projectId, tenant.organizationId]
      ));

      return respond(res, 201, {
        success: true,
        message: 'Nearby place added.',
        nearbyPlace: toShape(result.rows[0])
      });
    }

    const recordId = getRecordId(req);

    if (!recordId) {
      return respond(res, 400, {
        success: false,
        message: 'A valid nearby-place ID is required in the URL.'
      });
    }

    const place = validatePlace(body.place, true);
    const columns = Object.keys(place);

    if (!columns.length) {
      return respond(res, 400, {
        success: false,
        message: 'Provide at least one field to update.'
      });
    }

    const values = Object.values(place);
    const assignments = columns.map(
      (column, i) => `${column} = $${i + 1}`
    );

    values.push(recordId, projectId, tenant.organizationId);

    const result = await withTenantTransaction(pool, tenant, (client) => client.query(
      `UPDATE project_nearby_places np
       SET ${assignments.join(', ')}
       FROM projects p
       WHERE p.id = np.project_id AND p.organization_id = $${values.length}
         AND np.id = $${values.length - 2} AND np.project_id = $${values.length - 1}
       RETURNING np.*`,
      values
    ));

    if (!result.rowCount) {
      return respond(res, 404, {
        success: false,
        message: 'Nearby place not found under this project.'
      });
    }

    return respond(res, 200, {
      success: true,
      message: 'Nearby place updated.',
      nearbyPlace: toShape(result.rows[0])
    });
  } catch (error) {
    if (['AUTHENTICATION_REQUIRED', 'PERMISSION_DENIED', 'ACTIVE_ORGANIZATION_MEMBERSHIP_REQUIRED', 'ORGANIZATION_SELECTION_REQUIRED', 'DATABASE_NOT_CONFIGURED', 'SESSION_CONFIGURATION_ERROR', 'TENANT_DATABASE_CONTEXT_REQUIRED'].includes(error?.message)) {
      return permissionErrorResponse(res, error);
    }
    if (
      error instanceof Error &&
      /required|must be|invalid|too long|non-negative|provide at least/i.test(
        error.message
      )
    ) {
      return respond(res, 400, {
        success: false,
        message: error.message
      });
    }

    console.error(
      'Project nearby places API error:',
      error?.message || 'Unknown error'
    );

    return respond(res, 500, {
      success: false,
      message: 'Nearby-place operation failed. Check server logs.'
    });
  }
}
