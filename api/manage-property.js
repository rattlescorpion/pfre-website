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
  if (!req.headers.origin) return true;
  try {
    const origin = new URL(req.headers.origin);
    const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
    return origin.protocol === 'https:' && origin.host.toLowerCase() === host.toLowerCase();
  } catch { return false; }
}

function parseBody(req) {
  let body = req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body); }
    catch { throw new Error('Invalid JSON.'); }
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('Invalid request body.');
  return body;
}

const fields = {
  title:['title','text',255], intent:['intent','enum',['buy','rent','commercial']], bhk:['bhk','int',0,1000],
  locality:['locality','text',128], propertyType:['property_type','text',150],
  propertyCategory:['property_category','text',150], authorityName:['authority_name','text',150],
  authorityDetails:['authority_details','text',2000], furnishing:['furnishing','text',150],
  address:['address','text',500], priceDisplay:['price_display','text',64],
  priceNumeric:['price_numeric','int',0,9000000000000], carpetArea:['carpet_area','int',0,1000000],
  builtUpArea:['built_up_area','int',0,1000000], areaType:['area_type','enum',['carpet','built-up']],
  securityDepositDisplay:['security_deposit_display','text',100], brokerageDisplay:['brokerage_display','text',100],
  bathrooms:['bathrooms','int',0,30], floor:['floor','text',64], reraId:['rera_id','text',64],
  featured:['featured','bool'], images:['images','json'], amenities:['amenities','json']
};

function validate(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Provide property fields to update.');
  const sets = [], values = [];
  for (const [key, value] of Object.entries(input)) {
    const spec = fields[key];
    if (!spec) throw new Error('Unsupported property field: ' + key);
    let v = value;
    if (spec[1] === 'text') {
      if (typeof v !== 'string' || v.trim().length > spec[2]) throw new Error(key + ' is invalid.');
      v = v.trim();
      if (['title','locality','priceDisplay'].includes(key) && !v) throw new Error(key + ' is required.');
    }
    if (spec[1] === 'int') {
      v = Number(v);
      if (!Number.isSafeInteger(v) || v < spec[2] || v > spec[3]) throw new Error(key + ' is outside the allowed range.');
    }
    if (spec[1] === 'enum' && !spec[2].includes(v)) throw new Error(key + ' has an invalid value.');
    if (spec[1] === 'bool' && typeof v !== 'boolean') throw new Error(key + ' must be true or false.');
    if (spec[1] === 'json') {
      const max = key === 'images' ? 10 : 30;
      if (!Array.isArray(v) || v.length > max || v.some(x => typeof x !== 'string' || x.length > (key === 'images' ? 2048 : 100))) {
        throw new Error(key + ' must be a valid array.');
      }
      v = JSON.stringify(v);
    }
    sets.push(spec[0] + ' = $' + (values.length + 1) + (spec[1] === 'json' ? '::jsonb' : ''));
    values.push(v);
  }
  if (!sets.length) throw new Error('No fields provided.');
  sets.push('updated_at = CURRENT_TIMESTAMP');
  return { sets, values };
}

