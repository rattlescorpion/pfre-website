/**
import legacyContactsHandler from '../lib/legacy-contacts-handler.js';
 * PFRE Contacts API — organisation-scoped PostgreSQL storage.
 * No shared GitHub JSON fallback is permitted for tenant contact records.
 */
import { getPool } from '../lib/db/pool.js';
import { getTenantContext } from '../lib/auth/tenant-context.js';
import { requirePermission, permissionErrorResponse } from '../lib/auth/permissions.js';
import { handleContactIdentity } from '../lib/contact-identity-handler.js';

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
  let sameOrigin = false;
  if (origin) {
    try {
      const parsed = new URL(origin);
      const requestHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
        .split(',')[0].trim().toLowerCase();
      sameOrigin = parsed.protocol === 'https:' && Boolean(requestHost) &&
        parsed.host.toLowerCase() === requestHost;
    } catch {}
  }
  if (origin && !allowedOrigins.has(origin) && !sameOrigin) {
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
  if (!contact.name || typeof contact.name !== 'object' || typeof contact.name.displayName !== 'string' || !contact.name.displayName.trim()) return 'Contact display name is required.';
  if (contact.name.displayName.length > 255) return 'Contact display name is too long.';
  for (const field of ['firstName','middleName','lastName']) {
    if (contact.name[field] !== undefined && contact.name[field] !== null &&
        (typeof contact.name[field] !== 'string' || contact.name[field].length > 120)) {
      return 'Contact ' + field + ' is invalid or too long.';
    }
  }
  if (requireId && (typeof contact.id !== 'string' || !contact.id.trim() || contact.id.length > 64)) return 'A valid contact ID is required.';
  if (contact.id !== undefined && (typeof contact.id !== 'string' || contact.id.length > 64)) return 'Invalid contact ID.';
  if (contact.phones !== undefined && !Array.isArray(contact.phones)) return 'Phones must be an array.';
  if (contact.emails !== undefined && !Array.isArray(contact.emails)) return 'Emails must be an array.';
  if (contact.phones?.length > 20 || contact.emails?.length > 20) return 'Too many phone numbers or email addresses.';
  if (contact.notes !== undefined && typeof contact.notes !== 'string') return 'Notes must be text.';
  if (typeof contact.notes === 'string' && contact.notes.length > 20000) return 'Notes are too long.';
  return null;
}
function makeContactId() {
  return 'c-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
}
function formatDatabaseContact(row) {
  if (row.raw_json && Object.keys(row.raw_json).length) {
    return {
      ...row.raw_json,
      name: {
        ...(row.raw_json.name || {}),
        firstName: row.raw_json.name?.firstName || row.first_name,
        middleName: row.raw_json.name?.middleName ?? row.middle_name ?? '',
        lastName: row.raw_json.name?.lastName ?? row.last_name ?? '',
        displayName: row.raw_json.name?.displayName || row.display_name
      }
    };
  }
  return {
    id: row.id,
    name: { prefix: row.prefix || '', firstName: row.first_name, middleName: row.middle_name || '', lastName: row.last_name || '', displayName: row.display_name, nickname: row.nickname || '' },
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
      panNumber: row.pan_number,
      vipStarred: row.vip_starred,
      ...(row.assigned_team_member_id ? { pfreAssignedTeamMemberId: String(row.assigned_team_member_id) } : {})
    },
    notes: row.notes || '',
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}
function normalizePhone(phone) {
  if (!phone || typeof phone !== 'object' || Array.isArray(phone)) return null;
  const number = String(phone.number || phone.phoneNumber || '').trim();
  if (!number || number.length > 40) return null;
  return {
    type: String(phone.type || 'Mobile').trim().slice(0, 40) || 'Mobile',
    number,
    countryCode: String(phone.countryCode || '').trim().slice(0, 8) || null,
    extension: String(phone.extension || '').trim().slice(0, 20) || null,
    label: String(phone.label || '').trim().slice(0, 100) || null,
    isPrimary: phone.isPrimary === true,
    whatsappEnabled: phone.whatsappEnabled === true || String(phone.type || '').toLowerCase() === 'whatsapp'
  };
}
function normalizeEmail(email) {
  if (!email || typeof email !== 'object' || Array.isArray(email)) return null;
  const address = String(email.address || email.emailAddress || '').trim().toLowerCase();
  if (!address || address.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) return null;
  return {
    type: String(email.type || 'Personal').trim().slice(0, 40) || 'Personal',
    address,
    label: String(email.label || '').trim().slice(0, 100) || null,
    isPrimary: email.isPrimary === true
  };
}
async function replaceContactMethods(client, organizationId, contactId, contact) {
  if (Array.isArray(contact.phones)) {
    const phones = contact.phones.map(normalizePhone);
    if (phones.some(value => !value) || phones.filter(value => value?.isPrimary).length > 1) {
      const error = new Error('CONTACT_METHOD_INVALID');
      error.statusCode = 400;
      throw error;
    }
    await client.query(
      'UPDATE contact_phone_numbers SET is_active=FALSE, is_primary=FALSE, updated_at=now() WHERE organization_id=$1 AND contact_id=$2 AND is_active=TRUE',
      [organizationId, contactId]
    );
    for (const phone of phones) {
      await client.query(
        `INSERT INTO contact_phone_numbers
          (organization_id, contact_id, phone_type, country_code, phone_number, extension, label, is_primary, is_whatsapp)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [organizationId, contactId, phone.type, phone.countryCode, phone.number, phone.extension, phone.label, phone.isPrimary, phone.whatsappEnabled]
      );
    }
  }
  if (Array.isArray(contact.emails)) {
    const emails = contact.emails.map(normalizeEmail);
    if (emails.some(value => !value) || emails.filter(value => value?.isPrimary).length > 1) {
      const error = new Error('CONTACT_METHOD_INVALID');
      error.statusCode = 400;
      throw error;
    }
    await client.query(
      'UPDATE contact_email_addresses SET is_active=FALSE, is_primary=FALSE, updated_at=now() WHERE organization_id=$1 AND contact_id=$2 AND is_active=TRUE',
      [organizationId, contactId]
    );
    for (const email of emails) {
      await client.query(
        `INSERT INTO contact_email_addresses
          (organization_id, contact_id, email_address, email_type, label, is_primary, is_active)
         VALUES ($1,$2,$3,$4,$5,$6,TRUE)`,
        [organizationId, contactId, email.address, email.type, email.label, email.isPrimary]
      );
    }
  }
}
async function upsertContactNameDictionary(client, organizationId, contact) {
  const firstMiddleNames = [
    contact.name?.firstName,
    contact.name?.middleName
  ].map(value => String(value || '').trim()).filter(Boolean);
  const lastName = String(contact.name?.lastName || '').trim();
  for (const value of firstMiddleNames) {
    await client.query(
      'INSERT INTO contact_name_dictionary (organization_id, first_middle_name) VALUES ($1,$2) ON CONFLICT DO NOTHING',
      [organizationId, value]
    );
  }
  if (lastName) {
    await client.query(
      'INSERT INTO contact_name_dictionary (organization_id, last_name) VALUES ($1,$2) ON CONFLICT DO NOTHING',
      [organizationId, lastName]
    );
  }
}

async function attachContactMethods(client, organizationId, contacts) {
  if (!contacts.length) return contacts;
  const ids = contacts.map(contact => contact.id);
  const [phoneResult, emailResult] = await Promise.all([
    client.query(
      `SELECT contact_id, phone_type, country_code, phone_number, extension, label, is_primary, is_whatsapp
         FROM contact_phone_numbers
        WHERE organization_id=$1 AND contact_id = ANY($2::varchar[]) AND is_active=TRUE
        ORDER BY is_primary DESC, id ASC`,
      [organizationId, ids]
    ),
    client.query(
      `SELECT contact_id, email_type, email_address, label, is_primary
         FROM contact_email_addresses
        WHERE organization_id=$1 AND contact_id = ANY($2::varchar[]) AND is_active=TRUE
        ORDER BY is_primary DESC, id ASC`,
      [organizationId, ids]
    )
  ]);
  const phones = new Map();
  const emails = new Map();
  for (const row of phoneResult.rows) {
    if (!phones.has(row.contact_id)) phones.set(row.contact_id, []);
    phones.get(row.contact_id).push({
      type: row.phone_type,
      number: row.phone_number,
      countryCode: row.country_code || '',
      extension: row.extension || '',
      label: row.label || '',
      isPrimary: row.is_primary,
      whatsappEnabled: row.is_whatsapp
    });
  }
  for (const row of emailResult.rows) {
    if (!emails.has(row.contact_id)) emails.set(row.contact_id, []);
    emails.get(row.contact_id).push({
      type: row.email_type,
      address: row.email_address,
      label: row.label || '',
      isPrimary: row.is_primary
    });
  }
  return contacts.map(contact => ({
    ...contact,
    phones: phones.get(contact.id) || contact.phones || [],
    emails: emails.get(contact.id) || contact.emails || []
  }));
}
function valuesFor(orgId, contact, normalized) {
  const primaryPhone = contact.phones?.find(phone => phone?.isPrimary)?.number || contact.phones?.[0]?.number || '';
  const waPhone = contact.phones?.find(phone => phone?.whatsappEnabled || String(phone?.type || '').toLowerCase() === 'whatsapp')?.number || primaryPhone;
  const primaryEmail = contact.emails?.find(email => email?.isPrimary)?.address || contact.emails?.[0]?.address || '';
  const assigned = String(contact.rems?.pfreAssignedTeamMemberId || '').trim();
  return [
    orgId, normalized.id, contact.name?.prefix || null,
    contact.name?.firstName || contact.name.displayName, contact.name?.lastName || null,
    contact.name.displayName.trim(), contact.name?.nickname || null,
    contact.organization?.company || null, String(primaryPhone), String(waPhone),
    primaryEmail, contact.dates?.birthday || null,
    contact.dates?.anniversary || null, contact.rems?.contactType || 'Buyer',
    contact.rems?.budgetRange || null, contact.rems?.panNumber || null,
    contact.addresses?.[0]?.street || null, contact.addresses?.[0]?.city || 'Mumbai',
    contact.notes || null, Boolean(contact.rems?.vipStarred), JSON.stringify(normalized),
    normalized.createdAt, normalized.updatedAt, assigned && /^\d+$/.test(assigned) ? Number(assigned) : null,
    String(contact.name?.middleName || '').trim() || null
  ];
}
const insertSql = `
  INSERT INTO contacts (
    organization_id,id,prefix,first_name,last_name,display_name,nickname,company,
    primary_phone,wa_phone,email,birthday,anniversary,contact_type,budget_range,
    pan_number,address,city,notes,vip_starred,raw_json,created_at,updated_at,assigned_team_member_id,middle_name
  ) VALUES (
    $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25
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
    updated_at=$23, assigned_team_member_id=$24, middle_name=$25
  WHERE organization_id=$1 AND id=$2
  RETURNING id
`;
function errorResponse(res, error) {
  const message = error?.message || '';
  if (['AUTHENTICATION_REQUIRED','PERMISSION_DENIED','ACTIVE_ORGANIZATION_MEMBERSHIP_REQUIRED','ORGANIZATION_SELECTION_REQUIRED','DATABASE_NOT_CONFIGURED','SESSION_CONFIGURATION_ERROR'].includes(message)) {
    return permissionErrorResponse(res, error);
  }
  console.error('Contacts API failure:', message || 'UNKNOWN_ERROR');
  if (message === 'CONTACT_ID_CONFLICT') return res.status(409).json({ success:false, error:'This contact ID is already in use.' });
  if (message === 'TEAM_MEMBER_INVALID') return res.status(400).json({ success:false, error:'The selected employee does not exist or is inactive in this organisation.' });
  if (message === 'CONTACT_METHOD_INVALID') return res.status(400).json({ success:false, error:'Check each phone number and email address. Invalid contact methods were not saved.' });
  return res.status(500).json({ success:false, error:'The contact operation failed. Check server logs.' });
}

export default async function handler(req, res) {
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
    const isIdentityRequest = String(req.query?.resource || '') === 'identity';
    if (isIdentityRequest) {
      const identityKind = String(req.query?.kind || req.body?.kind || 'overview');
      if (identityKind === 'companies') {
        const companyPermission = req.method === 'GET' ? 'companies.view'
          : req.method === 'POST' ? 'companies.create'
          : req.method === 'PUT' ? 'companies.update' : 'companies.delete';
        requirePermission(context, companyPermission);
      } else if (identityKind === 'service-providers' && req.method === 'GET') {
        requirePermission(context, 'contacts.view');
      } else if (identityKind === 'service-provider' && req.method === 'POST') {
        requirePermission(context, 'contacts.update');
      } else if (req.method === 'GET') {
        requirePermission(context, 'contacts.view');
        if (['overview','bank','bank-accounts'].includes(identityKind)) requirePermission(context, 'finance.view');
      } else if (identityKind === 'bank-account' && req.method === 'POST') {
        requirePermission(context, 'finance.create');
      } else if (identityKind.startsWith('bank-')) {
        requirePermission(context, 'finance.manage');
      } else {
        requirePermission(context, 'contacts.update');
      }
    } else {
      const requiredPermission = req.method === 'GET' ? 'contacts.view'
        : req.method === 'POST' ? 'contacts.create'
        : req.method === 'PUT' ? 'contacts.update' : 'contacts.delete';
      requirePermission(context, requiredPermission);
    }

    client = await pool.connect();
    if (isIdentityRequest) {
      return await handleContactIdentity(req, res, client, context);
    }
    if (req.method === 'GET') {
      const result = await client.query(
        'SELECT * FROM contacts WHERE organization_id=$1 ORDER BY display_name ASC',
        [context.organizationId]
      );
      const formatted = result.rows.map(formatDatabaseContact);
      const [withMethods, firstMiddleNames, lastNames] = await Promise.all([
        attachContactMethods(client, context.organizationId, formatted),
        client.query(
          'SELECT first_middle_name FROM contact_name_dictionary WHERE organization_id=$1 AND first_middle_name IS NOT NULL ORDER BY lower(first_middle_name), first_middle_name LIMIT 2000',
          [context.organizationId]
        ),
        client.query(
          'SELECT last_name FROM contact_name_dictionary WHERE organization_id=$1 AND last_name IS NOT NULL ORDER BY lower(last_name), last_name LIMIT 2000',
          [context.organizationId]
        )
      ]);
      return res.status(200).json({
        success:true,
        contacts:withMethods,
        nameDictionary:{
          firstMiddleNames:firstMiddleNames.rows.map(row=>row.first_middle_name),
          lastNames:lastNames.rows.map(row=>row.last_name)
        }
      });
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
        const assigned = await client.query(
          "SELECT id FROM pfre_team_members WHERE id=$1 AND organization_id=$2 AND status='active'",
          [assignedId, context.organizationId]
        );
        if (!assigned.rowCount) {
          const error = new Error('TEAM_MEMBER_INVALID');
          throw error;
        }
      }

      await client.query('BEGIN');
      try {
        if (req.method === 'PUT') {
          const exists = await client.query(
            'SELECT id FROM contacts WHERE id=$1 AND organization_id=$2 FOR UPDATE',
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
        await replaceContactMethods(client, context.organizationId, normalized.id, contact);
        await upsertContactNameDictionary(client, context.organizationId, contact);
        await client.query('COMMIT');
      } catch (error) {
        try { await client.query('ROLLBACK'); } catch {}
        throw error;
      }
      return res.status(req.method === 'POST' ? 201 : 200).json({ success:true, contact:normalized });
    }

    const id = typeof req.body?.id === 'string' ? req.body.id.trim() : '';
    if (!id || id.length > 64) return res.status(400).json({ success:false, error:'A valid contact ID is required.' });
    const deleted = await client.query(
      'DELETE FROM contacts WHERE id=$1 AND organization_id=$2 RETURNING id',
      [id, context.organizationId]
    );
    if (!deleted.rowCount) return res.status(404).json({ success:false, error:'Contact not found in this organisation.' });
    return res.status(200).json({ success:true, message:'Contact deleted successfully.' });
  } catch (error) {
    return errorResponse(res, error);
  } finally {
    if (client) client.release();
  }
}
