import { createHash } from 'node:crypto';
import { getPool } from './db/pool.js';
import { getTenantContext } from './auth/tenant-context.js';
import { requirePermission, permissionErrorResponse } from './auth/permissions.js';

const pool = getPool();
const ORIGINS = new Set([
  'https://www.propertyfinderrealestate.com',
  'https://propertyfinderrealestate.com',
  'https://pfre-website.vercel.app',
  ...(process.env.ALLOWED_ORIGINS || '').split(',').map(v => v.trim()).filter(Boolean)
]);
const PROTECTED = new Set([
  'contact_family_audit_log',
  'contact_identity_document_access_events',
  'contact_timeline_events',
  'leave_license_parties',
  'project_redevelopment_approvals',
  'project_redevelopment_documents',
  'omni_import_items'
]);
const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/;

function send(res, status, body) {
  res.setHeader('Cache-Control', 'no-store, private, max-age=0');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return res.status(status).json(body);
}
function bodyOf(req) {
  if (typeof req.body === 'string') {
    try { return JSON.parse(req.body); } catch { return null; }
  }
  return req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : null;
}
function quoteIdentifier(value) {
  return '"' + String(value).replace(/"/g, '""') + '"';
}
function permissionFailure(error) {
  return ['AUTHENTICATION_REQUIRED', 'PERMISSION_DENIED',
    'ACTIVE_ORGANIZATION_MEMBERSHIP_REQUIRED', 'ORGANIZATION_SELECTION_REQUIRED',
    'DATABASE_NOT_CONFIGURED', 'SESSION_CONFIGURATION_ERROR'].includes(error?.message);
}

export default async function contactMergePreviewHandler(req, res) {
  res.setHeader('Vary', 'Origin');
  const origin = req.headers.origin;
  if (origin && !ORIGINS.has(origin)) return send(res, 403, { success: false, error: 'Origin not permitted.' });
  if (origin) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
  }
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST, OPTIONS');
    return send(res, 405, { success: false, error: 'Method not allowed.' });
  }
  if (process.env.VERCEL_ENV === 'production') {
    return send(res, 503, { success: false, code: 'CONTACT_MERGE_PREVIEW_NOT_ENABLED', error: 'Contact merge preview is not enabled in Production.' });
  }
  if (!pool) return send(res, 503, { success: false, code: 'DATABASE_NOT_CONFIGURED', error: 'Contact merge preview is unavailable.' });

  let client;
  let transactionOpen = false;
  try {
    const context = await getTenantContext(req);
    requirePermission(context, 'contacts.merge.preview');
    const body = bodyOf(req);
    const sourceId = typeof body?.sourceContactId === 'string' ? body.sourceContactId.trim() : '';
    const targetId = typeof body?.targetContactId === 'string' ? body.targetContactId.trim() : '';
    if (!ID_PATTERN.test(sourceId) || !ID_PATTERN.test(targetId) || sourceId === targetId) {
      return send(res, 400, { success: false, error: 'Two distinct valid contact IDs are required.' });
    }

    client = await pool.connect();
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    transactionOpen = true;
    const contacts = await client.query(
      `SELECT c.id, c.display_name, c.deleted_at,
              COALESCE(to_jsonb(c)->>'life_status', 'active') AS life_status
       FROM contacts c
       WHERE c.organization_id=$1 AND c.id = ANY($2::text[])`,
      [context.organizationId, [sourceId, targetId]]
    );
    if (contacts.rowCount !== 2) {
      await client.query('ROLLBACK');
      transactionOpen = false;
      return send(res, 404, { success: false, error: 'One or both contacts were not found in the active organisation.' });
    }
    const byId = new Map(contacts.rows.map(row => [String(row.id), row]));
    const source = byId.get(sourceId);
    const target = byId.get(targetId);
    if (source.deleted_at || target.deleted_at ||
        !['active', 'alive', 'current'].includes(String(source.life_status || '').toLowerCase()) ||
        !['active', 'alive', 'current'].includes(String(target.life_status || '').toLowerCase())) {
      await client.query('ROLLBACK');
      transactionOpen = false;
      return send(res, 409, { success: false, error: 'Both contacts must be active and not archived to preview a merge.' });
    }

    const fkResult = await client.query(
      `SELECT con.conname AS constraint_name,
              rel.relname AS table_name,
              ref_col.attname AS column_name,
              EXISTS (
                SELECT 1 FROM pg_attribute org_col
                WHERE org_col.attrelid=rel.oid AND org_col.attname='organization_id'
                  AND org_col.attnum > 0 AND NOT org_col.attisdropped
              ) AS has_organization_id
       FROM pg_constraint con
       JOIN pg_class rel ON rel.oid=con.conrelid
       JOIN pg_namespace ns ON ns.oid=rel.relnamespace
       JOIN LATERAL unnest(con.conkey, con.confkey) WITH ORDINALITY
         AS fk(local_attnum, remote_attnum, ord) ON TRUE
       JOIN pg_attribute ref_col ON ref_col.attrelid=rel.oid AND ref_col.attnum=fk.local_attnum
       JOIN pg_attribute remote_col ON remote_col.attrelid=con.confrelid AND remote_col.attnum=fk.remote_attnum
       WHERE con.contype='f'
         AND con.confrelid='public.contacts'::regclass
         AND ns.nspname='public'
         AND remote_col.attname='id'
       ORDER BY rel.relname, con.conname, fk.ord`
    );

    const relationCounts = [];
    for (const fk of fkResult.rows) {
      const table = 'public.' + quoteIdentifier(fk.table_name);
      const column = 'r.' + quoteIdentifier(fk.column_name);
      const scope = fk.has_organization_id
        ? 'r.organization_id=$2'
        : `EXISTS (SELECT 1 FROM public.contacts tenant_contact WHERE tenant_contact.id=${column} AND tenant_contact.organization_id=$2)`;
      const counts = {};
      for (const [label, contactId] of [['source', sourceId], ['target', targetId]]) {
        const result = await client.query(
          `SELECT count(*)::int AS count FROM ${table} r WHERE ${column}=$1 AND ${scope}`,
          [contactId, context.organizationId]
        );
        counts[label] = result.rows[0]?.count || 0;
      }
      relationCounts.push({
        constraint: fk.constraint_name,
        table: fk.table_name,
        column: fk.column_name,
        protectedHistory: PROTECTED.has(fk.table_name),
        sourceCount: counts.source,
        targetCount: counts.target
      });
    }

    const collisions = { addressLinkUniqueKey: 0, sourceIdentityUniqueKey: 0 };
    const addressCheck = await client.query(
      `SELECT count(*)::int AS count
       FROM contact_address_links s
       JOIN contact_address_links t
         ON t.organization_id=s.organization_id
        AND t.address_record_id=s.address_record_id
        AND t.address_role=s.address_role
       WHERE s.organization_id=$1 AND s.contact_id=$2 AND t.contact_id=$3`,
      [context.organizationId, sourceId, targetId]
    );
    collisions.addressLinkUniqueKey = addressCheck.rows[0]?.count || 0;
    const identityCheck = await client.query(
      `SELECT count(*)::int AS count
       FROM omni_source_identities s
       JOIN omni_source_identities t
         ON t.organization_id=s.organization_id
        AND t.source_type=s.source_type
        AND t.source_account_key=s.source_account_key
        AND t.source_identity_hash=s.source_identity_hash
       WHERE s.organization_id=$1 AND s.contact_id=$2 AND t.contact_id=$3`,
      [context.organizationId, sourceId, targetId]
    );
    collisions.sourceIdentityUniqueKey = identityCheck.rows[0]?.count || 0;

    const blockers = [
      'MERGE_WRITES_NOT_IMPLEMENTED',
      'REVERSIBLE_SNAPSHOT_AND_UNDO_NOT_IMPLEMENTED',
      'SELF_REFERENCE_AND_CYCLE_ANALYSIS_NOT_IMPLEMENTED',
      'ALL_UNIQUE_INDEX_POLICIES_NOT_YET_VALIDATED'
    ];
    if (collisions.addressLinkUniqueKey) blockers.push('ADDRESS_LINK_UNIQUE_COLLISION');
    if (collisions.sourceIdentityUniqueKey) blockers.push('SOURCE_IDENTITY_COLLISION');
    const previewMaterial = JSON.stringify({
      organizationId: context.organizationId, sourceId, targetId,
      relationCounts, collisions, blockers
    });
    const previewId = createHash('sha256').update(previewMaterial).digest('hex');
    await client.query('COMMIT');
    transactionOpen = false;
    return send(res, 200, {
      success: true,
      previewId,
      source: { id: source.id, displayName: source.display_name },
      target: { id: target.id, displayName: target.display_name },
      relationCounts,
      protectedHistoryCount: relationCounts.filter(row => row.protectedHistory)
        .reduce((sum, row) => sum + row.sourceCount + row.targetCount, 0),
      uniqueCollisions: collisions,
      blockers,
      candidateForReview: blockers.length === 0,
      mergeAllowed: false
    });
  } catch (error) {
    if (transactionOpen && client) {
      try { await client.query('ROLLBACK'); } catch {}
    }
    if (permissionFailure(error)) return permissionErrorResponse(res, error);
    console.error('Contact merge preview failed:', error?.message || 'UNKNOWN_ERROR');
    return send(res, 500, { success: false, error: 'The contact merge preview could not be completed.' });
  } finally {
    if (client) client.release();
  }
}
