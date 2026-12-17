import { randomUUID } from 'node:crypto';
import { getPool } from '../lib/db/pool.js';
import { getTenantContext } from '../lib/auth/tenant-context.js';
import { requirePermission, permissionErrorResponse } from '../lib/auth/permissions.js';

const pool = getPool();
const PROJECT_ID_PATTERN = /^prj-[A-Za-z0-9-]{10,80}$/;
const PUBLICATION_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PUBLIC_FIELDS = new Set([
  'id', 'title', 'slug', 'developer', 'location', 'category', 'type',
  'description', 'config', 'priceRange', 'carpetArea', 'reraId',
  'possession', 'status', 'featured', 'images', 'amenities'
]);

function respond(res, status, data, isPublic = false) {
  res.setHeader('Cache-Control', isPublic ? 'public, max-age=60, stale-while-revalidate=300' : 'no-store, max-age=0');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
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
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new Error('Request body must be a JSON object.');
  }
  return body;
}

function cleanText(value, field, max, required = false) {
  if (value === undefined || value === null) {
    if (required) throw new Error(`${field} is required.`);
    return null;
  }
  if (typeof value !== 'string') throw new Error(`${field} must be text.`);
  const cleaned = value.trim();
  if (required && !cleaned) throw new Error(`${field} is required.`);
  if (cleaned.length > max || /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(cleaned)) {
    throw new Error(`${field} is invalid or too long.`);
  }
  if (/[<>]/.test(cleaned)) throw new Error(`${field} must not contain markup.`);
  return cleaned || null;
}

function slugify(value) {
  return String(value || '').toLowerCase()
    .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 255);
}

