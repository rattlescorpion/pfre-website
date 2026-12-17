import { randomUUID } from 'node:crypto';
import { getPool } from '../lib/db/pool.js';
import { getTenantContext } from '../lib/auth/tenant-context.js';
import { requirePermission, permissionErrorResponse } from '../lib/auth/permissions.js';

const pool = getPool();
const MAX_BODY_BYTES = 100_000;

function respond(res, status, data) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.setHeader('X-Content-Type-Options', 'nosniff');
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
    if (Buffer.byteLength(body, 'utf8') > MAX_BODY_BYTES) throw new Error('Request body is too large.');
    try { body = JSON.parse(body); }
    catch { throw new Error('Request body must be valid JSON.'); }
  } else if (body !== undefined && body !== null) {
    if (Buffer.byteLength(JSON.stringify(body), 'utf8') > MAX_BODY_BYTES) throw new Error('Request body is too large.');
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('Request body must be a JSON object.');
  return body;
}

function textField(value, name, maxLength, required = false) {
  if (value === undefined || value === null) {
    if (required) throw new Error(`${name} is required.`);
    return null;
  }
  if (typeof value !== 'string') throw new Error(`${name} must be text.`);
  const result = value.trim();
  if (required && !result) throw new Error(`${name} is required.`);
  if (result.length > maxLength || /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(result)) {
    throw new Error(`${name} is invalid or too long.`);
  }
  return result || null;
}

function integerField(value, name, min, max, fallback = null) {
  if (value === undefined || value === null || value === '') return fallback;
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < min || number > max) {
    throw new Error(`${name} must be a valid whole number.`);
  }
  return number;
}

function numericField(value, name, min = 0, max = 1000000000000) {
  if (value === undefined || value === null || value === '') return null;
  const number = Number(value);
  if (!Number.isFinite(number) || number < min || number > max) {
    throw new Error(`${name} must be a valid number.`);
  }
  return number;
}

function enumField(value, name, allowed, fallback = 'Not specified') {
  if (value === undefined || value === null || value === '') return fallback;
  if (!allowed.includes(value)) throw new Error(`${name} has an invalid value.`);
  return value;
}

function imageField(value) {
  if (value === undefined || value === null) return ['/images/og-banner.jpg'];
  if (!Array.isArray(value) || value.length > 30) throw new Error('Provide no more than 30 images.');
  return [...new Set(value.map(item => {
    if (typeof item !== 'string' || item.length > 2048) throw new Error('An image path is invalid.');
    const image = item.trim();
    if (image.startsWith('/') && !image.startsWith('//') && !image.split('/').includes('..')) return image;
    let parsed;
    try { parsed = new URL(image); }
    catch { throw new Error('Images must be local paths or HTTPS URLs.'); }
    if (parsed.protocol !== 'https:') throw new Error('External image URLs must use HTTPS.');
    return parsed.toString();
  }))];
}

function stringArray(value, name, maxItems = 100, maxLength = 200) {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || value.length > maxItems) throw new Error(`${name} contains too many items.`);
  return [...new Set(value.map(item => {
    if (typeof item !== 'string' || item.length > maxLength || /[<>]/.test(item)) {
      throw new Error(`${name} contains an invalid item.`);
    }
    return item.trim();
  }).filter(Boolean))];
}

