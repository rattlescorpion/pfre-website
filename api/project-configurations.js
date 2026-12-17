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
    return parsed.protocol === 'https:' && Boolean(host) &&
      parsed.host.toLowerCase() === host;
  } catch {
    return false;
  }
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

function text(value, field, max, required = false) {
  if (value === undefined && !required) return undefined;
  if (typeof value !== 'string') throw new Error(`${field} must be text.`);
  const cleaned = value.trim();
  if (required && !cleaned) throw new Error(`${field} is required.`);
  if (cleaned.length > max) throw new Error(`${field} is too long.`);
  return cleaned || (required ? '' : null);
}

function number(value, field, min, max, integer = false) {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n < min || n > max || (integer && !Number.isInteger(n))) {
    throw new Error(`${field} is invalid.`);
  }
  return n;
}

function validateConfiguration(input, partial = false) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new Error('A configuration object is required.');
  }
  const result = {};
  const textFields = [
    ['configuration_name', 'configurationName', 150, true],
    ['property_type', 'propertyType', 50, !partial],
    ['notes', 'notes', 5000, false]
  ];
  for (const [column, key, max, required] of textFields) {
    if (partial && !(key in input)) continue;
    result[column] = text(input[key] === undefined && key === 'notes' && !partial ? '' : input[key], key, max, required);
  }

  if (!partial || 'bhk' in input) result.bedroom_count = number(input.bhk, 'bhk', 0, 20, true);

  // The normalized model stores carpet area as a range. The legacy
  // carpetArea field remains supported and is represented as min=max.
  if ('carpetArea' in input) {
    const area = number(input.carpetArea, 'carpetArea', 0, 1000000000);
    result.carpet_area_min = area;
    result.carpet_area_max = area;
  } else {
    if (!partial || 'carpetAreaMin' in input) result.carpet_area_min = number(input.carpetAreaMin, 'carpetAreaMin', 0, 1000000000);
    if (!partial || 'carpetAreaMax' in input) result.carpet_area_max = number(input.carpetAreaMax, 'carpetAreaMax', 0, 1000000000);
  }

  const numericFields = [
    ['built_up_area', 'builtUpArea', 1000000000, false],
    ['super_built_up_area', 'superBuiltUpArea', 1000000000, false],
    ['rera_carpet_area', 'reraCarpetArea', 1000000000, false],
    ['mofa_carpet_area', 'mofaCarpetArea', 1000000000, false],
    ['usable_carpet_area', 'usableCarpetArea', 1000000000, false],
    ['bathrooms', 'bathrooms', 100, true],
    ['balconies', 'balconies', 100, true]
  ];
  for (const [column, key, max, integer] of numericFields) {
    if (!partial || key in input) result[column] = number(input[key], key, 0, max, integer);
  }

  if (!partial || 'areaUnit' in input) {
    const unit = input.areaUnit === undefined && !partial ? 'sq_ft' : input.areaUnit;
    result.area_unit = text(unit, 'areaUnit', 20, true).toLowerCase().replace(/[\s-]+/g, '_');
  }
  if (!partial || 'isActive' in input) {
    const active = input.isActive === undefined && !partial ? true : input.isActive;
    if (typeof active !== 'boolean') throw new Error('isActive must be true or false.');
    result.is_active = active;
  }
  return result;
}

