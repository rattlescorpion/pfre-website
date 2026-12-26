import { getPool } from './db/pool.js';
import { getTenantContext } from './auth/tenant-context.js';
import { requirePermission, permissionErrorResponse, hasPermission } from './auth/permissions.js';
import { setTenantContextInTransaction, withTenantQuery } from './db/tenant-transaction.js';

const pool = getPool();
const measurementTypes = new Set(['carpet','built_up','super_built_up','usable','plot','mofa','builder','balcony','verandah','open_terrace','garage','common_area','other']);
const units = new Set(['sq_ft','sq_m','sq_yd','acre','hectare']);
const sources = new Set(['user_reported','builder_document','approved_plan','maharera_record','government_record','survey','valuation','other']);
const verifications = new Set(['unverified','reported','document_verified','government_record_verified','professionally_measured','disputed']);
const visibilities = new Set(['internal','restricted','customer_visible']);

function parseBody(req) {
  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch { throw new Error('Request body must be valid JSON.'); } }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('Request body must be a JSON object.');
  return body;
}
function textValue(value, label, max, required = false) {
  if (value === undefined || value === null || value === '') { if (required) throw new Error(label + ' is required.'); return null; }
  if (typeof value !== 'string' || value.trim().length > max) throw new Error(label + ' is invalid or too long.');
  const result = value.trim();
  if (required && !result) throw new Error(label + ' is required.');
  return result || null;
}
function dateValue(value) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string' || !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(value) || Number.isNaN(Date.parse(value)) || new Date(value + 'T00:00:00Z').toISOString().slice(0,10) !== value) throw new Error('measuredOn must use a real calendar date in YYYY-MM-DD format.');
  return value;
}
function validateMeasurement(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('A measurement object is required.');
  const type = textValue(value.measurementType, 'measurementType', 40, true);
  const unit = value.areaUnit || 'sq_ft';
  const source = value.sourceType || 'user_reported';
  const verification = value.verificationStatus || 'unverified';
  const amount = Number(value.areaValue);
  if (!measurementTypes.has(type)) throw new Error('Unsupported measurementType.');
  if (!units.has(unit)) throw new Error('Unsupported areaUnit.');
  if (!sources.has(source)) throw new Error('Unsupported sourceType.');
  if (!verifications.has(verification)) throw new Error('Unsupported verificationStatus.');
  if (!Number.isFinite(amount) || amount <= 0 || amount > 1e12) throw new Error('areaValue must be a positive number.');
  return { type, amount, unit, basis: textValue(value.measurementBasis,'measurementBasis',120), date: dateValue(value.measuredOn), source, reference: textValue(value.sourceReference,'sourceReference',500), verification, notes: textValue(value.notes,'notes',4000) };
}
function validateEvent(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('An event object is required.');
  const visibility = value.visibility || 'internal';
  if (!visibilities.has(visibility)) throw new Error('Unsupported event visibility.');
  let occurredAt = null;
  if (value.occurredAt !== undefined && value.occurredAt !== null && value.occurredAt !== '') {
    if (typeof value.occurredAt !== 'string' || Number.isNaN(Date.parse(value.occurredAt))) throw new Error('occurredAt must be a valid date/time.');
    occurredAt = new Date(value.occurredAt).toISOString();
  }
  return { type: textValue(value.eventType,'eventType',100,true), title: textValue(value.title,'title',255,true), description: textValue(value.description,'description',5000), occurredAt, sourceType: textValue(value.sourceType,'sourceType',100), sourceId: textValue(value.sourceId,'sourceId',255), visibility };
}
function errorResponse(res, error) {
  const code = error?.message || '';
  if (['AUTHENTICATION_REQUIRED','PERMISSION_DENIED','ACTIVE_ORGANIZATION_MEMBERSHIP_REQUIRED','ORGANIZATION_SELECTION_REQUIRED','DATABASE_NOT_CONFIGURED','SESSION_CONFIGURATION_ERROR','TENANT_DATABASE_CONTEXT_REQUIRED'].includes(code)) return permissionErrorResponse(res,error);
  if (code.startsWith('violates foreign key')) return res.status(400).json({success:false,error:'The property is not available in this organisation.'});
  if (code.startsWith('duplicate key')) return res.status(409).json({success:false,error:'A conflicting property record already exists.'});
  if (/required|invalid|unsupported|positive|must use|valid date|JSON/.test(code)) return res.status(400).json({success:false,error:code});
  console.error('Property 360 API error:',code);
  return res.status(500).json({success:false,error:'Property 360 operation failed.'});
}