function mapRow(r) {
  return {
    id:r.id, title:r.title, intent:r.intent, bhk:Number(r.bhk ?? 2), locality:r.locality,
    propertyType:r.property_type ?? '', propertyCategory:r.property_category ?? '',
    authorityName:r.authority_name ?? '', authorityDetails:r.authority_details ?? '',
    furnishing:r.furnishing ?? '', address:r.address ?? '',
    priceDisplay:r.price_display, priceNumeric:Number(r.price_numeric ?? 0),
    carpetArea:Number(r.carpet_area ?? 0), builtUpArea:Number(r.built_up_area ?? 0),
    areaType:r.area_type ?? 'carpet', securityDepositDisplay:r.security_deposit_display ?? '',
    brokerageDisplay:r.brokerage_display ?? '', bathrooms:Number(r.bathrooms ?? 2),
    floor:r.floor ?? 'Not specified', reraId:r.rera_id ?? '', featured:r.featured === true,
    images:Array.isArray(r.images) ? r.images : [], amenities:Array.isArray(r.amenities) ? r.amenities : [],
    createdAt:r.created_at ?? null, isDeleted:r.is_deleted === true,
    deletedAt:r.deleted_at ?? null, updatedAt:r.updated_at ?? null,
    publicationStatus:r.publication_status, publishedAt:r.published_at ?? null,
    publishedByUserId:r.published_by_user_id ?? null, unpublishedAt:r.unpublished_at ?? null
  };
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return send(res, 405, { success:false, message:'Method not allowed.' });
  }
  if (!sameOrigin(req)) return send(res, 403, { success:false, message:'Cross-origin requests are not allowed.' });
  if (!pool) return send(res, 503, { success:false, message:'PostgreSQL is not configured.' });

  let body;
  try { body = parseBody(req); }
  catch (error) { return send(res, 400, { success:false, message:error.message }); }

  const actions = {
    list:'real_estate_properties.view',
    update:'real_estate_properties.update',
    soft_delete:'real_estate_properties.delete',
    restore:'real_estate_properties.delete',
    publish:'real_estate_properties.publish',
    unpublish:'real_estate_properties.publish'
  };
  if (!Object.hasOwn(actions, body.action)) {
    return send(res, 400, { success:false, message:'Action must be list, update, soft_delete, restore, publish, or unpublish.' });
  }

  let context;
  try {
    context = await getTenantContext(req);
    requirePermission(context, actions[body.action]);
  } catch (error) {
    return permissionErrorResponse(res, error);
  }

  const client = await pool.connect();
  try {
    if (body.action === 'list') {
      const includeDeleted = body.includeDeleted === true;
      const query = await client.query(
        `SELECT * FROM public.properties
         WHERE organization_id = $1 ${includeDeleted ? '' : 'AND is_deleted = FALSE'}
         ORDER BY created_at DESC NULLS LAST LIMIT 100`,
        [context.organizationId]
      );
      return send(res, 200, { success:true, count:query.rows.length, properties:query.rows.map(mapRow) });
    }

    const id = typeof body.id === 'string' ? body.id.trim() : '';
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) {
      return send(res, 400, { success:false, message:'A valid existing property ID is required.' });
    }

    let query;
    if (body.action === 'update') {
      let update;
      try { update = validate(body.fields); }
      catch (error) { return send(res, 400, { success:false, message:error.message }); }
      const values = [...update.values, id, context.organizationId];
      query = await client.query(
        `UPDATE public.properties SET ${update.sets.join(', ')}
         WHERE id = $${values.length - 1} AND organization_id = $${values.length}
           AND is_deleted = FALSE RETURNING *`,
        values
      );
    } else if (body.action === 'soft_delete') {
      query = await client.query(
        `UPDATE public.properties
         SET is_deleted = TRUE, deleted_at = CURRENT_TIMESTAMP,
             publication_status = CASE WHEN publication_status = 'published' THEN 'unpublished' ELSE publication_status END,
             unpublished_at = CASE WHEN publication_status = 'published' THEN CURRENT_TIMESTAMP ELSE unpublished_at END,
             publication_updated_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
         WHERE id = $1 AND organization_id = $2 AND is_deleted = FALSE RETURNING *`,
        [id, context.organizationId]
      );
    } else if (body.action === 'restore') {
      query = await client.query(
        `UPDATE public.properties
         SET is_deleted = FALSE, deleted_at = NULL,
             publication_status = CASE WHEN publication_status = 'published' THEN 'unpublished' ELSE publication_status END,
             publication_updated_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
         WHERE id = $1 AND organization_id = $2 AND is_deleted = TRUE RETURNING *`,
        [id, context.organizationId]
      );
    } else if (body.action === 'publish') {
      query = await client.query(
        `UPDATE public.properties
         SET publication_status = 'published', published_at = COALESCE(published_at, CURRENT_TIMESTAMP),
             published_by_user_id = $3, unpublished_at = NULL,
             publication_updated_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
         WHERE id = $1 AND organization_id = $2 AND is_deleted = FALSE RETURNING *`,
        [id, context.organizationId, context.userId]
      );
    } else {
      query = await client.query(
        `UPDATE public.properties
         SET publication_status = 'unpublished', unpublished_at = CURRENT_TIMESTAMP,
             publication_updated_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
         WHERE id = $1 AND organization_id = $2 AND is_deleted = FALSE RETURNING *`,
        [id, context.organizationId]
      );
    }

    if (!query.rowCount) {
      return send(res, 404, { success:false, message:'Property not found in your organization or its current status does not allow this action.' });
    }
    const property = mapRow(query.rows[0]);
    return send(res, 200, {
      success:true,
      message: body.action === 'publish' ? 'Property published.' :
        body.action === 'unpublish' ? 'Property unpublished.' :
        body.action === 'soft_delete' ? 'Property moved to deleted records.' :
        body.action === 'restore' ? 'Property restored as unpublished.' : 'Property updated.',
      property,
      storage:{ database:true, github:false }
    });
  } catch (error) {
    console.error('PFRE property management API error:', error?.message || 'unknown');
    return send(res, 500, { success:false, message:'Property management request failed; no permanent deletion was performed.' });
  } finally {
    client.release();
  }
}
