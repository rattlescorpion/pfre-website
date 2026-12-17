import { getPool } from '../lib/db/pool.js';
import { getTenantContext } from '../lib/auth/tenant-context.js';
import { requirePermission, permissionErrorResponse } from '../lib/auth/permissions.js';

const pool = getPool();

function send(res, status, data) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return res.status(status).json(data);
}

function sameOrigin(req) {
  const origin = req.headers?.origin;
  if (!origin) return false;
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
    try { body = JSON.parse(body); }
    catch { throw new Error('Request body must be valid JSON.'); }
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('Request body must be a JSON object.');
  return body;
}

const FIELD_SPECS = {
  title: ['title', 'text', 255, true],
  intent: ['intent', 'enum', ['buy', 'rent', 'commercial']],
  bhk: ['bhk', 'int', 0, 20],
  locality: ['locality', 'text', 128, true],
  propertyType: ['property_type', 'text', 150],
  propertyCategory: ['property_category', 'text', 150],
  authorityName: ['authority_name', 'text', 150],
  authorityDetails: ['authority_details', 'text', 2000],
  furnishing: ['furnishing', 'text', 150],
  address: ['address', 'text', 500],
  priceDisplay: ['price_display', 'text', 64, true],
  priceNumeric: ['price_numeric', 'int', 0, 9000000000000],
  carpetArea: ['carpet_area', 'number', 0, 9999999999.99],
  builtUpArea: ['built_up_area', 'number', 0, 9999999999.99],
  plotArea: ['plot_area', 'number', 0, 9999999999.99],
  usableArea: ['usable_area', 'number', 0, 9999999999.99],
  mofaArea: ['mofa_area', 'number', 0, 9999999999.99],
  builderArea: ['builder_area', 'number', 0, 9999999999.99],
  superBuiltUpArea: ['super_built_up_area', 'number', 0, 9999999999.99],
  areaType: ['area_type', 'enum', ['carpet', 'built-up']],
  securityDepositDisplay: ['security_deposit_display', 'text', 100],
  brokerageDisplay: ['brokerage_display', 'text', 100],
  bathrooms: ['bathrooms', 'int', 0, 30],
  floor: ['floor', 'text', 64],
  lift: ['lift', 'enum', ['Yes', 'No', 'Not specified']],
  petsAllowed: ['pets_allowed', 'enum', ['Yes', 'No', 'Not specified']],
  tenantPreference: ['tenant_preference', 'enum', ['Not specified', 'Any', 'Family', 'Bachelors', 'Bachelorettes', 'Working professionals']],
  toiletType: ['toilet_type', 'enum', ['Not specified', 'Western', 'Indian', 'Both']],
  facing: ['facing', 'enum', ['Not specified', 'North', 'South', 'East', 'West', 'North-East', 'North-West', 'South-East', 'South-West']],
  parking2W: ['parking_2w', 'enum', ['Yes', 'No', 'Not specified']],
  parking4W: ['parking_4w', 'enum', ['Yes', 'No', 'Not specified']],
  parkingType: ['parking_type', 'enum', ['Not specified', 'Open', 'Covered', 'Stack', 'Stilt', 'Podium', 'Basement', 'Mechanical']],
  gatedCommunity: ['gated_community', 'enum', ['Yes', 'No', 'Not specified']],
  foodPreference: ['food_preference', 'enum', ['Not specified', 'Vegetarian', 'Non-vegetarian allowed', 'Both']],
  rentalArrangement: ['rental_arrangement', 'text', 50],
  rentalPolicy: ['rental_policy', 'text', 1000],
  waterAvailability: ['water_availability', 'text', 50],
  waterFrequency: ['water_frequency', 'text', 100],
  waterTiming: ['water_timing', 'text', 100],
  reraId: ['rera_id', 'text', 64],
  featured: ['featured', 'bool'],
  projectId: ['project_id', 'text', 64],
  buildingId: ['building_id', 'int', 1, 9007199254740991],
  floorId: ['floor_id', 'int', 1, 9007199254740991],
  unitConfigurationId: ['unit_configuration_id', 'int', 1, 9007199254740991],
  flatNumber: ['flat_number', 'text', 64],
  district: ['district', 'text', 128],
  taluka: ['taluka', 'text', 128],
  village: ['village', 'text', 128]
};

