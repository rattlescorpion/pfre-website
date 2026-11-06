import { createHmac, timingSafeEqual, randomUUID } from 'node:crypto';
import { Pool } from 'pg';

const COOKIE_NAME = '__Host-pfre_session';
const MAX_BODY_BYTES = 100_000;
const ALLOWED_ROLES = new Set(['super_admin', 'admin', 'owner']);

let pool;

if (process.env.POSTGRES_URL || process.env.DATABASE_URL) {
  pool = new Pool({
    connectionString:
      process.env.POSTGRES_URL || process.env.DATABASE_URL,
    ssl:
      process.env.PGSSLMODE === 'disable'
        ? false
        : { rejectUnauthorized: true },
    max: 3,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 5_000
  });
}

function respond(res, status, data) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return res.status(status).json(data);
}

function getCookie(req, name) {
  const header = req.headers.cookie || '';

  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index < 1) continue;

    if (part.slice(0, index).trim() === name) {
      return part.slice(index + 1).trim();
    }
  }

  return '';
}

function verifySession(req) {
  const secret = process.env.SESSION_SECRET;

  if (!secret || secret.length < 32) {
    return {
      ok: false,
      status: 503,
      message: 'Server authentication is not configured.'
    };
  }

  const token = getCookie(req, COOKIE_NAME);

  if (!token || token.length > 4096) {
    return {
      ok: false,
      status: 401,
      message: 'Please sign in before publishing a property.'
    };
  }

  const separator = token.lastIndexOf('.');

  if (separator < 1 || separator === token.length - 1) {
    return {
      ok: false,
      status: 401,
      message: 'Invalid session. Please sign in again.'
    };
  }

  const encodedPayload = token.slice(0, separator);
  const suppliedSignature = Buffer.from(token.slice(separator + 1));
  const expectedSignature = Buffer.from(
    createHmac('sha256', secret)
      .update(encodedPayload)
      .digest('base64url')
  );

  if (
    suppliedSignature.length !== expectedSignature.length ||
    !timingSafeEqual(suppliedSignature, expectedSignature)
  ) {
    return {
      ok: false,
      status: 401,
      message: 'Invalid session. Please sign in again.'
    };
  }

  let payload;

  try {
    payload = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8')
    );
  } catch {
    return {
      ok: false,
      status: 401,
      message: 'Invalid session. Please sign in again.'
    };
  }

  if (
    !payload ||
    typeof payload.email !== 'string' ||
    !ALLOWED_ROLES.has(payload.role) ||
    !Number.isInteger(payload.exp) ||
    payload.exp <= Math.floor(Date.now() / 1000)
  ) {
    return {
      ok: false,
      status: 401,
      message: 'Session expired. Please sign in again.'
    };
  }

  return {
    ok: true,
    user: {
      email: payload.email,
      role: payload.role
    }
  };
}

function checkSameOrigin(req) {
  const origin = req.headers.origin;

  if (!origin) return true;

  try {
    const originUrl = new URL(origin);
    const requestHost = String(
      req.headers['x-forwarded-host'] || req.headers.host || ''
    )
      .split(',')[0]
      .trim()
      .toLowerCase();

    return (
      originUrl.protocol === 'https:' &&
      Boolean(requestHost) &&
      originUrl.host.toLowerCase() === requestHost
    );
  } catch {
    return false;
  }
}

function textField(value, name, maxLength, required = false) {
  if (value === undefined || value === null) {
    if (required) throw new Error(`${name} is required.`);
    return '';
  }

  if (typeof value !== 'string') {
    throw new Error(`${name} must be text.`);
  }

  const result = value.trim();

  if (required && !result) {
    throw new Error(`${name} is required.`);
  }

  if (result.length > maxLength) {
    throw new Error(`${name} exceeds the allowed length.`);
  }

  return result;
}

function decimalField(value, name, min, max, fallback = 0) {
  if (value === undefined || value === null || value === '') return fallback;
  const number = Number(value);
  if (!Number.isFinite(number) || number < min || number > max) throw new Error(name + ' is outside the allowed range.');
  return Math.round(number * 100) / 100;
}

function integerField(value, name, min, max, fallback = 0) {
  if (value === undefined || value === null || value === '') {
    return fallback;
  }

  const number = Number(value);

  if (
    !Number.isSafeInteger(number) ||
    number < min ||
    number > max
  ) {
    throw new Error(`${name} must be a valid whole number.`);
  }

  return number;
}

