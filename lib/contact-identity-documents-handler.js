import { getPool } from './db/pool.js';
import { getTenantContext } from './auth/tenant-context.js';
import { requirePermission, permissionErrorResponse } from './auth/permissions.js';
import {
  decryptIdentityNumber,
  encryptIdentityNumber,
  maskIdentityNumber
} from './security/identity-encryption.js';

function text(value, max = 255) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function requestId(req) {
  const value = req.headers?.['x-request-id'] || req.headers?.['x-vercel-id'];
  return typeof value === 'string' ? value.slice(0, 255) : null;
}

function validateCreate(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return 'A valid document object is required.';
  if (!text(body.contactId, 64)) return 'A valid contact ID is required.';
  if (!/^[a-z0-9_-]{2,40}$/i.test(text(body.documentTypeCode, 40))) return 'A valid document type is required.';
  if (typeof body.documentNumber !== 'string' || !body.documentNumber.trim() || body.documentNumber.length > 512) {
    return 'A valid identity document number is required.';
  }
  if (body.nameAsPrinted !== undefined && typeof body.nameAsPrinted !== 'string') return 'Name as printed must be text.';
  if (body.issuingAuthority !== undefined && typeof body.issuingAuthority !== 'string') return 'Issuing authority must be text.';
  for (const field of ['issueDate', 'expiryDate']) {
    if (body[field] !== undefined && body[field] !== null && body[field] !== '' &&
        (typeof body[field] !== 'string' || !/^\\d{4}-\\d{2}-\\d{2}$/.test(body[field]))) {
      return `${field} must use YYYY-MM-DD format.`;
    }
  }
  if (body.issueDate && body.expiryDate && body.expiryDate < body.issueDate) return 'Expiry date cannot be earlier than issue date.';
  return null;
}

function fail(res, status, code, message) {
  return res.status(status).json({ success: false, code, error: message });
}

async function assertActiveMembership(client, context) {
  const result = await client.query(
    `SELECT id FROM organization_memberships
     WHERE id=$1 AND organization_id=$2 AND user_id=$3 AND status='active'`,
    [context.membershipId, context.organizationId, context.userId]
  );
  if (!result.rowCount) {
    const error = new Error('ACTIVE_ORGANIZATION_MEMBERSHIP_REQUIRED');
    error.statusCode = 403;
    throw error;
  }
}

async function assertContact(client, organizationId, contactId) {
  const result = await client.query(
    'SELECT id FROM contacts WHERE organization_id=$1 AND id=$2 LIMIT 1',
    [organizationId, contactId]
  );
  return result.rowCount > 0;
}

async function recordAccess(client, req, context, values) {
  await client.query(
    `INSERT INTO contact_identity_document_access_events
      (organization_id, contact_id, identity_document_id, actor_user_id, actor_membership_id,
       action, purpose, reason, request_id, ip_address, user_agent, metadata)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb)`,
    [
      context.organizationId, values.contactId, values.documentId ?? null,
      context.userId, context.membershipId, values.action,
      values.purpose ?? null, values.reason ?? null, requestId(req),
      req.headers?.['x-forwarded-for']?.split(',')[0]?.trim() || req.socket?.remoteAddress || null,
      text(req.headers?.['user-agent'], 1000) || null,
      JSON.stringify(values.metadata || {})
    ]
  );
}

function handleError(res, error) {
  const code = error?.message || '';
  if ([
    'AUTHENTICATION_REQUIRED', 'PERMISSION_DENIED',
    'ACTIVE_ORGANIZATION_MEMBERSHIP_REQUIRED',
    'ORGANIZATION_SELECTION_REQUIRED', 'DATABASE_NOT_CONFIGURED',
    'SESSION_CONFIGURATION_ERROR'
  ].includes(code)) return permissionErrorResponse(res, error);
  if (code === 'IDENTITY_ENCRYPTION_NOT_CONFIGURED' || code === 'IDENTITY_ENCRYPTION_KEY_INVALID') {
    return fail(res, 503, code, 'Encrypted identity-document storage is not configured on this server.');
  }
  console.error('Identity document API failure:', code || 'UNKNOWN_ERROR');
  return fail(res, 500, 'IDENTITY_DOCUMENT_OPERATION_FAILED', 'The identity-document operation could not be completed.');
}

