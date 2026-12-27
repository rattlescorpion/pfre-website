/**
import legacyContactsHandler from '../lib/legacy-contacts-handler.js';
 * PFRE Contacts API — organisation-scoped PostgreSQL storage.
 * No shared GitHub JSON fallback is permitted for tenant contact records.
 */
import { getPool } from '../lib/db/pool.js';
import { getTenantContext } from '../lib/auth/tenant-context.js';
import { withTenantQuery, setTenantContextInTransaction } from '../lib/db/tenant-transaction.js';
import { requirePermission, permissionErrorResponse } from '../lib/auth/permissions.js';
import legacyContactsHandler from '../lib/legacy-contacts-handler.js';
import companyHandler from '../lib/companies-handler.js';
import omniImportHandler from '../lib/omni-import-handler.js';
import handleContactIdentityDocuments from '../lib/contact-identity-documents-handler.js';
import contactMergePreviewHandler from '../lib/contact-merge-preview-handler.js';
import { syncContactNormalizedDetails } from '../lib/contact-normalized-sync.js';
import { hasUnencryptedIdentityNumber } from '../lib/security/identity-input-guard.js';

const pool = getPool();
const defaultOrigins = [
  'https://www.propertyfinderrealestate.com',
  'https://propertyfinderrealestate.com',
  'https://pfre-website.vercel.app'
];
const allowedOrigins = new Set([
  ...defaultOrigins,
  ...(process.env.ALLOWED_ORIGINS || '').split(',').map(v => v.trim()).filter(Boolean)
]);

function headers(res) {
  res.setHeader('Cache-Control', 'no-store, private');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Vary', 'Origin');
}
function originAllowed(req, res) {
  const origin = req.headers.origin;
  if (origin && !allowedOrigins.has(origin)) {
    res.status(403).json({ success: false, error: 'Origin not permitted.' });
    return false;
  }
  if (origin) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  return true;
}