export default async function property360Handler(req,res) {
  res.setHeader('Cache-Control','no-store, private');
  res.setHeader('X-Content-Type-Options','nosniff');
  if (!['GET','POST'].includes(req.method)) { res.setHeader('Allow','GET, POST'); return res.status(405).json({success:false,error:'Method not allowed.'}); }
  if (!pool) return res.status(503).json({success:false,error:'PostgreSQL is not configured.'});
  let client;
  try {
    const ctx = await getTenantContext(req);
    requirePermission(ctx, req.method === 'GET' ? 'crm.view' : 'crm.update');
    const propertyId = typeof req.query?.id === 'string' ? req.query.id.trim() : '';
    if (propertyId.length > 128) return res.status(400).json({success:false,error:'A valid property id is required.'});
    client = await pool.connect();
    if (req.method === 'GET' && !propertyId) {
      const result = await withTenantQuery(client,ctx,(tx)=>tx.query(`SELECT p.id,p.title,p.intent,p.locality,p.address,p.project_id,pr.name AS project_name,pr.district AS project_district,pr.taluka AS project_taluka,pr.village AS project_village,pr.city AS project_city,pr.state AS project_state,pr.postal_code AS project_postal_code,pr.full_address AS project_full_address,p.building_id,p.floor_id,p.unit_configuration_id,p.flat_number,p.carpet_area,p.built_up_area,p.area_type,p.created_at,p.updated_at FROM properties p LEFT JOIN projects pr ON pr.id=p.project_id AND pr.organization_id=p.organization_id WHERE p.organization_id=$1 AND p.is_deleted=FALSE ORDER BY p.updated_at DESC NULLS LAST,p.created_at DESC NULLS LAST,p.id LIMIT 500`,[ctx.organizationId]));
      return res.status(200).json({success:true,count:result.rowCount,properties:result.rows});
    }
    if (!propertyId) return res.status(400).json({success:false,error:'A valid property id is required.'});
    const caps = await client.query(`SELECT to_regclass('public.property_area_measurements') IS NOT NULL AS measurements, to_regclass('public.property_timeline_events') IS NOT NULL AS events`);
    if (!caps.rows[0]?.measurements || !caps.rows[0]?.events) return res.status(503).json({success:false,code:'PROPERTY_360_MIGRATION_REQUIRED',error:'Property 360 history tables are not installed in this environment.'});
    const property = await withTenantQuery(client,ctx,(tx)=>tx.query(`SELECT p.id,p.title,p.intent,p.locality,p.address,p.project_id,pr.name AS project_name,pr.district AS project_district,pr.taluka AS project_taluka,pr.village AS project_village,pr.city AS project_city,pr.state AS project_state,pr.postal_code AS project_postal_code,pr.full_address AS project_full_address,p.building_id,p.floor_id,p.unit_configuration_id,p.flat_number,p.carpet_area,p.built_up_area,p.super_built_up_area,p.usable_area,p.mofa_area,p.builder_area,p.plot_area,p.area_type,p.created_at,p.updated_at FROM properties p LEFT JOIN projects pr ON pr.id=p.project_id AND pr.organization_id=p.organization_id WHERE p.organization_id=$1 AND p.id=$2 AND p.is_deleted=FALSE`,[ctx.organizationId,propertyId]));
    if (!property.rowCount) return res.status(404).json({success:false,error:'Active property not found in this organisation.'});
    if (req.method === 'GET') {
      const { measurements, events } = await withTenantQuery(client,ctx,async (tx) => {
        const measurements = await tx.query(`SELECT id,measurement_type,area_value,area_unit,measurement_basis,measured_on,source_type,source_reference,verification_status,notes,created_at,created_by,superseded_at FROM property_area_measurements WHERE organization_id=$1 AND property_id=$2 ORDER BY measured_on DESC NULLS LAST,created_at DESC,id DESC LIMIT 500`,[ctx.organizationId,propertyId]);
        const events = await tx.query(`SELECT id,event_type,title,description,occurred_at,source_type,source_id,visibility,created_at,created_by FROM property_timeline_events WHERE organization_id=$1 AND property_id=$2 AND (visibility IN ('internal','customer_visible') OR (visibility='restricted' AND $3::boolean)) ORDER BY occurred_at DESC,id DESC LIMIT 500`,[ctx.organizationId,propertyId,hasPermission(ctx,'properties.timeline.restricted.view')]);
        return { measurements, events };
      });
      return res.status(200).json({success:true,property:property.rows[0],measurements:measurements.rows,events:events.rows});
    }
    const body = parseBody(req);
    if (body.measurement === undefined && body.event === undefined) throw new Error('Provide a measurement or event.');
    const measurement = body.measurement === undefined ? null : validateMeasurement(body.measurement);
    const event = body.event === undefined ? null : validateEvent(body.event);
    if (event && event.visibility !== 'internal') requirePermission(ctx, 'properties.timeline.publish');
    await client.query('BEGIN');
    try {
      await setTenantContextInTransaction(client,ctx);
      if (measurement) {
        await client.query(`UPDATE property_area_measurements SET superseded_at=now() WHERE organization_id=$1 AND property_id=$2 AND measurement_type=$3 AND superseded_at IS NULL`,[ctx.organizationId,propertyId,measurement.type]);
        await client.query(`INSERT INTO property_area_measurements (organization_id,property_id,measurement_type,area_value,area_unit,measurement_basis,measured_on,source_type,source_reference,verification_status,notes,created_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,[ctx.organizationId,propertyId,measurement.type,measurement.amount,measurement.unit,measurement.basis,measurement.date,measurement.source,measurement.reference,measurement.verification,measurement.notes,ctx.userId]);
      }
      if (event) await client.query(`INSERT INTO property_timeline_events (organization_id,property_id,event_type,title,description,occurred_at,source_type,source_id,visibility,created_by) VALUES ($1,$2,$3,$4,$5,COALESCE($6::timestamptz,now()),$7,$8,$9,$10)`,[ctx.organizationId,propertyId,event.type,event.title,event.description,event.occurredAt,event.sourceType,event.sourceId,event.visibility,ctx.userId]);
      await client.query('COMMIT');
    } catch (error) { await client.query('ROLLBACK'); throw error; }
    return res.status(201).json({success:true,message:'Property 360 history saved.'});
  } catch (error) { return errorResponse(res,error); }
  finally { client?.release(); }
}
