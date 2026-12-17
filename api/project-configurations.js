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

function textField(value, name, max, required = false) {
  if (value === undefined && !required) return undefined;
  if (typeof value !== 'string') throw new Error(`${name} must be text.`);
  const cleaned = value.trim();
  if (required && !cleaned) throw new Error(`${name} is required.`);
  if (cleaned.length > max) throw new Error(`${name} is too long.`);
  return cleaned || (required ? '' : null);
}

function numberField(value, name, min = 0, max = 1000000000, integer = false) {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  const number = Number(value);
  if (!Number.isFinite(number) || number < min || number > max || (integer && !Number.isInteger(number))) {
    throw new Error(`${name} is invalid.`);
  }
  return number;
}

function validateConfiguration(input, partial = false) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new Error('A configuration object is required.');
  }
  const result = {};
  const textFields = [
    ['configuration_name', 'configurationName', 150, true],
    ['area_unit', 'areaUnit', 20, false]
  ];
  for (const [column, key, max, required] of textFields) {
    if (partial && !(key in input)) continue;
    const value = input[key] === undefined && key === 'areaUnit' && !partial ? 'sq ft' : input[key];
    result[column] = textField(value, key, max, required && !partial);
  }

  if (!partial || 'bhk' in input) result.bedroom_count = numberField(input.bhk, 'bhk', 0, 20, true);
  if (!partial || 'carpetArea' in input) {
    const area = numberField(input.carpetArea, 'carpetArea');
    result.carpet_area_min = area;
    result.carpet_area_max = area;
  }
  if (!partial || 'notes' in input) {
    result.notes = textField(input.notes === undefined && !partial ? '' : input.notes, 'notes', 5000);
  }

  const legacy = {};
  const legacyFields = [
    ['propertyType', 50], ['builtUpArea', null], ['superBuiltUpArea', null],
    ['reraCarpetArea', null], ['mofaCarpetArea', null], ['usableCarpetArea', null],
    ['bathrooms', 'integer'], ['balconies', 'integer'], ['isActive', 'boolean']
  ];
  for (const [key, kind] of legacyFields) {
    if (partial && !(key in input)) continue;
    if (kind === 'boolean') {
      const value = input[key] === undefined && !partial ? true : input[key];
      if (typeof value !== 'boolean') throw new Error(`${key} must be true or false.`);
      legacy[key] = value;
    } else if (kind === 'integer') {
      legacy[key] = numberField(input[key], key, 0, 100, true);
    } else if (kind === null) {
      legacy[key] = numberField(input[key], key);
    } else {
      legacy[key] = textField(input[key], key, kind, !partial);
    }
  }
  if (Object.keys(legacy).length) result.room_layout = legacy;
  return result;
}

function toShape(row) {
  const legacy = row.room_layout && typeof row.room_layout === 'object' ? row.room_layout : {};
  return {
    id: String(row.id),
    projectId: row.project_id,
    configurationName: row.configuration_name,
    propertyType: legacy.propertyType ?? null,
    bhk: row.bedroom_count,
    carpetArea: row.carpet_area_min === row.carpet_area_max ? row.carpet_area_min : null,
    builtUpArea: legacy.builtUpArea ?? null,
    superBuiltUpArea: legacy.superBuiltUpArea ?? null,
    reraCarpetArea: legacy.reraCarpetArea ?? null,
    mofaCarpetArea: legacy.mofaCarpetArea ?? null,
    usableCarpetArea: legacy.usableCarpetArea ?? null,
    areaUnit: row.area_unit,
    bathrooms: legacy.bathrooms ?? null,
    balconies: legacy.balconies ?? null,
    notes: row.notes,
    isActive: legacy.isActive ?? row.availability_status !== 'not_launched',
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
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

function isValidationError(error) {
  return error instanceof Error && /required|must be|invalid|too long|provide at least/i.test(error.message);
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
        `SELECT * FROM project_unit_configurations
         WHERE project_id = $1 AND organization_id = $2
         ORDER BY configuration_name ASC LIMIT 500`,
        [projectId, context.organizationId]
      );
      return respond(res, 200, { success: true, count: result.rows.length, configurations: result.rows.map(toShape) });
    }

    const body = parseBody(req);
    if (req.method === 'POST') {
      const config = validateConfiguration(body.configuration, false);
      const result = await pool.query(
        `INSERT INTO project_unit_configurations
          (organization_id, project_id, configuration_name, bedroom_count, carpet_area_min,
           carpet_area_max, area_unit, notes, room_layout)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb) RETURNING *`,
        [context.organizationId, projectId, config.configuration_name, config.bedroom_count ?? null,
          config.carpet_area_min ?? null, config.carpet_area_max ?? null, config.area_unit ?? 'sq ft',
          config.notes ?? null, JSON.stringify(config.room_layout ?? {})]
      );
      return respond(res, 201, { success: true, message: 'Project configuration created.', configuration: toShape(result.rows[0]) });
    }

    const recordId = recordIdFromRequest(req);
    if (!recordId) return respond(res, 400, { success: false, message: 'A valid numeric configuration ID is required in the URL.' });
    const config = validateConfiguration(body.configuration, true);
    const legacy = config.room_layout;
    delete config.room_layout;
    const assignments = [];
    const values = [];
    for (const [column, value] of Object.entries(config)) {
      values.push(value);
      assignments.push(`${column} = $${values.length}`);
    }
    if (legacy && Object.keys(legacy).length) {
      values.push(JSON.stringify(legacy));
      assignments.push(`room_layout = COALESCE(room_layout, '{}'::jsonb) || $${values.length}::jsonb`);
    }
    if (!assignments.length) return respond(res, 400, { success: false, message: 'Provide at least one configuration field to update.' });
    values.push(recordId, projectId, context.organizationId);
    const result = await pool.query(
      `UPDATE project_unit_configurations SET ${assignments.join(', ')}, updated_at = CURRENT_TIMESTAMP
       WHERE id = $${values.length - 2} AND project_id = $${values.length - 1}
         AND organization_id = $${values.length} RETURNING *`,
      values
    );
    if (!result.rowCount) return respond(res, 404, { success: false, message: 'Configuration not found under this project.' });
    return respond(res, 200, { success: true, message: 'Project configuration updated.', configuration: toShape(result.rows[0]) });
  } catch (error) {
    if (isValidationError(error)) return respond(res, 400, { success: false, message: error.message });
    if (['AUTHENTICATION_REQUIRED','PERMISSION_DENIED','ACTIVE_ORGANIZATION_MEMBERSHIP_REQUIRED','ORGANIZATION_SELECTION_REQUIRED','DATABASE_NOT_CONFIGURED','SESSION_CONFIGURATION_ERROR'].includes(error?.message)) {
      return permissionErrorResponse(res, error);
    }
    console.error('Project configuration API error:', error?.message || 'Unknown error');
    return respond(res, 500, { success: false, message: 'Configuration operation failed. Check server logs.' });
  }
}
