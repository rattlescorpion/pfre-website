
/**
 * api/contacts.js
 * Property Finder Real Estate - Mumbai
 *
 * Secure contact-directory API.
 * Requires the signed __Host-pfre_session cookie.
 *
 * Required environment variable:
 *   SESSION_SECRET - at least 32 characters
 *
 * Required storage configuration:
 *   POSTGRES_URL or DATABASE_URL
 * *   ALLOWED_ORIGINS - comma-separated trusted origins
 */

import { Pool } from 'pg';
import { createHmac, timingSafeEqual, createCipheriv, randomBytes } from 'node:crypto';

const SESSION_COOKIE = '__Host-pfre_session';
const FILE_PATH = 'data/contacts.json';

const SESSION_SECRET = process.env.SESSION_SECRET || '';

// Contacts are stored in the Preview PostgreSQL database only.

const databaseUrl =
  process.env.POSTGRES_URL || process.env.DATABASE_URL;

let pool;

if (databaseUrl) {
  pool = new Pool({
    connectionString: databaseUrl,
    ssl: { rejectUnauthorized: false },
    max: 3,
    connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 10000
  });
}

const defaultOrigins = [
  'https://www.propertyfinderrealestate.com',
  'https://propertyfinderrealestate.com',
  'https://pfre-website.vercel.app'
];

// Vercel supplies the exact hostname for the current deployment.
// Trust only that deployment origin; do not allow arbitrary *.vercel.app origins.
const deploymentOrigin = process.env.VERCEL_URL
  ? (process.env.VERCEL_URL.startsWith('http')
      ? process.env.VERCEL_URL
      : `https://${process.env.VERCEL_URL}`)
  : '';

const allowedOrigins = new Set([
  ...defaultOrigins,
  ...(deploymentOrigin ? [deploymentOrigin] : []),
  ...(process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map(value => value.trim())
    .filter(Boolean)
]);

function setSecurityHeaders(res) {
  res.setHeader('Cache-Control', 'no-store, private');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Vary', 'Origin');
}

function checkOrigin(req, res) {
  const origin = req.headers.origin;
  const requestHost = req.headers.host;
  const forwardedProto = String(req.headers['x-forwarded-proto'] || 'https')
    .split(',')[0].trim();
  let isSameOrigin = false;

  // Accept the exact host serving this request (including the stable
  // Preview branch alias), or an explicitly configured trusted origin.
  // Never trust arbitrary *.vercel.app origins.
  if (origin && requestHost) {
    try {
      const parsedOrigin = new URL(origin);
      isSameOrigin =
        parsedOrigin.host.toLowerCase() === String(requestHost).toLowerCase() &&
        parsedOrigin.protocol === forwardedProto + ':';
    } catch {
      isSameOrigin = false;
    }
  }

  // Requests without an Origin still require a valid session.
  // Browser requests with an Origin must be same-origin or explicitly trusted.
  if (origin && !isSameOrigin && !allowedOrigins.has(origin)) {
    res.status(403).json({
      success: false,
      error: 'Origin not permitted.'
    });
    return false;
  }

  if (origin) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
  }

  res.setHeader(
    'Access-Control-Allow-Methods',
    'GET, POST, PUT, DELETE, OPTIONS'
  );

  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type'
  );

  return true;
}

function getCookie(req, cookieName) {
  const cookieHeader = req.headers.cookie || '';

  for (const part of cookieHeader.split(';')) {
    const separator = part.indexOf('=');

    if (separator === -1) continue;

    const name = part.slice(0, separator).trim();

    if (name === cookieName) {
      return part.slice(separator + 1).trim();
    }
  }

  return null;
}

function encryptIdentityNumber(value) {
  const encodedKey = String(process.env.PFRE_IDENTITY_ENCRYPTION_KEY || '').trim();
  if (!encodedKey) throw new Error('IDENTITY_ENCRYPTION_NOT_CONFIGURED');
  const key = Buffer.from(encodedKey, 'base64');
  if (key.length !== 32) throw new Error('IDENTITY_ENCRYPTION_KEY_INVALID');
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([Buffer.from('PFRE1'), iv, tag, ciphertext]);
}

function verifyAdminSession(req) {
  if (SESSION_SECRET.length < 32) {
    throw new Error('SESSION_CONFIGURATION_ERROR');
  }

  const token = getCookie(req, SESSION_COOKIE);

  if (!token) return false;

  const parts = token.split('.');

  if (parts.length !== 2) return false;

  const [encodedPayload, encodedSignature] = parts;

  if (!encodedPayload || !encodedSignature) return false;

  let suppliedSignature;
  let expectedSignature;

  try {
    suppliedSignature = Buffer.from(
      encodedSignature,
      'base64url'
    );

    expectedSignature = createHmac(
      'sha256',
      SESSION_SECRET
    )
      .update(encodedPayload)
      .digest();
  } catch {
    return false;
  }

  if (
    suppliedSignature.length !== expectedSignature.length ||
    !timingSafeEqual(suppliedSignature, expectedSignature)
  ) {
    return false;
  }

  let session;

  try {
    session = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8')
    );
  } catch {
    return false;
  }

  if (
    !session ||
    typeof session.exp !== 'number' ||
    session.exp <= Math.floor(Date.now() / 1000)
  ) {
    return false;
  }

  // Accept only roles intended for administrators.
  // The login endpoint must issue one of these exact roles.
  return ['super_admin', 'admin', 'owner'].includes(session.role);
}

function validateContact(contact, requireId = false) {
  if (!contact || typeof contact !== 'object' || Array.isArray(contact)) {
    return 'A valid contact object is required.';
  }

  if (
    !contact.name ||
    typeof contact.name !== 'object' ||
    typeof contact.name.displayName !== 'string' ||
    !contact.name.displayName.trim()
  ) {
    return 'Contact display name is required.';
  }

  if (contact.name.displayName.length > 255) {
    return 'Contact display name is too long.';
  }

  if (requireId && (
    typeof contact.id !== 'string' ||
    !contact.id.trim() ||
    contact.id.length > 64
  )) {
    return 'A valid contact ID is required.';
  }

  if (
    contact.id !== undefined &&
    (typeof contact.id !== 'string' || contact.id.length > 64)
  ) {
    return 'Invalid contact ID.';
  }

  if (
    contact.phones !== undefined &&
    !Array.isArray(contact.phones)
  ) {
    return 'Phones must be an array.';
  }

  if (
    contact.emails !== undefined &&
    !Array.isArray(contact.emails)
  ) {
    return 'Emails must be an array.';
  }

  if (contact.phones?.length > 20 || contact.emails?.length > 20) {
    return 'Too many phone numbers or email addresses.';
  }

  if (
    contact.notes !== undefined &&
    typeof contact.notes !== 'string'
  ) {
    return 'Notes must be text.';
  }

  if (typeof contact.notes === 'string' && contact.notes.length > 20000) {
    return 'Notes are too long.';
  }

  return null;
}

function makeContactId() {
  return 'c-' + Date.now().toString(36) + '-' +
    Math.random().toString(36).slice(2, 10);
}

async function ensureDatabase(client) {
  await client.query(`
    CREATE TABLE IF NOT EXISTS contacts (
      id VARCHAR(64) PRIMARY KEY,
      prefix VARCHAR(32),
      first_name VARCHAR(128) NOT NULL,
      last_name VARCHAR(128),
      display_name VARCHAR(255) NOT NULL,
      nickname VARCHAR(128),
      company VARCHAR(255),
      primary_phone VARCHAR(32) NOT NULL DEFAULT '',
      wa_phone VARCHAR(32),
      email VARCHAR(255),
      birthday DATE,
      anniversary DATE,
      contact_type VARCHAR(64) DEFAULT 'Buyer',
      budget_range VARCHAR(128),
      pan_number VARCHAR(32),
      address TEXT,
      city VARCHAR(128) DEFAULT 'Mumbai',
      notes TEXT,
      vip_starred BOOLEAN DEFAULT FALSE,
      raw_json JSONB DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
      assigned_team_member_id BIGINT
    );

    ALTER TABLE contacts ADD COLUMN IF NOT EXISTS assigned_team_member_id BIGINT;

    DO $$
    BEGIN
      IF to_regclass('public.pfre_team_members') IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'contacts_assigned_team_member_fk'
          AND conrelid = 'public.contacts'::regclass
      ) THEN
        ALTER TABLE public.contacts ADD CONSTRAINT contacts_assigned_team_member_fk
          FOREIGN KEY (assigned_team_member_id) REFERENCES public.pfre_team_members(id) ON DELETE SET NULL;
      END IF;
    END $$;

    CREATE INDEX IF NOT EXISTS idx_contacts_primary_phone
      ON contacts(primary_phone);

    CREATE INDEX IF NOT EXISTS idx_contacts_contact_type
      ON contacts(contact_type);
  `);
}

