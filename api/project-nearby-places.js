import { getPool } from '../lib/db/pool.js';
import { getTenantContext } from '../lib/auth/tenant-context.js';
import { requirePermission, permissionErrorResponse } from '../lib/auth/permissions.js';

const pool = getPool();
const PROJECT_ID_PATTERN = /^(?:prj|proj)-[A-Za-z0-9-]{8,80}$/;
const RECORD_ID_PATTERN = /^[1-9][0-9]{0,18}$/;

function respond(res, status, data) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return res.status(status).json(data);
}

function sameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return false;
  try {
    const parsed = new URL(origin);
    const host = String(req.headers['x-forwarded-host'] || req.headers.host || '')
      .split(',')[0].trim().toLowerCase();
    return parsed.protocol === 'https:' && Boolean(host) && parsed.host.toLowerCase() === host;
  } catch { return false; }
}

function parseBody(req) {
  let body = req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body); }
    catch { throw new Error('Request body must be valid JSON.'); }
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new Error('Request body must be a JSON object.');
  }
  return body;
}

function textValue(value, field, max, required = false) {
  if (value === undefined && !required) return undefined;
  if (typeof value !== 'string') throw new Error(`${field} must be text.`);
  const cleaned = value.trim();
  if (required && !cleaned) throw new Error(`${field} is required.`);
  if (cleaned.length > max) throw new Error(`${field} is too long.`);
  return cleaned || (required ? '' : null);
}

function distanceValue(value) {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0 || n > 1000000) {
    throw new Error('Distance must be a non-negative valid number.');
  }
  return n;
}

function validatePlace(input, partial = false) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new Error('A nearby place object is required.');
  }
  const result = {};
  for (const [column, key, max, required] of [
    ['category', 'category', 50, true],
    ['place_name', 'placeName', 255, true],
    ['distance_unit', 'distanceUnit', 20, true],
    ['notes', 'notes', 2000, false]
  ]) {
    if (partial && !(key in input)) continue;
    const value = input[key] === undefined && key === 'distanceUnit' && !partial
      ? 'km'
      : input[key] === undefined && key === 'notes' && !partial ? '' : input[key];
    result[column] = textValue(value, key, max, required);
  }
  if (!partial || 'distance' in input) result.distance_value = distanceValue(input.distance);
  return result;
}

function toShape(row) {
  return {
    id: String(row.id),
    projectId: row.project_id,
    category: row.category,
    placeName: row.place_name,
    distance: row.distance_value === null ? null : Number(row.distance_value),
    distanceUnit: row.distance_unit,
    notes: row.notes,
    createdAt: row.created_at
  };
}

export default async function handler(req, res) {
  if (!['GET', 'POST', 'PATCH'].includes(req.method)) {
    res.setHeader('Allow', 'GET, POST, PATCH');
    return respond(res, 405, { success: false, message: 'Method not allowed.' });
  }
  if (req.method !== 'GET' && !sameOrigin(req)) {
    return respond(res, 403, { success: false, message: 'Cross-origin requests are not allowed.' });
  }
  if (!pool) return respond(res, 503, { success: false, message: 'PostgreSQL is not configured.' });

  let client;
  let transactionOpen = false;
  try {
    const context = await getTenantContext(req);
    const permission = req.method === 'GET' ? 'real_estate_projects.view'
      : req.method === 'POST' ? 'real_estate_projects.create' : 'real_estate_projects.update';
    requirePermission(context, permission);

    const projectId = typeof req.query?.projectId === 'string' ? req.query.projectId : '';
    if (!PROJECT_ID_PATTERN.test(projectId)) {
      return respond(res, 400, { success: false, message: 'A valid projectId query parameter is required.' });
    }

    client = await pool.connect();
    await client.query('BEGIN');
    transactionOpen = true;
    const parent = await client.query(
      'SELECT id FROM public.projects WHERE id = $1 AND organization_id = $2 FOR KEY SHARE',
      [projectId, context.organizationId]
    );
    if (!parent.rowCount) {
      await client.query('ROLLBACK');
      transactionOpen = false;
      return respond(res, 404, { success: false, message: 'Project not found.' });
    }

    if (req.method === 'GET') {
      const result = await client.query(
        `SELECT * FROM public.project_nearby_places
         WHERE project_id = $1 AND organization_id = $2
         ORDER BY category ASC, place_name ASC, id ASC LIMIT 500`,
        [projectId, context.organizationId]
      );
      await client.query('COMMIT');
      transactionOpen = false;
      return respond(res, 200, { success: true, count: result.rows.length, nearbyPlaces: result.rows.map(toShape) });
    }

    const body = parseBody(req);
    if (req.method === 'POST') {
      const place = validatePlace(body.place, false);
      const result = await client.query(
        `INSERT INTO public.project_nearby_places
         (organization_id, project_id, category, place_name, distance_value, distance_unit, notes)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
        [context.organizationId, projectId, place.category, place.place_name, place.distance_value, place.distance_unit, place.notes]
      );
      await client.query('COMMIT');
      transactionOpen = false;
      return respond(res, 201, { success: true, message: 'Nearby place added.', nearbyPlace: toShape(result.rows[0]) });
    }

    const recordId = typeof req.query?.id === 'string' ? req.query.id : '';
    if (!RECORD_ID_PATTERN.test(recordId)) {
      await client.query('ROLLBACK');
      transactionOpen = false;
      return respond(res, 400, { success: false, message: 'A valid nearby-place ID is required in the URL.' });
    }
    const place = validatePlace(body.place, true);
    const columns = Object.keys(place);
    if (!columns.length) {
      await client.query('ROLLBACK');
      transactionOpen = false;
      return respond(res, 400, { success: false, message: 'Provide at least one field to update.' });
    }
    const values = Object.values(place);
    const assignments = columns.map((column, i) => `${column} = $${i + 1}`);
    values.push(recordId, projectId, context.organizationId);
    const result = await client.query(
      `UPDATE public.project_nearby_places
       SET ${assignments.join(', ')}
       WHERE id = $${values.length - 3} AND project_id = $${values.length - 2}
         AND organization_id = $${values.length - 1} RETURNING *`,
      values
    );
    if (!result.rowCount) {
      await client.query('ROLLBACK');
      transactionOpen = false;
      return respond(res, 404, { success: false, message: 'Nearby place not found under this project.' });
    }
    await client.query('COMMIT');
    transactionOpen = false;
    return respond(res, 200, { success: true, message: 'Nearby place updated.', nearbyPlace: toShape(result.rows[0]) });
  } catch (error) {
    if (transactionOpen && client) await client.query('ROLLBACK').catch(() => {});
    if (['AUTHENTICATION_REQUIRED', 'PERMISSION_DENIED', 'ACTIVE_ORGANIZATION_MEMBERSHIP_REQUIRED', 'ORGANIZATION_SELECTION_REQUIRED', 'DATABASE_NOT_CONFIGURED', 'SESSION_CONFIGURATION_ERROR'].includes(error?.message)) {
      return permissionErrorResponse(res, error);
    }
    if (error instanceof Error && /required|must be|invalid|too long|non-negative|provide at least/i.test(error.message)) {
      return respond(res, 400, { success: false, message: error.message });
    }
    console.error('Project nearby places API error:', error?.message || 'Unknown error');
    return respond(res, 500, { success: false, message: 'Nearby-place operation failed. Check server logs.' });
  } finally {
    if (client) client.release();
  }
}