function normalizeProperty(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('A property object is required.');
  const locality = textField(input.locality, 'Locality', 128, true);
  const intent = input.intent ?? 'buy';
  if (!['buy', 'rent', 'commercial'].includes(intent)) throw new Error('Intent must be buy, rent, or commercial.');

  const projectId = textField(input.projectId, 'Project ID', 64);
  const buildingId = integerField(input.buildingId, 'Building ID', 1, 9007199254740991);
  const floorId = integerField(input.floorId, 'Floor ID', 1, 9007199254740991);
  const unitConfigurationId = integerField(input.unitConfigurationId, 'Unit configuration ID', 1, 9007199254740991);
  if ((buildingId !== null || floorId !== null || unitConfigurationId !== null) && !projectId) {
    throw new Error('A project must be selected when a building, floor, or unit configuration is selected.');
  }
  if (floorId !== null && buildingId === null) throw new Error('A building must be selected when a floor is selected.');

  const createdAt = new Date();
  return {
    id: `pfre-${randomUUID()}`,
    title: textField(input.title, 'Title', 255, true),
    intent,
    bhk: integerField(input.bhk, 'BHK', 0, 20, 2),
    locality,
    propertyType: textField(input.propertyType, 'Property type', 150),
    propertyCategory: textField(input.propertyCategory, 'Property category', 150),
    authorityName: textField(input.authorityName, 'Authority name', 150),
    authorityDetails: textField(input.authorityDetails, 'Authority details', 2000),
    furnishing: textField(input.furnishing, 'Furnishing', 150),
    address: textField(input.address || `${locality}, Mumbai`, 'Address', 500),
    priceDisplay: textField(input.priceDisplay, 'Display price', 64, true),
    priceNumeric: integerField(input.priceNumeric, 'Numeric price', 0, 9000000000000, 0),
    carpetArea: numericField(input.carpetArea, 'Carpet area'),
    builtUpArea: numericField(input.builtUpArea, 'Built-up area'),
    plotArea: numericField(input.plotArea, 'Plot area'),
    usableArea: numericField(input.usableArea, 'Usable area'),
    mofaArea: numericField(input.mofaArea, 'MOFA area'),
    builderArea: numericField(input.builderArea, 'Builder area'),
    superBuiltUpArea: numericField(input.superBuiltUpArea, 'Super built-up area'),
    areaType: enumField(input.areaType, 'Area type', ['carpet', 'built-up'], 'carpet'),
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
    rentalArrangement: textField(input.rentalArrangement || 'standard_rent', 'Rental arrangement', 50),
    rentalPolicy: textField(input.rentalPolicy || '', 'Society / Owner Rental Policy', 1000),
    waterAvailability: textField(input.waterAvailability || 'Not specified', 'Water availability', 50),
    waterFrequency: textField(input.waterFrequency || '', 'Water frequency', 100),
    waterTiming: textField(input.waterTiming || '', 'Water timing', 100),
    reraId: textField(input.reraId || '', 'RERA ID', 64),
    featured: input.featured === true,
    images: imageField(input.images),
    amenities: stringArray(input.amenities, 'Amenities'),
    projectId,
    buildingId,
    floorId,
    unitConfigurationId,
    flatNumber: textField(input.flatNumber, 'Flat number', 64),
    district: textField(input.district, 'District', 128),
    taluka: textField(input.taluka, 'Taluka', 128),
    village: textField(input.village, 'Village', 128),
    createdAt: createdAt.toISOString()
  };
}

async function validateProjectReferences(client, property, organizationId) {
  if (!property.projectId) return;
  const project = await client.query(
    'SELECT id FROM projects WHERE id = $1 AND organization_id = $2 LIMIT 1',
    [property.projectId, organizationId]
  );
  if (!project.rowCount) throw new Error('Selected project was not found in this organization.');

  if (property.buildingId !== null) {
    const building = await client.query(
      'SELECT id FROM project_buildings WHERE id = $1 AND project_id = $2 AND organization_id = $3 LIMIT 1',
      [property.buildingId, property.projectId, organizationId]
    );
    if (!building.rowCount) throw new Error('Selected building does not belong to this project and organization.');
  }
  if (property.floorId !== null) {
    const floor = await client.query(
      'SELECT id FROM project_floors WHERE id = $1 AND building_id = $2 AND organization_id = $3 LIMIT 1',
      [property.floorId, property.buildingId, organizationId]
    );
    if (!floor.rowCount) throw new Error('Selected floor does not belong to this building and organization.');
  }
  if (property.unitConfigurationId !== null) {
    const config = await client.query(
      'SELECT id FROM project_unit_configurations WHERE id = $1 AND project_id = $2 AND organization_id = $3 LIMIT 1',
      [property.unitConfigurationId, property.projectId, organizationId]
    );
    if (!config.rowCount) throw new Error('Selected unit configuration does not belong to this project and organization.');
  }
}

function mapProperty(row) {
  return {
    id: row.id, title: row.title, intent: row.intent, bhk: Number(row.bhk ?? 2),
    locality: row.locality, propertyType: row.property_type, propertyCategory: row.property_category,
    authorityName: row.authority_name, authorityDetails: row.authority_details, furnishing: row.furnishing,
    address: row.address, priceDisplay: row.price_display, priceNumeric: Number(row.price_numeric ?? 0),
    carpetArea: Number(row.carpet_area ?? 0), builtUpArea: Number(row.built_up_area ?? 0),
    areaType: row.area_type, securityDepositDisplay: row.security_deposit_display,
    brokerageDisplay: row.brokerage_display, bathrooms: Number(row.bathrooms ?? 2), floor: row.floor,
    lift: row.lift, petsAllowed: row.pets_allowed, tenantPreference: row.tenant_preference,
    toiletType: row.toilet_type, facing: row.facing, parking2W: row.parking_2w,
    parking4W: row.parking_4w, parkingType: row.parking_type, gatedCommunity: row.gated_community,
    foodPreference: row.food_preference, rentalPolicy: row.rental_policy, rentalArrangement: row.rental_arrangement,
    waterAvailability: row.water_availability, waterFrequency: row.water_frequency, waterTiming: row.water_timing,
    reraId: row.rera_id, featured: row.featured === true, images: row.images, amenities: row.amenities,
    projectId: row.project_id, buildingId: row.building_id, floorId: row.floor_id,
    unitConfigurationId: row.unit_configuration_id, flatNumber: row.flat_number,
    district: row.district, taluka: row.taluka, village: row.village,
    publicationStatus: row.publication_status, createdAt: row.created_at, updatedAt: row.updated_at
  };
}