function validatePublicData(input, projectId) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new Error('A publicData object is required.');
  }
  for (const key of Object.keys(input)) {
    if (!PUBLIC_FIELDS.has(key)) throw new Error(`Unsupported public project field: ${key}.`);
  }

  const data = {
    id: projectId,
    title: cleanText(input.title, 'title', 255, true),
    developer: cleanText(input.developer, 'developer', 255, true),
    location: cleanText(input.location, 'location', 255, true),
    category: input.category === undefined ? 'launch' : input.category,
    type: cleanText(input.type === undefined ? 'Residential' : input.type, 'type', 64, true),
    description: cleanText(input.description, 'description', 20000),
    config: cleanText(input.config, 'config', 128),
    priceRange: cleanText(input.priceRange, 'priceRange', 128),
    carpetArea: cleanText(input.carpetArea, 'carpetArea', 128),
    reraId: cleanText(input.reraId, 'reraId', 100),
    possession: cleanText(input.possession, 'possession', 100),
    status: cleanText(input.status, 'status', 64),
    featured: input.featured === undefined ? false : input.featured,
    images: input.images === undefined ? [] : input.images,
    amenities: input.amenities === undefined ? [] : input.amenities
  };

  if (!['launch', 'uc', 'ready'].includes(data.category)) {
    throw new Error('category must be launch, uc, or ready.');
  }
  if (typeof data.featured !== 'boolean') throw new Error('featured must be true or false.');
  if (!Array.isArray(data.images) || data.images.length > 30 ||
      data.images.some(value => typeof value !== 'string' || value.length > 2048 ||
        !(value.startsWith('/images/') || value.startsWith('/uploads/') || /^https:\/\//i.test(value)))) {
    throw new Error('images must contain up to 30 safe relative image paths or HTTPS URLs.');
  }
  if (!Array.isArray(data.amenities) || data.amenities.length > 100 ||
      data.amenities.some(value => typeof value !== 'string' || !value.trim() || value.length > 200 || /[<>]/.test(value))) {
    throw new Error('amenities must contain up to 100 valid text items.');
  }
  data.images = [...new Set(data.images)];
  data.amenities = [...new Set(data.amenities.map(value => value.trim()))];
  data.slug = slugify(input.slug || data.title);
  if (!data.slug) throw new Error('A valid public project slug is required.');
  return data;
}

function isValidationError(error) {
  return error instanceof Error && /required|must be|invalid|too long|unsupported|images|amenities|category|slug/i.test(error.message);
}

function isUniqueViolation(error) {
  return error?.code === '23505';
}

export default async function handler(req, res) {
  if (!['GET', 'POST', 'PATCH'].includes(req.method)) {
    res.setHeader('Allow', 'GET, POST, PATCH');
    return respond(res, 405, { success: false, message: 'Method not allowed.' });
  }

  if (req.method === 'GET' && req.query?.scope === 'tenant') {
    if (!pool) return respond(res, 503, { success: false, message: 'Project publication queue is unavailable.' });
    try {
      const context = await getTenantContext(req);
      requirePermission(context, 'real_estate_projects.view');
      const result = await pool.query(
        `SELECT publication.id, publication.project_id, project.name AS project_name,
                publication.public_slug, publication.publication_status, publication.public_data,
                publication.submitted_at, publication.published_at,
                publication.created_at, publication.updated_at
         FROM project_publications AS publication
         INNER JOIN projects AS project
           ON project.id = publication.project_id
          AND project.organization_id = publication.organization_id
         WHERE publication.organization_id = $1
         ORDER BY publication.updated_at DESC
         LIMIT 500`,
        [context.organizationId]
      );
      return respond(res, 200, {
        success: true,
        count: result.rows.length,
        publications: result.rows
      });
    } catch (error) {
      if (['AUTHENTICATION_REQUIRED','PERMISSION_DENIED','ACTIVE_ORGANIZATION_MEMBERSHIP_REQUIRED','ORGANIZATION_SELECTION_REQUIRED','DATABASE_NOT_CONFIGURED','SESSION_CONFIGURATION_ERROR'].includes(error?.message)) {
        return permissionErrorResponse(res, error);
      }
      console.error('Tenant project publication queue error:', error?.message || 'Unknown error');
      return respond(res, 500, { success: false, message: 'Project publication queue could not be loaded.' });
    }
  }

  if (req.method === 'GET') {
    if (!pool) return respond(res, 503, { success: false, message: 'Project catalogue is unavailable.' }, true);
    try {
      const result = await pool.query(
        `SELECT public_data
         FROM project_publications
         WHERE publication_status = 'published'
         ORDER BY published_at DESC
         LIMIT 200`
      );
      return respond(res, 200, { success: true, count: result.rows.length, projects: result.rows.map(row => row.public_data) }, true);
    } catch (error) {
      console.error('Public project catalogue error:', error?.message || 'Unknown error');
      return respond(res, 503, { success: false, message: 'Project catalogue is not configured yet.' }, true);
    }
  }

  if (!sameOrigin(req)) {
    return respond(res, 403, { success: false, message: 'Cross-origin requests are not allowed.' });
  }
  if (!pool) return respond(res, 503, { success: false, message: 'PostgreSQL is not configured.' });

  try {
    const context = await getTenantContext(req);
    const body = parseBody(req);

    if (req.method === 'POST') {
      requirePermission(context, 'real_estate_projects.create');
      const projectId = typeof body.projectId === 'string' ? body.projectId : '';
      if (!PROJECT_ID_PATTERN.test(projectId)) {
        return respond(res, 400, { success: false, message: 'A valid Project 360° projectId is required.' });
      }
      const project = await pool.query(
        'SELECT id FROM projects WHERE id = $1 AND organization_id = $2 LIMIT 1',
        [projectId, context.organizationId]
      );
      if (!project.rowCount) return respond(res, 404, { success: false, message: 'Project not found.' });

      const publicData = validatePublicData(body.publicData, projectId);
      const id = randomUUID();
      const result = await pool.query(
        `INSERT INTO project_publications
          (id, organization_id, project_id, public_slug, public_data, created_by_user_id, updated_by_user_id)
         VALUES ($1,$2,$3,$4,$5::jsonb,$6,$6)
         RETURNING id, public_slug, publication_status, public_data, created_at, updated_at`,
        [id, context.organizationId, projectId, publicData.slug, JSON.stringify(publicData), context.userId]
      );
      return respond(res, 201, { success: true, message: 'Project publication draft created.', publication: result.rows[0] });
    }

    const publicationId = typeof req.query?.id === 'string' ? req.query.id : '';
    if (!PUBLICATION_ID_PATTERN.test(publicationId)) {
      return respond(res, 400, { success: false, message: 'A valid publication ID is required in the URL.' });
    }
    const action = typeof body.action === 'string' ? body.action : 'update';

    if (action === 'update') {
      requirePermission(context, 'real_estate_projects.update');
      const existing = await pool.query(
        `SELECT publication_status, project_id FROM project_publications
         WHERE id = $1 AND organization_id = $2 LIMIT 1`,
        [publicationId, context.organizationId]
      );
      if (!existing.rowCount) return respond(res, 404, { success: false, message: 'Publication not found.' });
      if (existing.rows[0].publication_status === 'published') {
        return respond(res, 409, { success: false, message: 'Unpublish this project before editing its public details.' });
      }
      const publicData = validatePublicData(body.publicData, existing.rows[0].project_id);
      const result = await pool.query(
        `UPDATE project_publications
         SET public_slug = $1, public_data = $2::jsonb, updated_by_user_id = $3, updated_at = CURRENT_TIMESTAMP
         WHERE id = $4 AND organization_id = $5
         RETURNING id, public_slug, publication_status, public_data, created_at, updated_at`,
        [publicData.slug, JSON.stringify(publicData), context.userId, publicationId, context.organizationId]
      );
      return respond(res, 200, { success: true, message: 'Publication draft updated.', publication: result.rows[0] });
    }

    if (action === 'submit') {
      requirePermission(context, 'real_estate_projects.update');
      const result = await pool.query(
        `UPDATE project_publications
         SET publication_status = 'pending_review', submitted_at = CURRENT_TIMESTAMP,
             updated_by_user_id = $1, updated_at = CURRENT_TIMESTAMP
         WHERE id = $2 AND organization_id = $3
           AND publication_status IN ('draft', 'unpublished')
         RETURNING id, public_slug, publication_status, public_data, submitted_at, updated_at`,
        [context.userId, publicationId, context.organizationId]
      );
      if (!result.rowCount) return respond(res, 409, { success: false, message: 'Publication not found or cannot be submitted in its current state.' });
      return respond(res, 200, { success: true, message: 'Publication submitted for review.', publication: result.rows[0] });
    }

    if (action === 'publish') {
      requirePermission(context, 'real_estate_projects.manage');
      const result = await pool.query(
        `UPDATE project_publications
         SET publication_status = 'published', published_at = CURRENT_TIMESTAMP,
             approved_by_user_id = $1, updated_by_user_id = $1, updated_at = CURRENT_TIMESTAMP
         WHERE id = $2 AND organization_id = $3
           AND publication_status IN ('draft', 'pending_review', 'unpublished')
         RETURNING id, public_slug, publication_status, public_data, published_at, updated_at`,
        [context.userId, publicationId, context.organizationId]
      );
      if (!result.rowCount) return respond(res, 409, { success: false, message: 'Publication not found or cannot be published in its current state.' });
      return respond(res, 200, { success: true, message: 'Project published.', publication: result.rows[0] });
    }

    if (action === 'unpublish') {
      requirePermission(context, 'real_estate_projects.manage');
      const result = await pool.query(
        `UPDATE project_publications
         SET publication_status = 'unpublished', published_at = NULL,
             updated_by_user_id = $1, updated_at = CURRENT_TIMESTAMP
         WHERE id = $2 AND organization_id = $3
           AND publication_status IN ('published', 'pending_review')
         RETURNING id, public_slug, publication_status, public_data, updated_at`,
        [context.userId, publicationId, context.organizationId]
      );
      if (!result.rowCount) return respond(res, 409, { success: false, message: 'Publication not found or cannot be unpublished in its current state.' });
      return respond(res, 200, { success: true, message: 'Project unpublished.', publication: result.rows[0] });
    }

    return respond(res, 400, { success: false, message: 'action must be update, submit, publish, or unpublish.' });
  } catch (error) {
    if (isValidationError(error)) return respond(res, 400, { success: false, message: error.message });
    if (isUniqueViolation(error)) return respond(res, 409, { success: false, message: 'This project or public slug already has a publication.' });
    if (['AUTHENTICATION_REQUIRED','PERMISSION_DENIED','ACTIVE_ORGANIZATION_MEMBERSHIP_REQUIRED','ORGANIZATION_SELECTION_REQUIRED','DATABASE_NOT_CONFIGURED','SESSION_CONFIGURATION_ERROR'].includes(error?.message)) {
      return permissionErrorResponse(res, error);
    }
    console.error('Project publication API error:', error?.message || 'Unknown error');
    return respond(res, 500, { success: false, message: 'Project publication operation failed. Check server logs.' });
  }
}