function imageField(value) {
  if (value === undefined || value === null) {
    return ['/images/og-banner.jpg'];
  }

  if (!Array.isArray(value) || value.length > 10) {
    throw new Error('Provide no more than 10 images.');
  }

  const images = value.map((item) => {
    if (typeof item !== 'string' || item.length > 2048) {
      throw new Error('An image path is invalid.');
    }

    const image = item.trim();

    if (
      image.startsWith('/') &&
      !image.startsWith('//') &&
      !image.split('/').includes('..')
    ) {
      return image;
    }

    let parsed;

    try {
      parsed = new URL(image);
    } catch {
      throw new Error('Images must be local paths or HTTPS URLs.');
    }

    if (parsed.protocol !== 'https:') {
      throw new Error('External image URLs must use HTTPS.');
    }

    return parsed.toString();
  });

  return images.length ? images : ['/images/og-banner.jpg'];
}

function stringArray(value, name, maxItems = 30) {
  if (value === undefined || value === null) return [];

  if (!Array.isArray(value) || value.length > maxItems) {
    throw new Error(`${name} contains too many items.`);
  }

  return value.map((item) => {
    if (typeof item !== 'string' || item.length > 100) {
      throw new Error(`${name} contains an invalid item.`);
    }

    return item.trim();
  }).filter(Boolean);
}

function enumField(value, label, allowed) {
  if (value === undefined || value === null || value === '') return 'Not specified';
  if (!allowed.includes(value)) throw new Error(`${label} has an invalid value.`);
  return value;
}

function normalizeProperty(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new Error('A property object is required.');
  }

  const locality = textField(input.locality, 'Locality', 128, true);
  const id = input.id === undefined
    ? `pfre-${Date.now().toString(36)}`
    : textField(input.id, 'ID', 64, true);

  if (!/^[A-Za-z0-9_-]+$/.test(id)) {
    throw new Error('Property ID contains invalid characters.');
  }

  const intent = ['buy', 'rent', 'commercial'].includes(input.intent)
    ? input.intent
    : 'buy';

  const createdAt = input.createdAt
    ? new Date(input.createdAt)
    : new Date();

  if (Number.isNaN(createdAt.getTime())) {
    throw new Error('The property date is invalid.');
  }

  return {
    id,
    title: textField(input.title, 'Title', 255, true),
    intent,
    bhk: integerField(input.bhk, 'BHK', 0, 1000, 2),
    locality,
    propertyType: textField(input.propertyType, 'Property type', 150),
    propertyCategory: textField(input.propertyCategory, 'Property category', 150),
    authorityName: textField(input.authorityName, 'Authority name', 150),
    authorityDetails: textField(input.authorityDetails, 'Authority details', 2000),
    furnishing: textField(input.furnishing, 'Furnishing', 150),
    address: textField(
      input.address || `${locality}, Mumbai`,
      'Address',
      500
    ),
    priceDisplay: textField(
      input.priceDisplay,
      'Display price',
      64,
      true
    ),
    priceNumeric: integerField(
      input.priceNumeric,
      'Numeric price',
      0,
      9_000_000_000_000
    ),
    carpetArea: decimalField(input.carpetArea, 'RERA carpet area', 0, 1_000_000),
    usableArea: decimalField(input.usableArea, 'Usable area', 0, 1_000_000),
    mofaArea: decimalField(input.mofaArea, 'MOFA area', 0, 1_000_000),
    builderArea: decimalField(input.builderArea, 'Builder area', 0, 1_000_000),
    builtUpArea: decimalField(input.builtUpArea, 'Built-up area', 0, 1_000_000),
    superBuiltUpArea: decimalField(input.superBuiltUpArea, 'Super built-up area', 0, 1_000_000),
    waterAvailability: enumField(input.waterAvailability, 'Water availability', ['Not specified', 'Available', 'Unavailable']),
    waterFrequency: input.waterAvailability === 'Available' ? enumField(input.waterFrequency, 'Water frequency', ['Not specified', '24 Hours', 'Once a Day', 'Twice a Day', 'Alternate Days', 'Once in Two Days', 'Other']) : '',
    waterTiming: input.waterAvailability === 'Available' && input.waterFrequency !== '24 Hours' ? textField(input.waterTiming || '', 'Water timing', 500) : '',
    plotArea: decimalField(input.plotArea, 'Plot area', 0, 100_000_000),
    areaType: input.areaType === 'built-up' ? 'built-up' : 'carpet',
    securityDepositDisplay: textField(input.securityDepositDisplay, 'Security deposit', 100),
    brokerageDisplay: textField(input.brokerageDisplay, 'Brokerage', 100),
    bathrooms: integerField(input.bathrooms, 'Bathrooms', 0, 30, 2),
    floor: textField(input.floor || 'Not specified', 'Floor', 64),
    lift: enumField(input.lift, 'Lift', ['Yes', 'No', 'Not specified']),
    petsAllowed: enumField(input.petsAllowed, 'Pets allowed', ['Yes', 'No', 'Not specified']),
    tenantPreference: enumField(input.tenantPreference, 'Occupancy preference', ['Not specified', 'Any', 'Family', 'Bachelors', 'Bachelorettes', 'Working professionals']),
    toiletType: enumField(input.toiletType, 'Toilet type', ['Not specified', 'Western', 'Indian', 'Both']),
    facing: enumField(input.facing, 'Facing', ['Not specified', 'North', 'South', 'East', 'West', 'North-East', 'North-West', 'South-East', 'South-West']),
    parking2W: enumField(input.parking2W, '2-wheeler parking', ['Yes', 'No', 'Not specified']),
    parking4W: enumField(input.parking4W, '4-wheeler parking', ['Yes', 'No', 'Not specified']),
    parkingType: enumField(input.parkingType, 'Parking type', ['Not specified', 'Open', 'Covered', 'Stack', 'Stilt', 'Podium', 'Basement', 'Mechanical']),
    gatedCommunity: enumField(input.gatedCommunity, 'Gated community', ['Yes', 'No', 'Not specified']),
    foodPreference: enumField(input.foodPreference, 'Food preference', ['Not specified', 'Vegetarian', 'Non-vegetarian allowed', 'Both']),
    rentalArrangement: enumField(input.rentalArrangement || 'standard_rent', 'Rental arrangement', ['standard_rent','heavy_deposit','co_living','paying_guest','serviced_apartment','short_term','other']),
    rentalPolicy: textField(input.rentalPolicy || '', 'Society / Owner Rental Policy', 1000),
    reraId: textField(input.reraId || '', 'RERA ID', 64),
    featured: input.featured === true,
    images: imageField(input.images),
    amenities: stringArray(input.amenities, 'Amenities'),
    createdAt: createdAt.toISOString()
  };
}