function isValidationError(error) {
  return error instanceof Error && /required|must be|invalid|too long|no more than|contains|selected|project must|building must|whole number|number\./i.test(error.message);
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return respond(res, 405, { success: false, message: 'Method not allowed.' });
  }
  if (!sameOrigin(req)) return respond(res, 403, { success: false, message: 'Cross-origin requests are not allowed.' });
  if (!pool) return respond(res, 503, { success: false, message: 'PostgreSQL is not configured.' });

  try {
    const context = await getTenantContext(req);
    requirePermission(context, 'real_estate_properties.create');
    const body = parseBody(req);
    const property = normalizeProperty(body.property);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await validateProjectReferences(client, property, context.organizationId);
      const result = await client.query(
        `INSERT INTO properties (
          id, title, intent, bhk, locality, property_type, property_category,
          authority_name, authority_details, furnishing, address, price_display, price_numeric,
          carpet_area, built_up_area, area_type, security_deposit_display, brokerage_display,
          bathrooms, floor, lift, pets_allowed, tenant_preference, toilet_type, facing,
          parking_2w, parking_4w, parking_type, gated_community, food_preference,
          rental_arrangement, rental_policy, water_availability, water_frequency, water_timing,
          rera_id, featured, images, amenities, created_at, updated_at, organization_id,
          project_id, building_id, floor_id, unit_configuration_id, flat_number,
          publication_status, district, taluka, village, plot_area, usable_area,
          mofa_area, builder_area, super_built_up_area
        ) VALUES (
          $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,
          $19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29,$30,$31,$32,$33,$34,$35,
          $36,$37,$38::jsonb,$39::jsonb,$40,$40,$41,$42,$43,$44,$45,$46,
          'draft',$47,$48,$49,$50,$51,$52,$53,$54
        ) RETURNING *`,
        [
          property.id, property.title, property.intent, property.bhk, property.locality,
          property.propertyType ?? '', property.propertyCategory ?? '', property.authorityName ?? '',
          property.authorityDetails ?? '', property.furnishing ?? '', property.address,
          property.priceDisplay, property.priceNumeric, property.carpetArea, property.builtUpArea,
          property.areaType, property.securityDepositDisplay ?? '', property.brokerageDisplay ?? '',
          property.bathrooms, property.floor, property.lift, property.petsAllowed,
          property.tenantPreference, property.toiletType, property.facing, property.parking2W,
          property.parking4W, property.parkingType, property.gatedCommunity, property.foodPreference,
          property.rentalArrangement, property.rentalPolicy ?? '', property.waterAvailability,
          property.waterFrequency ?? '', property.waterTiming ?? '', property.reraId ?? '',
          property.featured, JSON.stringify(property.images), JSON.stringify(property.amenities),
          property.createdAt, context.organizationId, property.projectId, property.buildingId,
          property.floorId, property.unitConfigurationId, property.flatNumber, property.district,
          property.taluka, property.village, property.plotArea, property.usableArea,
          property.mofaArea, property.builderArea, property.superBuiltUpArea
        ]
      );
      await client.query('COMMIT');
      return respond(res, 201, {
        success: true,
        message: 'Property saved as a draft. Publish it separately after review.',
        property: mapProperty(result.rows[0]),
        storage: { database: true }
      });
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  } catch (error) {
    if (isValidationError(error)) return respond(res, 400, { success: false, message: error.message });
    if (error?.code === '23503') return respond(res, 400, { success: false, message: 'A selected project, building, floor, or configuration is invalid for this organization.' });
    if (['AUTHENTICATION_REQUIRED','PERMISSION_DENIED','ACTIVE_ORGANIZATION_MEMBERSHIP_REQUIRED','ORGANIZATION_SELECTION_REQUIRED','DATABASE_NOT_CONFIGURED','SESSION_CONFIGURATION_ERROR'].includes(error?.message)) {
      return permissionErrorResponse(res, error);
    }
    if (error?.code === '23505') return respond(res, 409, { success: false, message: 'A property with this identifier already exists.' });
    console.error('Property creation API error:', error?.message || 'Unknown error');
    return respond(res, 500, { success: false, message: 'Property could not be saved. Check server logs.' });
  }
}
