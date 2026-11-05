
import { Pool } from 'pg';

const MAX_LIMIT = 100;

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

function normalizeRow(row) {
  return {
    id: row.id,
    title: row.title,
    intent: row.intent,
    bhk: Number(row.bhk ?? 2),
    locality: row.locality,
    propertyType: row.property_type ?? '',
    propertyCategory: row.property_category ?? '',
    authorityName: row.authority_name ?? '',
    authorityDetails: row.authority_details ?? '',
    furnishing: row.furnishing ?? '',
    address: row.address ?? '',
    priceDisplay: row.price_display,
    priceNumeric: Number(row.price_numeric ?? 0),
    carpetArea: Number(row.carpet_area ?? 0),
    usableArea: Number(row.usable_area ?? 0),
    mofaArea: Number(row.mofa_area ?? 0),
    builderArea: Number(row.builder_area ?? 0),
    superBuiltUpArea: Number(row.super_built_up_area ?? 0),
    waterAvailability: row.water_availability ?? 'Not specified',
    waterFrequency: row.water_frequency ?? '',
    waterTiming: row.water_timing ?? '',
    builtUpArea: Number(row.built_up_area ?? 0),
    plotArea: Number(row.plot_area ?? 0),
    areaType: row.area_type ?? 'carpet',
    securityDepositDisplay: row.security_deposit_display ?? '',
    brokerageDisplay: row.brokerage_display ?? '',
    bathrooms: Number(row.bathrooms ?? 2),
    floor: row.floor ?? 'Not specified',
    lift: row.lift ?? 'Not specified',
    petsAllowed: row.pets_allowed ?? 'Not specified',
    tenantPreference: row.tenant_preference ?? 'Not specified',
    toiletType: row.toilet_type ?? 'Not specified',
    facing: row.facing ?? 'Not specified',
    parking2W: row.parking_2w ?? 'Not specified',
    parking4W: row.parking_4w ?? 'Not specified',
    parkingType: row.parking_type ?? 'Not specified',
    gatedCommunity: row.gated_community ?? 'Not specified',
    foodPreference: row.food_preference ?? 'Not specified',
    rentalPolicy: row.rental_policy ?? '',
    rentalArrangement: row.rental_arrangement ?? 'standard_rent',
    reraId: row.rera_id ?? '',
    featured: row.featured === true,
    images: Array.isArray(row.images) ? row.images : [],
    amenities: Array.isArray(row.amenities) ? row.amenities : [],
    createdAt: row.created_at
      ? new Date(row.created_at).toISOString()
      : null,
    isDeleted: row.is_deleted === true,
    deletedAt: row.deleted_at ? new Date(row.deleted_at).toISOString() : null,
    updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : null
  };
}

async function readFromPostgres(limit) {
  await pool.query(`
    ALTER TABLE properties ADD COLUMN IF NOT EXISTS property_type VARCHAR(150) NOT NULL DEFAULT '';
    ALTER TABLE properties ADD COLUMN IF NOT EXISTS property_category VARCHAR(150) NOT NULL DEFAULT '';
    ALTER TABLE properties ADD COLUMN IF NOT EXISTS authority_name VARCHAR(150) NOT NULL DEFAULT '';
    ALTER TABLE properties ADD COLUMN IF NOT EXISTS authority_details TEXT NOT NULL DEFAULT '';
    ALTER TABLE properties ADD COLUMN IF NOT EXISTS furnishing VARCHAR(150) NOT NULL DEFAULT '';
    ALTER TABLE properties ADD COLUMN IF NOT EXISTS usable_area NUMERIC(12,2) DEFAULT 0;
    ALTER TABLE properties ADD COLUMN IF NOT EXISTS mofa_area NUMERIC(12,2) DEFAULT 0;
    ALTER TABLE properties ADD COLUMN IF NOT EXISTS builder_area NUMERIC(12,2) DEFAULT 0;
    ALTER TABLE properties ADD COLUMN IF NOT EXISTS super_built_up_area NUMERIC(12,2) DEFAULT 0;
    ALTER TABLE properties ADD COLUMN IF NOT EXISTS water_availability VARCHAR(24) DEFAULT 'Not specified';
    ALTER TABLE properties ADD COLUMN IF NOT EXISTS water_frequency VARCHAR(32) DEFAULT '';
    ALTER TABLE properties ADD COLUMN IF NOT EXISTS water_timing VARCHAR(500) DEFAULT '';
    ALTER TABLE properties ADD COLUMN IF NOT EXISTS usable_area NUMERIC(12,2) DEFAULT 0;
    ALTER TABLE properties ADD COLUMN IF NOT EXISTS mofa_area NUMERIC(12,2) DEFAULT 0;
    ALTER TABLE properties ADD COLUMN IF NOT EXISTS builder_area NUMERIC(12,2) DEFAULT 0;
    ALTER TABLE properties ADD COLUMN IF NOT EXISTS built_up_area NUMERIC(12,2) DEFAULT 0;
    ALTER TABLE properties ADD COLUMN IF NOT EXISTS plot_area NUMERIC(12,2) DEFAULT 0;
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
    ALTER TABLE properties ADD COLUMN IF NOT EXISTS is_deleted BOOLEAN NOT NULL DEFAULT FALSE;
    ALTER TABLE properties ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
    ALTER TABLE properties ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ;
  `);

  const result = await pool.query(
    `SELECT
       id, title, intent, bhk, locality, property_type, property_category,
       authority_name, authority_details, furnishing, address,
       price_display, price_numeric, carpet_area, usable_area, mofa_area, builder_area,
       built_up_area, super_built_up_area, plot_area, water_availability, water_frequency, water_timing,
       area_type, security_deposit_display, brokerage_display,
       bathrooms, floor, lift, pets_allowed, tenant_preference, toilet_type,
       facing, parking_2w, parking_4w, parking_type, gated_community, food_preference, rental_policy,
       rera_id, featured, images, amenities, created_at, is_deleted, deleted_at, updated_at
     FROM properties
     WHERE is_deleted = FALSE
     ORDER BY created_at DESC NULLS LAST
     LIMIT $1`,
    [limit]
  );

  return result.rows.map(normalizeRow);
}