function validateContact(contact, requireId = false) {
  if (!contact || typeof contact !== 'object' || Array.isArray(contact)) return 'A valid contact object is required.';
  if (hasUnencryptedIdentityNumber(contact)) return 'Identity document numbers are temporarily unavailable until encrypted storage and access controls are enabled.';
  if (!contact.name || typeof contact.name !== 'object' || typeof contact.name.displayName !== 'string' || !contact.name.displayName.trim()) return 'Contact display name is required.';
  if (contact.name.displayName.length > 255) return 'Contact display name is too long.';
  if (requireId && (typeof contact.id !== 'string' || !contact.id.trim() || contact.id.length > 64)) return 'A valid contact ID is required.';
  if (contact.id !== undefined && (typeof contact.id !== 'string' || contact.id.length > 64)) return 'Invalid contact ID.';
  if (contact.phones !== undefined && !Array.isArray(contact.phones)) return 'Phones must be an array.';
  if (contact.emails !== undefined && !Array.isArray(contact.emails)) return 'Emails must be an array.';
  if (contact.phones?.length > 20 || contact.emails?.length > 20) return 'Too many phone numbers or email addresses.';
  const collectionLimits = {
    professions: 30, qualifications: 50, professionalRegistrations: 30,
    employment: 50, relationships: 50, addresses: 30
  };
  for (const [key, limit] of Object.entries(collectionLimits)) {
    if (contact[key] !== undefined && !Array.isArray(contact[key])) return `${key} must be an array.`;
    if (Array.isArray(contact[key]) && contact[key].length > limit) return `Too many ${key} entries.`;
  }
  if (contact.notes !== undefined && typeof contact.notes !== 'string') return 'Notes must be text.';
  if (typeof contact.notes === 'string' && contact.notes.length > 20000) return 'Notes are too long.';
  return null;
}
function makeContactId() {
  return 'c-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
}
function maskIdentityValue(value) {
  if (value === undefined || value === null || value === '') return value;
  const raw = String(value).trim();
  if (raw.length <= 4) return '••••';
  return '•'.repeat(Math.min(10, raw.length - 4)) + raw.slice(-4);
}
function maskSensitiveIdentityFields(value) {
  if (Array.isArray(value)) return value.map(maskSensitiveIdentityFields);
  if (!value || typeof value !== 'object') return value;
  const result = {};
  for (const [key, item] of Object.entries(value)) {
    if (/(^|_)(pan(number)?|aadhaar|aadhar|passport(number)?|voter(id)?|epic(number)?|driving.?licen[cs]e(number)?|identity.?number)(_|$)/i.test(key) ||
        /^(panNumber|aadhaarNumber|aadharNumber|passportNumber|voterId|epicNumber|drivingLicenseNumber)$/i.test(key)) {
      result[key] = maskIdentityValue(item);
    } else {
      result[key] = maskSensitiveIdentityFields(item);
    }
  }
  return result;
}
function formatDatabaseContact(row) {
  if (row.raw_json && Object.keys(row.raw_json).length) return maskSensitiveIdentityFields(row.raw_json);
  return {
    id: row.id,
    name: { prefix: row.prefix || '', firstName: row.first_name, lastName: row.last_name || '', displayName: row.display_name, nickname: row.nickname || '' },
    organization: { company: row.company || '' },
    phones: [
      { type: 'Mobile', number: row.primary_phone, isPrimary: true },
      { type: 'WhatsApp', number: row.wa_phone || row.primary_phone }
    ],
    emails: row.email ? [{ type: 'Primary', address: row.email }] : [],
    dates: { birthday: row.birthday, anniversary: row.anniversary },
    addresses: [{ type: 'Residence', street: row.address, city: row.city }],
    rems: {
      contactType: row.contact_type,
      budgetRange: row.budget_range,
      panNumber: maskIdentityValue(row.pan_number),
      vipStarred: row.vip_starred,
      ...(row.assigned_team_member_id ? { pfreAssignedTeamMemberId: String(row.assigned_team_member_id) } : {})
    },
    notes: row.notes || '',
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}
function valuesFor(orgId, contact, normalized) {
  const primaryPhone = contact.phones?.[0]?.number || '';
  const waPhone = contact.phones?.[1]?.number || primaryPhone;
  const assigned = String(contact.rems?.pfreAssignedTeamMemberId || '').trim();
  return [
    orgId, normalized.id, contact.name?.prefix || null,
    contact.name?.firstName || contact.name.displayName, contact.name?.lastName || null,
    contact.name.displayName.trim(), contact.name?.nickname || null,
    contact.organization?.company || null, String(primaryPhone), String(waPhone),
    contact.emails?.[0]?.address || null, contact.dates?.birthday || null,
    contact.dates?.anniversary || null, contact.rems?.contactType || 'Buyer',
    contact.rems?.budgetRange || null, contact.rems?.panNumber || null,
    contact.addresses?.[0]?.street || null, contact.addresses?.[0]?.city || 'Mumbai',
    contact.notes || null, Boolean(contact.rems?.vipStarred), JSON.stringify(normalized),
    normalized.createdAt, normalized.updatedAt, assigned && /^\d+$/.test(assigned) ? Number(assigned) : null
  ];
}
const insertSql = `
  INSERT INTO contacts (
    organization_id,id,prefix,first_name,last_name,display_name,nickname,company,
    primary_phone,wa_phone,email,birthday,anniversary,contact_type,budget_range,
    pan_number,address,city,notes,vip_starred,raw_json,created_at,updated_at,assigned_team_member_id
  ) VALUES (
    $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24
  )
  ON CONFLICT (id) DO NOTHING
  RETURNING id
`;
const updateSql = `
  UPDATE contacts SET
    prefix=$3, first_name=$4, last_name=$5, display_name=$6, nickname=$7,
    company=$8, primary_phone=$9, wa_phone=$10, email=$11, birthday=$12,
    anniversary=$13, contact_type=$14, budget_range=$15, pan_number=$16,
    address=$17, city=$18, notes=$19, vip_starred=$20, raw_json=$21,
    updated_at=$23, assigned_team_member_id=$24
  WHERE organization_id=$1 AND id=$2
  RETURNING id
`;
function errorResponse(res, error) {
  const message = error?.message || '';
  if (['AUTHENTICATION_REQUIRED','PERMISSION_DENIED','ACTIVE_ORGANIZATION_MEMBERSHIP_REQUIRED','ORGANIZATION_SELECTION_REQUIRED','DATABASE_NOT_CONFIGURED','SESSION_CONFIGURATION_ERROR','TENANT_DATABASE_CONTEXT_REQUIRED','TENANT_DATABASE_CONTEXT_MISMATCH'].includes(message)) {
    return permissionErrorResponse(res, error);
  }
  console.error('Contacts API failure:', message || 'UNKNOWN_ERROR');
  if (message === 'CONTACT_ID_CONFLICT') return res.status(409).json({ success:false, error:'This contact ID is already in use.' });
  if (message === 'TEAM_MEMBER_INVALID') return res.status(400).json({ success:false, error:'The selected employee does not exist or is inactive in this organisation.' });
  return res.status(500).json({ success:false, error:'The contact operation failed. Check server logs.' });
}

export default async function handler(req, res) {
  // /api/companies is rewritten here to keep the public URL while sharing this
  // deployment function. Company authorization remains in its own handler.
  const resource = Array.isArray(req.query?.__pfre_resource)
    ? req.query.__pfre_resource[0]
    : req.query?.__pfre_resource;
  if (resource === 'contact-merge-preview') {
    return contactMergePreviewHandler(req, res);
  }

  if (resource === 'companies') {
    // Company 360 is Preview-only until Production has its own approved schema
    // migration and tenant-auth rollout. Never query missing SaaS tables in Production.
    if (process.env.VERCEL_ENV === 'production' && process.env.PFRE_SAAS_TENANT_AUTH_ENABLED !== 'true') {
      return res.status(503).json({ success:false, code:'COMPANY_360_NOT_ENABLED', error:'Company 360 is not enabled in this environment.' });
    }
    return companyHandler(req, res);
  }

  if (resource === 'omni-import') {
    // Encrypted import staging remains fail-closed until the dedicated
    // OMNI_IMPORT_ENCRYPTION_KEY is configured in the Preview environment.
    if (process.env.VERCEL_ENV === 'production') {
      return res.status(503).json({
        success:false,
        code:'OMNI_IMPORT_NOT_ENABLED',
        error:'Omni import staging is not enabled in Production.'
      });
    }
    return omniImportHandler(req, res);
  }

  if (resource === 'identity-documents') {
    // Sensitive identity-document operations remain opt-in in Production.
    if (process.env.VERCEL_ENV === 'production' &&
        (process.env.PFRE_SAAS_TENANT_AUTH_ENABLED !== 'true' ||
         process.env.PFRE_IDENTITY_DOCUMENTS_ENABLED !== 'true')) {
      return res.status(503).json({
        success:false,
        code:'IDENTITY_DOCUMENTS_NOT_ENABLED',
        error:'Identity-document services are not enabled in this environment.'
      });
    }
    headers(res);
    if (!originAllowed(req, res)) return;
    if (req.method === 'OPTIONS') return res.status(204).end();
    return handleContactIdentityDocuments(req, res);
  }

  // Production stays on the pre-SaaS implementation until its separate Neon migration is approved.
  if (process.env.VERCEL_ENV === 'production' && process.env.PFRE_SAAS_TENANT_AUTH_ENABLED !== 'true') {
    return legacyContactsHandler(req, res);
  }
  headers(res);
  if (!originAllowed(req, res)) return;
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (!['GET','POST','PUT','DELETE'].includes(req.method)) {
    res.setHeader('Allow','GET, POST, PUT, DELETE, OPTIONS');
    return res.status(405).json({ success:false, error:'Method not allowed.' });
  }
  if (!pool) return res.status(503).json({ success:false, error:'PostgreSQL is not configured.' });

  let client;
  try {
    const context = await getTenantContext(req);
    const requiredPermission = req.method === 'GET' ? 'contacts.view'
      : req.method === 'POST' ? 'contacts.create'
      : req.method === 'PUT' ? 'contacts.update' : 'contacts.delete';
    requirePermission(context, requiredPermission);

    client = await pool.connect();
    // Contact 360 lifecycle operations require the additive migration. Fail closed
    // rather than falling back to physical deletion or pretending history is stored.
    const lifecycle = await client.query(
      `SELECT
         EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='contacts' AND column_name='deleted_at') AS has_deleted_at,
         EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='contacts' AND column_name='deletion_reason') AS has_deletion_reason,
         to_regclass('public.contact_timeline_events') IS NOT NULL AS has_timeline,
         to_regclass('public.contact_names') IS NOT NULL AS has_names,
         to_regclass('public.contact_phone_numbers') IS NOT NULL AS has_phones,
         to_regclass('public.contact_email_addresses') IS NOT NULL AS has_emails,
         to_regclass('public.contact_professions') IS NOT NULL AS has_professions,
         to_regclass('public.contact_qualifications') IS NOT NULL AS has_qualifications,
         to_regclass('public.contact_professional_registrations') IS NOT NULL AS has_registrations,
         to_regclass('public.contact_employment_links') IS NOT NULL AS has_employment,
         to_regclass('public.contact_relationships') IS NOT NULL AS has_relationships,
         to_regclass('public.contact_address_links') IS NOT NULL AS has_address_links,
         to_regclass('public.address_records') IS NOT NULL AS has_addresses`
    );
    const capabilities = lifecycle.rows[0];
    if (!capabilities?.has_deleted_at || !capabilities?.has_deletion_reason ||
        !capabilities?.has_timeline || !capabilities?.has_names || !capabilities?.has_phones ||
        !capabilities?.has_emails || !capabilities?.has_professions || !capabilities?.has_qualifications ||
        !capabilities?.has_registrations || !capabilities?.has_employment || !capabilities?.has_relationships ||
        !capabilities?.has_address_links || !capabilities?.has_addresses) {
      return res.status(503).json({
        success:false,
        code:'CONTACT_360_MIGRATION_REQUIRED',
        error:'Contact 360 lifecycle storage is not installed in this environment.'
      });
    }
    if (req.method === 'GET') {
      const result = await withTenantQuery(client, context, (tenantClient) => tenantClient.query(
        `SELECT c.*,
          COALESCE((SELECT jsonb_agg(jsonb_build_object(
            'id',t.id,'eventType',t.event_type,'title',t.title,'description',t.description,
            'occurredAt',t.occurred_at,'visibility',t.visibility) ORDER BY t.occurred_at DESC)
            FROM contact_timeline_events t WHERE t.organization_id=c.organization_id AND t.contact_id=c.id),'[]'::jsonb) AS timeline,
          COALESCE((SELECT jsonb_agg(jsonb_build_object(
            'type',n.name_type,'fullName',n.full_name,'validFrom',n.valid_from,'validTo',n.valid_to,
            'isCurrent',n.is_current,'reason',n.reason) ORDER BY n.is_current DESC,n.created_at DESC)
            FROM contact_names n WHERE n.organization_id=c.organization_id AND n.contact_id=c.id),'[]'::jsonb) AS names_360,
          COALESCE((SELECT jsonb_agg(jsonb_build_object(
            'type',p.phone_type,'number',p.phone_number,'isPrimary',p.is_primary,'isWhatsApp',p.is_whatsapp,
            'verifiedAt',p.verified_at) ORDER BY p.is_primary DESC,p.id)
            FROM contact_phone_numbers p WHERE p.organization_id=c.organization_id AND p.contact_id=c.id),'[]'::jsonb) AS phones_360,
          COALESCE((SELECT jsonb_agg(jsonb_build_object(
            'type',e.email_type,'address',e.email_address,'isPrimary',e.is_primary,'verifiedAt',e.verified_at)
            ORDER BY e.is_primary DESC,e.id)
            FROM contact_email_addresses e WHERE e.organization_id=c.organization_id AND e.contact_id=c.id),'[]'::jsonb) AS emails_360,
          COALESCE((SELECT jsonb_agg(jsonb_build_object(
            'professionName',p.profession_name,'specialization',p.specialization,'industry',p.industry,
            'validFrom',p.valid_from,'validTo',p.valid_to,'isCurrent',p.is_current,'notes',p.notes)
            ORDER BY p.is_current DESC,p.id)
            FROM contact_professions p WHERE p.organization_id=c.organization_id AND p.contact_id=c.id),'[]'::jsonb) AS professions_360,
          COALESCE((SELECT jsonb_agg(jsonb_build_object(
            'qualificationName',q.qualification_name,'qualificationLevel',q.qualification_level,
            'institution',q.institution,'universityOrBoard',q.university_or_board,'yearAwarded',q.year_awarded,
            'issueDate',q.issue_date,'expiryDate',q.expiry_date,'verificationStatus',q.verification_status,
            'documentRef',q.document_ref,'notes',q.notes) ORDER BY q.year_awarded DESC NULLS LAST,q.id)
            FROM contact_qualifications q WHERE q.organization_id=c.organization_id AND q.contact_id=c.id),'[]'::jsonb) AS qualifications_360,
          COALESCE((SELECT jsonb_agg(jsonb_build_object(
            'authorityName',r.authority_name,'registrationType',r.registration_type,
            'registrationNumber',r.registration_number,'jurisdiction',r.jurisdiction,'registrationClass',r.registration_class,
            'issuedOn',r.issued_on,'expiresOn',r.expires_on,'status',r.status,'verificationSource',r.verification_source,
            'documentRef',r.document_ref,'notes',r.notes) ORDER BY r.created_at DESC)
            FROM contact_professional_registrations r WHERE r.organization_id=c.organization_id AND r.contact_id=c.id),'[]'::jsonb) AS professional_registrations_360,
          COALESCE((SELECT jsonb_agg(jsonb_build_object(
            'companyId',e.company_id,'relationshipType',e.relationship_type,'designation',e.designation,
            'department',e.department,'employeeReference',e.employee_reference,'reportingContactId',e.reporting_contact_id,
            'validFrom',e.valid_from,'validTo',e.valid_to,'isPrimary',e.is_primary,'verificationStatus',e.verification_status)
            ORDER BY e.is_primary DESC,e.id)
            FROM contact_employment_links e WHERE e.organization_id=c.organization_id AND e.contact_id=c.id AND e.deleted_at IS NULL),'[]'::jsonb) AS employment_360,
          COALESCE((SELECT jsonb_agg(jsonb_build_object(
            'relatedContactId',r.related_contact_id,'relationshipType',r.relationship_type,
            'relationshipDetail',r.relationship_detail,'validFrom',r.valid_from,'validTo',r.valid_to,
            'isVerified',r.is_verified,'notes',r.notes) ORDER BY r.id)
            FROM contact_relationships r WHERE r.organization_id=c.organization_id AND r.person_contact_id=c.id),'[]'::jsonb) AS relationships_360,
          COALESCE((SELECT jsonb_agg(jsonb_build_object(
            'label',a.address_label,'addressLine',a.address_line,'road',a.road_street,'locality',a.locality_area,
            'city',a.city_town_name,'district',a.district_name,'pinCode',a.pin_code,'landmark',a.landmark_text,
            'isPrimary',a.is_primary,'verificationStatus',a.verification_status)
            ORDER BY a.is_primary DESC,a.id)
            FROM contact_address_links l JOIN address_records a
              ON a.id=l.address_record_id AND a.organization_id=l.organization_id
            WHERE l.organization_id=c.organization_id AND l.contact_id=c.id),'[]'::jsonb) AS addresses_360
         FROM contacts c
         WHERE c.organization_id=$1 AND c.deleted_at IS NULL
         ORDER BY c.display_name ASC`,
        [context.organizationId]
      ));
      return res.status(200).json({ success:true, contacts:result.rows.map(row => {
        const contact = formatDatabaseContact(row);
        contact.names = row.names_360 || [];
        contact.phones = row.phones_360?.length ? row.phones_360 : (contact.phones || []);
        contact.emails = row.emails_360?.length ? row.emails_360 : (contact.emails || []);
        contact.professions = row.professions_360 || [];
        contact.qualifications = row.qualifications_360 || [];
        contact.professionalRegistrations = row.professional_registrations_360 || [];
        contact.employment = row.employment_360 || [];
        contact.relationships = row.relationships_360 || [];
        contact.addresses = row.addresses_360?.length ? row.addresses_360 : (contact.addresses || []);
        contact.timeline = row.timeline || [];
        return contact;
      }) });
    }

    if (req.method === 'POST' || req.method === 'PUT') {
      const contact = req.body?.contact;
      const validationError = validateContact(contact, req.method === 'PUT');
      if (validationError) return res.status(400).json({ success:false, error:validationError });
      const now = new Date().toISOString();
      const normalized = {
        ...contact,
        id: contact.id || makeContactId(),
        createdAt: contact.createdAt || now,
        updatedAt: now
      };
      const assignedId = String(normalized.rems?.pfreAssignedTeamMemberId || '').trim();
      if (assignedId) {
        if (!/^\d+$/.test(assignedId)) return res.status(400).json({ success:false, error:'Choose an employee from the central team directory.' });
        const assigned = await withTenantQuery(client, context, (tenantClient) => tenantClient.query(
          "SELECT id FROM pfre_team_members WHERE id=$1 AND organization_id=$2 AND status='active'",
          [assignedId, context.organizationId]
        ));
        if (!assigned.rowCount) {
          const error = new Error('TEAM_MEMBER_INVALID');
          throw error;
        }
      }

      await client.query('BEGIN');
      try {
        await setTenantContextInTransaction(client, context);
        if (req.method === 'PUT') {
          const exists = await client.query(
            'SELECT id FROM contacts WHERE id=$1 AND organization_id=$2 AND deleted_at IS NULL FOR UPDATE',
            [normalized.id, context.organizationId]
          );
          if (!exists.rowCount) {
            await client.query('ROLLBACK');
            return res.status(404).json({ success:false, error:'Contact not found in this organisation.' });
          }
        }
        const saved = await client.query(req.method === 'POST' ? insertSql : updateSql, valuesFor(context.organizationId, contact, normalized));
        if (!saved.rowCount) {
          await client.query('ROLLBACK');
          const error = new Error('CONTACT_ID_CONFLICT');
          throw error;
        }
        await syncContactNormalizedDetails(client, context.organizationId, normalized.id, contact, context);
        await client.query(
          `INSERT INTO contact_timeline_events
            (organization_id, contact_id, event_type, title, description, source_type, source_id, visibility)
           VALUES ($1,$2,$3,$4,$5,'contact_api',$2,'internal')`,
          [
            context.organizationId,
            normalized.id,
            req.method === 'POST' ? 'contact_created' : 'contact_updated',
            req.method === 'POST' ? 'Contact created' : 'Contact details updated',
            req.method === 'POST' ? 'Contact record created through the Contacts API.' : 'Contact record updated through the Contacts API.'
          ]
        );
        await client.query('COMMIT');
      } catch (error) {
        try { await client.query('ROLLBACK'); } catch {}
        throw error;
      }
      return res.status(req.method === 'POST' ? 201 : 200).json({ success:true, contact:maskSensitiveIdentityFields(normalized) });
    }

    const id = typeof req.body?.id === 'string' ? req.body.id.trim() : '';
    if (!id || id.length > 64) return res.status(400).json({ success:false, error:'A valid contact ID is required.' });
    await client.query('BEGIN');
    try {
      await setTenantContextInTransaction(client, context);
      const archived = await client.query(
        `UPDATE contacts
         SET deleted_at=COALESCE(deleted_at, NOW()),
             deletion_reason=COALESCE(NULLIF($3,''), deletion_reason),
             updated_at=NOW()
         WHERE id=$1 AND organization_id=$2 AND deleted_at IS NULL
         RETURNING id`,
        [id, context.organizationId, typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0,1000) : 'Archived through Contacts API']
      );
      if (!archived.rowCount) {
        await client.query('ROLLBACK');
        return res.status(404).json({ success:false, error:'Active contact not found in this organisation.' });
      }
      await client.query(
        `INSERT INTO contact_timeline_events
          (organization_id, contact_id, event_type, title, description, source_type, source_id, visibility)
         VALUES ($1,$2,'contact_archived','Contact archived',$3,'contact_api',$2,'internal')`,
        [context.organizationId, id, typeof req.body?.reason === 'string' && req.body.reason.trim()
          ? req.body.reason.trim().slice(0,1000) : 'Contact archived; record retained for history.']
      );
      await client.query('COMMIT');
      return res.status(200).json({ success:true, message:'Contact archived. Its history has been retained.' });
    } catch (error) {
      try { await client.query('ROLLBACK'); } catch {}
      throw error;
    }
  } catch (error) {
    return errorResponse(res, error);
  } finally {
    if (client) client.release();
  }
}