function toShape(row) {
  const min = row.carpet_area_min === null ? null : Number(row.carpet_area_min);
  const max = row.carpet_area_max === null ? null : Number(row.carpet_area_max);
  return {
    id: String(row.id),
    projectId: row.project_id,
    configurationName: row.configuration_name,
    propertyType: row.property_type,
    bhk: row.bedroom_count === null ? null : Number(row.bedroom_count),
    carpetArea: min !== null && min === max ? min : null,
    carpetAreaMin: min,
    carpetAreaMax: max,
    builtUpArea: row.built_up_area === null ? null : Number(row.built_up_area),
    superBuiltUpArea: row.super_built_up_area === null ? null : Number(row.super_built_up_area),
    reraCarpetArea: row.rera_carpet_area === null ? null : Number(row.rera_carpet_area),
    mofaCarpetArea: row.mofa_carpet_area === null ? null : Number(row.mofa_carpet_area),
    usableCarpetArea: row.usable_carpet_area === null ? null : Number(row.usable_carpet_area),
    areaUnit: row.area_unit === 'sq_ft' ? 'sq ft' : row.area_unit,
    bathrooms: row.bathrooms,
    balconies: row.balconies,
    notes: row.notes,
    isActive: row.is_active,
    createdAt: row.created_at,
    updatedAt: row.updated_at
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
        `SELECT * FROM public.project_unit_configurations
         WHERE project_id = $1 AND organization_id = $2
         ORDER BY is_active DESC, configuration_name ASC, id ASC LIMIT 500`,
        [projectId, context.organizationId]
      );
      await client.query('COMMIT');
      transactionOpen = false;
      return respond(res, 200, { success: true, count: result.rows.length, configurations: result.rows.map(toShape) });
    }

    const body = parseBody(req);
    if (req.method === 'POST') {
      const config = validateConfiguration(body.configuration, false);
      const columns = Object.keys(config);
      const values = Object.values(config);
      const insertColumns = ['organization_id', 'project_id', ...columns];
      const insertValues = [context.organizationId, projectId, ...values];
      const placeholders = insertValues.map((_, i) => `$${i + 1}`);
      const result = await client.query(
        `INSERT INTO public.project_unit_configurations (${insertColumns.join(', ')})
         VALUES (${placeholders.join(', ')}) RETURNING *`,
        insertValues
      );
      await client.query('COMMIT');
      transactionOpen = false;
      return respond(res, 201, { success: true, message: 'Project configuration created.', configuration: toShape(result.rows[0]) });
    }

    const configId = typeof req.query?.id === 'string' ? req.query.id : '';
    if (!RECORD_ID_PATTERN.test(configId)) {
      await client.query('ROLLBACK');
      transactionOpen = false;
      return respond(res, 400, { success: false, message: 'A valid configuration ID is required in the URL.' });
    }
    const config = validateConfiguration(body.configuration, true);
    const columns = Object.keys(config);
    if (!columns.length) {
      await client.query('ROLLBACK');
      transactionOpen = false;
      return respond(res, 400, { success: false, message: 'Provide at least one configuration field to update.' });
    }
    const values = Object.values(config);
    const assignments = columns.map((column, i) => `${column} = $${i + 1}`);
    values.push(configId, projectId, context.organizationId);
    const result = await client.query(
      `UPDATE public.project_unit_configurations
       SET ${assignments.join(', ')}, updated_at = CURRENT_TIMESTAMP
       WHERE id = $${values.length - 3} AND project_id = $${values.length - 2}
         AND organization_id = $${values.length - 1} RETURNING *`,
      values
    );
    if (!result.rowCount) {
      await client.query('ROLLBACK');
      transactionOpen = false;
      return respond(res, 404, { success: false, message: 'Configuration not found under this project.' });
    }
    await client.query('COMMIT');
    transactionOpen = false;
    return respond(res, 200, { success: true, message: 'Project configuration updated.', configuration: toShape(result.rows[0]) });
  } catch (error) {
    if (transactionOpen && client) await client.query('ROLLBACK').catch(() => {});
    if (['AUTHENTICATION_REQUIRED', 'PERMISSION_DENIED', 'ACTIVE_ORGANIZATION_MEMBERSHIP_REQUIRED', 'ORGANIZATION_SELECTION_REQUIRED', 'DATABASE_NOT_CONFIGURED', 'SESSION_CONFIGURATION_ERROR'].includes(error?.message)) {
      return permissionErrorResponse(res, error);
    }
    if (error instanceof Error && /required|must be|invalid|too long|provide at least/i.test(error.message)) {
      return respond(res, 400, { success: false, message: error.message });
    }
    console.error('Project configuration API error:', error?.message || 'Unknown error');
    return respond(res, 500, { success: false, message: 'Configuration operation failed. Check server logs.' });
  } finally {
    if (client) client.release();
  }
}