async function readFromGitHub(limit) {
  const token = process.env.GITHUB_TOKEN;
  const owner = process.env.REPO_OWNER;
  const repo = process.env.REPO_NAME;
  const branch = process.env.GITHUB_BRANCH || 'main';

  if (!token || !owner || !repo) {
    throw new Error('GitHub storage is not configured.');
  }

  const url =
    `https://api.github.com/repos/${encodeURIComponent(owner)}/` +
    `${encodeURIComponent(repo)}/contents/data/properties.json` +
    `?ref=${encodeURIComponent(branch)}`;

  const response = await fetch(url, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'PFRE-Property-Reader'
    },
    cache: 'no-store'
  });

  if (!response.ok) {
    throw new Error(`GitHub returned HTTP ${response.status}.`);
  }

  const file = await response.json();

  if (
    file.encoding !== 'base64' ||
    typeof file.content !== 'string'
  ) {
    throw new Error('Unexpected GitHub property-file format.');
  }

  let properties;

  try {
    properties = JSON.parse(
      Buffer.from(file.content, 'base64').toString('utf8')
    );
  } catch {
    throw new Error('The GitHub property file contains invalid JSON.');
  }

  if (!Array.isArray(properties)) {
    throw new Error('The GitHub property file must contain an array.');
  }

  return properties.filter(property => property && property.isDeleted !== true).slice(0, limit);
}

function mergeProperties(githubProperties, databaseProperties, limit) {
  const byId = new Map();

  // Add JSON records first, preserving their existing IDs.
  for (const property of githubProperties) {
    if (property && typeof property.id === 'string' && property.id) {
      byId.set(property.id, property);
    }
  }

  // Database records take priority for matching IDs.
  // Unique database records, including the test listing, are retained.
  for (const property of databaseProperties) {
    if (property && typeof property.id === 'string' && property.id) {
      byId.set(property.id, property);
    }
  }

  const visible = Array.from(byId.values()).filter(property => property && property.isDeleted !== true);
  const sorted = visible.sort((a, b) => {
    const dateA = Date.parse(a.createdAt || '');
    const dateB = Date.parse(b.createdAt || '');
    const validA = Number.isFinite(dateA);
    const validB = Number.isFinite(dateB);
    if (validA && validB) return dateA - dateB;
    if (validA) return -1;
    if (validB) return 1;
    return String(a.id).localeCompare(String(b.id));
  });

  // Human-friendly reference codes are separate from immutable internal IDs.
  // Sort oldest-first so new listings append without renumbering existing ones.
  const counters = new Map();
  const withPropertyCodes = sorted.map(property => {
    const transaction = property.intent === 'rent'
      ? 'RENT'
      : property.intent === 'commercial'
        ? 'COMM'
        : 'SALE';
    const words = String(property.title || property.locality || 'PROP')
      .normalize('NFD')
      .replace(/[\\u0300-\\u036f]/g, '')
      .toUpperCase()
      .split(/[^A-Z0-9]+/)
      .filter(Boolean);
    const prefix = (words.find(word => !/^\\d+$/.test(word)) || 'PROP').slice(0, 3);
    const counterKey = `${transaction}-${prefix}`;
    const next = (counters.get(counterKey) || 0) + 1;
    counters.set(counterKey, next);
    return { ...property, propertyCode: `PFRE-${transaction}-${prefix}-${String(next).padStart(3, '0')}` };
  });

  return withPropertyCodes.slice(-limit).reverse();
}

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');

    return respond(res, 405, {
      success: false,
      message: 'Method not allowed.'
    });
  }

  const rawLimit = req.query?.limit;
  let limit = 50;

  if (rawLimit !== undefined) {
    const value = Array.isArray(rawLimit) ? rawLimit[0] : rawLimit;

    if (
      typeof value !== 'string' ||
      !/^\d+$/.test(value) ||
      Number(value) < 1 ||
      Number(value) > MAX_LIMIT
    ) {
      return respond(res, 400, {
        success: false,
        message: `Limit must be between 1 and ${MAX_LIMIT}.`
      });
    }

    limit = Number(value);
  }

  try {
    let githubProperties;
    let databaseProperties = [];

    if (pool) {
      // Read the public catalog and database together.
      [githubProperties, databaseProperties] = await Promise.all([
        readFromGitHub(MAX_LIMIT),
        readFromPostgres(MAX_LIMIT)
      ]);
      const inactiveResult = await pool.query(
        'SELECT id FROM properties WHERE is_deleted = TRUE'
      );
      const inactiveIds = new Set(inactiveResult.rows.map(row => row.id));
      githubProperties = githubProperties.filter(property => property && !inactiveIds.has(property.id));
    } else {
      githubProperties = await readFromGitHub(MAX_LIMIT);
    }

    const properties = mergeProperties(
      githubProperties,
      databaseProperties,
      limit
    );

    return respond(res, 200, {
      success: true,
      count: properties.length,
      properties
    });
  } catch (error) {
    console.error(
      'Property read failed:',
      error?.message || 'Unknown error'
    );

    return respond(res, 500, {
      success: false,
      message: 'Unable to load property listings.'
    });
  }
}
