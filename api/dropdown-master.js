import { createHmac, timingSafeEqual } from 'node:crypto';
import { Pool } from 'pg';

const COOKIE_NAME = '__Host-pfre_session';
const ALLOWED_ROLES = new Set(['super_admin', 'admin', 'owner']);
const ALLOWED_FIELDS = new Set([
  'bhk',
  'property_type',
  'property_category',
  'locality',
  'furnishing'
]);

const databaseUrl = process.env.POSTGRES_URL || process.env.DATABASE_URL;
const pool = databaseUrl
  ? new Pool({
      connectionString: databaseUrl,
      ssl: process.env.PGSSLMODE === 'disable' ? false : { rejectUnauthorized: true },
      max: 3,
      idleTimeoutMillis: 10000,
      connectionTimeoutMillis: 5000
    })
  : null;

function respond(res, status, data) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return res.status(status).json(data);
}

function getCookie(req) {
  for (const part of String(req.headers.cookie || '').split(';')) {
    const index = part.indexOf('=');
    if (index > 0 && part.slice(0, index).trim() === COOKIE_NAME) {
      return part.slice(index + 1).trim();
    }
  }
  return '';
}

function authenticate(req) {
  const secret = process.env.SESSION_SECRET;
  const token = getCookie(req);

  if (!secret || secret.length < 32) {
    return { ok: false, status: 503, message: 'Server authentication is not configured.' };
  }
  if (!token || token.length > 4096) {
    return { ok: false, status: 401, message: 'Please sign in first.' };
  }

  const separator = token.lastIndexOf('.');
  if (separator < 1 || separator === token.length - 1) {
    return { ok: false, status: 401, message: 'Invalid session. Please sign in again.' };
  }

  const payloadPart = token.slice(0, separator);
  const supplied = Buffer.from(token.slice(separator + 1));
  const expected = Buffer.from(
    createHmac('sha256', secret).update(payloadPart).digest('base64url')
  );

  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
    return { ok: false, status: 401, message: 'Invalid session. Please sign in again.' };
  }

  try {
    const payload = JSON.parse(Buffer.from(payloadPart, 'base64url').toString('utf8'));
    if (
      !payload ||
      typeof payload.email !== 'string' ||
      !ALLOWED_ROLES.has(payload.role) ||
      !Number.isInteger(payload.exp) ||
      payload.exp <= Math.floor(Date.now() / 1000)
    ) {
      return { ok: false, status: 401, message: 'Session expired. Please sign in again.' };
    }
    return { ok: true, user: { email: payload.email, role: payload.role } };
  } catch {
    return { ok: false, status: 401, message: 'Invalid session. Please sign in again.' };
  }
}

function sameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    const parsed = new URL(origin);
    const host = String(req.headers['x-forwarded-host'] || req.headers.host || '')
      .split(',')[0].trim().toLowerCase();
    return parsed.protocol === 'https:' && Boolean(host) && parsed.host.toLowerCase() === host;
  } catch {
    return false;
  }
}

function parseBody(req) {
  let body = req.body;
  if (typeof body === 'string') {
    if (Buffer.byteLength(body, 'utf8') > 10000) throw new Error('Request body is too large.');
    try { body = JSON.parse(body); } catch { throw new Error('Request body must be valid JSON.'); }
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new Error('Request body must be a JSON object.');
  }
  return body;
}

export default async function handler(req, res) {
  if (!['GET', 'POST'].includes(req.method)) {
    res.setHeader('Allow', 'GET, POST');
    return respond(res, 405, { success: false, message: 'Method not allowed.' });
  }

  // The active dropdown labels are public catalog metadata; only changes require admin authentication.
  if (req.method === 'POST') {
    const auth = authenticate(req);
    if (!auth.ok) return respond(res, auth.status, { success: false, message: auth.message });
  }
  if (!pool) return respond(res, 503, { success: false, message: 'PostgreSQL is not configured.' });

  if (req.method === 'GET') {
    const fieldKey = String(req.query?.fieldKey || '').trim();
    if (fieldKey && !ALLOWED_FIELDS.has(fieldKey)) {
      return respond(res, 400, { success: false, message: 'Unsupported dropdown field.' });
    }

    try {
      const result = fieldKey
        ? await pool.query(
            'SELECT id, field_key AS "fieldKey", value, label, sort_order AS "sortOrder" FROM dropdown_master WHERE field_key = $1 AND is_active = TRUE ORDER BY sort_order, label',
            [fieldKey]
          )
        : await pool.query(
            'SELECT id, field_key AS "fieldKey", value, label, sort_order AS "sortOrder" FROM dropdown_master WHERE is_active = TRUE ORDER BY field_key, sort_order, label'
          );
      return respond(res, 200, { success: true, options: result.rows });
    } catch (error) {
      console.error('Dropdown master read failed:', error?.message || 'Unknown error');
      return respond(res, 503, {
        success: false,
        message: 'Dropdown master is not ready. Apply the reviewed database migration first.'
      });
    }
  }

  if (!sameOrigin(req)) {
    return respond(res, 403, { success: false, message: 'Cross-origin requests are not allowed.' });
  }

  let body;
  try {
    body = parseBody(req);
  } catch (error) {
    return respond(res, 400, { success: false, message: error.message });
  }

  const fieldKey = typeof body.fieldKey === 'string' ? body.fieldKey.trim() : '';
  const value = typeof body.value === 'string' ? body.value.trim() : '';
  const label = typeof body.label === 'string' ? body.label.trim() : '';
  const sortOrder = body.sortOrder === undefined ? 100 : Number(body.sortOrder);

  if (!ALLOWED_FIELDS.has(fieldKey)) {
    return respond(res, 400, { success: false, message: 'Choose a supported dropdown field.' });
  }
  if (!value || value.length > 150 || !label || label.length > 150) {
    return respond(res, 400, { success: false, message: 'Value and label must be between 1 and 150 characters.' });
  }
  if (!Number.isSafeInteger(sortOrder) || sortOrder < 0 || sortOrder > 100000) {
    return respond(res, 400, { success: false, message: 'Sort order must be a whole number from 0 to 100000.' });
  }
  if (/[<>\u0000-\u001F]/.test(value) || /[<>\u0000-\u001F]/.test(label)) {
    return respond(res, 400, { success: false, message: 'HTML characters and control characters are not allowed.' });
  }
  if (fieldKey === 'bhk' && (!/^\d+$/.test(value) || Number(value) < 1 || Number(value) > 1000)) {
    return respond(res, 400, { success: false, message: 'BHK value must be a whole number from 1 to 1000.' });
  }

  try {
    const result = await pool.query(
      `INSERT INTO dropdown_master (field_key, value, label, sort_order)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT DO NOTHING
       RETURNING id, field_key AS "fieldKey", value, label, sort_order AS "sortOrder"`,
      [fieldKey, value, label, sortOrder]
    );

    if (!result.rows.length) {
      return respond(res, 409, { success: false, message: 'That option already exists in this dropdown.' });
    }

    return respond(res, 201, { success: true, option: result.rows[0] });
  } catch (error) {
    console.error('Dropdown master write failed:', error?.message || 'Unknown error');
    return respond(res, 503, {
      success: false,
      message: 'Could not save the option. Confirm that the dropdown master migration has been applied.'
    });
  }
}
