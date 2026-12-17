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

const ALLOWED_TYPES = new Set([
  'survey_number', 'hissa_number', 'cts_number', 'plot_number',
  'gat_number', 'city_survey_number', 'other'
]);

function validateReference(input, partial = false) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new Error('A land-reference object is required.');
  }
  const result = {};
  if (!partial || 'referenceType' in input) {
    result.referenceType = textValue(input.referenceType, 'referenceType', 50, true);
    if (!ALLOWED_TYPES.has(result.referenceType)) throw new Error('Reference type is invalid.');
  }
  if (!partial || 'referenceNumber' in input) {
    result.referenceNumber = textValue(input.referenceNumber, 'referenceNumber', 150, true);
  }
  if (!partial || 'notes' in input) {
    result.notes = textValue(input.notes === undefined && !partial ? '' : input.notes, 'notes', 2000);
  }
  return result;
}

function referenceFromRow(row) {
  // New records retain the original survey-vs-Gat distinction. The combined
  // legacy column remains a read fallback for rows created before this migration.
  if (row.survey_number) return { referenceType: 'survey_number', referenceNumber: row.survey_number };
  if (row.gat_number) return { referenceType: 'gat_number', referenceNumber: row.gat_number };
  if (row.survey_gat_group_number) {
    const raw = row.survey_gat_group_number;
    return { referenceType: row.hissa_subdivision_number ? 'gat_number' : 'survey_number', referenceNumber: raw };
  }
  if (row.hissa_subdivision_number) return { referenceType: 'hissa_number', referenceNumber: row.hissa_subdivision_number };
  if (row.cts_city_survey_number) return { referenceType: 'cts_number', referenceNumber: row.cts_city_survey_number };
  if (row.plot_number) return { referenceType: 'plot_number', referenceNumber: row.plot_number };
  const other = String(row.revenue_record_reference || '').match(/^other:(.*)$/s);
  if (other) return { referenceType: 'other', referenceNumber: other[1] };
  return { referenceType: null, referenceNumber: null };
}

function toShape(row) {
  const reference = referenceFromRow(row);
  return {
    id: String(row.id),
    projectId: row.project_id,
    referenceType: reference.referenceType,
    referenceNumber: reference.referenceNumber,
    notes: row.notes,
    createdAt: row.created_at
  };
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
  return error instanceof Error && /required|must be|invalid|too long|provide at least/i.test(error.message);
}

function referenceColumns(referenceType, referenceNumber) {
  const fields = {
    survey_number: null,
    gat_number: null,
    survey_gat_group_number: null,
    hissa_subdivision_number: null,
    cts_city_survey_number: null,
    plot_number: null,
    revenue_record_reference: null
  };
  if (referenceType === 'survey_number') {
    fields.survey_number = referenceNumber;
    fields.survey_gat_group_number = referenceNumber;
  } else if (referenceType === 'gat_number') {
    fields.gat_number = referenceNumber;
    fields.survey_gat_group_number = referenceNumber;
  }
  else if (referenceType === 'hissa_number') fields.hissa_subdivision_number = referenceNumber;
  else if (referenceType === 'cts_number' || referenceType === 'city_survey_number') fields.cts_city_survey_number = referenceNumber;
  else if (referenceType === 'plot_number') fields.plot_number = referenceNumber;
  else if (referenceType === 'other') fields.revenue_record_reference = `other:${referenceNumber}`;
  return fields;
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
        `SELECT * FROM project_land_parcels
         WHERE project_id = $1 AND organization_id = $2
         ORDER BY id ASC LIMIT 500`,
        [projectId, context.organizationId]
      );
      return respond(res, 200, { success: true, count: result.rows.length, landReferences: result.rows.map(toShape) });
    }

    const body = parseBody(req);
    if (req.method === 'POST') {
      const reference = validateReference(body.reference, false);
      const columns = referenceColumns(reference.referenceType, reference.referenceNumber);
      const result = await pool.query(
        `INSERT INTO project_land_parcels
          (organization_id, project_id, survey_number, gat_number, survey_gat_group_number,
           hissa_subdivision_number, cts_city_survey_number, plot_number, revenue_record_reference, notes)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
        [context.organizationId, projectId, columns.survey_number, columns.gat_number,
          columns.survey_gat_group_number, columns.hissa_subdivision_number,
          columns.cts_city_survey_number, columns.plot_number,
          columns.revenue_record_reference, reference.notes ?? null]
      );
      return respond(res, 201, { success: true, message: 'Land reference added.', landReference: toShape(result.rows[0]) });
    }

    const recordId = recordIdFromRequest(req);
    if (!recordId) return respond(res, 400, { success: false, message: 'A valid numeric land-reference ID is required in the URL.' });
    const patch = validateReference(body.reference, true);
    if (!Object.keys(patch).length) return respond(res, 400, { success: false, message: 'Provide at least one field to update.' });

    const existing = await pool.query(
      `SELECT * FROM project_land_parcels
       WHERE id = $1 AND project_id = $2 AND organization_id = $3 LIMIT 1`,
      [recordId, projectId, context.organizationId]
    );
    if (!existing.rowCount) return respond(res, 404, { success: false, message: 'Land reference not found under this project.' });

    const current = referenceFromRow(existing.rows[0]);
    const nextType = patch.referenceType ?? current.referenceType;
    const nextNumber = patch.referenceNumber ?? current.referenceNumber;
    const columns = (patch.referenceType !== undefined || patch.referenceNumber !== undefined)
      ? referenceColumns(nextType, nextNumber)
      : null;
    const notes = patch.notes !== undefined ? patch.notes : existing.rows[0].notes;

    const result = columns
      ? await pool.query(
          `UPDATE project_land_parcels SET survey_number = $1, gat_number = $2,
           survey_gat_group_number = $3, hissa_subdivision_number = $4,
           cts_city_survey_number = $5, plot_number = $6, revenue_record_reference = $7,
           notes = $8 WHERE id = $9 AND project_id = $10 AND organization_id = $11 RETURNING *`,
          [columns.survey_number, columns.gat_number, columns.survey_gat_group_number,
            columns.hissa_subdivision_number, columns.cts_city_survey_number,
            columns.plot_number, columns.revenue_record_reference, notes,
            recordId, projectId, context.organizationId]
        )
      : await pool.query(
          `UPDATE project_land_parcels SET notes = $1
           WHERE id = $2 AND project_id = $3 AND organization_id = $4 RETURNING *`,
          [notes, recordId, projectId, context.organizationId]
        );
    return respond(res, 200, { success: true, message: 'Land reference updated.', landReference: toShape(result.rows[0]) });
  } catch (error) {
    if (isValidationError(error)) return respond(res, 400, { success: false, message: error.message });
    if (['AUTHENTICATION_REQUIRED','PERMISSION_DENIED','ACTIVE_ORGANIZATION_MEMBERSHIP_REQUIRED','ORGANIZATION_SELECTION_REQUIRED','DATABASE_NOT_CONFIGURED','SESSION_CONFIGURATION_ERROR'].includes(error?.message)) {
      return permissionErrorResponse(res, error);
    }
    console.error('Project land-reference API error:', error?.message || 'Unknown error');
    return respond(res, 500, { success: false, message: 'Land-reference operation failed. Check server logs.' });
  }
}
