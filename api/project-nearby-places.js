import { getPool } from '../lib/db/pool.js';
import { getTenantContext } from '../lib/auth/tenant-context.js';
import { requirePermission, permissionErrorResponse } from '../lib/auth/permissions.js';

const pool = getPool();

function respond(res, status, data) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return res.status(status).json(data);
}

function projectIdFromRequest(req) {
  const id = typeof req.query?.projectId === 'string' ? req.query.projectId : '';
  return /^prj-[A-Za-z0-9-]{10,80}$/.test(id) ? id : '';
}

function recordIdFromRequest(req) {
  const id = typeof req.query?.id === 'string' ? req.query.id : '';
  return /^[1-9][0-9]{0,18}$/.test(id) ? id : '';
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
  for (const [key, max, required] of [
    ['category', 50, true], ['placeName', 255, true],
    ['distanceUnit', 2, true], ['notes', 2000, false]
  ]) {
    if (partial && !(key in input)) continue;
    const value = input[key] === undefined && key === 'distanceUnit' && !partial ? 'km'
      : input[key] === undefined && key === 'notes' && !partial ? '' : input[key];
    result[key] = textValue(value, key, max, required);
  }
  if (!partial || 'distance' in input) result.distance = distanceValue(input.distance);
  if (result.distanceUnit !== undefined && result.distanceUnit !== null && !['m', 'km'].includes(result.distanceUnit)) {
    throw new Error('distanceUnit must be m or km.');
  }
  return result;
}

function parseBody(req) {
  let body = req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body); }
    catch { throw new Error('Request body must be valid JSON.'); }
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('Request body must be a JSON object.');
  return body;
}