export default async function handleContactIdentityDocuments(req, res) {
  res.setHeader('Cache-Control', 'no-store, private, max-age=0');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  if (!['GET', 'POST'].includes(req.method)) {
    res.setHeader('Allow', 'GET, POST, OPTIONS');
    return fail(res, 405, 'METHOD_NOT_ALLOWED', 'Method not allowed.');
  }

  const pool = getPool();
  if (!pool) return fail(res, 503, 'DATABASE_NOT_CONFIGURED', 'PostgreSQL is not configured.');

  let client;
  try {
    const context = await getTenantContext(req);
    client = await pool.connect();
    await assertActiveMembership(client, context);

    if (req.method === 'GET') {
      requirePermission(context, 'contacts.identity_documents.view_masked');
      const contactId = text(req.query?.contactId, 64);
      if (!contactId) return fail(res, 400, 'CONTACT_ID_REQUIRED', 'A contact ID is required.');
      if (!await assertContact(client, context.organizationId, contactId)) {
        return fail(res, 404, 'CONTACT_NOT_FOUND', 'Contact not found in this organisation.');
      }

      await client.query('BEGIN');
      try {
        const result = await client.query(
          `SELECT d.id, t.code AS document_type_code, t.label AS document_type_label,
                  d.name_as_printed, d.masked_number, d.issuing_authority,
                  d.issue_date, d.expiry_date, d.status, d.created_at, d.updated_at
           FROM contact_identity_documents d
           JOIN identity_document_types t ON t.id=d.document_type_id
           WHERE d.organization_id=$1 AND d.contact_id=$2
           ORDER BY d.created_at DESC, d.id DESC`,
          [context.organizationId, contactId]
        );
        for (const row of result.rows) {
          await recordAccess(client, req, context, {
            contactId, documentId: row.id, action: 'view_masked',
            metadata: { document_type_code: row.document_type_code }
          });
        }
        await client.query('COMMIT');
        return res.status(200).json({
          success: true,
          documents: result.rows.map(row => ({
            id: String(row.id),
            documentType: { code: row.document_type_code, label: row.document_type_label },
            nameAsPrinted: row.name_as_printed,
            maskedNumber: row.masked_number,
            issuingAuthority: row.issuing_authority,
            issueDate: row.issue_date,
            expiryDate: row.expiry_date,
            status: row.status,
            createdAt: row.created_at,
            updatedAt: row.updated_at
          }))
        });
      } catch (error) {
        try { await client.query('ROLLBACK'); } catch {}
        throw error;
      }
    }

    const action = text(req.body?.action, 20);
    if (action === 'create') {
      requirePermission(context, 'contacts.identity_documents.manage');
      const validationError = validateCreate(req.body);
      if (validationError) return fail(res, 400, 'INVALID_DOCUMENT', validationError);

      let encrypted;
      try {
        encrypted = encryptIdentityNumber(req.body.documentNumber);
      } catch (error) {
        if (['IDENTITY_ENCRYPTION_NOT_CONFIGURED', 'IDENTITY_ENCRYPTION_KEY_INVALID'].includes(error.message)) throw error;
        return fail(res, 400, 'INVALID_DOCUMENT_NUMBER', 'The identity document number is invalid.');
      }
      const contactId = text(req.body.contactId, 64);
      const typeCode = text(req.body.documentTypeCode, 40);
      await client.query('BEGIN');
      try {
        if (!await assertContact(client, context.organizationId, contactId)) {
          await client.query('ROLLBACK');
          return fail(res, 404, 'CONTACT_NOT_FOUND', 'Contact not found in this organisation.');
        }
        const type = await client.query(
          'SELECT id, code FROM identity_document_types WHERE code=$1 AND active=TRUE LIMIT 1',
          [typeCode]
        );
        if (!type.rowCount) {
          await client.query('ROLLBACK');
          return fail(res, 400, 'DOCUMENT_TYPE_INVALID', 'Choose an active identity document type.');
        }
        const saved = await client.query(
          `INSERT INTO contact_identity_documents
            (organization_id, contact_id, document_type_id, name_as_printed,
             encrypted_document_number, masked_number, issuing_authority, issue_date, expiry_date, status)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'unverified')
           RETURNING id, masked_number, status, created_at`,
          [
            context.organizationId, contactId, type.rows[0].id,
            text(req.body.nameAsPrinted, 255) || null, encrypted,
            maskIdentityNumber(req.body.documentNumber),
            text(req.body.issuingAuthority, 200) || null,
            req.body.issueDate || null, req.body.expiryDate || null
          ]
        );
        await recordAccess(client, req, context, {
          contactId, documentId: saved.rows[0].id, action: 'create',
          reason: text(req.body.reason, 500) || null,
          metadata: { document_type_code: type.rows[0].code }
        });
        await client.query('COMMIT');
        return res.status(201).json({
          success: true,
          document: {
            id: String(saved.rows[0].id),
            maskedNumber: saved.rows[0].masked_number,
            status: saved.rows[0].status,
            createdAt: saved.rows[0].created_at
          }
        });
      } catch (error) {
        try { await client.query('ROLLBACK'); } catch {}
        throw error;
      }
    }

    if (action === 'reveal') {
      requirePermission(context, 'contacts.identity_documents.reveal');
      const contactId = text(req.body?.contactId, 64);
      const documentId = text(String(req.body?.documentId ?? ''), 24);
      const purpose = text(req.body?.purpose, 160);
      const reason = text(req.body?.reason, 500);
      if (!contactId || !/^\\d+$/.test(documentId)) return fail(res, 400, 'DOCUMENT_REFERENCE_REQUIRED', 'A valid contact and document reference are required.');
      if (!purpose) return fail(res, 400, 'PURPOSE_REQUIRED', 'A purpose is required to reveal an identity document number.');

      await client.query('BEGIN');
      try {
        const result = await client.query(
          `SELECT id, encrypted_document_number, document_type_id
           FROM contact_identity_documents
           WHERE organization_id=$1 AND contact_id=$2 AND id=$3
           LIMIT 1`,
          [context.organizationId, contactId, documentId]
        );
        if (!result.rowCount || !result.rows[0].encrypted_document_number) {
          await client.query('ROLLBACK');
          return fail(res, 404, 'DOCUMENT_NOT_FOUND', 'Identity document not found in this organisation.');
        }
        let documentNumber;
        try {
          documentNumber = decryptIdentityNumber(result.rows[0].encrypted_document_number);
        } catch (error) {
          if (['IDENTITY_ENCRYPTION_NOT_CONFIGURED', 'IDENTITY_ENCRYPTION_KEY_INVALID'].includes(error.message)) throw error;
          throw new Error('IDENTITY_CIPHERTEXT_UNAVAILABLE');
        }
        await recordAccess(client, req, context, {
          contactId, documentId: result.rows[0].id, action: 'reveal',
          purpose, reason: reason || null,
          metadata: { purpose_recorded: true }
        });
        await client.query('COMMIT');
        return res.status(200).json({ success: true, documentNumber });
      } catch (error) {
        try { await client.query('ROLLBACK'); } catch {}
        throw error;
      }
    }

    return fail(res, 400, 'ACTION_INVALID', 'Choose a supported identity-document action.');
  } catch (error) {
    if (error?.message === 'IDENTITY_CIPHERTEXT_UNAVAILABLE') {
      return fail(res, 503, 'IDENTITY_CIPHERTEXT_UNAVAILABLE', 'The encrypted identity document could not be verified.');
    }
    return handleError(res, error);
  } finally {
    if (client) client.release();
  }
}

export { validateCreate as validateIdentityDocumentCreate };
