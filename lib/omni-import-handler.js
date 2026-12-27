import { createHash } from 'node:crypto';
import { getPool } from './db/pool.js';
import { getTenantContext } from './auth/tenant-context.js';
import { setTenantContextInTransaction, withTenantTransaction } from './db/tenant-transaction.js';
import { requirePermission, permissionErrorResponse } from './auth/permissions.js';
import { parseVCard, parseWhatsAppText } from './omni-import-parsers.js';
import { parseGoogleContactsCsv } from './omni-import-csv.js';
import { findImportCandidates } from './omni-import-matching.js';
import { decryptOmniImportPayload } from './security/omni-import-encryption.js';
import { createCanonicalContactFromVCard, recordOmniSourceIdentity } from './omni-import-commit.js';
import {
  encryptOmniImportPayload,
  getOmniImportKeyVersion
} from './security/omni-import-encryption.js';

const pool = getPool();
const MAX_BYTES = 4 * 1024 * 1024; // Keep below Vercel Functions' request-body limit.
const MAX_ITEMS = 5000;
const ORIGINS = new Set([
  'https://www.propertyfinderrealestate.com',
  'https://propertyfinderrealestate.com',
  'https://pfre-website.vercel.app',
  ...(process.env.ALLOWED_ORIGINS || '').split(',').map(v => v.trim()).filter(Boolean)
]);

function digest(value) {
  return createHash('sha256').update(value).digest('hex');
}
function jsonBody(body) {
  if (typeof body === 'string') {
    try { return JSON.parse(body); } catch { throw new Error('INVALID_JSON'); }
  }
  return body && typeof body === 'object' && !Array.isArray(body) ? body : null;
}
function send(res, status, payload) {
  res.setHeader('Cache-Control', 'no-store, private');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return res.status(status).json(payload);
}
export function safePreview(sourceType, item) {
  // Persist only non-identifying review metadata. Names, organisations, sender
  // labels, timestamps and message content are derived after authorised
  // decryption and are never copied into the staging JSONB column.
  if (sourceType === 'android_contacts_vcf' || sourceType === 'google_contacts_csv') {
    return {
      hasName: Boolean(String(item.name?.displayName || '').trim()),
      phoneCount: Array.isArray(item.phones) ? item.phones.length : 0,
      emailCount: Array.isArray(item.emails) ? item.emails.length : 0
    };
  }
  return { kind: item.kind === 'message' ? 'message' : 'system' };
}
export function reviewPreview(sourceType, item) {
  // This object exists only in the authorised HTTP response; it is never
  // persisted in omni_import_items.safe_preview or audit metadata.
  if (sourceType === 'android_contacts_vcf' || sourceType === 'google_contacts_csv') {
    return {
      displayName: String(item.name?.displayName || 'Unnamed contact').slice(0, 120),
      organization: String(item.organization || '').slice(0, 120),
      phoneCount: Array.isArray(item.phones) ? item.phones.length : 0,
      emailCount: Array.isArray(item.emails) ? item.emails.length : 0
    };
  }
  return {
    senderLabel: String(item.sender || 'System').slice(0, 80),
    timestampLabel: String(item.timestampRaw || '').slice(0, 40),
    kind: item.kind === 'message' ? 'message' : 'system'
  };
}

export function requireOmniImportPermission(context, method, action) {
  if (method === 'GET') {
    requirePermission(context, 'contacts.import.view');
    return;
  }
  if (method === 'POST') {
    requirePermission(context, 'contacts.import.stage');
    return;
  }
  if (method !== 'PATCH') throw new Error('OMNI_IMPORT_METHOD_UNSUPPORTED');
  if (action === 'commit') {
    requirePermission(context, 'contacts.import.commit');
    // Import commit creates a new canonical contact, so both capabilities are required.
    requirePermission(context, 'contacts.create');
    return;
  }
  if (['approve', 'reject', 'link_existing'].includes(action)) {
    requirePermission(context, 'contacts.import.review');
    return;
  }
  // Fail closed for malformed/unknown actions; request validation returns the
  // client-facing 400 after the caller has demonstrated review authority.
  requirePermission(context, 'contacts.import.review');
}