async function saveToDatabase(property) {
  if (!pool) {
    throw new Error('PostgreSQL is not configured.');
  }

  const client = await pool.connect();

  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS properties (
        id VARCHAR(64) PRIMARY KEY,
        title VARCHAR(255) NOT NULL,
        intent VARCHAR(32) NOT NULL,
        bhk INTEGER DEFAULT 2,
        locality VARCHAR(128) NOT NULL,
        property_type VARCHAR(150) NOT NULL DEFAULT '',
        property_category VARCHAR(150) NOT NULL DEFAULT '',
        authority_name VARCHAR(150) NOT NULL DEFAULT '',
        authority_details TEXT NOT NULL DEFAULT '',
        furnishing VARCHAR(150) NOT NULL DEFAULT '',
        address TEXT,
        price_display VARCHAR(64) NOT NULL,
        price_numeric BIGINT DEFAULT 0,
        carpet_area NUMERIC(12,2) DEFAULT 0,
        usable_area NUMERIC(12,2) DEFAULT 0,
        mofa_area NUMERIC(12,2) DEFAULT 0,
        builder_area NUMERIC(12,2) DEFAULT 0,
        built_up_area NUMERIC(12,2) DEFAULT 0,
        super_built_up_area NUMERIC(12,2) DEFAULT 0,
        water_availability VARCHAR(24) DEFAULT 'Not specified',
        water_frequency VARCHAR(32) DEFAULT '',
        water_timing VARCHAR(500) DEFAULT '',
        plot_area NUMERIC(12,2) DEFAULT 0,
        area_type VARCHAR(16) DEFAULT 'carpet',
        security_deposit_display VARCHAR(100) DEFAULT '',
        brokerage_display VARCHAR(100) DEFAULT '',
        bathrooms INTEGER DEFAULT 2,
        floor VARCHAR(64),
        rera_id VARCHAR(64),
        featured BOOLEAN DEFAULT FALSE,
        images JSONB DEFAULT '[]'::jsonb,
        amenities JSONB DEFAULT '[]'::jsonb,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      )
    `);

    await client.query(`
      ALTER TABLE properties ADD COLUMN IF NOT EXISTS property_type VARCHAR(150) NOT NULL DEFAULT '';
      ALTER TABLE properties ADD COLUMN IF NOT EXISTS property_category VARCHAR(150) NOT NULL DEFAULT '';
      ALTER TABLE properties ADD COLUMN IF NOT EXISTS authority_name VARCHAR(150) NOT NULL DEFAULT '';
      ALTER TABLE properties ADD COLUMN IF NOT EXISTS authority_details TEXT NOT NULL DEFAULT '';
      ALTER TABLE properties ADD COLUMN IF NOT EXISTS furnishing VARCHAR(150) NOT NULL DEFAULT '';
      ALTER TABLE properties ADD COLUMN IF NOT EXISTS usable_area NUMERIC(12,2) DEFAULT 0;
      ALTER TABLE properties ADD COLUMN IF NOT EXISTS mofa_area NUMERIC(12,2) DEFAULT 0;
      ALTER TABLE properties ADD COLUMN IF NOT EXISTS builder_area NUMERIC(12,2) DEFAULT 0;
      ALTER TABLE properties ADD COLUMN IF NOT EXISTS built_up_area NUMERIC(12,2) DEFAULT 0;
      ALTER TABLE properties ADD COLUMN IF NOT EXISTS plot_area NUMERIC(12,2) DEFAULT 0;
      ALTER TABLE properties ADD COLUMN IF NOT EXISTS super_built_up_area NUMERIC(12,2) DEFAULT 0;
      ALTER TABLE properties ADD COLUMN IF NOT EXISTS water_availability VARCHAR(24) DEFAULT 'Not specified';
      ALTER TABLE properties ADD COLUMN IF NOT EXISTS water_frequency VARCHAR(32) DEFAULT '';
      ALTER TABLE properties ADD COLUMN IF NOT EXISTS water_timing VARCHAR(500) DEFAULT '';
      ALTER TABLE properties ALTER COLUMN carpet_area TYPE NUMERIC(12,2) USING carpet_area::NUMERIC(12,2);
      ALTER TABLE properties ALTER COLUMN built_up_area TYPE NUMERIC(12,2) USING built_up_area::NUMERIC(12,2);
      ALTER TABLE properties ADD COLUMN IF NOT EXISTS area_type VARCHAR(16) DEFAULT 'carpet';
      ALTER TABLE properties ADD COLUMN IF NOT EXISTS security_deposit_display VARCHAR(100) DEFAULT '';
      ALTER TABLE properties ADD COLUMN IF NOT EXISTS brokerage_display VARCHAR(100) DEFAULT '';
      ALTER TABLE properties ADD COLUMN IF NOT EXISTS lift VARCHAR(24) DEFAULT 'Not specified';
      ALTER TABLE properties ADD COLUMN IF NOT EXISTS pets_allowed VARCHAR(24) DEFAULT 'Not specified';
      ALTER TABLE properties ADD COLUMN IF NOT EXISTS tenant_preference VARCHAR(64) DEFAULT 'Not specified';
      ALTER TABLE properties ADD COLUMN IF NOT EXISTS toilet_type VARCHAR(24) DEFAULT 'Not specified';
      ALTER TABLE properties ADD COLUMN IF NOT EXISTS facing VARCHAR(24) DEFAULT 'Not specified';
      ALTER TABLE properties ADD COLUMN IF NOT EXISTS parking_2w VARCHAR(24) DEFAULT 'Not specified';
      ALTER TABLE properties ADD COLUMN IF NOT EXISTS parking_4w VARCHAR(24) DEFAULT 'Not specified';
      ALTER TABLE properties ADD COLUMN IF NOT EXISTS parking_type VARCHAR(32) DEFAULT 'Not specified';
      ALTER TABLE properties ADD COLUMN IF NOT EXISTS gated_community VARCHAR(24) DEFAULT 'Not specified';
      ALTER TABLE properties ADD COLUMN IF NOT EXISTS food_preference VARCHAR(40) DEFAULT 'Not specified';
      ALTER TABLE properties ADD COLUMN IF NOT EXISTS rental_policy TEXT DEFAULT '';
      ALTER TABLE properties ADD COLUMN IF NOT EXISTS rental_arrangement VARCHAR(32) NOT NULL DEFAULT 'standard_rent';
    `);

    await client.query(`
      INSERT INTO properties (
        id, title, intent, bhk, locality, property_type, property_category,
        authority_name, authority_details, furnishing, address, price_display, price_numeric,
        carpet_area, usable_area, mofa_area, builder_area, built_up_area, super_built_up_area, plot_area, water_availability, water_frequency, water_timing, area_type, security_deposit_display,
        brokerage_display, bathrooms, floor, lift, pets_allowed, tenant_preference,
        toilet_type, facing, parking_2w, parking_4w, parking_type, gated_community,
        food_preference, rental_policy, rental_arrangement, rera_id, featured, images, amenities, created_at
      )
      VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8, $9, $10,
        $11, $12, $13, $14, $15, $16, $17, $18, $19, $20,
        $21, $22, $23, $24, $25, $26, $27, $28, $29, $30,
        $31, $32, $33, $34, $35, $36, $37, $38, $39, $40, $41,
        $42, $43, $44, $45
      )
      ON CONFLICT (id) DO UPDATE SET
        title = EXCLUDED.title, intent = EXCLUDED.intent, bhk = EXCLUDED.bhk,
        locality = EXCLUDED.locality, property_type = EXCLUDED.property_type,
        property_category = EXCLUDED.property_category, authority_name = EXCLUDED.authority_name,
        authority_details = EXCLUDED.authority_details, furnishing = EXCLUDED.furnishing,
        address = EXCLUDED.address,
        price_display = EXCLUDED.price_display, price_numeric = EXCLUDED.price_numeric,
        carpet_area = EXCLUDED.carpet_area, usable_area = EXCLUDED.usable_area,
        mofa_area = EXCLUDED.mofa_area, builder_area = EXCLUDED.builder_area,
        built_up_area = EXCLUDED.built_up_area,
        super_built_up_area = EXCLUDED.super_built_up_area,
        water_availability = EXCLUDED.water_availability,
        water_frequency = EXCLUDED.water_frequency,
        water_timing = EXCLUDED.water_timing,
        plot_area = EXCLUDED.plot_area, area_type = EXCLUDED.area_type, security_deposit_display = EXCLUDED.security_deposit_display,
        brokerage_display = EXCLUDED.brokerage_display, bathrooms = EXCLUDED.bathrooms,
        floor = EXCLUDED.floor, lift = EXCLUDED.lift, pets_allowed = EXCLUDED.pets_allowed,
        tenant_preference = EXCLUDED.tenant_preference, toilet_type = EXCLUDED.toilet_type,
        facing = EXCLUDED.facing, parking_2w = EXCLUDED.parking_2w,
        parking_4w = EXCLUDED.parking_4w, parking_type = EXCLUDED.parking_type,
        gated_community = EXCLUDED.gated_community, food_preference = EXCLUDED.food_preference,
        rental_policy = EXCLUDED.rental_policy, rental_arrangement = EXCLUDED.rental_arrangement,
        rera_id = EXCLUDED.rera_id, featured = EXCLUDED.featured,
        images = EXCLUDED.images, amenities = EXCLUDED.amenities
    `, [
      property.id, property.title, property.intent, property.bhk, property.locality,
      property.propertyType, property.propertyCategory, property.authorityName,
      property.authorityDetails, property.furnishing, property.address,
      property.priceDisplay, property.priceNumeric, property.carpetArea,
      property.usableArea, property.mofaArea, property.builderArea,
      property.builtUpArea, property.superBuiltUpArea, property.plotArea,
      property.waterAvailability, property.waterFrequency, property.waterTiming,
      property.areaType, property.securityDepositDisplay,
      property.brokerageDisplay, property.bathrooms, property.floor, property.lift,
      property.petsAllowed, property.tenantPreference, property.toiletType, property.facing,
      property.parking2W, property.parking4W, property.parkingType, property.gatedCommunity,
      property.foodPreference, property.rentalPolicy, property.rentalArrangement, property.reraId, property.featured,
      JSON.stringify(property.images), JSON.stringify(property.amenities), property.createdAt
    ]);

    return true;
  } finally {
    client.release();
  }
}

async function saveToGitHub(property) {
  const token = process.env.GITHUB_TOKEN;
  const owner = process.env.REPO_OWNER;
  const repo = process.env.REPO_NAME;

  if (!token || !owner || !repo) {
    throw new Error('GitHub backup is not configured.');
  }

  const fileUrl =
    `https://api.github.com/repos/${encodeURIComponent(owner)}/` +
    `${encodeURIComponent(repo)}/contents/data/properties.json`;

  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'PFRE-Admin-Portal'
  };

  const response = await fetch(fileUrl, { headers });

  let properties = [];
  let sha;

  if (response.ok) {
    const data = await response.json();
    sha = data.sha;

    if (typeof data.content !== 'string') {
      throw new Error('Property catalog could not be read.');
    }

    try {
      properties = JSON.parse(
        Buffer.from(data.content, 'base64').toString('utf8')
      );
    } catch {
      throw new Error('Property catalog contains invalid JSON.');
    }

    if (!Array.isArray(properties)) {
      throw new Error('Property catalog has an invalid format.');
    }
  } else if (response.status !== 404) {
    throw new Error(`GitHub read failed with HTTP ${response.status}.`);
  }

  properties = properties.filter(
    (item) => item && item.id !== property.id
  );
  properties.unshift(property);

  const update = await fetch(fileUrl, {
    method: 'PUT',
    headers: {
      ...headers,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      message: `Back up property ${property.id}`,
      content: Buffer.from(
        JSON.stringify(properties, null, 2),
        'utf8'
      ).toString('base64'),
      ...(sha ? { sha } : {})
    })
  });

  if (!update.ok) {
    console.error('GitHub property backup failed with HTTP', update.status);
    throw new Error('GitHub could not back up the property.');
  }

  return true;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return respond(res, 405, {
      success: false,
      message: 'Method not allowed.'
    });
  }

  if (!checkSameOrigin(req)) {
    return respond(res, 403, {
      success: false,
      message: 'Cross-origin requests are not allowed.'
    });
  }

  const auth = verifySession(req);

  if (!auth.ok) {
    return respond(res, auth.status, {
      success: false,
      message: auth.message
    });
  }

  const contentLengthHeader = req.headers['content-length'];
  const contentLength = contentLengthHeader === undefined
    ? 0
    : Number(contentLengthHeader);

  if (
    !Number.isFinite(contentLength) ||
    contentLength < 0 ||
    contentLength > MAX_BODY_BYTES
  ) {
    return respond(res, 413, {
      success: false,
      message: 'Request body is too large or invalid.'
    });
  }

  let body = req.body;

  if (typeof body === 'string') {
    if (Buffer.byteLength(body, 'utf8') > MAX_BODY_BYTES) {
      return respond(res, 413, {
        success: false,
        message: 'Request body is too large.'
      });
    }

    try {
      body = JSON.parse(body);
    } catch {
      return respond(res, 400, {
        success: false,
        message: 'Request body must be valid JSON.'
      });
    }
  } else if (body !== undefined && body !== null) {
    let serialized;

    try {
      serialized = JSON.stringify(body);
    } catch {
      return respond(res, 400, {
        success: false,
        message: 'Request body is invalid.'
      });
    }

    if (
      typeof serialized !== 'string' ||
      Buffer.byteLength(serialized, 'utf8') > MAX_BODY_BYTES
    ) {
      return respond(res, 413, {
        success: false,
        message: 'Request body is too large.'
      });
    }
  }

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return respond(res, 400, {
      success: false,
      message: 'Request body must be a JSON object.'
    });
  }

  try {
    const property = normalizeProperty(body.property);

    // PostgreSQL is authoritative: do not attempt GitHub if this save fails.
    try {
      await saveToDatabase(property);
    } catch (error) {
      console.error(
        'PostgreSQL property save failed:',
        error?.message || 'Unknown error'
      );

      return respond(res, 500, {
        success: false,
        message: 'Property could not be saved to PostgreSQL.'
      });
    }

    // GitHub is attempted only after PostgreSQL confirms the save.
    try {
      await saveToGitHub(property);

      return respond(res, 200, {
        success: true,
        message: 'Property saved to PostgreSQL and backed up to GitHub.',
        property,
        storage: {
          database: true,
          github: true
        }
      });
    } catch (error) {
      console.error(
        'GitHub property backup failed:',
        error?.message || 'Unknown error'
      );

      return respond(res, 200, {
        success: true,
        message: 'Property saved to PostgreSQL, but the GitHub backup failed. Please check backup configuration.',
        property,
        storage: {
          database: true,
          github: false
        }
      });
    }
  } catch (error) {
    if (
      error instanceof Error &&
      /required|must be|invalid|exceeds|contains|images|image|title|locality|price|address|BHK|area|floor|RERA|amenities/i.test(
        error.message
      )
    ) {
      return respond(res, 400, {
        success: false,
        message: error.message
      });
    }

    console.error(
      'Property publishing failed:',
      error?.message || 'Unknown error'
    );

    return respond(res, 500, {
      success: false,
      message: 'An internal error occurred while publishing the property.'
    });
  }
}