function validateFields(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Provide property fields to update.');
  const assignments = [];
  const values = [];
  const normalized = {};
  for (const [key, value] of Object.entries(input)) {
    const spec = FIELD_SPECS[key];
    if (!spec) throw new Error(`Unsupported property field: ${key}.`);
    const [column, type, a, b] = spec;
    let next = value;
    if (type === 'text') {
      if (next === null && !b) next = null;
      else {
        if (typeof next !== 'string') throw new Error(`${key} must be text.`);
        next = next.trim();
        if (next.length > a || (b && !next)) throw new Error(`${key} is invalid or too long.`);
        if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(next)) throw new Error(`${key} contains invalid characters.`);
      }
    } else if (type === 'int') {
      if (next === null || next === '') next = null;
      else {
        next = Number(next);
        if (!Number.isSafeInteger(next) || next < a || next > b) throw new Error(`${key} must be a valid whole number.`);
      }
    } else if (type === 'number') {
      if (next === null || next === '') next = null;
      else {
        next = Number(next);
        if (!Number.isFinite(next) || next < a || next > b) throw new Error(`${key} must be a valid number.`);
      }
    } else if (type === 'enum') {
      if (!a.includes(next)) throw new Error(`${key} has an invalid value.`);
    } else if (type === 'bool') {
      if (typeof next !== 'boolean') throw new Error(`${key} must be true or false.`);
    }
    normalized[column] = next;
    values.push(next);
    assignments.push(`${column} = $${values.length}`);
  }
  if (!assignments.length) throw new Error('No fields provided.');
  return { assignments, values, normalized };
}

function validateReferences(projectId, buildingId, floorId, unitConfigurationId) {
  if ((buildingId !== null && buildingId !== undefined) ||
      (floorId !== null && floorId !== undefined) ||
      (unitConfigurationId !== null && unitConfigurationId !== undefined)) {
    if (!projectId) throw new Error('A project is required when a building, floor, or configuration is selected.');
  }
  if (floorId !== null && floorId !== undefined && (buildingId === null || buildingId === undefined)) {
    throw new Error('A building is required when a floor is selected.');
  }
}

async function assertReferences(client, organizationId, projectId, buildingId, floorId, unitConfigurationId) {
  validateReferences(projectId, buildingId, floorId, unitConfigurationId);
  if (!projectId) return;
  const project = await client.query(
    'SELECT id FROM projects WHERE id = $1 AND organization_id = $2 LIMIT 1',
    [projectId, organizationId]
  );
  if (!project.rowCount) throw new Error('Selected project does not belong to this organization.');
  if (buildingId !== null && buildingId !== undefined) {
    const building = await client.query(
      'SELECT id FROM project_buildings WHERE id = $1 AND project_id = $2 AND organization_id = $3 LIMIT 1',
      [buildingId, projectId, organizationId]
    );
    if (!building.rowCount) throw new Error('Selected building does not belong to this project and organization.');
  }
  if (floorId !== null && floorId !== undefined) {
    const floor = await client.query(
      'SELECT id FROM project_floors WHERE id = $1 AND building_id = $2 AND organization_id = $3 LIMIT 1',
      [floorId, buildingId, organizationId]
    );
    if (!floor.rowCount) throw new Error('Selected floor does not belong to this building and organization.');
  }
  if (unitConfigurationId !== null && unitConfigurationId !== undefined) {
    const config = await client.query(
      'SELECT id FROM project_unit_configurations WHERE id = $1 AND project_id = $2 AND organization_id = $3 LIMIT 1',
      [unitConfigurationId, projectId, organizationId]
    );
    if (!config.rowCount) throw new Error('Selected unit configuration does not belong to this project and organization.');
  }
}

function mapRow(row) {
  return {
    id: row.id, title: row.title, intent: row.intent, bhk: Number(row.bhk ?? 2),
    locality: row.locality, propertyType: row.property_type, propertyCategory: row.property_category,
    authorityName: row.authority_name, authorityDetails: row.authority_details, furnishing: row.furnishing,
    address: row.address, priceDisplay: row.price_display, priceNumeric: Number(row.price_numeric ?? 0),
    carpetArea: Number(row.carpet_area ?? 0), builtUpArea: Number(row.built_up_area ?? 0),
    areaType: row.area_type, securityDepositDisplay: row.security_deposit_display,
    brokerageDisplay: row.brokerage_display, bathrooms: Number(row.bathrooms ?? 2), floor: row.floor,
    lift: row.lift, petsAllowed: row.pets_allowed, tenantPreference: row.tenant_preference,
    toiletType: row.toilet_type, facing: row.facing, parking2W: row.parking_2w,
    parking4W: row.parking_4w, parkingType: row.parking_type, gatedCommunity: row.gated_community,
    foodPreference: row.food_preference, rentalArrangement: row.rental_arrangement,
    rentalPolicy: row.rental_policy, waterAvailability: row.water_availability,
    waterFrequency: row.water_frequency, waterTiming: row.water_timing, reraId: row.rera_id,
    featured: row.featured === true, images: Array.isArray(row.images) ? row.images : [],
    amenities: Array.isArray(row.amenities) ? row.amenities : [], projectId: row.project_id,
    buildingId: row.building_id, floorId: row.floor_id, unitConfigurationId: row.unit_configuration_id,
    flatNumber: row.flat_number, district: row.district, taluka: row.taluka, village: row.village,
    publicationStatus: row.publication_status, isDeleted: row.is_deleted === true,
    deletedAt: row.deleted_at, createdAt: row.created_at, updatedAt: row.updated_at
  };
}