function isValidationError(error) {
  return error instanceof Error && /required|must be|invalid|too long|non-negative|provide at least/i.test(error.message);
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

async function resolvePlaceType(client, category) {
  const result = await client.query(
    `SELECT id FROM nearby_place_types
     WHERE is_active = TRUE
       AND (lower(code) = lower($1) OR lower(label) = lower($1))
     ORDER BY CASE WHEN lower(code) = lower($1) THEN 0 ELSE 1 END
     LIMIT 1`,
    [category]
  );
  if (!result.rowCount) throw new Error('category must match an active nearby-place type code or label.');
  return result.rows[0].id;
}

export default async function handler(req, res) {
  if (!['GET', 'POST', 'PATCH'].includes(req.method)) {
    res.setHeader('Allow', 'GET, POST, PATCH');
    return respond(res, 405, { success: false, message: 'Method not allowed.' });
  }
  if (!pool) return respond(res, 503, { success: false, message: 'PostgreSQL is not configured.' });

  try {
    const context = await getTenantContext(req);
    const permission = req.method === 'GET' ? 'real_estate_projects.view'
      : req.method === 'POST' ? 'real_estate_projects.create' : 'real_estate_projects.update';
    requirePermission(context, permission);

    const projectId = projectIdFromRequest(req);
    if (!projectId) return respond(res, 400, { success: false, message: 'A valid projectId query parameter is required.' });
    const parent = await pool.query(
      'SELECT id FROM projects WHERE id = $1 AND organization_id = $2 LIMIT 1',
      [projectId, context.organizationId]
    );
    if (!parent.rowCount) return respond(res, 404, { success: false, message: 'Project not found.' });

    if (req.method === 'GET') {
      const result = await pool.query(
        `SELECT np.id, pal.project_id, npt.code AS category, np.place_name,
                np.distance_value, np.distance_unit, np.notes, np.created_at
         FROM address_nearby_places np
         JOIN nearby_place_types npt ON npt.id = np.place_type_id
         JOIN project_address_links pal
           ON pal.address_record_id = np.address_record_id
          AND pal.organization_id = np.organization_id
         WHERE pal.project_id = $1 AND pal.organization_id = $2
           AND np.organization_id = $2 AND pal.address_role = 'project_site'
         ORDER BY npt.sort_order, np.place_name LIMIT 500`,
        [projectId, context.organizationId]
      );
      return respond(res, 200, { success: true, count: result.rows.length, nearbyPlaces: result.rows.map(toShape) });
    }

    const body = parseBody(req);
    if (req.method === 'POST') {
      const place = validatePlace(body.place, false);
      const placeTypeId = await resolvePlaceType(pool, place.category);
      const result = await pool.query(
        `INSERT INTO address_nearby_places
          (address_record_id, place_type_id, place_name, distance_value,
           distance_unit, notes, organization_id)
         SELECT pal.address_record_id, $3, $4, $5, $6, $7, $2
         FROM project_address_links pal
         JOIN address_records ar
           ON ar.id = pal.address_record_id AND ar.organization_id = pal.organization_id
         WHERE pal.project_id = $1 AND pal.organization_id = $2
           AND pal.address_role = 'project_site'
         ORDER BY pal.id LIMIT 1
         RETURNING id, address_record_id, place_type_id, place_name,
                   distance_value, distance_unit, notes, created_at`,
        [projectId, context.organizationId, placeTypeId, place.placeName,
          place.distance ?? null, place.distanceUnit ?? 'km', place.notes ?? null]
      );
      if (!result.rowCount) return respond(res, 409, { success: false, message: 'Link a project-site address to this project before adding nearby places.' });
      const shaped = await pool.query(
        `SELECT np.id, $1::text AS project_id, npt.code AS category, np.place_name,
                np.distance_value, np.distance_unit, np.notes, np.created_at
         FROM address_nearby_places np JOIN nearby_place_types npt ON npt.id = np.place_type_id
         WHERE np.id = $2 AND np.organization_id = $3`,
        [projectId, result.rows[0].id, context.organizationId]
      );
      return respond(res, 201, { success: true, message: 'Nearby place added.', nearbyPlace: toShape(shaped.rows[0]) });
    }

    const recordId = recordIdFromRequest(req);
    if (!recordId) return respond(res, 400, { success: false, message: 'A valid numeric nearby-place ID is required in the URL.' });
    const patch = validatePlace(body.place, true);
    if (!Object.keys(patch).length) return respond(res, 400, { success: false, message: 'Provide at least one field to update.' });

    let placeTypeId;
    if (patch.category !== undefined) placeTypeId = await resolvePlaceType(pool, patch.category);
    const values = [];
    const assignments = [];
    if (placeTypeId !== undefined) { values.push(placeTypeId); assignments.push(`place_type_id = $${values.length}`); }
    if (patch.placeName !== undefined) { values.push(patch.placeName); assignments.push(`place_name = $${values.length}`); }
    if (patch.distance !== undefined) { values.push(patch.distance); assignments.push(`distance_value = $${values.length}`); }
    if (patch.distanceUnit !== undefined) { values.push(patch.distanceUnit); assignments.push(`distance_unit = $${values.length}`); }
    if (patch.notes !== undefined) { values.push(patch.notes); assignments.push(`notes = $${values.length}`); }
    values.push(recordId, projectId, context.organizationId);
    const result = await pool.query(
      `UPDATE address_nearby_places np
       SET ${assignments.join(', ')}, updated_at = CURRENT_TIMESTAMP
       WHERE np.id = $${values.length - 2} AND np.organization_id = $${values.length}
         AND EXISTS (
           SELECT 1 FROM project_address_links pal
           WHERE pal.address_record_id = np.address_record_id
             AND pal.project_id = $${values.length - 1}
             AND pal.organization_id = $${values.length}
             AND pal.address_role = 'project_site'
         )
       RETURNING np.id, np.address_record_id, np.place_type_id, np.place_name,
                 np.distance_value, np.distance_unit, np.notes, np.created_at`,
      values
    );
    if (!result.rowCount) return respond(res, 404, { success: false, message: 'Nearby place not found under this project.' });
    const shaped = await pool.query(
      `SELECT np.id, $1::text AS project_id, npt.code AS category, np.place_name,
              np.distance_value, np.distance_unit, np.notes, np.created_at
       FROM address_nearby_places np JOIN nearby_place_types npt ON npt.id = np.place_type_id
       WHERE np.id = $2 AND np.organization_id = $3`,
      [projectId, result.rows[0].id, context.organizationId]
    );
    return respond(res, 200, { success: true, message: 'Nearby place updated.', nearbyPlace: toShape(shaped.rows[0]) });
  } catch (error) {
    if (isValidationError(error)) return respond(res, 400, { success: false, message: error.message });
    if (['AUTHENTICATION_REQUIRED','PERMISSION_DENIED','ACTIVE_ORGANIZATION_MEMBERSHIP_REQUIRED','ORGANIZATION_SELECTION_REQUIRED','DATABASE_NOT_CONFIGURED','SESSION_CONFIGURATION_ERROR'].includes(error?.message)) {
      return permissionErrorResponse(res, error);
    }
    console.error('Project nearby places API error:', error?.message || 'Unknown error');
    return respond(res, 500, { success: false, message: 'Nearby-place operation failed. Check server logs.' });
  }
}