function formatDatabaseContact(row) {
  if (row.raw_json && Object.keys(row.raw_json).length > 0) {
    return row.raw_json;
  }

  return {
    id: row.id,
    name: {
      prefix: row.prefix || '',
      firstName: row.first_name,
      lastName: row.last_name || '',
      displayName: row.display_name,
      nickname: row.nickname || ''
    },
    organization: { company: row.company || '' },
    phones: [
      {
        type: 'Mobile',
        number: row.primary_phone,
        isPrimary: true
      },
      {
        type: 'WhatsApp',
        number: row.wa_phone || row.primary_phone
      }
    ],
    emails: row.email
      ? [{ type: 'Primary', address: row.email }]
      : [],
    dates: {
      birthday: row.birthday,
      anniversary: row.anniversary
    },
    addresses: [
      {
        type: 'Residence',
        street: row.address,
        city: row.city
      }
    ],
    rems: {
      contactType: row.contact_type,
      budgetRange: row.budget_range,
      panNumber: row.pan_number,
      vipStarred: row.vip_starred
    },
    notes: row.notes || '',
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function getContactValues(contact, normalized) {
  const primaryPhone = contact.phones?.[0]?.number || '';
  const waPhone = contact.phones?.[1]?.number || primaryPhone;
  const email = contact.emails?.[0]?.address || null;

  return [
    normalized.id,
    contact.name?.prefix || null,
    contact.name?.firstName || contact.name.displayName,
    contact.name?.lastName || null,
    contact.name.displayName.trim(),
    contact.name?.nickname || null,
    contact.organization?.company || null,
    String(primaryPhone),
    String(waPhone),
    email,
    contact.dates?.birthday || null,
    contact.dates?.anniversary || null,
    contact.rems?.contactType || 'Buyer',
    contact.rems?.budgetRange || null,
    contact.rems?.panNumber || null,
    contact.addresses?.[0]?.street || null,
    contact.addresses?.[0]?.city || 'Mumbai',
    contact.notes || null,
    Boolean(contact.rems?.vipStarred),
    JSON.stringify(normalized),
    normalized.createdAt,
    normalized.updatedAt,
    /^\d+$/.test(String(contact.rems?.pfreAssignedTeamMemberId || '')) ? Number(contact.rems.pfreAssignedTeamMemberId) : null
  ];
}

async function saveDatabaseContact(client, contact, normalized) {
  const values = getContactValues(contact, normalized);

  await client.query(
    `
      INSERT INTO contacts (
        id, prefix, first_name, last_name, display_name, nickname,
        company, primary_phone, wa_phone, email, birthday, anniversary,
        contact_type, budget_range, pan_number, address, city, notes,
        vip_starred, raw_json, created_at, updated_at, assigned_team_member_id
      )
      VALUES (
        $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,
        $16,$17,$18,$19,$20,$21,$22,$23
      )
      ON CONFLICT (id) DO UPDATE SET
        prefix = EXCLUDED.prefix,
        first_name = EXCLUDED.first_name,
        last_name = EXCLUDED.last_name,
        display_name = EXCLUDED.display_name,
        nickname = EXCLUDED.nickname,
        company = EXCLUDED.company,
        primary_phone = EXCLUDED.primary_phone,
        wa_phone = EXCLUDED.wa_phone,
        email = EXCLUDED.email,
        birthday = EXCLUDED.birthday,
        anniversary = EXCLUDED.anniversary,
        contact_type = EXCLUDED.contact_type,
        budget_range = EXCLUDED.budget_range,
        pan_number = EXCLUDED.pan_number,
        address = EXCLUDED.address,
        city = EXCLUDED.city,
        notes = EXCLUDED.notes,
        vip_starred = EXCLUDED.vip_starred,
        raw_json = EXCLUDED.raw_json,
        updated_at = EXCLUDED.updated_at,
        assigned_team_member_id = EXCLUDED.assigned_team_member_id
    `,
    values
  );
}

function publicError(res, error) {
  const code = error?.message || '';

  console.error('Contacts API failure:', code || 'UNKNOWN_ERROR');

  if (code === 'SESSION_CONFIGURATION_ERROR') {
    return res.status(503).json({
      success: false,
      error: 'Authentication is not configured on the server.'
    });
  }

  if (code === 'CONTACT_DATABASE_UNAVAILABLE') {
    return res.status(503).json({
      success: false,
      error: 'Preview contact database is unavailable. Please try again after the database is restored.'
    });
  }

  return res.status(500).json({
    success: false,
    error: 'The contact operation failed. Check server logs.'
  });
}

export default async function handler(req, res) {
  setSecurityHeaders(res);

  if (!checkOrigin(req, res)) return;

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  if (!['GET', 'POST', 'PUT', 'DELETE'].includes(req.method)) {
    res.setHeader('Allow', 'GET, POST, PUT, DELETE, OPTIONS');

    return res.status(405).json({
      success: false,
      error: 'Method not allowed.'
    });
  }

  // Every operation, including GET, requires a valid admin session.
  // Never fall back to a shared password or a client-supplied secret.
  let authenticated;

  try {
    authenticated = verifyAdminSession(req);
  } catch (error) {
    return publicError(res, error);
  }

  if (!authenticated) {
    return res.status(401).json({
      success: false,
      error: 'Authentication required. Please sign in again.'
    });
  }

  let client;

  try {
    if (pool) {
      try {
        client = await pool.connect();
        await ensureDatabase(client);
      } catch (dbError) {
        console.error('Contact database unavailable.');
        if (client) client.release();
        client = null;
      }
    }

    if (!client) {
      throw new Error('CONTACT_DATABASE_UNAVAILABLE');
    }

    if (req.method === 'GET' && req.query?.locations === '1') {
      const result = await client.query("SELECT id, parent_id, level, name, code, sort_order FROM public.location_master WHERE is_active=TRUE ORDER BY CASE level WHEN 'country' THEN 1 WHEN 'state' THEN 2 WHEN 'city' THEN 3 ELSE 4 END, sort_order, name");
      return res.status(200).json({ success: true, locations: result.rows });
    }

    if (req.method === 'POST' && req.query?.locations === '1') {
      const level = String(req.body?.level || '').trim();
      const name = String(req.body?.name || '').trim();
      const parentId = req.body?.parentId == null || req.body.parentId === '' ? null : Number(req.body.parentId);
      const allowedParents = { country: null, state: 'country', city: 'state', locality: 'city' };
      if (!Object.prototype.hasOwnProperty.call(allowedParents, level) || !name || name.length > 160) return res.status(400).json({ success: false, error: 'Choose a valid location level and enter a name (maximum 160 characters).' });
      if (level === 'country' && parentId !== null) return res.status(400).json({ success: false, error: 'A country cannot have a parent location.' });
      if (level !== 'country') {
        if (!Number.isSafeInteger(parentId) || parentId < 1) return res.status(400).json({ success: false, error: 'Select the parent location first.' });
        const parent = await client.query('SELECT level FROM public.location_master WHERE id=$1 AND is_active=TRUE', [parentId]);
        if (!parent.rowCount || parent.rows[0].level !== allowedParents[level]) return res.status(400).json({ success: false, error: 'The selected parent location is not valid for this level.' });
      }
      const saved = await client.query('INSERT INTO public.location_master (parent_id,level,name) VALUES ($1,$2,$3) ON CONFLICT (parent_id,level,name) DO UPDATE SET is_active=TRUE, updated_at=CURRENT_TIMESTAMP RETURNING id,parent_id,level,name,code,sort_order', [parentId,level,name]);
      return res.status(201).json({ success: true, location: saved.rows[0], message: 'Location saved.' });
    }

    if (req.method === 'GET' && req.query?.addresses === '1') {
      const contactId = String(req.query?.contactId || '').trim();
      if (!contactId || contactId.length > 64) return res.status(400).json({ success: false, error: 'A valid contact ID is required.' });
      const exists = await client.query('SELECT id FROM public.contacts WHERE id=$1', [contactId]);
      if (!exists.rowCount) return res.status(404).json({ success: false, error: 'Contact not found.' });
      const [addresses, placeTypes] = await Promise.all([
        client.query('SELECT l.id AS link_id,l.address_role,a.*,co.name AS country_name,st.name AS state_name FROM public.contact_address_links l JOIN public.address_records a ON a.id=l.address_record_id LEFT JOIN public.location_master co ON co.id=a.country_id LEFT JOIN public.location_master st ON st.id=a.state_id WHERE l.contact_id=$1 ORDER BY l.id DESC', [contactId]),
        client.query('SELECT code,label,category FROM public.nearby_place_types WHERE is_active=TRUE ORDER BY sort_order,label')
      ]);
      const ids = addresses.rows.map(row => row.id);
      const [parcels, places] = await Promise.all([
        ids.length ? client.query('SELECT * FROM public.address_land_parcels WHERE address_record_id=ANY($1::bigint[]) ORDER BY id', [ids]) : { rows: [] },
        ids.length ? client.query('SELECT n.*,t.code AS place_type,t.label AS place_type_label FROM public.address_nearby_places n JOIN public.nearby_place_types t ON t.id=n.place_type_id WHERE n.address_record_id=ANY($1::bigint[]) ORDER BY n.id', [ids]) : { rows: [] }
      ]);
      return res.status(200).json({
        success: true,
        addresses: addresses.rows.map(address => ({
          ...address,
          landParcels: parcels.rows.filter(parcel => String(parcel.address_record_id) === String(address.id)),
          nearbyPlaces: places.rows.filter(place => String(place.address_record_id) === String(address.id))
        })),
        nearbyPlaceTypes: placeTypes.rows
      });
    }

    if (req.method === 'POST' && req.query?.addresses === '1') {
      const body = req.body || {};
      const contactId = String(body.contactId || '').trim();
      if (!contactId || contactId.length > 64) return res.status(400).json({ success: false, error: 'A valid contact ID is required.' });
      const exists = await client.query('SELECT id FROM public.contacts WHERE id=$1', [contactId]);
      if (!exists.rowCount) return res.status(404).json({ success: false, error: 'Contact not found.' });

      const addressRoles = ['current_residential','permanent','correspondence','office','registered','previous','property_owned','other'];
      const addressLabels = ['registered','project','property','current_residential','permanent','correspondence','office','previous','other'];
      const sourceTypes = ['manual','owner_declaration','agreement','property_card','7_12_extract','government_record','other'];
      const verificationStatuses = ['unverified','reported','document_verified','government_record_verified','disputed'];
      const role = String(body.addressRole || 'current_residential');
      const label = String(body.addressLabel || (role === 'property_owned' ? 'property' : role));
      const sourceType = String(body.sourceType || 'manual');
      const verificationStatus = String(body.verificationStatus || 'unverified');
      if (!addressRoles.includes(role) || !addressLabels.includes(label) || !sourceTypes.includes(sourceType) || !verificationStatuses.includes(verificationStatus)) {
        return res.status(400).json({ success: false, error: 'Invalid address role, label, source or verification status.' });
      }

      const fieldLimits = {
        division_name:160,district_name:160,sub_division_name:160,sub_district_name:160,taluka_tehsil:160,
        city_town_name:160,municipal_authority:200,ward_zone:120,gram_panchayat:160,revenue_circle:160,
        village_name:160,locality_area:200,road_street:240,landmark_text:4000,building_society:240,
        wing:80,floor:80,unit_number:100,post_office:160,police_station:160,pin_code:12,address_line:4000,
        source_document_ref:4000,notes:4000
      };
      const fields = Object.keys(fieldLimits);
      const values = {};
      for (const field of fields) {
        const value = body[field] == null ? '' : body[field];
        if (typeof value !== 'string' || value.length > fieldLimits[field]) return res.status(400).json({ success: false, error: 'Invalid address field: ' + field });
        values[field] = value.trim() || null;
      }

      const parseOptionalId = value => {
        if (value == null || value === '') return null;
        const number = Number(value);
        return Number.isSafeInteger(number) && number > 0 ? number : NaN;
      };
      const countryId = parseOptionalId(body.countryId);
      const stateId = parseOptionalId(body.stateId);
      if (Number.isNaN(countryId) || Number.isNaN(stateId)) return res.status(400).json({ success: false, error: 'Invalid country or state selection.' });
      if (countryId !== null) {
        const country = await client.query("SELECT id FROM public.location_master WHERE id=$1 AND level='country' AND is_active=TRUE", [countryId]);
        if (!country.rowCount) return res.status(400).json({ success: false, error: 'Select a valid active country.' });
      }
      if (stateId !== null) {
        const state = await client.query("SELECT id FROM public.location_master WHERE id=$1 AND level='state' AND is_active=TRUE", [stateId]);
        if (!state.rowCount) return res.status(400).json({ success: false, error: 'Select a valid active state.' });
        if (countryId !== null) {
          const parentMatch = await client.query('SELECT id FROM public.location_master WHERE id=$1 AND parent_id=$2', [stateId,countryId]);
          if (!parentMatch.rowCount) return res.status(400).json({ success: false, error: 'The selected state does not belong to the selected country.' });
        }
      }

      const parseCoordinate = value => {
        if (value == null || value === '') return null;
        const number = Number(value);
        return Number.isFinite(number) ? number : NaN;
      };
      const latitude = parseCoordinate(body.latitude);
      const longitude = parseCoordinate(body.longitude);
      if (Number.isNaN(latitude) || (latitude !== null && (latitude < -90 || latitude > 90)) ||
          Number.isNaN(longitude) || (longitude !== null && (longitude < -180 || longitude > 180))) {
        return res.status(400).json({ success: false, error: 'Latitude or longitude is outside its valid range.' });
      }
      const validDate = value => !value || (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value));
      if (!validDate(body.validFrom) || !validDate(body.validTo)) return res.status(400).json({ success: false, error: 'Use YYYY-MM-DD for address validity dates.' });

      const parcels = Array.isArray(body.landParcels) ? body.landParcels : [];
      const nearbyPlaces = Array.isArray(body.nearbyPlaces) ? body.nearbyPlaces : [];
      if (parcels.length > 100 || nearbyPlaces.length > 100) return res.status(400).json({ success: false, error: 'Maximum 100 land parcels and 100 nearby places per address.' });
      const parcelStatuses = verificationStatuses;
      for (const parcel of parcels) {
        if (!parcel || typeof parcel !== 'object') return res.status(400).json({ success: false, error: 'Invalid land parcel entry.' });
        if (!parcelStatuses.includes(String(parcel.verificationStatus || 'unverified'))) return res.status(400).json({ success: false, error: 'Invalid land parcel verification status.' });
      }
      const placeSources = ['manual','map_service','government_record','other'];
      const placeStatuses = ['unverified','reported','verified','disputed'];
      const travelModes = ['walking','cycling','two_wheeler','driving','public_transport'];
      for (const place of nearbyPlaces) {
        if (!place || typeof place !== 'object' || !String(place.placeName || '').trim() || String(place.placeName).trim().length > 240) return res.status(400).json({ success: false, error: 'Each nearby place needs a name of up to 240 characters.' });
        if (!placeSources.includes(String(place.sourceType || 'manual')) || !placeStatuses.includes(String(place.verificationStatus || 'unverified'))) return res.status(400).json({ success: false, error: 'Invalid nearby place source or verification status.' });
        if (place.travelMode && !travelModes.includes(String(place.travelMode))) return res.status(400).json({ success: false, error: 'Invalid nearby place travel mode.' });
        if (place.distanceUnit && !['m','km'].includes(String(place.distanceUnit))) return res.status(400).json({ success: false, error: 'Distance unit must be metres or kilometres.' });
      }

      await client.query('BEGIN');
      try {
        const columns = ['address_label','country_id','state_id',...fields,'latitude','longitude','source_type','verification_status','valid_from','valid_to','is_primary'];
        const params = [label,countryId,stateId,...fields.map(field => values[field]),latitude,longitude,sourceType,verificationStatus,body.validFrom || null,body.validTo || null,body.isPrimary === true];
        const slots = params.map((value,index) => '
      const contactId = String(req.body?.contactId || '').trim();
      const action = String(req.body?.action || '');
      if (!contactId || contactId.length > 64) return res.status(400).json({ success: false, error: 'A valid contact ID is required.' });
      const exists = await client.query('SELECT id FROM public.contacts WHERE id=$1', [contactId]);
      if (!exists.rowCount) return res.status(404).json({ success: false, error: 'Contact not found.' });
      const body = req.body || {};

      if (action === 'add_identity_document') {
        const documentTypeCode = String(body.documentTypeCode || '').trim().toUpperCase();
        const nameAsPrinted = String(body.nameAsPrinted || '').trim();
        const documentNumber = String(body.documentNumber || '').replace(/\\s+/g, '').trim();
        if (!documentTypeCode || !nameAsPrinted || !documentNumber || nameAsPrinted.length > 255 || documentNumber.length > 100) return res.status(400).json({ success: false, error: 'Document type, name as printed and document number are required.' });
        const typeResult = await client.query('SELECT id, is_sensitive FROM public.identity_document_types WHERE code=$1 AND active=TRUE', [documentTypeCode]);
        if (!typeResult.rowCount) return res.status(400).json({ success: false, error: 'Select a valid active identity document type.' });
        let encrypted;
        try { encrypted = encryptIdentityNumber(documentNumber); }
        catch (error) {
          if (error.message === 'IDENTITY_ENCRYPTION_NOT_CONFIGURED' || error.message === 'IDENTITY_ENCRYPTION_KEY_INVALID') return res.status(503).json({ success: false, error: 'Secure identity storage is not configured. No document number was saved.' });
          throw error;
        }
        const masked = documentNumber.length <= 4 ? '••••' : '••••••••' + documentNumber.slice(-4);
        await client.query('INSERT INTO public.contact_identity_documents (contact_id,document_type_id,name_as_printed,encrypted_document_number,masked_number,issuing_authority,issuing_country_code,issue_date,expiry_date,status,verification_notes) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,\'unverified\',$10)', [contactId,typeResult.rows[0].id,nameAsPrinted,encrypted,masked,String(body.issuingAuthority || '').slice(0,255) || null,String(body.issuingCountryCode || '').slice(0,2).toUpperCase() || null,body.issueDate || null,body.expiryDate || null,String(body.verificationNotes || '').slice(0,1000) || null]);
        return res.status(201).json({ success: true, message: 'Identity document saved encrypted and marked unverified.' });
      }

      if (action === 'update_family_record') {
        const table = String(body.recordTable || '');
        const recordId = Number(body.recordId);
        const allowed = {
          contact_relationships: {
            fields: ['relationship_type','relationship_detail','valid_from','valid_to','is_verified','notes'],
            scope: '(person_contact_id=$2 OR related_contact_id=$2)',
            enums: { relationship_type: ['father','mother','son','daughter','brother','sister','spouse','adoptive_parent','adopted_child','adoptive_father','adoptive_mother','adopted_son','adopted_daughter','step_parent','step_child','guardian','grandfather','grandmother','other'] },
            dates: ['valid_from','valid_to'], booleans: ['is_verified'],
            lengths: { relationship_detail: 255, notes: 2000 }
          },
          contact_marriages: {
            fields: ['marriage_date','marriage_place','end_date','end_reason','status','supporting_document_ref','notes'],
            scope: '(person_contact_id=$2 OR spouse_contact_id=$2)',
            enums: { end_reason: ['divorce','annulment','death','other'], status: ['unverified','reported','document_verified','disputed'] },
            dates: ['marriage_date','end_date'],
            lengths: { marriage_place: 255, supporting_document_ref: 255, notes: 2000 }
          },
          contact_adoptions: {
            fields: ['adoption_type','legal_status','adoption_date','order_date','order_reference','issuing_authority','notes'],
            scope: '(child_contact_id=$2 OR adoptive_parent_contact_id=$2)',
            enums: { adoption_type: ['full','step_parent','relative','foster_to_adopt','other'], legal_status: ['reported','proposed','pending','legally_completed','disputed','not_applicable'] },
            dates: ['adoption_date','order_date'],
            lengths: { order_reference: 255, issuing_authority: 255, notes: 2000 }
          }
        };
        const config = allowed[table];
        if (!config || !Number.isSafeInteger(recordId) || recordId < 1) return res.status(400).json({ success: false, error: 'Invalid family record.' });
        const updates = body.updates && typeof body.updates === 'object' && !Array.isArray(body.updates) ? body.updates : {};
        const fields = Object.keys(updates);
        if (!fields.length || fields.some(key => !config.fields.includes(key))) return res.status(400).json({ success: false, error: 'No valid editable fields were supplied.' });
        for (const key of fields) {
          const value = updates[key];
          if (config.enums && config.enums[key] && value !== null && value !== '' && !config.enums[key].includes(value)) return res.status(400).json({ success: false, error: 'Invalid value for ' + key.replace(/_/g, ' ') + '.' });
          if (config.dates && config.dates.includes(key) && value !== null && value !== '') {
            if (typeof value !== 'string' || !/^\\d{4}-\\d{2}-\\d{2}$/.test(value) || !Number.isFinite(Date.parse(value + 'T00:00:00Z')) || new Date(value + 'T00:00:00Z').toISOString().slice(0,10) !== value) return res.status(400).json({ success: false, error: 'Enter valid dates in YYYY-MM-DD format.' });
          }
          if (config.booleans && config.booleans.includes(key) && typeof value !== 'boolean') return res.status(400).json({ success: false, error: 'Verification must be true or false.' });
          if (config.lengths && config.lengths[key] && value !== null && value !== '' && (typeof value !== 'string' || value.length > config.lengths[key])) return res.status(400).json({ success: false, error: key.replace(/_/g, ' ') + ' is too long.' });
        }
        const current = await client.query('SELECT * FROM public.' + table + ' WHERE id=$1 AND ' + config.scope, [recordId, contactId]);
        if (!current.rowCount) return res.status(404).json({ success: false, error: 'Family record not found for this contact.' });
        const before = current.rows[0];
        const values = fields.map(key => updates[key] === '' ? null : updates[key]);
        const setSql = fields.map((key,index) => key + '=$' + (index + 3)).join(', ');
        const after = await client.query('UPDATE public.' + table + ' SET ' + setSql + ' WHERE id=$1 AND ' + config.scope + ' RETURNING *', [recordId, contactId, ...values]);
        const changedFields = {};
        fields.forEach(key => {
          if (String(before[key] == null ? '' : before[key]) !== String(after.rows[0][key] == null ? '' : after.rows[0][key])) changedFields[key] = { before: before[key], after: after.rows[0][key] };
        });
        if (Object.keys(changedFields).length) {
          await client.query('INSERT INTO public.contact_family_audit_log (contact_id,record_table,record_id,action,changed_fields) VALUES ($1,$2,$3,$4,$5::jsonb)', [contactId, table, recordId, 'update', JSON.stringify(changedFields)]);
        }
        return res.status(200).json({ success: true, message: 'Family record updated and audited.' });
      }

      if (action === 'add_name') {
        const fullName = String(body.fullName || '').trim();
        const allowed = ['birth','preferred','maiden','married','former','alias','legal'];
        if (!fullName || fullName.length > 255 || !allowed.includes(body.nameType)) return res.status(400).json({ success: false, error: 'Enter a name and choose a valid name type.' });
        if (body.isCurrent === true) await client.query('UPDATE public.contact_names SET is_current=FALSE, valid_to=COALESCE(valid_to, CURRENT_DATE) WHERE contact_id=$1 AND is_current=TRUE', [contactId]);
        await client.query('INSERT INTO public.contact_names (contact_id,name_type,full_name,valid_from,valid_to,is_current,reason,notes) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)', [contactId,body.nameType,fullName,body.validFrom || null,body.validTo || null,body.isCurrent === true,String(body.reason || '').slice(0,500) || null,String(body.notes || '').slice(0,2000) || null]);
        return res.status(201).json({ success: true, message: 'Name history saved.' });
      }

      if (action === 'add_relationship') {
        const relatedId = String(body.relatedContactId || '').trim();
        const allowed = ['father','mother','son','daughter','brother','sister','spouse','adoptive_parent','adopted_child','adoptive_father','adoptive_mother','adopted_son','adopted_daughter','step_parent','step_child','guardian','grandfather','grandmother','other'];
        if (!relatedId || relatedId === contactId || !allowed.includes(body.relationshipType)) return res.status(400).json({ success: false, error: 'Choose another contact and a valid relationship type.' });
        const relatedExists = await client.query('SELECT id FROM public.contacts WHERE id=$1', [relatedId]);
        if (!relatedExists.rowCount) return res.status(400).json({ success: false, error: 'The selected related contact was not found.' });
        const duplicateRelationship = await client.query(`SELECT id FROM public.contact_relationships WHERE person_contact_id=$1 AND related_contact_id=$2 AND relationship_type=$3 AND valid_from IS NOT DISTINCT FROM $4::date AND valid_to IS NOT DISTINCT FROM $5::date LIMIT 1`, [contactId,relatedId,body.relationshipType,body.validFrom || null,body.validTo || null]);
        if (duplicateRelationship.rowCount) return res.status(409).json({ success: false, error: 'This exact family relationship already exists. Open the existing record instead of adding it again.' });
        await client.query('INSERT INTO public.contact_relationships (person_contact_id,related_contact_id,relationship_type,relationship_detail,valid_from,valid_to,is_verified,notes) VALUES ($1,$2,$3,$4,$5,$6,FALSE,$7)', [contactId,relatedId,body.relationshipType,String(body.relationshipDetail || '').slice(0,255) || null,body.validFrom || null,body.validTo || null,String(body.notes || '').slice(0,2000) || null]);
        return res.status(201).json({ success: true, message: 'Family relationship saved as not verified.' });
      }

      if (action === 'add_marriage') {
        const spouseId = String(body.spouseContactId || '').trim();
        const statuses = ['unverified','reported','document_verified','disputed'];
        const endReasons = ['divorce','annulment','death','other'];
        if (!spouseId || spouseId === contactId || !statuses.includes(body.status || 'unverified') || (body.endReason && !endReasons.includes(body.endReason))) return res.status(400).json({ success: false, error: 'Choose another contact and valid marriage record details.' });
        const spouseExists = await client.query('SELECT id FROM public.contacts WHERE id=$1', [spouseId]);
        if (!spouseExists.rowCount) return res.status(400).json({ success: false, error: 'The selected spouse contact was not found.' });
        const duplicateMarriage = await client.query(`SELECT id FROM public.contact_marriages WHERE ((person_contact_id=$1 AND spouse_contact_id=$2) OR (person_contact_id=$2 AND spouse_contact_id=$1)) AND marriage_date IS NOT DISTINCT FROM $3::date LIMIT 1`, [contactId,spouseId,body.marriageDate || null]);
        if (duplicateMarriage.rowCount) return res.status(409).json({ success: false, error: 'A marriage record for these two contacts and this date already exists. Review the existing history instead of duplicating it.' });
        await client.query('INSERT INTO public.contact_marriages (person_contact_id,spouse_contact_id,marriage_date,marriage_place,end_date,end_reason,status,supporting_document_ref,notes) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)', [contactId,spouseId,body.marriageDate || null,String(body.marriagePlace || '').slice(0,255) || null,body.endDate || null,body.endReason || null,body.status || 'unverified',String(body.supportingDocumentRef || '').slice(0,255) || null,String(body.notes || '').slice(0,2000) || null]);
        return res.status(201).json({ success: true, message: 'Marriage history saved with the selected verification status.' });
      }

      if (action === 'add_adoption') {
        const childId = String(body.childContactId || '').trim();
        const parentId = String(body.adoptiveParentContactId || '').trim();
        const types = ['full','step_parent','relative','foster_to_adopt','other'];
        const statuses = ['reported','proposed','pending','legally_completed','disputed','not_applicable'];
        if (!childId || !parentId || childId === parentId || ![childId,parentId].includes(contactId) || !types.includes(body.adoptionType) || !statuses.includes(body.legalStatus)) return res.status(400).json({ success: false, error: 'Select the child and adoptive parent, and provide valid adoption details.' });
        const people = await client.query('SELECT id FROM public.contacts WHERE id = ANY($1::varchar[])', [[childId,parentId]]);
        if (people.rowCount !== 2) return res.status(400).json({ success: false, error: 'Both selected contacts must exist.' });
        const duplicateAdoption = await client.query(`SELECT id FROM public.contact_adoptions WHERE child_contact_id=$1 AND adoptive_parent_contact_id=$2 AND adoption_type=$3 AND adoption_date IS NOT DISTINCT FROM $4::date LIMIT 1`, [childId,parentId,body.adoptionType,body.adoptionDate || null]);
        if (duplicateAdoption.rowCount) return res.status(409).json({ success: false, error: 'This adoption link and date already exist. Review the existing record instead of duplicating it.' });
        await client.query('INSERT INTO public.contact_adoptions (child_contact_id,adoptive_parent_contact_id,adoption_type,legal_status,adoption_date,order_date,order_reference,issuing_authority,notes) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)', [childId,parentId,body.adoptionType,body.legalStatus,body.adoptionDate || null,body.orderDate || null,String(body.orderReference || '').slice(0,255) || null,String(body.issuingAuthority || '').slice(0,255) || null,String(body.notes || '').slice(0,2000) || null]);
        return res.status(201).json({ success: true, message: 'Adoption record saved. Legal status is recorded exactly as selected.' });
      }

      return res.status(400).json({ success: false, error: 'Unknown identity profile action.' });
    }

    if (req.method === 'GET' && req.query?.identity === '1') {
      const contactId = String(req.query?.contactId || '').trim();
      if (!contactId || contactId.length > 64) {
        return res.status(400).json({ success: false, error: 'A valid contact ID is required.' });
      }
      const exists = await client.query('SELECT id FROM public.contacts WHERE id = $1', [contactId]);
      if (!exists.rowCount) return res.status(404).json({ success: false, error: 'Contact not found.' });
      const [names, documents, relationships, marriages, adoptions, phones, emails, familyTree] = await Promise.all([
        client.query('SELECT id, name_type, full_name, valid_from, valid_to, is_current, reason, notes FROM public.contact_names WHERE contact_id=$1 ORDER BY is_current DESC, valid_from DESC NULLS LAST, id', [contactId]),
        client.query(`SELECT d.id, t.code AS document_type, t.label AS document_label, d.name_as_printed, d.masked_number, d.issuing_authority, d.issuing_country_code, d.issue_date, d.expiry_date, d.status, d.verification_notes FROM public.contact_identity_documents d JOIN public.identity_document_types t ON t.id=d.document_type_id WHERE d.contact_id=$1 ORDER BY d.id`, [contactId]),
        client.query(`SELECT r.id, r.relationship_type, r.relationship_detail, r.valid_from, r.valid_to, r.is_verified, r.notes, c.id AS related_contact_id, c.display_name AS related_contact_name FROM public.contact_relationships r JOIN public.contacts c ON c.id=CASE WHEN r.person_contact_id=$1 THEN r.related_contact_id ELSE r.person_contact_id END WHERE r.person_contact_id=$1 OR r.related_contact_id=$1 ORDER BY r.id`, [contactId]),
        client.query(`SELECT m.id, m.marriage_date, m.marriage_place, m.end_date, m.end_reason, m.status, c.id AS spouse_contact_id, c.display_name AS spouse_name FROM public.contact_marriages m JOIN public.contacts c ON c.id=CASE WHEN m.person_contact_id=$1 THEN m.spouse_contact_id ELSE m.person_contact_id END WHERE m.person_contact_id=$1 OR m.spouse_contact_id=$1 ORDER BY m.marriage_date DESC NULLS LAST, m.id`, [contactId]),
        client.query(`SELECT a.id, a.adoption_type, a.legal_status, a.adoption_date, a.order_date, a.order_reference, a.issuing_authority, a.notes, a.child_contact_id, child.display_name AS child_name, a.adoptive_parent_contact_id, parent.display_name AS adoptive_parent_name FROM public.contact_adoptions a JOIN public.contacts child ON child.id=a.child_contact_id JOIN public.contacts parent ON parent.id=a.adoptive_parent_contact_id WHERE a.child_contact_id=$1 OR a.adoptive_parent_contact_id=$1 ORDER BY a.adoption_date DESC NULLS LAST, a.id`, [contactId]),
        client.query('SELECT id, phone_number, phone_type, is_primary, is_whatsapp, verified_at FROM public.contact_phone_numbers WHERE contact_id=$1 ORDER BY is_primary DESC, id', [contactId]),
        client.query('SELECT id, email_address, email_type, is_primary, verified_at FROM public.contact_email_addresses WHERE contact_id=$1 ORDER BY is_primary DESC, id', [contactId]),
        client.query(`WITH RECURSIVE edges AS (
          SELECT person_contact_id::text AS from_id, related_contact_id::text AS to_id, relationship_type::text AS link_type, is_verified AS verified, relationship_detail AS detail FROM public.contact_relationships
          UNION ALL
          SELECT related_contact_id::text, person_contact_id::text,
            CASE relationship_type
              WHEN 'father' THEN 'child'
              WHEN 'mother' THEN 'child'
              WHEN 'son' THEN 'parent'
              WHEN 'daughter' THEN 'parent'
              WHEN 'brother' THEN 'sibling'
              WHEN 'sister' THEN 'sibling'
              WHEN 'adoptive_parent' THEN 'adopted_child'
              WHEN 'adoptive_father' THEN 'adopted_child'
              WHEN 'adoptive_mother' THEN 'adopted_child'
              WHEN 'adopted_child' THEN 'adoptive_parent'
              WHEN 'adopted_son' THEN 'adoptive_parent'
              WHEN 'adopted_daughter' THEN 'adoptive_parent'
              WHEN 'step_parent' THEN 'step_child'
              WHEN 'step_child' THEN 'step_parent'
              WHEN 'grandfather' THEN 'grandchild'
              WHEN 'grandmother' THEN 'grandchild'
              WHEN 'guardian' THEN 'ward'
              ELSE relationship_type::text
            END AS link_type,
            is_verified, relationship_detail FROM public.contact_relationships
          UNION ALL
          SELECT person_contact_id::text, spouse_contact_id::text, 'spouse'::text, (status='document_verified'), status::text FROM public.contact_marriages
          UNION ALL
          SELECT spouse_contact_id::text, person_contact_id::text, 'spouse'::text, (status='document_verified'), status::text FROM public.contact_marriages
          UNION ALL
          SELECT child_contact_id::text, adoptive_parent_contact_id::text, 'adoptive_parent'::text, (legal_status='legally_completed'), legal_status::text FROM public.contact_adoptions
          UNION ALL
          SELECT adoptive_parent_contact_id::text, child_contact_id::text, 'adopted_child'::text, (legal_status='legally_completed'), legal_status::text FROM public.contact_adoptions
        ), walk AS (
          SELECT $1::text AS node_id, NULL::text AS parent_id, 'self'::text AS link_type, TRUE AS verified, 'Current contact'::text AS detail, 0 AS depth, ARRAY[$1::text] AS path
          UNION ALL
          SELECT e.to_id, w.node_id, e.link_type, e.verified, e.detail, w.depth+1, w.path || e.to_id
          FROM walk w JOIN edges e ON e.from_id=w.node_id
          WHERE w.depth < 3 AND NOT e.to_id = ANY(w.path)
        )
        SELECT w.node_id AS contact_id, c.display_name AS contact_name, w.parent_id, p.display_name AS connected_through, w.link_type, w.verified, w.detail, w.depth
        FROM walk w JOIN public.contacts c ON c.id::text=w.node_id
        LEFT JOIN public.contacts p ON p.id::text=w.parent_id
        ORDER BY w.depth, c.display_name`, [contactId])
      ]);
      return res.status(200).json({ success: true, identity: { names: names.rows, documents: documents.rows, relationships: relationships.rows, marriages: marriages.rows, adoptions: adoptions.rows, phones: phones.rows, emails: emails.rows, familyTree: familyTree.rows } });
    }

    if (req.method === 'GET') {
      const result = await client.query(
        'SELECT * FROM contacts ORDER BY display_name ASC'
      );

      return res.status(200).json({
        success: true,
        contacts: result.rows.map(formatDatabaseContact)
      });
    }

    if (req.method === 'POST' || req.method === 'PUT') {
      const contact = req.body?.contact;
      const validationError = validateContact(
        contact,
        req.method === 'PUT'
      );

      if (validationError) {
        return res.status(400).json({
          success: false,
          error: validationError
        });
      }

      const now = new Date().toISOString();

      const normalized = {
        ...contact,
        id: contact.id || makeContactId(),
        createdAt: contact.createdAt || now,
        updatedAt: now
      };

      const assignedId = String(normalized.rems?.pfreAssignedTeamMemberId || '').trim();
      if (assignedId) {
        if (!/^\d+$/.test(assignedId)) {
          return res.status(400).json({ success: false, error: 'Choose an employee from the central team directory.' });
        }
        if (!client) {
          return res.status(503).json({ success: false, error: 'PostgreSQL is required to save a central team assignment. Contact was not saved.' });
        }
        const assignedMember = await client.query(
          "SELECT id FROM public.pfre_team_members WHERE id = $1 AND status = 'active'",
          [assignedId]
        );
        if (!assignedMember.rowCount) {
          return res.status(400).json({ success: false, error: 'The selected team member does not exist or is inactive. Contact was not saved.' });
        }
      }

      await saveDatabaseContact(client, contact, normalized);

      return res.status(req.method === 'POST' ? 201 : 200).json({
        success: true,
        contact: normalized
      });
    }

    if (req.method === 'DELETE') {
      const id = req.body?.id;

      if (
        typeof id !== 'string' ||
        !id.trim() ||
        id.length > 64
      ) {
        return res.status(400).json({
          success: false,
          error: 'A valid contact ID is required.'
        });
      }

      await client.query(
        'DELETE FROM contacts WHERE id = $1',
        [id]
      );

      return res.status(200).json({
        success: true,
        message: 'Contact deleted successfully.'
      });
    }
  } catch (error) {
    return publicError(res, error);
  } finally {
    if (client) client.release();
  }
}
 + (index + 1)).join(',');
        const inserted = await client.query('INSERT INTO public.address_records (' + columns.join(',') + ') VALUES (' + slots + ') RETURNING id', params);
        const addressId = inserted.rows[0].id;
        await client.query('INSERT INTO public.contact_address_links (contact_id,address_record_id,address_role) VALUES ($1,$2,$3)', [contactId,addressId,role]);

        for (const parcel of parcels) {
          const areaValue = parcel.areaValue == null || parcel.areaValue === '' ? null : Number(parcel.areaValue);
          if (areaValue !== null && (!Number.isFinite(areaValue) || areaValue < 0)) throw new Error('Land parcel area must be a non-negative number.');
          await client.query(
            'INSERT INTO public.address_land_parcels (address_record_id,village_name,survey_gat_group_number,hissa_subdivision_number,cts_city_survey_number,plot_number,area_value,area_unit,record_reference,verification_status,source_document_ref,notes) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)',
            [addressId,...['villageName','surveyGatGroupNumber','hissaSubdivisionNumber','ctsCitySurveyNumber','plotNumber'].map(key => String(parcel[key] || '').slice(0,160) || null),areaValue,String(parcel.areaUnit || '').slice(0,40) || null,String(parcel.recordReference || '').slice(0,4000) || null,String(parcel.verificationStatus || 'unverified'),String(parcel.sourceDocumentRef || '').slice(0,4000) || null,String(parcel.notes || '').slice(0,4000) || null]
          );
        }
        for (const place of nearbyPlaces) {
          const type = await client.query('SELECT id FROM public.nearby_place_types WHERE code=$1 AND is_active=TRUE', [String(place.placeType || '')]);
          if (!type.rowCount) throw new Error('A selected nearby-place category is not available.');
          const distance = place.distanceValue == null || place.distanceValue === '' ? null : Number(place.distanceValue);
          const minutes = place.travelTimeMinutes == null || place.travelTimeMinutes === '' ? null : Number(place.travelTimeMinutes);
          const lat = parseCoordinate(place.latitude);
          const lng = parseCoordinate(place.longitude);
          if ((distance !== null && (!Number.isFinite(distance) || distance < 0)) || (minutes !== null && (!Number.isInteger(minutes) || minutes < 0)) ||
              Number.isNaN(lat) || (lat !== null && (lat < -90 || lat > 90)) || Number.isNaN(lng) || (lng !== null && (lng < -180 || lng > 180))) {
            throw new Error('Nearby-place distance, travel time or coordinates are invalid.');
          }
          await client.query(
            'INSERT INTO public.address_nearby_places (address_record_id,place_type_id,place_name,location_description,distance_value,distance_unit,travel_mode,travel_time_minutes,latitude,longitude,source_type,verification_status,notes) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)',
            [addressId,type.rows[0].id,String(place.placeName).trim(),String(place.locationDescription || '').slice(0,1000) || null,distance,place.distanceUnit || null,place.travelMode || null,minutes,lat,lng,place.sourceType || 'manual',place.verificationStatus || 'unverified',String(place.notes || '').slice(0,2000) || null]
          );
        }
        await client.query('COMMIT');
        return res.status(201).json({ success: true, addressId, message: 'Address, land parcels and nearby places saved.' });
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      }
    }

    if (req.method === 'POST' && req.query?.identity === '1') {
      const contactId = String(req.body?.contactId || '').trim();
      const action = String(req.body?.action || '');
      if (!contactId || contactId.length > 64) return res.status(400).json({ success: false, error: 'A valid contact ID is required.' });
      const exists = await client.query('SELECT id FROM public.contacts WHERE id=$1', [contactId]);
      if (!exists.rowCount) return res.status(404).json({ success: false, error: 'Contact not found.' });
      const body = req.body || {};

      if (action === 'add_identity_document') {
        const documentTypeCode = String(body.documentTypeCode || '').trim().toUpperCase();
        const nameAsPrinted = String(body.nameAsPrinted || '').trim();
        const documentNumber = String(body.documentNumber || '').replace(/\\s+/g, '').trim();
        if (!documentTypeCode || !nameAsPrinted || !documentNumber || nameAsPrinted.length > 255 || documentNumber.length > 100) return res.status(400).json({ success: false, error: 'Document type, name as printed and document number are required.' });
        const typeResult = await client.query('SELECT id, is_sensitive FROM public.identity_document_types WHERE code=$1 AND active=TRUE', [documentTypeCode]);
        if (!typeResult.rowCount) return res.status(400).json({ success: false, error: 'Select a valid active identity document type.' });
        let encrypted;
        try { encrypted = encryptIdentityNumber(documentNumber); }
        catch (error) {
          if (error.message === 'IDENTITY_ENCRYPTION_NOT_CONFIGURED' || error.message === 'IDENTITY_ENCRYPTION_KEY_INVALID') return res.status(503).json({ success: false, error: 'Secure identity storage is not configured. No document number was saved.' });
          throw error;
        }
        const masked = documentNumber.length <= 4 ? '••••' : '••••••••' + documentNumber.slice(-4);
        await client.query('INSERT INTO public.contact_identity_documents (contact_id,document_type_id,name_as_printed,encrypted_document_number,masked_number,issuing_authority,issuing_country_code,issue_date,expiry_date,status,verification_notes) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,\'unverified\',$10)', [contactId,typeResult.rows[0].id,nameAsPrinted,encrypted,masked,String(body.issuingAuthority || '').slice(0,255) || null,String(body.issuingCountryCode || '').slice(0,2).toUpperCase() || null,body.issueDate || null,body.expiryDate || null,String(body.verificationNotes || '').slice(0,1000) || null]);
        return res.status(201).json({ success: true, message: 'Identity document saved encrypted and marked unverified.' });
      }

      if (action === 'update_family_record') {
        const table = String(body.recordTable || '');
        const recordId = Number(body.recordId);
        const allowed = {
          contact_relationships: {
            fields: ['relationship_type','relationship_detail','valid_from','valid_to','is_verified','notes'],
            scope: '(person_contact_id=$2 OR related_contact_id=$2)',
            enums: { relationship_type: ['father','mother','son','daughter','brother','sister','spouse','adoptive_parent','adopted_child','adoptive_father','adoptive_mother','adopted_son','adopted_daughter','step_parent','step_child','guardian','grandfather','grandmother','other'] },
            dates: ['valid_from','valid_to'], booleans: ['is_verified'],
            lengths: { relationship_detail: 255, notes: 2000 }
          },
          contact_marriages: {
            fields: ['marriage_date','marriage_place','end_date','end_reason','status','supporting_document_ref','notes'],
            scope: '(person_contact_id=$2 OR spouse_contact_id=$2)',
            enums: { end_reason: ['divorce','annulment','death','other'], status: ['unverified','reported','document_verified','disputed'] },
            dates: ['marriage_date','end_date'],
            lengths: { marriage_place: 255, supporting_document_ref: 255, notes: 2000 }
          },
          contact_adoptions: {
            fields: ['adoption_type','legal_status','adoption_date','order_date','order_reference','issuing_authority','notes'],
            scope: '(child_contact_id=$2 OR adoptive_parent_contact_id=$2)',
            enums: { adoption_type: ['full','step_parent','relative','foster_to_adopt','other'], legal_status: ['reported','proposed','pending','legally_completed','disputed','not_applicable'] },
            dates: ['adoption_date','order_date'],
            lengths: { order_reference: 255, issuing_authority: 255, notes: 2000 }
          }
        };
        const config = allowed[table];
        if (!config || !Number.isSafeInteger(recordId) || recordId < 1) return res.status(400).json({ success: false, error: 'Invalid family record.' });
        const updates = body.updates && typeof body.updates === 'object' && !Array.isArray(body.updates) ? body.updates : {};
        const fields = Object.keys(updates);
        if (!fields.length || fields.some(key => !config.fields.includes(key))) return res.status(400).json({ success: false, error: 'No valid editable fields were supplied.' });
        for (const key of fields) {
          const value = updates[key];
          if (config.enums && config.enums[key] && value !== null && value !== '' && !config.enums[key].includes(value)) return res.status(400).json({ success: false, error: 'Invalid value for ' + key.replace(/_/g, ' ') + '.' });
          if (config.dates && config.dates.includes(key) && value !== null && value !== '') {
            if (typeof value !== 'string' || !/^\\d{4}-\\d{2}-\\d{2}$/.test(value) || !Number.isFinite(Date.parse(value + 'T00:00:00Z')) || new Date(value + 'T00:00:00Z').toISOString().slice(0,10) !== value) return res.status(400).json({ success: false, error: 'Enter valid dates in YYYY-MM-DD format.' });
          }
          if (config.booleans && config.booleans.includes(key) && typeof value !== 'boolean') return res.status(400).json({ success: false, error: 'Verification must be true or false.' });
          if (config.lengths && config.lengths[key] && value !== null && value !== '' && (typeof value !== 'string' || value.length > config.lengths[key])) return res.status(400).json({ success: false, error: key.replace(/_/g, ' ') + ' is too long.' });
        }
        const current = await client.query('SELECT * FROM public.' + table + ' WHERE id=$1 AND ' + config.scope, [recordId, contactId]);
        if (!current.rowCount) return res.status(404).json({ success: false, error: 'Family record not found for this contact.' });
        const before = current.rows[0];
        const values = fields.map(key => updates[key] === '' ? null : updates[key]);
        const setSql = fields.map((key,index) => key + '=$' + (index + 3)).join(', ');
        const after = await client.query('UPDATE public.' + table + ' SET ' + setSql + ' WHERE id=$1 AND ' + config.scope + ' RETURNING *', [recordId, contactId, ...values]);
        const changedFields = {};
        fields.forEach(key => {
          if (String(before[key] == null ? '' : before[key]) !== String(after.rows[0][key] == null ? '' : after.rows[0][key])) changedFields[key] = { before: before[key], after: after.rows[0][key] };
        });
        if (Object.keys(changedFields).length) {
          await client.query('INSERT INTO public.contact_family_audit_log (contact_id,record_table,record_id,action,changed_fields) VALUES ($1,$2,$3,$4,$5::jsonb)', [contactId, table, recordId, 'update', JSON.stringify(changedFields)]);
        }
        return res.status(200).json({ success: true, message: 'Family record updated and audited.' });
      }

      if (action === 'add_name') {
        const fullName = String(body.fullName || '').trim();
        const allowed = ['birth','preferred','maiden','married','former','alias','legal'];
        if (!fullName || fullName.length > 255 || !allowed.includes(body.nameType)) return res.status(400).json({ success: false, error: 'Enter a name and choose a valid name type.' });
        if (body.isCurrent === true) await client.query('UPDATE public.contact_names SET is_current=FALSE, valid_to=COALESCE(valid_to, CURRENT_DATE) WHERE contact_id=$1 AND is_current=TRUE', [contactId]);
        await client.query('INSERT INTO public.contact_names (contact_id,name_type,full_name,valid_from,valid_to,is_current,reason,notes) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)', [contactId,body.nameType,fullName,body.validFrom || null,body.validTo || null,body.isCurrent === true,String(body.reason || '').slice(0,500) || null,String(body.notes || '').slice(0,2000) || null]);
        return res.status(201).json({ success: true, message: 'Name history saved.' });
      }

      if (action === 'add_relationship') {
        const relatedId = String(body.relatedContactId || '').trim();
        const allowed = ['father','mother','son','daughter','brother','sister','spouse','adoptive_parent','adopted_child','adoptive_father','adoptive_mother','adopted_son','adopted_daughter','step_parent','step_child','guardian','grandfather','grandmother','other'];
        if (!relatedId || relatedId === contactId || !allowed.includes(body.relationshipType)) return res.status(400).json({ success: false, error: 'Choose another contact and a valid relationship type.' });
        const relatedExists = await client.query('SELECT id FROM public.contacts WHERE id=$1', [relatedId]);
        if (!relatedExists.rowCount) return res.status(400).json({ success: false, error: 'The selected related contact was not found.' });
        const duplicateRelationship = await client.query(`SELECT id FROM public.contact_relationships WHERE person_contact_id=$1 AND related_contact_id=$2 AND relationship_type=$3 AND valid_from IS NOT DISTINCT FROM $4::date AND valid_to IS NOT DISTINCT FROM $5::date LIMIT 1`, [contactId,relatedId,body.relationshipType,body.validFrom || null,body.validTo || null]);
        if (duplicateRelationship.rowCount) return res.status(409).json({ success: false, error: 'This exact family relationship already exists. Open the existing record instead of adding it again.' });
        await client.query('INSERT INTO public.contact_relationships (person_contact_id,related_contact_id,relationship_type,relationship_detail,valid_from,valid_to,is_verified,notes) VALUES ($1,$2,$3,$4,$5,$6,FALSE,$7)', [contactId,relatedId,body.relationshipType,String(body.relationshipDetail || '').slice(0,255) || null,body.validFrom || null,body.validTo || null,String(body.notes || '').slice(0,2000) || null]);
        return res.status(201).json({ success: true, message: 'Family relationship saved as not verified.' });
      }

      if (action === 'add_marriage') {
        const spouseId = String(body.spouseContactId || '').trim();
        const statuses = ['unverified','reported','document_verified','disputed'];
        const endReasons = ['divorce','annulment','death','other'];
        if (!spouseId || spouseId === contactId || !statuses.includes(body.status || 'unverified') || (body.endReason && !endReasons.includes(body.endReason))) return res.status(400).json({ success: false, error: 'Choose another contact and valid marriage record details.' });
        const spouseExists = await client.query('SELECT id FROM public.contacts WHERE id=$1', [spouseId]);
        if (!spouseExists.rowCount) return res.status(400).json({ success: false, error: 'The selected spouse contact was not found.' });
        const duplicateMarriage = await client.query(`SELECT id FROM public.contact_marriages WHERE ((person_contact_id=$1 AND spouse_contact_id=$2) OR (person_contact_id=$2 AND spouse_contact_id=$1)) AND marriage_date IS NOT DISTINCT FROM $3::date LIMIT 1`, [contactId,spouseId,body.marriageDate || null]);
        if (duplicateMarriage.rowCount) return res.status(409).json({ success: false, error: 'A marriage record for these two contacts and this date already exists. Review the existing history instead of duplicating it.' });
        await client.query('INSERT INTO public.contact_marriages (person_contact_id,spouse_contact_id,marriage_date,marriage_place,end_date,end_reason,status,supporting_document_ref,notes) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)', [contactId,spouseId,body.marriageDate || null,String(body.marriagePlace || '').slice(0,255) || null,body.endDate || null,body.endReason || null,body.status || 'unverified',String(body.supportingDocumentRef || '').slice(0,255) || null,String(body.notes || '').slice(0,2000) || null]);
        return res.status(201).json({ success: true, message: 'Marriage history saved with the selected verification status.' });
      }

      if (action === 'add_adoption') {
        const childId = String(body.childContactId || '').trim();
        const parentId = String(body.adoptiveParentContactId || '').trim();
        const types = ['full','step_parent','relative','foster_to_adopt','other'];
        const statuses = ['reported','proposed','pending','legally_completed','disputed','not_applicable'];
        if (!childId || !parentId || childId === parentId || ![childId,parentId].includes(contactId) || !types.includes(body.adoptionType) || !statuses.includes(body.legalStatus)) return res.status(400).json({ success: false, error: 'Select the child and adoptive parent, and provide valid adoption details.' });
        const people = await client.query('SELECT id FROM public.contacts WHERE id = ANY($1::varchar[])', [[childId,parentId]]);
        if (people.rowCount !== 2) return res.status(400).json({ success: false, error: 'Both selected contacts must exist.' });
        const duplicateAdoption = await client.query(`SELECT id FROM public.contact_adoptions WHERE child_contact_id=$1 AND adoptive_parent_contact_id=$2 AND adoption_type=$3 AND adoption_date IS NOT DISTINCT FROM $4::date LIMIT 1`, [childId,parentId,body.adoptionType,body.adoptionDate || null]);
        if (duplicateAdoption.rowCount) return res.status(409).json({ success: false, error: 'This adoption link and date already exist. Review the existing record instead of duplicating it.' });
        await client.query('INSERT INTO public.contact_adoptions (child_contact_id,adoptive_parent_contact_id,adoption_type,legal_status,adoption_date,order_date,order_reference,issuing_authority,notes) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)', [childId,parentId,body.adoptionType,body.legalStatus,body.adoptionDate || null,body.orderDate || null,String(body.orderReference || '').slice(0,255) || null,String(body.issuingAuthority || '').slice(0,255) || null,String(body.notes || '').slice(0,2000) || null]);
        return res.status(201).json({ success: true, message: 'Adoption record saved. Legal status is recorded exactly as selected.' });
      }

      return res.status(400).json({ success: false, error: 'Unknown identity profile action.' });
    }

    if (req.method === 'GET' && req.query?.identity === '1') {
      const contactId = String(req.query?.contactId || '').trim();
      if (!contactId || contactId.length > 64) {
        return res.status(400).json({ success: false, error: 'A valid contact ID is required.' });
      }
      const exists = await client.query('SELECT id FROM public.contacts WHERE id = $1', [contactId]);
      if (!exists.rowCount) return res.status(404).json({ success: false, error: 'Contact not found.' });
      const [names, documents, relationships, marriages, adoptions, phones, emails, familyTree] = await Promise.all([
        client.query('SELECT id, name_type, full_name, valid_from, valid_to, is_current, reason, notes FROM public.contact_names WHERE contact_id=$1 ORDER BY is_current DESC, valid_from DESC NULLS LAST, id', [contactId]),
        client.query(`SELECT d.id, t.code AS document_type, t.label AS document_label, d.name_as_printed, d.masked_number, d.issuing_authority, d.issuing_country_code, d.issue_date, d.expiry_date, d.status, d.verification_notes FROM public.contact_identity_documents d JOIN public.identity_document_types t ON t.id=d.document_type_id WHERE d.contact_id=$1 ORDER BY d.id`, [contactId]),
        client.query(`SELECT r.id, r.relationship_type, r.relationship_detail, r.valid_from, r.valid_to, r.is_verified, r.notes, c.id AS related_contact_id, c.display_name AS related_contact_name FROM public.contact_relationships r JOIN public.contacts c ON c.id=CASE WHEN r.person_contact_id=$1 THEN r.related_contact_id ELSE r.person_contact_id END WHERE r.person_contact_id=$1 OR r.related_contact_id=$1 ORDER BY r.id`, [contactId]),
        client.query(`SELECT m.id, m.marriage_date, m.marriage_place, m.end_date, m.end_reason, m.status, c.id AS spouse_contact_id, c.display_name AS spouse_name FROM public.contact_marriages m JOIN public.contacts c ON c.id=CASE WHEN m.person_contact_id=$1 THEN m.spouse_contact_id ELSE m.person_contact_id END WHERE m.person_contact_id=$1 OR m.spouse_contact_id=$1 ORDER BY m.marriage_date DESC NULLS LAST, m.id`, [contactId]),
        client.query(`SELECT a.id, a.adoption_type, a.legal_status, a.adoption_date, a.order_date, a.order_reference, a.issuing_authority, a.notes, a.child_contact_id, child.display_name AS child_name, a.adoptive_parent_contact_id, parent.display_name AS adoptive_parent_name FROM public.contact_adoptions a JOIN public.contacts child ON child.id=a.child_contact_id JOIN public.contacts parent ON parent.id=a.adoptive_parent_contact_id WHERE a.child_contact_id=$1 OR a.adoptive_parent_contact_id=$1 ORDER BY a.adoption_date DESC NULLS LAST, a.id`, [contactId]),
        client.query('SELECT id, phone_number, phone_type, is_primary, is_whatsapp, verified_at FROM public.contact_phone_numbers WHERE contact_id=$1 ORDER BY is_primary DESC, id', [contactId]),
        client.query('SELECT id, email_address, email_type, is_primary, verified_at FROM public.contact_email_addresses WHERE contact_id=$1 ORDER BY is_primary DESC, id', [contactId]),
        client.query(`WITH RECURSIVE edges AS (
          SELECT person_contact_id::text AS from_id, related_contact_id::text AS to_id, relationship_type::text AS link_type, is_verified AS verified, relationship_detail AS detail FROM public.contact_relationships
          UNION ALL
          SELECT related_contact_id::text, person_contact_id::text,
            CASE relationship_type
              WHEN 'father' THEN 'child'
              WHEN 'mother' THEN 'child'
              WHEN 'son' THEN 'parent'
              WHEN 'daughter' THEN 'parent'
              WHEN 'brother' THEN 'sibling'
              WHEN 'sister' THEN 'sibling'
              WHEN 'adoptive_parent' THEN 'adopted_child'
              WHEN 'adoptive_father' THEN 'adopted_child'
              WHEN 'adoptive_mother' THEN 'adopted_child'
              WHEN 'adopted_child' THEN 'adoptive_parent'
              WHEN 'adopted_son' THEN 'adoptive_parent'
              WHEN 'adopted_daughter' THEN 'adoptive_parent'
              WHEN 'step_parent' THEN 'step_child'
              WHEN 'step_child' THEN 'step_parent'
              WHEN 'grandfather' THEN 'grandchild'
              WHEN 'grandmother' THEN 'grandchild'
              WHEN 'guardian' THEN 'ward'
              ELSE relationship_type::text
            END AS link_type,
            is_verified, relationship_detail FROM public.contact_relationships
          UNION ALL
          SELECT person_contact_id::text, spouse_contact_id::text, 'spouse'::text, (status='document_verified'), status::text FROM public.contact_marriages
          UNION ALL
          SELECT spouse_contact_id::text, person_contact_id::text, 'spouse'::text, (status='document_verified'), status::text FROM public.contact_marriages
          UNION ALL
          SELECT child_contact_id::text, adoptive_parent_contact_id::text, 'adoptive_parent'::text, (legal_status='legally_completed'), legal_status::text FROM public.contact_adoptions
          UNION ALL
          SELECT adoptive_parent_contact_id::text, child_contact_id::text, 'adopted_child'::text, (legal_status='legally_completed'), legal_status::text FROM public.contact_adoptions
        ), walk AS (
          SELECT $1::text AS node_id, NULL::text AS parent_id, 'self'::text AS link_type, TRUE AS verified, 'Current contact'::text AS detail, 0 AS depth, ARRAY[$1::text] AS path
          UNION ALL
          SELECT e.to_id, w.node_id, e.link_type, e.verified, e.detail, w.depth+1, w.path || e.to_id
          FROM walk w JOIN edges e ON e.from_id=w.node_id
          WHERE w.depth < 3 AND NOT e.to_id = ANY(w.path)
        )
        SELECT w.node_id AS contact_id, c.display_name AS contact_name, w.parent_id, p.display_name AS connected_through, w.link_type, w.verified, w.detail, w.depth
        FROM walk w JOIN public.contacts c ON c.id::text=w.node_id
        LEFT JOIN public.contacts p ON p.id::text=w.parent_id
        ORDER BY w.depth, c.display_name`, [contactId])
      ]);
      return res.status(200).json({ success: true, identity: { names: names.rows, documents: documents.rows, relationships: relationships.rows, marriages: marriages.rows, adoptions: adoptions.rows, phones: phones.rows, emails: emails.rows, familyTree: familyTree.rows } });
    }

    if (req.method === 'GET') {
      const result = await client.query(
        'SELECT * FROM contacts ORDER BY display_name ASC'
      );

      return res.status(200).json({
        success: true,
        contacts: result.rows.map(formatDatabaseContact)
      });
    }

    if (req.method === 'POST' || req.method === 'PUT') {
      const contact = req.body?.contact;
      const validationError = validateContact(
        contact,
        req.method === 'PUT'
      );

      if (validationError) {
        return res.status(400).json({
          success: false,
          error: validationError
        });
      }

      const now = new Date().toISOString();

      const normalized = {
        ...contact,
        id: contact.id || makeContactId(),
        createdAt: contact.createdAt || now,
        updatedAt: now
      };

      const assignedId = String(normalized.rems?.pfreAssignedTeamMemberId || '').trim();
      if (assignedId) {
        if (!/^\d+$/.test(assignedId)) {
          return res.status(400).json({ success: false, error: 'Choose an employee from the central team directory.' });
        }
        if (!client) {
          return res.status(503).json({ success: false, error: 'PostgreSQL is required to save a central team assignment. Contact was not saved.' });
        }
        const assignedMember = await client.query(
          "SELECT id FROM public.pfre_team_members WHERE id = $1 AND status = 'active'",
          [assignedId]
        );
        if (!assignedMember.rowCount) {
          return res.status(400).json({ success: false, error: 'The selected team member does not exist or is inactive. Contact was not saved.' });
        }
      }

      await saveDatabaseContact(client, contact, normalized);

      return res.status(req.method === 'POST' ? 201 : 200).json({
        success: true,
        contact: normalized
      });
    }

    if (req.method === 'DELETE') {
      const id = req.body?.id;

      if (
        typeof id !== 'string' ||
        !id.trim() ||
        id.length > 64
      ) {
        return res.status(400).json({
          success: false,
          error: 'A valid contact ID is required.'
        });
      }

      await client.query(
        'DELETE FROM contacts WHERE id = $1',
        [id]
      );

      return res.status(200).json({
        success: true,
        message: 'Contact deleted successfully.'
      });
    }
  } catch (error) {
    return publicError(res, error);
  } finally {
    if (client) client.release();
  }
}