function parsedItems(sourceType, rawText, rowOffset = 0) {
  if (sourceType === 'google_contacts_csv') {
    return parseGoogleContactsCsv(rawText, rowOffset).map((payload, index) => ({ itemType: 'contact', payload, preview: safePreview(sourceType, payload), index }));
  }
  if (sourceType === 'android_contacts_vcf' || sourceType === 'google_contacts_csv') {
    return parseVCard(rawText).map((payload, index) => ({
      itemType: 'contact',
      payload,
      preview: safePreview(sourceType, payload),
      index
    }));
  }
  return parseWhatsAppText(rawText).map((payload, index) => ({
    itemType: 'message',
    payload,
    preview: safePreview(sourceType, payload),
    index
  }));
}

export default async function omniImportHandler(req, res) {
  res.setHeader('Cache-Control', 'no-store, private');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Vary', 'Origin');

  const origin = req.headers.origin;
  if (origin && !ORIGINS.has(origin)) return send(res, 403, { success: false, error: 'Origin not permitted.' });
  if (origin) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Omni-Source-Type, X-Omni-File-Name');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (!['GET', 'POST', 'PATCH'].includes(req.method)) {
    res.setHeader('Allow', 'GET, POST, PATCH, OPTIONS');
    return send(res, 405, { success: false, error: 'Method not allowed.' });
  }
  if (!pool) return send(res, 503, { success: false, code: 'DATABASE_NOT_CONFIGURED', error: 'Import staging is unavailable.' });

  let client;
  try {
    const context = await getTenantContext(req);
    const patchBody = req.method === 'PATCH' ? jsonBody(req.body) : null;
    requireOmniImportPermission(context, req.method, patchBody?.action);

    if (req.method === 'GET') {
      const batchId = typeof req.query?.batchId === 'string' ? req.query.batchId : '';
      if (batchId) {
        const result = await withTenantTransaction(pool, context, async (tenantClient) => {
          const batch = await tenantClient.query(
            `SELECT id, source_type, status, source_file_name, item_count,
                    approved_count, rejected_count, created_at, completed_at
             FROM omni_import_batches
             WHERE organization_id=$1 AND id=$2
             LIMIT 1`,
            [context.organizationId, batchId]
          );
          if (!batch.rowCount) return null;
          const items = await tenantClient.query(
            `SELECT i.id, i.source_item_type, i.safe_preview, i.encrypted_payload,
                    i.encryption_key_version, i.item_fingerprint, i.validation_status,
                    i.review_status, i.candidate_contact_ids, i.match_signals, i.created_at,
                    b.source_type,
                    COALESCE(candidate_rows.candidate_contacts, '[]'::jsonb) AS candidate_contacts
             FROM omni_import_items i
             JOIN omni_import_batches b
               ON b.organization_id=i.organization_id AND b.id=i.batch_id
             LEFT JOIN LATERAL (
               SELECT jsonb_agg(jsonb_build_object('id', c.id, 'displayName', c.display_name)) AS candidate_contacts
               FROM unnest(i.candidate_contact_ids) AS candidates(candidate_id)
               JOIN contacts c
                 ON c.organization_id=i.organization_id AND c.id=candidates.candidate_id
             ) candidate_rows ON TRUE
             WHERE i.organization_id=$1 AND i.batch_id=$2
             ORDER BY i.created_at, i.id
             LIMIT 5000`,
            [context.organizationId, batchId]
          );
          const reviewItems = items.rows.map(row => {
            if (!row.encrypted_payload || !row.encryption_key_version || !row.item_fingerprint) {
              throw new Error('OMNI_IMPORT_CIPHERTEXT_UNAVAILABLE');
            }
            const payload = decryptOmniImportPayload(row.encrypted_payload, {
              organizationId: context.organizationId,
              sourceType: row.source_type,
              itemType: row.source_item_type,
              fingerprint: row.item_fingerprint,
              keyVersion: row.encryption_key_version
            });
            const { encrypted_payload, encryption_key_version, item_fingerprint, source_type, ...safeRow } = row;
            return { ...safeRow, safe_preview: reviewPreview(source_type, payload) };
          });
          return { batch: batch.rows[0], items: reviewItems };
        });
        if (!result) return send(res, 404, { success: false, error: 'Import batch not found.' });
        return send(res, 200, { success: true, ...result });
      }
      const batches = await withTenantTransaction(pool, context, (tenantClient) => tenantClient.query(
        `SELECT id, source_type, status, source_file_name, item_count,
                approved_count, rejected_count, created_at, completed_at
         FROM omni_import_batches
         WHERE organization_id=$1
         ORDER BY created_at DESC
         LIMIT 50`,
        [context.organizationId]
      ));
      return send(res, 200, { success: true, batches: batches.rows });
    }

    if (req.method === 'PATCH') {
      const body = jsonBody(req.body);
      const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
      if (!body || typeof body.batchId !== 'string' || !uuidPattern.test(body.batchId) ||
          typeof body.itemId !== 'string' || !uuidPattern.test(body.itemId) ||
          !['approve', 'reject', 'commit', 'link_existing'].includes(body.action)) {
        return send(res, 400, { success: false, error: 'A batch, item and supported review action are required.' });
      }
      const note = typeof body.note === 'string' ? body.note.trim().slice(0, 500) : null;
      client = await pool.connect();
      await client.query('BEGIN');
      await setTenantContextInTransaction(client, context);
      const item = await client.query(
        `SELECT i.id, i.review_status, i.encrypted_payload, i.encryption_key_version,
                i.item_fingerprint, i.candidate_contact_ids, i.match_signals, i.source_item_type,
                b.source_type
         FROM omni_import_items i
         JOIN omni_import_batches b
           ON b.organization_id=i.organization_id AND b.id=i.batch_id
         WHERE i.organization_id=$1 AND i.batch_id=$2 AND i.id=$3
         FOR UPDATE OF i`,
        [context.organizationId, body.batchId, body.itemId]
      );
      if (!item.rowCount) {
        await client.query('ROLLBACK');
        return send(res, 404, { success: false, error: 'Staged import item not found.' });
      }
      if (body.action === 'link_existing') {
        const staged = item.rows[0];
        const candidateIds = Array.isArray(staged.candidate_contact_ids) ? staged.candidate_contact_ids : [];
        if (!['needs_review', 'approved'].includes(staged.review_status)) {
          await client.query('ROLLBACK');
          return send(res, 409, { success: false, error: 'Only an unresolved possible duplicate can be linked.' });
        }
        if (!candidateIds.includes(body.contactId) || typeof body.contactId !== 'string') {
          await client.query('ROLLBACK');
          return send(res, 422, { success: false, error: 'Choose one of the organisation-scoped candidate contacts shown for this item.' });
        }
        const existingContact = await client.query(
          'SELECT id FROM contacts WHERE organization_id=$1 AND id=$2 LIMIT 1',
          [context.organizationId, body.contactId]
        );
        if (!existingContact.rowCount) {
          await client.query('ROLLBACK');
          return send(res, 404, { success: false, error: 'The selected Contact 360 record is no longer available in this organisation.' });
        }
        await recordOmniSourceIdentity(client, {
          organizationId: context.organizationId,
          contactId: body.contactId,
          sourceType: staged.source_type,
          itemFingerprint: staged.item_fingerprint,
          batchId: body.batchId,
          tenantContext: context
        });
        await client.query(
          `UPDATE omni_import_items
           SET review_status='committed', resolved_contact_id=$4, reviewed_by_user_id=$5,
               reviewed_at=now(), committed_at=now(), review_note=$6, updated_at=now()
           WHERE organization_id=$1 AND batch_id=$2 AND id=$3`,
          [context.organizationId, body.batchId, body.itemId, body.contactId, context.userId,
            note || 'Linked to an existing Contact 360 record; no contact fields were changed.']
        );
        await client.query(
          `INSERT INTO omni_import_audit_events
            (organization_id,batch_id,item_id,actor_user_id,event_type,event_metadata)
           VALUES ($1,$2,$3,$4,'item_committed',$5::jsonb)`,
          [context.organizationId, body.batchId, body.itemId, context.userId,
            JSON.stringify({ contactId: body.contactId, operation: 'link_existing_contact' })]
        );
        const totals = await client.query(
          `SELECT
             count(*) FILTER (WHERE review_status='committed')::int AS committed_count,
             count(*) FILTER (WHERE review_status='rejected')::int AS rejected_count,
             count(*) FILTER (WHERE review_status IN ('staged','needs_review','approved'))::int AS pending_count,
             count(*)::int AS total_count
           FROM omni_import_items WHERE organization_id=$1 AND batch_id=$2`,
          [context.organizationId, body.batchId]
        );
        const t = totals.rows[0];
        const terminalCount = t.committed_count + t.rejected_count;
        const batchStatus = t.pending_count > 0 || terminalCount < t.total_count
          ? 'ready_for_review'
          : terminalCount === t.total_count && t.committed_count === 0 ? 'rejected' : 'completed';
        await client.query(
          `UPDATE omni_import_batches SET status=$3, approved_count=$4,
             rejected_count=$5, completed_at=CASE WHEN $3 IN ('completed','rejected') THEN now() ELSE NULL END,
             updated_at=now()
           WHERE organization_id=$1 AND id=$2`,
          [context.organizationId, body.batchId, batchStatus, t.committed_count, t.rejected_count]
        );
        await client.query('COMMIT');
        return send(res, 200, {
          success: true, decision: 'link_existing',
          contact: { id: body.contactId },
          message: 'The import item is linked to the selected Contact 360 record. No contact fields were overwritten or merged.'
        });
      }
      if (body.action === 'commit') {
        const staged = item.rows[0];
        if (staged.review_status !== 'approved') {
          await client.query('ROLLBACK');
          return send(res, 409, { success: false, error: 'Approve this item before committing it.' });
        }
        if (!['android_contacts_vcf', 'google_contacts_csv'].includes(staged.source_type) || staged.source_item_type !== 'contact') {
          await client.query('ROLLBACK');
          return send(res, 422, { success: false, error: 'Only approved contact-export items can create canonical Contacts. WhatsApp messages are not contact records.' });
        }
        if (staged.match_signals?.duplicateInImport === true) {
          await client.query('ROLLBACK');
          return send(res, 409, { success: false, code: 'DUPLICATE_WITHIN_IMPORT', error: 'This row repeats a phone number or email from another row in the same CSV batch. Reject the duplicate row before committing.' });
        }
        if (Array.isArray(staged.candidate_contact_ids) && staged.candidate_contact_ids.length) {
          await client.query('ROLLBACK');
          return send(res, 409, { success: false, code: 'CONTACT_MATCH_REQUIRES_RESOLUTION', error: 'This item has possible existing matches. Resolve the duplicate before creating or merging a contact.' });
        }
        if (!staged.encrypted_payload || !staged.encryption_key_version) {
          await client.query('ROLLBACK');
          return send(res, 503, { success: false, code: 'OMNI_IMPORT_CIPHERTEXT_UNAVAILABLE', error: 'The encrypted source item is unavailable.' });
        }
        const payload = decryptOmniImportPayload(staged.encrypted_payload, {
          organizationId: context.organizationId,
          sourceType: staged.source_type,
          itemType: staged.source_item_type,
          fingerprint: staged.item_fingerprint,
          keyVersion: staged.encryption_key_version
        });
        const created = await createCanonicalContactFromVCard(client, context.organizationId, payload, {
          batchId: body.batchId,
          itemId: body.itemId,
          sourceType: staged.source_type,
          actorUserId: context.userId,
          tenantContext: context
        });
        await recordOmniSourceIdentity(client, {
          organizationId: context.organizationId,
          contactId: created.id,
          sourceType: staged.source_type,
          itemFingerprint: staged.item_fingerprint,
          batchId: body.batchId,
          tenantContext: context
        });
        await client.query(
          `UPDATE omni_import_items
           SET review_status='committed', resolved_contact_id=$4, committed_at=now(), updated_at=now()
           WHERE organization_id=$1 AND batch_id=$2 AND id=$3`,
          [context.organizationId, body.batchId, body.itemId, created.id]
        );
        await client.query(
          `INSERT INTO omni_import_audit_events
            (organization_id,batch_id,item_id,actor_user_id,event_type,event_metadata)
           VALUES ($1,$2,$3,$4,'item_committed',$5::jsonb)`,
          [context.organizationId, body.batchId, body.itemId, context.userId,
            JSON.stringify({ contactId: created.id, operation: 'create_new_contact' })]
        );
        const totals = await client.query(
          `SELECT
             count(*) FILTER (WHERE review_status='approved')::int AS approved_count,
             count(*) FILTER (WHERE review_status='committed')::int AS committed_count,
             count(*) FILTER (WHERE review_status='rejected')::int AS rejected_count,
             count(*) FILTER (WHERE review_status IN ('staged','needs_review'))::int AS pending_count,
             count(*)::int AS total_count
           FROM omni_import_items WHERE organization_id=$1 AND batch_id=$2`,
          [context.organizationId, body.batchId]
        );
        const t = totals.rows[0];
        const terminalCount = t.committed_count + t.rejected_count;
        const batchStatus = t.pending_count > 0 || terminalCount < t.total_count
          ? 'ready_for_review'
          : terminalCount === t.total_count && t.committed_count === 0
            ? 'rejected' : 'completed';
        await client.query(
          `UPDATE omni_import_batches SET status=$3, approved_count=$4,
             rejected_count=$5, completed_at=CASE WHEN $3 IN ('completed','rejected') THEN now() ELSE NULL END,
             updated_at=now()
           WHERE organization_id=$1 AND id=$2`,
          [context.organizationId, body.batchId, batchStatus, t.committed_count, t.rejected_count]
        );
        await client.query('COMMIT');
        return send(res, 200, {
          success: true, decision: 'commit',
          contact: created,
          message: 'A new Contact 360 record was created. Existing contacts were not modified or merged.'
        });
      }
      if (!['staged', 'needs_review'].includes(item.rows[0].review_status)) {
        await client.query('ROLLBACK');
        return send(res, 409, { success: false, error: 'This import item has already been reviewed or committed.' });
      }
      const approved = body.action === 'approve';
      await client.query(
        `UPDATE omni_import_items
         SET review_status=$4, reviewed_by_user_id=$5, reviewed_at=now(),
             review_note=$6, updated_at=now()
         WHERE organization_id=$1 AND batch_id=$2 AND id=$3`,
        [context.organizationId, body.batchId, body.itemId, approved ? 'approved' : 'rejected', context.userId, note]
      );
      await client.query(
        `INSERT INTO omni_import_audit_events
          (organization_id,batch_id,item_id,actor_user_id,event_type,event_metadata)
         VALUES ($1,$2,$3,$4,$5,$6::jsonb)`,
        [
          context.organizationId, body.batchId, body.itemId, context.userId,
          approved ? 'item_approved' : 'item_rejected',
          JSON.stringify({ noteProvided: Boolean(note) })
        ]
      );
      const counts = await client.query(
        `SELECT
           count(*) FILTER (WHERE review_status='approved')::int AS approved_count,
           count(*) FILTER (WHERE review_status='rejected')::int AS rejected_count,
           count(*) FILTER (WHERE review_status IN ('staged','needs_review'))::int AS pending_count,
           count(*)::int AS total_count
         FROM omni_import_items
         WHERE organization_id=$1 AND batch_id=$2`,
        [context.organizationId, body.batchId]
      );
      const totals = counts.rows[0];
      const batchStatus = totals.pending_count > 0 ? 'ready_for_review'
        : totals.approved_count === 0 ? 'rejected' : 'partially_approved';
      await client.query(
        `UPDATE omni_import_batches
         SET approved_count=$3, rejected_count=$4, status=$5, updated_at=now()
         WHERE organization_id=$1 AND id=$2`,
        [context.organizationId, body.batchId, totals.approved_count, totals.rejected_count, batchStatus]
      );
      await client.query('COMMIT');
      return send(res, 200, {
        success: true,
        decision: body.action,
        batch: {
          id: body.batchId,
          status: batchStatus,
          approvedCount: totals.approved_count,
          rejectedCount: totals.rejected_count,
          pendingCount: totals.pending_count
        },
        message: approved
          ? 'Item approved for a later commit step. No canonical contact was changed.'
          : 'Item rejected. The source payload remains encrypted in the staging audit trail.'
      });
    }

    // Fail closed before parsing or opening a transaction if the dedicated import key is absent/invalid.
    const keyVersion = getOmniImportKeyVersion();
    encryptOmniImportPayload({ keyCheck: true }, {
      organizationId: context.organizationId,
      sourceType: 'android_contacts_vcf',
      itemType: 'contact',
      fingerprint: 'configuration-check',
      keyVersion
    });

    const contentType = String(req.headers['content-type'] || '').toLowerCase();
    const body = contentType.startsWith('text/plain')
      ? {
          sourceType: typeof req.headers['x-omni-source-type'] === 'string' ? req.headers['x-omni-source-type'] : '',
          fileName: (() => { try { return decodeURIComponent(String(req.headers['x-omni-file-name'] || '')); } catch { return ''; } })(),
          rawText: typeof req.body === 'string' ? req.body : Buffer.isBuffer(req.body) ? req.body.toString('utf8') : ''
        }
      : jsonBody(req.body);
    if (!body) return send(res, 400, { success: false, error: 'A valid import request body is required.' });
    const sourceType = body.sourceType;
    if (sourceType === 'google_contacts_csv' && !(typeof body.sourceGroupHash === 'string' && /^[a-f0-9]{64}$/i.test(body.sourceGroupHash))) {
      return send(res, 400, { success: false, error: 'A SHA-256 source file fingerprint is required for chunked CSV duplicate detection.' });
    }
    if (!['android_contacts_vcf', 'google_contacts_csv', 'personal_whatsapp_export'].includes(sourceType)) {
      return send(res, 400, { success: false, error: 'Unsupported import source.' });
    }
    if (typeof body.rawText !== 'string' || !body.rawText.trim()) {
      return send(res, 400, { success: false, error: 'The selected export file is empty or invalid.' });
    }
    const byteLength = Buffer.byteLength(body.rawText, 'utf8');
    if (byteLength > MAX_BYTES) return send(res, 413, { success: false, error: 'Secure staging is limited to 4 MB per export.' });
    // User-supplied filenames can contain personal data; do not persist them.
    const fileName = null;
    const fileHash = digest(body.rawText);
    const sourceGroupHash = typeof body.sourceGroupHash === 'string' && /^[a-f0-9]{64}$/i.test(body.sourceGroupHash)
      ? body.sourceGroupHash.toLowerCase() : null;
    const items = parsedItems(sourceType, body.rawText, Number.isInteger(body.rowOffset) && body.rowOffset >= 0 ? body.rowOffset : 0);
    if (!items.length) return send(res, 422, { success: false, error: 'No supported contact or message records were found in this export.' });
    if (items.length > MAX_ITEMS) return send(res, 413, { success: false, error: 'This export contains too many records. Split it into smaller selected exports.' });

    client = await pool.connect();
    await client.query('BEGIN');
    await setTenantContextInTransaction(client, context);
    // Serialize identical uploads for the same organisation/source to prevent
    // concurrent duplicate batches before the idempotency lookup.
    await client.query(
      'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
      [`${context.organizationId}:${sourceType}:${fileHash}`]
    );

    const existing = await client.query(
      `SELECT id, status, item_count FROM omni_import_batches
       WHERE organization_id=$1 AND source_type=$2 AND source_file_sha256=$3
       ORDER BY created_at DESC LIMIT 1`,
      [context.organizationId, sourceType, fileHash]
    );
    if (existing.rowCount) {
      await client.query('ROLLBACK');
      return send(res, 200, {
        success: true,
        duplicateBatch: true,
        batch: existing.rows[0],
        message: 'This exact export has already been staged in this organisation.'
      });
    }

    const batchResult = await client.query(
      `INSERT INTO omni_import_batches
        (organization_id, source_type, status, initiated_by_user_id,
         source_file_name, source_file_sha256, source_metadata, item_count)
       VALUES ($1,$2,'processing',$3,$4,$5,$6::jsonb,$7)
       RETURNING id`,
      [
        context.organizationId, sourceType, context.userId, fileName, fileHash,
        JSON.stringify({ parser: sourceType === 'google_contacts_csv' ? 'google-contacts-csv-v1' : 'omni-import-parsers-v1', byteLength, keyVersion, source_group_hash: sourceGroupHash }),
        items.length
      ]
    );
    const batchId = batchResult.rows[0].id;
    const candidateReviews = await findImportCandidates(
      client, context.organizationId, sourceType, items
    );
    // For chunked Google Contacts uploads, carry endpoint fingerprints across
    // earlier batches from the same file so a duplicate cannot evade review
    // merely because the browser split the CSV at a batch boundary.
    const seenEndpoints = new Set();
    if (sourceType === 'google_contacts_csv' && sourceGroupHash) {
      const previousItems = await client.query(
        `SELECT i.encrypted_payload, i.encryption_key_version, i.item_fingerprint,
                i.source_item_type, b.source_type
         FROM omni_import_batches b
         JOIN omni_import_items i
           ON i.organization_id=b.organization_id AND i.batch_id=b.id
         WHERE b.organization_id=$1 AND b.source_type=$2
           AND b.source_metadata->>'source_group_hash'=$3
           AND i.encrypted_payload IS NOT NULL AND i.encryption_key_version IS NOT NULL`,
        [context.organizationId, sourceType, sourceGroupHash]
      );
      for (const row of previousItems.rows) {
        const priorPayload = decryptOmniImportPayload(row.encrypted_payload, {
          organizationId: context.organizationId,
          sourceType: row.source_type,
          itemType: row.source_item_type,
          fingerprint: row.item_fingerprint,
          keyVersion: row.encryption_key_version
        });
        for (const phone of priorPayload.phones || []) {
          const key = String(phone.number || '').replace(/\D/g, '').replace(/^0(?=\d{10}$)/, '91').replace(/^(?=\d{10}$)/, '91');
          if (key.length >= 8) seenEndpoints.add(key);
        }
        for (const email of priorPayload.emails || []) {
          const key = String(email.address || '').trim().toLowerCase();
          if (key) seenEndpoints.add(key);
        }
      }
    }
    // Mark repeated endpoints within this selected CSV/VCF batch for manual rejection.
    for (let index = 0; index < items.length; index += 1) {
      const payload = items[index].payload || {};
      const keys = [
        ...(payload.phones || []).map(value => String(value.number || '').replace(/\D/g, '').replace(/^0(?=\d{10}$)/, '91').replace(/^(?=\d{10}$)/, '91')).filter(value => value.length >= 8),
        ...(payload.emails || []).map(value => String(value.address || '').trim().toLowerCase()).filter(Boolean)
      ];
      const repeated = keys.some(key => seenEndpoints.has(key));
      for (const key of keys) seenEndpoints.add(key);
      if (repeated) candidateReviews[index].matchSignals = {
        ...(candidateReviews[index].matchSignals || {}),
        duplicateInImport: true,
        requiresHumanReview: true
      };
    }
    const candidateItemCount = candidateReviews.filter(review => review.candidateContactIds.length > 0 || review.matchSignals?.duplicateInImport).length;

    for (let offset = 0; offset < items.length; offset += 100) {
      const chunk = items.slice(offset, offset + 100);
      const values = [];
      const tuples = [];
      for (const item of chunk) {
        const canonicalPayload = JSON.stringify(item.payload);
        const fingerprint = digest(`${sourceType}:${fileHash}:${item.index}:${canonicalPayload}`);
        const sourceKeyHash = digest(`${sourceType}:${fileHash}:${item.index}`);
        const encrypted = encryptOmniImportPayload(item.payload, {
          organizationId: context.organizationId,
          sourceType,
          itemType: item.itemType,
          fingerprint,
          keyVersion
        });
        const base = values.length;
        const review = candidateReviews[item.index] || {
          candidateContactIds: [],
          matchSignals: { exactPhoneCount: 0, exactEmailCount: 0, nameOnlyCandidate: false, requiresHumanReview: false }
        };
        const reviewStatus = review.candidateContactIds.length || review.matchSignals?.duplicateInImport ? 'needs_review' : 'staged';
        const preview = { ...item.preview, candidateCount: review.candidateContactIds.length };
        values.push(
          context.organizationId, batchId, item.itemType, sourceKeyHash,
          fingerprint, encrypted.envelope, encrypted.keyVersion,
          JSON.stringify(preview), review.candidateContactIds,
          reviewStatus, JSON.stringify(review.matchSignals)
        );
        tuples.push(`(${base + 1},${base + 2},${base + 3},${base + 4},${base + 5},${base + 6},${base + 7},${base + 8}::jsonb,${base + 9}::varchar(64)[],${base + 10},${base + 11}::jsonb)`);
      }
      await client.query(
        `INSERT INTO omni_import_items
          (organization_id,batch_id,source_item_type,source_item_key_hash,
           item_fingerprint,encrypted_payload,encryption_key_version,safe_preview,
           candidate_contact_ids,review_status,match_signals)
         VALUES ${tuples.join(',')}
         ON CONFLICT (organization_id,batch_id,item_fingerprint) DO NOTHING`,
        values
      );
    }

    await client.query(
      `UPDATE omni_import_batches
       SET status='ready_for_review', updated_at=now()
       WHERE organization_id=$1 AND id=$2`,
      [context.organizationId, batchId]
    );
    await client.query(
      `INSERT INTO omni_import_audit_events
        (organization_id,batch_id,actor_user_id,event_type,event_metadata)
       VALUES ($1,$2,$3,'batch_created',$4::jsonb)`,
      [
        context.organizationId, batchId, context.userId,
        JSON.stringify({ sourceType, itemCount: items.length, candidateItemCount, fileHash, keyVersion })
      ]
    );
    await client.query('COMMIT');
    return send(res, 201, {
      success: true,
      batch: { id: batchId, sourceType, status: 'ready_for_review', itemCount: items.length, candidateItemCount },
      message: 'Export encrypted and staged for review. No canonical contacts or messages were changed.'
    });
  } catch (error) {
    if (client) {
      try { await client.query('ROLLBACK'); } catch {}
    }
    const code = error?.message || '';
    if (['AUTHENTICATION_REQUIRED','PERMISSION_DENIED','ACTIVE_ORGANIZATION_MEMBERSHIP_REQUIRED','ORGANIZATION_SELECTION_REQUIRED','DATABASE_NOT_CONFIGURED','SESSION_CONFIGURATION_ERROR','TENANT_DATABASE_CONTEXT_REQUIRED','TENANT_DATABASE_CONTEXT_MISMATCH'].includes(code)) {
      return permissionErrorResponse(res, error);
    }
    if (code.startsWith('OMNI_IMPORT_ENCRYPTION_')) {
      return send(res, 503, {
        success: false,
        code,
        error: 'Secure import storage is not configured. No file content was saved. Ask an administrator to configure the Omni import encryption key.'
      });
    }
    if (code === 'INVALID_JSON') return send(res, 400, { success: false, error: 'Request body must be valid JSON.' });
    console.error('Omni import staging failure:', code || 'UNKNOWN_ERROR');
    return send(res, 500, { success: false, error: 'The import could not be staged. No canonical contact records were changed.' });
  } finally {
    client?.release();
  }
}