async function recordPublicationEvent(client, context, propertyId, previousStatus, newStatus, eventType) {
  await client.query(
    `INSERT INTO property_publication_events
      (organization_id, property_id, actor_user_id, previous_status, new_status, event_type)
     VALUES ($1,$2,$3,$4,$5,$6)`,
    [context.organizationId, propertyId, context.userId, previousStatus, newStatus, eventType]
  );
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return send(res, 405, { success: false, message: 'Method not allowed.' });
  }
  if (!sameOrigin(req)) return send(res, 403, { success: false, message: 'Cross-origin requests are not allowed.' });
  if (!pool) return send(res, 503, { success: false, message: 'PostgreSQL is not configured.' });

  let context;
  try {
    context = await getTenantContext(req);
    const body = parseBody(req);
    const action = body.action;
    const permission = action === 'list' ? 'real_estate_properties.view'
      : action === 'update' ? 'real_estate_properties.update'
      : action === 'soft_delete' ? 'real_estate_properties.delete'
      : action === 'restore' ? 'real_estate_properties.restore'
      : (action === 'publish' || action === 'unpublish') ? 'real_estate_properties.publish'
      : null;
    if (!permission) return send(res, 400, { success: false, message: 'Action must be list, update, soft_delete, restore, publish, or unpublish.' });
    if (action === 'list' && body.includeDeleted === true) {
      requirePermission(context, 'real_estate_properties.manage');
    } else {
      requirePermission(context, permission);
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      if (action === 'list') {
        const includeDeleted = body.includeDeleted === true;
        const result = await client.query(
          `SELECT * FROM properties
           WHERE organization_id = $1 ${includeDeleted ? '' : 'AND is_deleted = FALSE'}
           ORDER BY created_at DESC NULLS LAST LIMIT 200`,
          [context.organizationId]
        );
        await client.query('COMMIT');
        return send(res, 200, { success: true, count: result.rows.length, properties: result.rows.map(mapRow) });
      }

      const id = typeof body.id === 'string' ? body.id.trim() : '';
      if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) {
        await client.query('ROLLBACK');
        return send(res, 400, { success: false, message: 'A valid existing property ID is required.' });
      }

      if (action === 'update') {
        const existing = await client.query(
          'SELECT * FROM properties WHERE id = $1 AND organization_id = $2 AND is_deleted = FALSE LIMIT 1',
          [id, context.organizationId]
        );
        if (!existing.rowCount) {
          await client.query('ROLLBACK');
          return send(res, 404, { success: false, message: 'Property not found.' });
        }
        if (existing.rows[0].publication_status === 'published') {
          await client.query('ROLLBACK');
          return send(res, 409, { success: false, message: 'Unpublish the property before editing public listing details.' });
        }
        const patch = validateFields(body.fields);
        const merged = { ...existing.rows[0], ...patch.normalized };
        await assertReferences(client, context.organizationId, merged.project_id, merged.building_id, merged.floor_id, merged.unit_configuration_id);
        const values = [...patch.values, id, context.organizationId];
        const result = await client.query(
          `UPDATE properties SET ${patch.assignments.join(', ')}, updated_at = CURRENT_TIMESTAMP
           WHERE id = $${values.length - 1} AND organization_id = $${values.length}
             AND is_deleted = FALSE RETURNING *`,
          values
        );
        await client.query('COMMIT');
        return send(res, 200, { success: true, message: 'Property updated.', property: mapRow(result.rows[0]), storage: { database: true } });
      }

      if (action === 'soft_delete') {
        const existing = await client.query(
          'SELECT publication_status FROM properties WHERE id = $1 AND organization_id = $2 AND is_deleted = FALSE LIMIT 1',
          [id, context.organizationId]
        );
        if (!existing.rowCount) {
          await client.query('ROLLBACK');
          return send(res, 404, { success: false, message: 'Property not found.' });
        }
        const previousStatus = existing.rows[0].publication_status;
        const result = await client.query(
          `UPDATE properties SET is_deleted = TRUE, deleted_at = CURRENT_TIMESTAMP,
             publication_status = CASE WHEN publication_status = 'published' THEN 'unpublished' ELSE publication_status END,
             unpublished_at = CASE WHEN publication_status = 'published' THEN CURRENT_TIMESTAMP ELSE unpublished_at END,
             updated_at = CURRENT_TIMESTAMP
           WHERE id = $1 AND organization_id = $2 AND is_deleted = FALSE RETURNING *`,
          [id, context.organizationId]
        );
        if (previousStatus === 'published') {
          await recordPublicationEvent(client, context, id, previousStatus, 'unpublished', 'unpublished');
        }
        await client.query('COMMIT');
        return send(res, 200, { success: true, message: 'Property moved to deleted records. It was not permanently deleted.', property: mapRow(result.rows[0]) });
      }

      if (action === 'restore') {
        const result = await client.query(
          `UPDATE properties SET is_deleted = FALSE, deleted_at = NULL, updated_at = CURRENT_TIMESTAMP
           WHERE id = $1 AND organization_id = $2 AND is_deleted = TRUE RETURNING *`,
          [id, context.organizationId]
        );
        if (!result.rowCount) {
          await client.query('ROLLBACK');
          return send(res, 404, { success: false, message: 'Deleted property not found.' });
        }
        await client.query('COMMIT');
        return send(res, 200, { success: true, message: 'Property restored as unpublished or draft; it was not automatically republished.', property: mapRow(result.rows[0]) });
      }

      if (action === 'publish' || action === 'unpublish') {
        const existing = await client.query(
          'SELECT publication_status FROM properties WHERE id = $1 AND organization_id = $2 AND is_deleted = FALSE LIMIT 1',
          [id, context.organizationId]
        );
        if (!existing.rowCount) {
          await client.query('ROLLBACK');
          return send(res, 404, { success: false, message: 'Property not found.' });
        }
        const previousStatus = existing.rows[0].publication_status;
        const nextStatus = action === 'publish' ? 'published' : 'unpublished';
        const allowed = action === 'publish'
          ? ['draft', 'unpublished'].includes(previousStatus)
          : previousStatus === 'published';
        if (!allowed) {
          await client.query('ROLLBACK');
          return send(res, 409, { success: false, message: 'Property publication state does not allow this action.' });
        }
        const result = await client.query(
          `UPDATE properties SET publication_status = $1,
             published_at = CASE WHEN $1 = 'published' THEN CURRENT_TIMESTAMP ELSE published_at END,
             published_by_user_id = CASE WHEN $1 = 'published' THEN $2 ELSE published_by_user_id END,
             unpublished_at = CASE WHEN $1 = 'unpublished' THEN CURRENT_TIMESTAMP ELSE NULL END,
             publication_updated_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
           WHERE id = $3 AND organization_id = $4 AND is_deleted = FALSE RETURNING *`,
          [nextStatus, context.userId, id, context.organizationId]
        );
        await recordPublicationEvent(client, context, id, previousStatus, nextStatus, action === 'publish' ? 'published' : 'unpublished');
        await client.query('COMMIT');
        return send(res, 200, { success: true, message: action === 'publish' ? 'Property published.' : 'Property unpublished.', property: mapRow(result.rows[0]) });
      }
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  } catch (error) {
    if (error instanceof Error && /required|must be|invalid|too long|unsupported|contains|selected|project is required|building is required|whole number|number\./i.test(error.message)) {
      return send(res, 400, { success: false, message: error.message });
    }
    if (['AUTHENTICATION_REQUIRED','PERMISSION_DENIED','ACTIVE_ORGANIZATION_MEMBERSHIP_REQUIRED','ORGANIZATION_SELECTION_REQUIRED','DATABASE_NOT_CONFIGURED','SESSION_CONFIGURATION_ERROR'].includes(error?.message)) {
      return permissionErrorResponse(res, error);
    }
    if (error?.code === '23503') return send(res, 400, { success: false, message: 'A selected project, building, floor, or configuration is invalid for this organization.' });
    console.error('Property management API error:', error?.message || 'Unknown error');
    return send(res, 500, { success: false, message: 'Property management request failed. Check server logs.' });
  }
}
