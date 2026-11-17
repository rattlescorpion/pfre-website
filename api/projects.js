
import { createHmac, timingSafeEqual, randomUUID } from 'node:crypto';
import { Pool } from 'pg';

const COOKIE_NAME = '__Host-pfre_session';
const ALLOWED_ROLES = new Set(['owner', 'admin', 'super_admin']);

let pool;

if (process.env.POSTGRES_URL || process.env.DATABASE_URL) {
  pool = new Pool({
    connectionString: process.env.POSTGRES_URL || process.env.DATABASE_URL,
    ssl: process.env.PGSSLMODE === 'disable'
      ? false
      : { rejectUnauthorized: true },
    max: 3,
    idleTimeoutMillis: 10000,
    connectionTimeoutMillis: 5000
  });
}

function respond(res, status, data) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return res.status(status).json(data);
}

function getCookie(req, name) {
  for (const part of String(req.headers.cookie || '').split(';')) {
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
  const token = getCookie(req, COOKIE_NAME);

  if (!secret || secret.length < 32 || !token || token.length > 4096) {
    return null;
  }

  const separator = token.lastIndexOf('.');
  if (separator < 1 || separator === token.length - 1) return null;

  const payloadPart = token.slice(0, separator);
  const signature = Buffer.from(token.slice(separator + 1));
  const expected = Buffer.from(
    createHmac('sha256', secret)
      .update(payloadPart)
      .digest('base64url')
  );

  if (
    signature.length !== expected.length ||
    !timingSafeEqual(signature, expected)
  ) {
    return null;
  }

  try {
    const payload = JSON.parse(
      Buffer.from(payloadPart, 'base64url').toString('utf8')
    );

    if (
      !payload ||
      typeof payload.email !== 'string' ||
      !ALLOWED_ROLES.has(payload.role) ||
      !Number.isInteger(payload.exp) ||
      payload.exp <= Math.floor(Date.now() / 1000)
    ) {
      return null;
    }

    return payload;
  } catch {
    return null;
  }
}

function sameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return false;

  try {
    const parsed = new URL(origin);
    const host = String(
      req.headers['x-forwarded-host'] || req.headers.host || ''
    ).split(',')[0].trim().toLowerCase();

    return parsed.protocol === 'https:' &&
      Boolean(host) &&
      parsed.host.toLowerCase() === host;
  } catch {
    return false;
  }
}

function requiredText(value, field, max = 255) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error(`${field} is required.`);
  }
  if (value.trim().length > max) {
    throw new Error(`${field} is too long.`);
  }
  return value.trim();
}

function optionalText(value, field, max = 255) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string' || value.trim().length > max) {
    throw new Error(`${field} is invalid or too long.`);
  }
  return value.trim() || null;
}

function optionalNumber(value, field, min, max) {
  if (value === undefined || value === null || value === '') return null;

  const number = Number(value);
  if (!Number.isFinite(number) || number < min || number > max) {
    throw new Error(`${field} must be a valid number.`);
  }
  return number;
}

function validateProject(input, partial = false) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new Error('A project object is required.');
  }

  const result = {};

  const fields = {
    name: ['name', 255],
    developer_name: ['developerName', 255],
    project_status: ['projectStatus', 32],
    project_rera_id: ['projectReraId', 100],
    society_name: ['societyName', 255],
    default_building_name: ['defaultBuildingName', 255],
    road: ['road', 255],
    locality: ['locality', 128],
    area_name: ['areaName', 128],
    city: ['city', 128],
    district: ['district', 128],
    state: ['state', 128],
    country: ['country', 128],
    police_station: ['policeStation', 255],
    post_office: ['postOffice', 255],
    postal_code: ['postalCode', 20],
    landmark: ['landmark', 1000],
    full_address: ['fullAddress', 2000],
    description: ['description', 10000],
    notes: ['notes', 10000]
  };

  for (const [column, [key, max]] of Object.entries(fields)) {
    if (partial && !(key in input)) continue;

    if (key === 'name') {
      result[column] = requiredText(input[key], 'Project name', max);
    } else {
      result[column] = optionalText(input[key], key, max);
    }
  }

  // Database-required defaults for new projects.
  if (!partial) {
    result.project_status = result.project_status || 'unknown';
    result.city = result.city || 'Mumbai';
    result.state = result.state || 'Maharashtra';
    result.country = result.country || 'India';
  }

  // These database columns cannot be blank during an update.
  if (partial) {
    for (const [column, key] of [
      ['project_status', 'projectStatus'],
      ['city', 'city'],
      ['state', 'state'],
      ['country', 'country']
    ]) {
      if (key in input && result[column] === null) {
        throw new Error(`${key} cannot be blank.`);
      }
    }
  }

  if (!partial || 'projectType' in input) {
    const type = input.projectType;
    if (!['residential', 'commercial', 'mixed'].includes(type)) {
      throw new Error(
        'Project type must be residential, commercial, or mixed.'
      );
    }
    result.project_type = type;
  }

  if (!partial || 'propertyTypes' in input) {
    const types = input.propertyTypes ?? [];
    if (
      !Array.isArray(types) ||
      types.length > 30 ||
      types.some((v) =>
        typeof v !== 'string' || !v.trim() || v.length > 50
      )
    ) {
      throw new Error('Property types must be a valid list.');
    }
    result.property_types = [...new Set(types.map((v) => v.trim()))];
  }

  if (!partial || 'societyFormed' in input) {
    if (
      input.societyFormed !== undefined &&
      typeof input.societyFormed !== 'boolean'
    ) {
      throw new Error('Society formed must be true or false.');
    }
    result.society_formed = input.societyFormed === true;
  }

  for (const [column, key, min, max] of [
    ['land_area', 'landArea', 0, 100000000000],
    ['latitude', 'latitude', -90, 90],
    ['longitude', 'longitude', -180, 180]
  ]) {
    if (!partial || key in input) {
      result[column] = optionalNumber(input[key], key, min, max);
    }
  }

  if (!partial || 'landAreaUnit' in input) {
    result.land_area_unit = optionalText(input.landAreaUnit, 'landAreaUnit', 20);
  }

  return result;
}

function toPublicShape(row) {
  return {
    id: row.id,
    name: row.name,
    projectType: row.project_type,
    propertyTypes: row.property_types || [],
    developerName: row.developer_name,
    projectStatus: row.project_status,
    projectReraId: row.project_rera_id,
    societyFormed: row.society_formed,
    societyName: row.society_name,
    defaultBuildingName: row.default_building_name,
    road: row.road,
    locality: row.locality,
    areaName: row.area_name,
    city: row.city,
    district: row.district,
    state: row.state,
    country: row.country,
    policeStation: row.police_station,
    postOffice: row.post_office,
    postalCode: row.postal_code,
    landmark: row.landmark,
    fullAddress: row.full_address,
    latitude: row.latitude,
    longitude: row.longitude,
    landArea: row.land_area,
    landAreaUnit: row.land_area_unit,
    description: row.description,
    notes: row.notes,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  if (!['GET', 'POST', 'PATCH'].includes(req.method)) {
    res.setHeader('Allow', 'GET, POST, PATCH');
    return respond(res, 405, {
      success: false,
      message: 'Method not allowed.'
    });
  }

  const session = verifySession(req);
  if (!session) {
    return respond(res, 401, {
      success: false,
      message: 'Sign in with an authorised PFRE account.'
    });
  }

  if (req.method !== 'GET' && !sameOrigin(req)) {
    return respond(res, 403, {
      success: false,
      message: 'Cross-origin requests are not allowed.'
    });
  }

  if (!pool) {
    return respond(res, 503, {
      success: false,
      message: 'PostgreSQL is not configured.'
    });
  }

  try {
    if (req.method === 'GET' && req.query?.resource === 'redevelopment-inventory') {
      const projectId=typeof req.query?.projectId==='string'?req.query.projectId:'';
      if(!/^prj-[A-Za-z0-9-]{10,80}$/.test(projectId))return respond(res,400,{success:false,message:'A valid project ID is required.'});
      const result=await pool.query(
        `SELECT id,component_type,building_name,wing_name,unit_type,unit_count,carpet_area_min,carpet_area_max,
          area_unit,inventory_status,rera_phase_number,verification_status,notes
         FROM project_redevelopment_inventory_components WHERE project_id=$1
         ORDER BY component_type,building_name NULLS LAST,wing_name NULLS LAST,unit_type NULLS LAST,id LIMIT 1000`,
        [projectId]
      );
      return respond(res,200,{success:true,count:result.rowCount,components:result.rows.map(r=>({
        id:r.id,componentType:r.component_type,buildingName:r.building_name,wingName:r.wing_name,unitType:r.unit_type,
        unitCount:r.unit_count,carpetAreaMin:r.carpet_area_min,carpetAreaMax:r.carpet_area_max,areaUnit:r.area_unit,
        inventoryStatus:r.inventory_status,reraPhaseNumber:r.rera_phase_number,verificationStatus:r.verification_status,notes:r.notes
      }))});
    }

    if (req.method === 'GET' && req.query?.resource === 'redevelopment-members') {
      const projectId = typeof req.query?.projectId === 'string' ? req.query.projectId : '';
      if (!/^prj-[A-Za-z0-9-]{10,80}$/.test(projectId)) return respond(res,400,{success:false,message:'A valid project ID is required.'});
      const result=await pool.query(
        `SELECT id,contact_id,member_name_as_recorded,existing_building_name,existing_wing,existing_flat_number,
          existing_carpet_area,existing_area_unit,entitlement_type,proposed_building_name,proposed_wing,proposed_flat_number,
          proposed_carpet_area,corpus_amount,monthly_transit_rent,shifting_allowance,paaa_status,possession_status,verification_status,notes
         FROM project_redevelopment_members WHERE project_id=$1 ORDER BY member_name_as_recorded NULLS LAST,id LIMIT 1000`,
        [projectId]
      );
      return respond(res,200,{success:true,count:result.rowCount,members:result.rows.map(r=>({
        id:r.id,contactId:r.contact_id,memberName:r.member_name_as_recorded,existingBuildingName:r.existing_building_name,
        existingWing:r.existing_wing,existingFlatNumber:r.existing_flat_number,existingCarpetArea:r.existing_carpet_area,
        existingAreaUnit:r.existing_area_unit,entitlementType:r.entitlement_type,proposedBuildingName:r.proposed_building_name,
        proposedWing:r.proposed_wing,proposedFlatNumber:r.proposed_flat_number,proposedCarpetArea:r.proposed_carpet_area,
        corpusAmount:r.corpus_amount,monthlyTransitRent:r.monthly_transit_rent,shiftingAllowance:r.shifting_allowance,
        paaaStatus:r.paaa_status,possessionStatus:r.possession_status,verificationStatus:r.verification_status,notes:r.notes
      }))});
    }

    if (req.method === 'GET' && req.query?.resource === 'redevelopment-profile') {
      const projectId = typeof req.query?.projectId === 'string' ? req.query.projectId : '';
      if (!/^prj-[A-Za-z0-9-]{10,80}$/.test(projectId)) return respond(res, 400, { success:false, message:'A valid project ID is required.' });
      const result = await pool.query('SELECT * FROM project_redevelopment_profiles WHERE project_id = $1', [projectId]);
      const row = result.rows[0];
      return respond(res, 200, { success:true, profile: row ? {
        id:row.id, projectId:row.project_id, projectTitle:row.project_title, redevelopmentType:row.redevelopment_type,
        societyName:row.society_name, societyRegistrationNumber:row.society_registration_number, societyRegistrationDate:row.society_registration_date,
        existingDeveloperName:row.existing_developer_name, proposedDeveloperName:row.proposed_developer_name,
        existingBuildingCount:row.existing_building_count, existingWingCount:row.existing_wing_count,
        existingMemberCount:row.existing_member_count, consentedMemberCount:row.consented_member_count,
        rehabilitationUnitsCount:row.rehabilitation_units_count, freeSaleUnitsCount:row.free_sale_units_count,
        transitRentAmount:row.transit_rent_amount, transitRentFrequency:row.transit_rent_frequency,
        corpusAmount:row.corpus_amount, shiftingCharges:row.shifting_charges, transitAccommodationDetails:row.transit_accommodation_details,
        developmentAgreementDate:row.development_agreement_date, developmentAgreementReference:row.development_agreement_reference,
        paaaStatus:row.paaa_status, mahareraNumber:row.maharera_number, approvalStatus:row.approval_status, notes:row.notes
      } : null });
    }

    if (req.method === 'GET' && req.query?.resource === 'redevelopment-milestones') {
      const projectId = typeof req.query?.projectId === 'string' ? req.query.projectId : '';
      if (!/^prj-[A-Za-z0-9-]{10,80}$/.test(projectId)) return respond(res, 400, { success:false, message:'A valid project ID is required.' });
      const result = await pool.query('SELECT * FROM project_redevelopment_milestones WHERE project_id = $1 ORDER BY sequence_number NULLS LAST, planned_completion_date NULLS LAST, id LIMIT 500',[projectId]);
      return respond(res,200,{success:true,count:result.rowCount,milestones:result.rows.map(r=>({
        id:r.id,projectId:r.project_id,milestoneName:r.milestone_name,workstream:r.workstream,status:r.status,
        plannedStartDate:r.planned_start_date,plannedCompletionDate:r.planned_completion_date,
        progressPercentage:r.progress_percentage,blockerDetails:r.blocker_details,verificationStatus:r.verification_status,notes:r.notes
      }))});
    }

    if (req.method === 'GET' && req.query?.resource === 'compliance') {
      const projectId = typeof req.query?.projectId === 'string' ? req.query.projectId : '';
      if (!/^prj-[A-Za-z0-9-]{10,80}$/.test(projectId)) {
        return respond(res, 400, { success: false, message: 'A valid project ID is required.' });
      }
      const project = await pool.query('SELECT id FROM projects WHERE id = $1', [projectId]);
      if (!project.rowCount) return respond(res, 404, { success: false, message: 'Project was not found.' });
      const [approvals, documents, clock] = await Promise.all([
        pool.query(
          `SELECT approval_name, approval_category, status, expiry_date, verification_status
           FROM project_redevelopment_approvals
           WHERE project_id = $1 ORDER BY expiry_date ASC NULLS LAST, approval_name ASC LIMIT 500`,
          [projectId]
        ),
        pool.query(
          `SELECT document_category, COUNT(*)::int AS record_count
           FROM project_redevelopment_documents WHERE project_id = $1 GROUP BY document_category`,
          [projectId]
        ),
        pool.query('SELECT CURRENT_DATE AS today')
      ]);
      const today = clock.rows[0].today;
      const todayDate = new Date(String(today).slice(0,10) + 'T00:00:00Z');
      const addDays = (date, days) => { const d = new Date(date); d.setUTCDate(d.getUTCDate() + days); return d.toISOString().slice(0,10); };
      const todayText = String(today).slice(0,10);
      const horizonText = addDays(todayDate, 30);
      const pendingStatuses = new Set(['not_started','preparation','submitted','under_review','query_raised','resubmission_required','on_hold']);
      const items = [];
      let pendingApprovals = 0, pastExpiryDates = 0, expiringWithin30Days = 0;
      for (const row of approvals.rows) {
        if (pendingStatuses.has(row.status)) {
          pendingApprovals++;
          items.push({name:row.approval_name,category:row.approval_category,statusOrDate:'Pending: '+row.status,verificationStatus:row.verification_status});
        }
        if (row.expiry_date) {
          const expiry = String(row.expiry_date).slice(0,10);
          if (expiry < todayText) {
            pastExpiryDates++;
            items.push({name:row.approval_name,category:row.approval_category,statusOrDate:'Past expiry date: '+expiry+' (verify current legal status)',verificationStatus:row.verification_status});
          } else if (expiry <= horizonText) {
            expiringWithin30Days++;
            items.push({name:row.approval_name,category:row.approval_category,statusOrDate:'Expiry date within 30 days: '+expiry,verificationStatus:row.verification_status});
          }
        }
      }
      const recorded = new Set(documents.rows.map(row => row.document_category));
      const checklist = [
        ['title_document','Title document'],['property_card','Property Card'],
        ['seven_twelve_extract','7/12 Extract'],['survey_plan','Survey / Land Plan'],
        ['development_agreement','Development Agreement'],['maharera','MahaRERA document'],
        ['approval_order','Approval Order']
      ];
      const unrecordedDocuments = checklist.filter(([category]) => !recorded.has(category)).map(([category,label]) => ({category,label}));
      return respond(res, 200, {
        success:true, asOf:todayText,
        summary:{pendingApprovals,pastExpiryDates,expiringWithin30Days},
        items, unrecordedDocuments,
        note:'Date-based alerts are not a legal determination. Document checklist gaps mean no matching category is recorded in this CRM register.'
      });
    }

    if (req.method === 'GET' && req.query?.resource === 'documents') {
      const projectId = typeof req.query?.projectId === 'string' ? req.query.projectId : '';
      if (!/^prj-[A-Za-z0-9-]{10,80}$/.test(projectId)) {
        return respond(res, 400, { success: false, message: 'A valid project ID is required.' });
      }
      const result = await pool.query(
        `SELECT * FROM project_redevelopment_documents
         WHERE project_id = $1 ORDER BY document_date DESC NULLS LAST, created_at DESC LIMIT 500`,
        [projectId]
      );
      return respond(res, 200, { success: true, count: result.rows.length, documents: result.rows.map(row => ({
        id: row.id, projectId: row.project_id, memberRecordId: row.member_record_id,
        approvalRecordId: row.approval_record_id, category: row.document_category,
        title: row.document_title, reference: row.document_reference, documentDate: row.document_date,
        issuingAuthority: row.issuing_authority, storageReference: row.storage_reference,
        verificationStatus: row.verification_status, verifiedByContactId: row.verified_by_contact_id,
        verifiedAt: row.verified_at, notes: row.notes
      })) });
    }

    if (req.method === 'GET' && req.query?.resource === 'maharera') {
      const projectId = typeof req.query?.projectId === 'string' ? req.query.projectId : '';
      if (!/^prj-[A-Za-z0-9-]{10,80}$/.test(projectId)) {
        return respond(res, 400, { success: false, message: 'A valid project ID is required.' });
      }
      const result = await pool.query(
        `SELECT * FROM project_redevelopment_approvals
         WHERE project_id = $1 AND approval_category = 'maharera'
         ORDER BY approval_date DESC NULLS LAST, created_at DESC LIMIT 200`,
        [projectId]
      );
      return respond(res, 200, { success: true, count: result.rows.length, registrations: result.rows.map(row => ({
        id: row.id, projectId: row.project_id, name: row.approval_name,
        authority: row.issuing_authority, applicationReference: row.application_reference,
        applicationDate: row.application_date, registrationNumber: row.approval_reference,
        registrationDate: row.approval_date, expiryDate: row.expiry_date,
        status: row.status, conditions: row.conditions,
        verificationStatus: row.verification_status, sourceDocumentRefs: row.source_document_refs,
        notes: row.notes
      })) });
    }

    if (req.method === 'GET' && req.query?.resource === 'amenities') {
      const projectId = typeof req.query?.projectId === 'string' ? req.query.projectId : '';
      const buildingId = req.query?.buildingId ? Number(req.query.buildingId) : null;
      if (!/^prj-[A-Za-z0-9-]{10,80}$/.test(projectId) ||
          (buildingId !== null && (!Number.isSafeInteger(buildingId) || buildingId < 1))) {
        return respond(res, 400, { success: false, message: 'A valid project ID and optional building ID are required.' });
      }
      const result = await pool.query(
        `SELECT a.* FROM project_amenities a
         WHERE a.project_id = $1 AND ($2::bigint IS NULL OR a.building_id = $2)
         ORDER BY a.amenity_category NULLS LAST, a.amenity_name ASC LIMIT 500`,
        [projectId, buildingId]
      );
      return respond(res, 200, { success: true, count: result.rows.length, amenities: result.rows.map(row => ({
        id: row.id, projectId: row.project_id, buildingId: row.building_id,
        amenityName: row.amenity_name, amenityCategory: row.amenity_category,
        locationDescription: row.location_description, sourceText: row.source_text,
        verificationStatus: row.verification_status, notes: row.notes
      })) });
    }

    if (req.method === 'GET' && req.query?.resource === 'unit-configurations') {
      const projectId = typeof req.query?.projectId === 'string' ? req.query.projectId : '';
      const buildingId = req.query?.buildingId ? Number(req.query.buildingId) : null;
      if (!/^prj-[A-Za-z0-9-]{10,80}$/.test(projectId) ||
          (buildingId !== null && (!Number.isSafeInteger(buildingId) || buildingId < 1))) {
        return respond(res, 400, { success: false, message: 'A valid project ID and optional building ID are required.' });
      }
      const result = await pool.query(
        `SELECT u.* FROM project_unit_configurations u
         WHERE u.project_id = $1 AND ($2::bigint IS NULL OR u.building_id = $2)
         ORDER BY u.configuration_name ASC, u.carpet_area_min ASC NULLS LAST LIMIT 500`,
        [projectId, buildingId]
      );
      return respond(res, 200, { success: true, count: result.rows.length, configurations: result.rows.map(row => ({
        id: row.id, projectId: row.project_id, buildingId: row.building_id, floorId: row.floor_id,
        configurationName: row.configuration_name, bedroomCount: row.bedroom_count,
        carpetAreaMin: row.carpet_area_min, carpetAreaMax: row.carpet_area_max,
        areaUnit: row.area_unit, priceMin: row.price_min, priceMax: row.price_max,
        priceCurrency: row.price_currency, availabilityStatus: row.availability_status,
        sourceText: row.source_text, verificationStatus: row.verification_status, notes: row.notes
      })) });
    }

    if (req.method === 'GET' && req.query?.resource === 'buildings') {
      const projectId = typeof req.query?.projectId === 'string' ? req.query.projectId : '';
      if (!/^prj-[A-Za-z0-9-]{10,80}$/.test(projectId)) {
        return respond(res, 400, { success: false, message: 'A valid project ID is required.' });
      }
      const result = await pool.query(
        'SELECT * FROM project_buildings WHERE project_id = $1 ORDER BY building_name ASC LIMIT 200',
        [projectId]
      );
      return respond(res, 200, {
        success: true,
        count: result.rows.length,
        buildings: result.rows.map(row => ({
          id: row.id, projectId: row.project_id, buildingName: row.building_name,
          buildingCode: row.building_code, buildingType: row.building_type,
          constructionStatus: row.construction_status, totalFloorCount: row.total_floor_count,
          groundFloorIncluded: row.ground_floor_included, basementLevels: row.basement_levels,
          podiumLevels: row.podium_levels, possessionDate: row.possession_date,
          possessionText: row.possession_text, reraRegistrationNo: row.rera_registration_no,
          notes: row.notes, verificationStatus: row.verification_status
        }))
      });
    }

    if (req.method === 'GET' && req.query?.resource === 'floors') {
      const projectId = typeof req.query?.projectId === 'string' ? req.query.projectId : '';
      const buildingId = Number(req.query?.buildingId);
      if (!/^prj-[A-Za-z0-9-]{10,80}$/.test(projectId) || !Number.isSafeInteger(buildingId) || buildingId < 1) {
        return respond(res, 400, { success: false, message: 'A valid project and building are required.' });
      }
      const result = await pool.query(
        `SELECT f.* FROM project_floors f
         INNER JOIN project_buildings b ON b.id = f.building_id
         WHERE b.project_id = $1 AND b.id = $2
         ORDER BY f.floor_number NULLS LAST, f.floor_label ASC LIMIT 500`,
        [projectId, buildingId]
      );
      return respond(res, 200, { success: true, count: result.rows.length, floors: result.rows.map(row => ({
        id: row.id, buildingId: row.building_id, floorNumber: row.floor_number,
        floorLabel: row.floor_label, floorType: row.floor_type,
        isHabitable: row.is_habitable, notes: row.notes
      })) });
    }

    if (req.method === 'GET') {
      const result = await pool.query(`
        SELECT *
        FROM projects
        ORDER BY updated_at DESC, name ASC
        LIMIT 500
      `);

      return respond(res, 200, {
        success: true,
        count: result.rows.length,
        projects: result.rows.map(toPublicShape)
      });
    }

    let body = req.body;

    if (typeof body === 'string') {
      try {
        body = JSON.parse(body);
      } catch {
        return respond(res, 400, {
          success: false,
          message: 'Request body must be valid JSON.'
        });
      }
    }

    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return respond(res, 400, {
        success: false,
        message: 'Request body must be a JSON object.'
      });
    }

    if (req.method === 'POST' && req.query?.resource === 'redevelopment-inventory') {
      const c=body.component;
      if(!c||typeof c!=='object'||Array.isArray(c))return respond(res,400,{success:false,message:'An inventory component object is required.'});
      const projectId=typeof c.projectId==='string'?c.projectId:'';
      if(!/^prj-[A-Za-z0-9-]{10,80}$/.test(projectId))return respond(res,400,{success:false,message:'A valid project ID is required.'});
      const type=c.componentType||'rehabilitation';
      if(!['rehabilitation','free_sale','commercial_rehabilitation','amenity','other'].includes(type))throw new Error('Inventory component type is invalid.');
      const status=c.inventoryStatus||'planned';
      if(!['planned','under_approval','approved','under_construction','completed','allotted','sold','handed_over','on_hold','cancelled'].includes(status))throw new Error('Inventory status is invalid.');
      const verification=c.verificationStatus||'unverified';
      if(!['unverified','reported','document_verified','government_record_verified','disputed'].includes(verification))throw new Error('Verification status is invalid.');
      const unit=c.areaUnit||'sq_ft';
      if(!['sq_ft','sq_m','sq_yd','other'].includes(unit))throw new Error('Area unit is invalid.');
      const num=(v,label)=>{if(v===''||v===undefined||v===null)return null;const n=Number(v);if(!Number.isFinite(n)||n<0)throw new Error(label+' must be a non-negative number.');return n;};
      const count=(v)=>{const n=num(v,'Unit count');if(n!==null&&!Number.isInteger(n))throw new Error('Unit count must be a whole number.');return n;};
      const min=num(c.carpetAreaMin,'Minimum carpet area'),max=num(c.carpetAreaMax,'Maximum carpet area');
      if(min!==null&&max!==null&&max<min)throw new Error('Maximum carpet area cannot be less than minimum carpet area.');
      const result=await pool.query(
        `INSERT INTO project_redevelopment_inventory_components
         (project_id,component_type,building_name,wing_name,unit_type,unit_count,carpet_area_min,carpet_area_max,area_unit,
          inventory_status,rera_phase_number,source_document_refs,verification_status,notes)
         SELECT p.id,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'[]'::jsonb,$12,$13
         FROM projects p WHERE p.id=$1 RETURNING id`,
        [projectId,type,optionalText(c.buildingName,'Building',255),optionalText(c.wingName,'Wing',100),
         optionalText(c.unitType,'Unit type / configuration',150),count(c.unitCount),min,max,unit,status,
         optionalText(c.reraPhaseNumber,'MahaRERA phase number',100),verification,optionalText(c.notes,'Notes / source reference',10000)]
      );
      if(!result.rowCount)return respond(res,404,{success:false,message:'Project not found.'});
      return respond(res,201,{success:true,message:'Redevelopment inventory component saved.',id:result.rows[0].id});
    }

    if (req.method === 'POST' && req.query?.resource === 'redevelopment-members') {
      const m=body.member;
      if(!m||typeof m!=='object'||Array.isArray(m))return respond(res,400,{success:false,message:'A member object is required.'});
      const projectId=typeof m.projectId==='string'?m.projectId:'';
      if(!/^prj-[A-Za-z0-9-]{10,80}$/.test(projectId))return respond(res,400,{success:false,message:'A valid project ID is required.'});
      const memberName=optionalText(m.memberName,'Member name',255);
      if(!memberName)return respond(res,400,{success:false,message:'Member name as recorded is required.'});
      const entitlement=m.entitlementType||'rehabilitation';
      if(!['rehabilitation','commercial_rehabilitation','eligible_other','ineligible','disputed'].includes(entitlement))throw new Error('Entitlement type is invalid.');
      const paaa=m.paaaStatus||'unknown';
      if(!['unknown','not_started','draft','executed','registered','disputed','not_applicable'].includes(paaa))throw new Error('PAAA status is invalid.');
      const possession=m.possessionStatus||'not_started';
      if(!['not_started','transit','allotted','possession_offered','possessed','disputed'].includes(possession))throw new Error('Possession status is invalid.');
      const verification=m.verificationStatus||'unverified';
      if(!['unverified','reported','document_verified','government_record_verified','disputed'].includes(verification))throw new Error('Verification status is invalid.');
      const areaUnit=m.existingAreaUnit||'sq_ft';
      if(!['sq_ft','sq_m','sq_yd','other'].includes(areaUnit))throw new Error('Existing area unit is invalid.');
      const numeric=(value,label)=>{if(value===''||value===undefined||value===null)return null;const n=Number(value);if(!Number.isFinite(n)||n<0)throw new Error(label+' must be a non-negative number.');return n;};
      const contactId=optionalText(m.contactId,'Contact ID',100);
      if(contactId){
        const contact=await pool.query('SELECT id FROM contacts WHERE id=$1',[contactId]);
        if(!contact.rowCount)return respond(res,400,{success:false,message:'The linked CRM contact was not found. Leave Contact ID blank if no contact is linked.'});
      }
      const result=await pool.query(
        `INSERT INTO project_redevelopment_members
         (project_id,contact_id,member_name_as_recorded,existing_building_name,existing_wing,existing_flat_number,existing_carpet_area,existing_area_unit,
          entitlement_type,proposed_building_name,proposed_wing,proposed_flat_number,proposed_carpet_area,corpus_amount,monthly_transit_rent,
          shifting_allowance,paaa_status,possession_status,verification_status,notes)
         SELECT p.id,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20
         FROM projects p WHERE p.id=$1 RETURNING id`,
        [projectId,contactId,memberName,optionalText(m.existingBuildingName,'Existing building',255),optionalText(m.existingWing,'Existing wing',100),
         optionalText(m.existingFlatNumber,'Existing flat number',100),numeric(m.existingCarpetArea,'Existing carpet area'),areaUnit,entitlement,
         optionalText(m.proposedBuildingName,'Proposed building',255),optionalText(m.proposedWing,'Proposed wing',100),
         optionalText(m.proposedFlatNumber,'Proposed flat number',100),numeric(m.proposedCarpetArea,'Proposed carpet area'),
         numeric(m.corpusAmount,'Corpus amount'),numeric(m.monthlyTransitRent,'Monthly transit rent'),numeric(m.shiftingAllowance,'Shifting allowance'),
         paaa,possession,verification,optionalText(m.notes,'Notes',10000)]
      );
      if(!result.rowCount)return respond(res,404,{success:false,message:'Project not found.'});
      return respond(res,201,{success:true,message:'Society member record saved.',id:result.rows[0].id});
    }

    if (req.method === 'POST' && req.query?.resource === 'redevelopment-profile') {
      const p = body.profile;
      if (!p || typeof p !== 'object' || Array.isArray(p)) return respond(res,400,{success:false,message:'A redevelopment profile object is required.'});
      const projectId=typeof p.projectId==='string'?p.projectId:'';
      if (!/^prj-[A-Za-z0-9-]{10,80}$/.test(projectId)) return respond(res,400,{success:false,message:'A valid project ID is required.'});
      const project=await pool.query('SELECT name FROM projects WHERE id=$1',[projectId]);
      if(!project.rowCount)return respond(res,404,{success:false,message:'Project not found.'});
      const type=p.redevelopmentType||'society_redevelopment';
      if(!['society_redevelopment','sra_redevelopment','cluster_redevelopment','mhada_redevelopment','government_authority_redevelopment','other_redevelopment'].includes(type))throw new Error('Redevelopment type is invalid.');
      const approval=p.approvalStatus||'unknown';
      if(!['unknown','proposed','in_progress','partially_approved','approved','disputed','on_hold'].includes(approval))throw new Error('Approval status is invalid.');
      const paaa=p.paaaStatus||null;
      if(paaa!==null&&!['not_started','draft','executed','registered','disputed','not_applicable'].includes(paaa))throw new Error('PAAA status is invalid.');
      const frequency=p.transitRentFrequency||null;
      if(frequency!==null&&!['monthly','quarterly','annual','one_time','other'].includes(frequency))throw new Error('Transit rent frequency is invalid.');
      const numeric=(value,label,integer=false)=>{if(value===''||value===undefined||value===null)return null;const n=Number(value);if(!Number.isFinite(n)||n<0||(integer&&!Number.isInteger(n)))throw new Error(label+' must be a non-negative '+(integer?'whole number':'number')+'.');return n;};
      const date=(value,label)=>{if(!value)return null;if(!/^\d{4}-\d{2}-\d{2}$/.test(value)||Number.isNaN(Date.parse(value)))throw new Error(label+' must be a valid date.');return value;};
      const vals=[
        projectId,project.rows[0].name,type,optionalText(p.societyName,'Society name',255),optionalText(p.societyRegistrationNumber,'Society registration number',150),
        date(p.societyRegistrationDate,'Society registration date'),optionalText(p.existingDeveloperName,'Existing developer',255),optionalText(p.proposedDeveloperName,'Proposed developer',255),
        numeric(p.existingBuildingCount,'Existing building count',true),numeric(p.existingWingCount,'Existing wing count',true),numeric(p.existingMemberCount,'Existing member count',true),numeric(p.consentedMemberCount,'Consented member count',true),
        numeric(p.rehabilitationUnitsCount,'Rehabilitation units',true),numeric(p.freeSaleUnitsCount,'Free-sale units',true),numeric(p.transitRentAmount,'Transit rent'),
        frequency,numeric(p.corpusAmount,'Corpus amount'),numeric(p.shiftingCharges,'Shifting charges'),optionalText(p.transitAccommodationDetails,'Transit accommodation details',5000),
        date(p.developmentAgreementDate,'Development Agreement date'),optionalText(p.developmentAgreementReference,'Development Agreement reference',150),paaa,
        optionalText(p.mahareraNumber,'MahaRERA number',100),approval,optionalText(p.notes,'Notes',10000)
      ];
      const result=await pool.query(
        `INSERT INTO project_redevelopment_profiles
        (project_id,project_title,redevelopment_type,society_name,society_registration_number,society_registration_date,existing_developer_name,proposed_developer_name,existing_building_count,existing_wing_count,existing_member_count,consented_member_count,rehabilitation_units_count,free_sale_units_count,transit_rent_amount,transit_rent_frequency,corpus_amount,shifting_charges,transit_accommodation_details,development_agreement_date,development_agreement_reference,paaa_status,maharera_number,approval_status,notes)
        VALUES (${vals.map((_,i)=>'
      const d = body.document;
      if (!d || typeof d !== 'object' || Array.isArray(d)) return respond(res, 400, { success: false, message: 'A document object is required.' });
      const projectId = typeof d.projectId === 'string' ? d.projectId : '';
      if (!/^prj-[A-Za-z0-9-]{10,80}$/.test(projectId)) return respond(res, 400, { success: false, message: 'A valid project ID is required.' });
      const category = d.category || 'other';
      const categories = ['society_resolution','society_registration','member_consent','developer_appointment','title_document','property_card','seven_twelve_extract','survey_plan','architect_report','feasibility_report','development_agreement','paaa','power_of_attorney','approval_application','approval_order','maharera','transit_rent','handover','other'];
      if (!categories.includes(category)) throw new Error('Document category is invalid.');
      const verificationStatus = d.verificationStatus || 'unverified';
      if (!['unverified','reported','document_verified','government_record_verified','disputed'].includes(verificationStatus)) throw new Error('Verification status is invalid.');
      const date = optionalText(d.documentDate, 'Document date', 10);
      if (date && (!/^\\d{4}-\\d{2}-\\d{2}$/.test(date) || Number.isNaN(Date.parse(date)))) throw new Error('Document date must be a valid YYYY-MM-DD date.');
      const linkedId = (value,label) => { if(value===''||value===undefined||value===null)return null; const n=Number(value); if(!Number.isSafeInteger(n)||n<1)throw new Error(label+' must be a valid record ID.'); return n; };
      const memberRecordId=linkedId(d.memberRecordId,'Member record ID');
      const approvalRecordId=linkedId(d.approvalRecordId,'Approval record ID');
      const verifiedByContactId=optionalText(d.verifiedByContactId,'Verifier Contact ID',100);
      if(memberRecordId){const q=await pool.query('SELECT id FROM project_redevelopment_members WHERE id=$1 AND project_id=$2',[memberRecordId,projectId]);if(!q.rowCount)return respond(res,400,{success:false,message:'Linked member record does not belong to this project.'});}
      if(approvalRecordId){const q=await pool.query('SELECT id FROM project_redevelopment_approvals WHERE id=$1 AND project_id=$2',[approvalRecordId,projectId]);if(!q.rowCount)return respond(res,400,{success:false,message:'Linked approval record does not belong to this project.'});}
      if(verifiedByContactId){const q=await pool.query('SELECT id FROM contacts WHERE id=$1',[verifiedByContactId]);if(!q.rowCount)return respond(res,400,{success:false,message:'Verifier Contact ID was not found.'});}
      const result = await pool.query(
        `INSERT INTO project_redevelopment_documents
         (project_id, member_record_id, approval_record_id, document_category, document_title, document_reference, document_date,
          issuing_authority, storage_reference, verification_status, verified_by_contact_id, notes)
         SELECT p.id, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12 FROM projects p WHERE p.id = $1 RETURNING *`,
        [projectId, memberRecordId, approvalRecordId, category, requiredText(d.title, 'Document title', 255),
         optionalText(d.reference, 'Document reference', 255), date,
         optionalText(d.issuingAuthority, 'Issuing authority', 255),
         optionalText(d.storageReference, 'Storage reference', 2000), verificationStatus, verifiedByContactId,
         optionalText(d.notes, 'Notes', 5000)]
      );
      if (!result.rowCount) return respond(res, 404, { success: false, message: 'Project was not found.' });
      const row = result.rows[0];
      return respond(res, 201, { success: true, message: 'Project document reference saved.', document: {
        id: row.id, projectId: row.project_id, memberRecordId: row.member_record_id,
        approvalRecordId: row.approval_record_id, category: row.document_category, title: row.document_title,
        reference: row.document_reference, documentDate: row.document_date, issuingAuthority: row.issuing_authority,
        storageReference: row.storage_reference, verificationStatus: row.verification_status,
        verifiedByContactId: row.verified_by_contact_id, notes: row.notes
      }});
    }

    if (req.method === 'POST' && req.query?.resource === 'maharera') {
      const m = body.registration;
      if (!m || typeof m !== 'object' || Array.isArray(m)) return respond(res, 400, { success: false, message: 'A MahaRERA registration object is required.' });
      const projectId = typeof m.projectId === 'string' ? m.projectId : '';
      if (!/^prj-[A-Za-z0-9-]{10,80}$/.test(projectId)) return respond(res, 400, { success: false, message: 'A valid project ID is required.' });
      const status = m.status || 'not_started';
      if (!['not_started','preparation','submitted','under_review','query_raised','resubmission_required','approved','rejected','expired','not_applicable','disputed','on_hold'].includes(status)) throw new Error('MahaRERA status is invalid.');
      const verificationStatus = m.verificationStatus || 'unverified';
      if (!['unverified','reported','document_verified','government_record_verified','disputed'].includes(verificationStatus)) throw new Error('Verification status is invalid.');
      const responsibleContactId = optionalText(a.responsibleContactId, 'Responsible Contact ID', 128);
      if (responsibleContactId) {
        const contact = await pool.query('SELECT id FROM contacts WHERE id = $1', [responsibleContactId]);
        if (!contact.rowCount) throw new Error('Responsible CRM Contact ID was not found.');
      }
      let sourceDocumentRefs = [];
      if (a.sourceDocumentRefs !== undefined && a.sourceDocumentRefs !== null && a.sourceDocumentRefs !== '') {
        const rawRefs = Array.isArray(a.sourceDocumentRefs) ? a.sourceDocumentRefs : String(a.sourceDocumentRefs).split(/\\r?\\n/);
        if (rawRefs.length > 50 || rawRefs.some(ref => typeof ref !== 'string' || !ref.trim() || ref.trim().length > 500)) {
          throw new Error('Enter up to 50 valid source document references, one per line.');
        }
        sourceDocumentRefs = [...new Set(rawRefs.map(ref => ref.trim()))];
      }
      const dateValue = (value, field) => {
        const date = optionalText(value, field, 10);
        if (date && (!/^\\d{4}-\\d{2}-\\d{2}$/.test(date) || Number.isNaN(Date.parse(date)))) throw new Error(field + ' must be a valid YYYY-MM-DD date.');
        return date;
      };
      const result = await pool.query(
        `INSERT INTO project_redevelopment_approvals
         (project_id, approval_category, approval_name, issuing_authority, application_reference,
          application_date, approval_reference, approval_date, expiry_date, status, conditions,
          source_document_refs, verification_status, notes)
         SELECT p.id, 'maharera', $2, $3, $4, $5, $6, $7, $8, $9, $10, '[]'::jsonb, $11, $12
         FROM projects p WHERE p.id = $1 RETURNING *`,
        [projectId, requiredText(m.name || 'MahaRERA Registration', 'Registration name', 255),
         optionalText(m.authority || 'Maharashtra Real Estate Regulatory Authority', 'Issuing authority', 255),
         optionalText(m.applicationReference, 'Application reference', 255),
         dateValue(m.applicationDate, 'Application date'), optionalText(m.registrationNumber, 'Registration number', 100),
         dateValue(m.registrationDate, 'Registration date'), dateValue(m.expiryDate, 'Expiry date'),
         status, optionalText(m.conditions, 'Conditions', 5000), verificationStatus, optionalText(m.notes, 'Notes', 5000)]
      );
      if (!result.rowCount) return respond(res, 404, { success: false, message: 'Project was not found.' });
      const row = result.rows[0];
      return respond(res, 201, { success: true, message: 'MahaRERA register entry saved.', registration: {
        id: row.id, projectId: row.project_id, name: row.approval_name, authority: row.issuing_authority,
        applicationReference: row.application_reference, applicationDate: row.application_date,
        registrationNumber: row.approval_reference, registrationDate: row.approval_date,
        expiryDate: row.expiry_date, status: row.status, verificationStatus: row.verification_status, notes: row.notes
      }});
    }

    if (req.method === 'GET' && req.query?.resource === 'approvals') {
      const projectId = typeof req.query?.projectId === 'string' ? req.query.projectId : '';
      if (!/^prj-[A-Za-z0-9-]{10,80}$/.test(projectId)) return respond(res, 400, { success: false, message: 'A valid project ID is required.' });
      const result = await pool.query(
        `SELECT * FROM project_redevelopment_approvals WHERE project_id = $1 AND approval_category <> 'maharera'
         ORDER BY approval_date DESC NULLS LAST, created_at DESC LIMIT 500`, [projectId]
      );
      return respond(res, 200, { success: true, count: result.rows.length, approvals: result.rows.map(row => ({
        id: row.id, category: row.approval_category, name: row.approval_name, authority: row.issuing_authority,
        applicationReference: row.application_reference, applicationDate: row.application_date,
        approvalReference: row.approval_reference, approvalDate: row.approval_date, expiryDate: row.expiry_date,
        status: row.status, conditions: row.conditions, responsibleContactId: row.responsible_contact_id,
        sourceDocumentRefs: row.source_document_refs || [], verificationStatus: row.verification_status, notes: row.notes
      })) });
    }

    if (req.method === 'POST' && req.query?.resource === 'approvals') {
      const a = body.approval;
      if (!a || typeof a !== 'object' || Array.isArray(a)) return respond(res, 400, { success: false, message: 'An approval object is required.' });
      const projectId = typeof a.projectId === 'string' ? a.projectId : '';
      if (!/^prj-[A-Za-z0-9-]{10,80}$/.test(projectId)) return respond(res, 400, { success: false, message: 'A valid project ID is required.' });
      const categories = ['society_resolution','member_consent','society_registration','deemed_conveyance','land_title','property_card_7_12','dp_remark','cfo_noc','fire_noc','environmental_clearance','tree_authority','traffic_noc','airport_noc','heritage_noc','crz_clearance','slum_rehabilitation_authority','mhada_approval','municipal_approval','building_proposal','ioA','cc','plinth_cc','oc','development_agreement','paaa','other'];
      if (!categories.includes(a.category)) throw new Error('Approval category is invalid.');
      const status = a.status || 'not_started';
      if (!['not_started','preparation','submitted','under_review','query_raised','resubmission_required','approved','rejected','expired','not_applicable','disputed','on_hold'].includes(status)) throw new Error('Approval status is invalid.');
      const verificationStatus = a.verificationStatus || 'unverified';
      if (!['unverified','reported','document_verified','government_record_verified','disputed'].includes(verificationStatus)) throw new Error('Verification status is invalid.');
      const responsibleContactId = optionalText(a.responsibleContactId, 'Responsible Contact ID', 128);
      if (responsibleContactId) {
        const contact = await pool.query('SELECT id FROM contacts WHERE id = $1', [responsibleContactId]);
        if (!contact.rowCount) throw new Error('Responsible CRM Contact ID was not found.');
      }
      let sourceDocumentRefs = [];
      if (a.sourceDocumentRefs !== undefined && a.sourceDocumentRefs !== null && a.sourceDocumentRefs !== '') {
        const rawRefs = Array.isArray(a.sourceDocumentRefs) ? a.sourceDocumentRefs : String(a.sourceDocumentRefs).split(/\\r?\\n/);
        if (rawRefs.length > 50 || rawRefs.some(ref => typeof ref !== 'string' || !ref.trim() || ref.trim().length > 500)) {
          throw new Error('Enter up to 50 valid source document references, one per line.');
        }
        sourceDocumentRefs = [...new Set(rawRefs.map(ref => ref.trim()))];
      }
      const dateValue = (value, field) => {
        const date = optionalText(value, field, 10);
        if (date && (!/^\\d{4}-\\d{2}-\\d{2}$/.test(date) || Number.isNaN(Date.parse(date)))) throw new Error(field + ' must be a valid YYYY-MM-DD date.');
        return date;
      };
      const result = await pool.query(
        `INSERT INTO project_redevelopment_approvals
         (project_id, approval_category, approval_name, issuing_authority, application_reference,
          application_date, approval_reference, approval_date, expiry_date, status, conditions,
          responsible_contact_id, source_document_refs, verification_status, notes)
         SELECT p.id, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13::jsonb, $14, $15
         FROM projects p WHERE p.id = $1 RETURNING *`,
        [projectId, a.category, requiredText(a.name, 'Approval name', 255),
         optionalText(a.authority, 'Issuing authority', 255), optionalText(a.applicationReference, 'Application reference', 255),
         dateValue(a.applicationDate, 'Application date'), optionalText(a.approvalReference, 'Approval reference', 255),
         dateValue(a.approvalDate, 'Approval date'), dateValue(a.expiryDate, 'Expiry date'), status,
         optionalText(a.conditions, 'Conditions', 5000), responsibleContactId, JSON.stringify(sourceDocumentRefs),
         verificationStatus, optionalText(a.notes, 'Notes', 5000)]
      );
      if (!result.rowCount) return respond(res, 404, { success: false, message: 'Project was not found.' });
      const row = result.rows[0];
      return respond(res, 201, { success: true, message: 'Approval record saved.', approval: {
        id: row.id, projectId: row.project_id, category: row.approval_category, name: row.approval_name,
        authority: row.issuing_authority, applicationReference: row.application_reference, applicationDate: row.application_date,
        approvalReference: row.approval_reference, approvalDate: row.approval_date, expiryDate: row.expiry_date,
        status: row.status, conditions: row.conditions, responsibleContactId: row.responsible_contact_id,
        sourceDocumentRefs: row.source_document_refs || [], verificationStatus: row.verification_status, notes: row.notes
      }});
    }

    if (req.method === 'POST' && req.query?.resource === 'amenities') {
      const a = body.amenity;
      if (!a || typeof a !== 'object' || Array.isArray(a)) {
        return respond(res, 400, { success: false, message: 'An amenity object is required.' });
      }
      const projectId = typeof a.projectId === 'string' ? a.projectId : '';
      const buildingId = a.buildingId === '' || a.buildingId === undefined || a.buildingId === null ? null : Number(a.buildingId);
      if (!/^prj-[A-Za-z0-9-]{10,80}$/.test(projectId) ||
          (buildingId !== null && (!Number.isSafeInteger(buildingId) || buildingId < 1))) {
        return respond(res, 400, { success: false, message: 'Project or building selection is invalid.' });
      }
      const amenityName = requiredText(a.amenityName, 'Amenity name', 255);
      const verificationStatus = a.verificationStatus || 'unverified';
      if (!['unverified','reported','document_verified','government_record_verified','disputed'].includes(verificationStatus)) {
        throw new Error('Verification status is invalid.');
      }
      const category = optionalText(a.amenityCategory, 'Amenity category', 100);
      const locationDescription = optionalText(a.locationDescription, 'Amenity location', 255);
      const sourceText = optionalText(a.sourceText, 'Source text', 5000);
      const notes = optionalText(a.notes, 'Notes', 5000);
      let result;
      if (buildingId === null) {
        result = await pool.query(
          `INSERT INTO project_amenities
           (project_id, building_id, amenity_name, amenity_category, location_description, source_text, verification_status, notes)
           SELECT p.id, NULL, $2, $3, $4, $5, $6, $7 FROM projects p WHERE p.id = $1
           RETURNING *`,
          [projectId, amenityName, category, locationDescription, sourceText, verificationStatus, notes]
        );
      } else {
        result = await pool.query(
          `INSERT INTO project_amenities
           (project_id, building_id, amenity_name, amenity_category, location_description, source_text, verification_status, notes)
           SELECT b.project_id, b.id, $3, $4, $5, $6, $7, $8
           FROM project_buildings b WHERE b.id = $1 AND b.project_id = $2
           RETURNING *`,
          [buildingId, projectId, amenityName, category, locationDescription, sourceText, verificationStatus, notes]
        );
      }
      if (!result.rowCount) return respond(res, 404, { success: false, message: 'Project or selected building was not found.' });
      const row = result.rows[0];
      return respond(res, 201, { success: true, message: 'Amenity saved.', amenity: {
        id: row.id, projectId: row.project_id, buildingId: row.building_id,
        amenityName: row.amenity_name, amenityCategory: row.amenity_category,
        locationDescription: row.location_description, sourceText: row.source_text,
        verificationStatus: row.verification_status, notes: row.notes
      }});
    }

    if (req.method === 'POST' && req.query?.resource === 'unit-configurations') {
      const u = body.configuration;
      if (!u || typeof u !== 'object' || Array.isArray(u)) {
        return respond(res, 400, { success: false, message: 'A unit configuration object is required.' });
      }
      const projectId = typeof u.projectId === 'string' ? u.projectId : '';
      const buildingId = u.buildingId === '' || u.buildingId === undefined || u.buildingId === null ? null : Number(u.buildingId);
      const floorId = u.floorId === '' || u.floorId === undefined || u.floorId === null ? null : Number(u.floorId);
      if (!/^prj-[A-Za-z0-9-]{10,80}$/.test(projectId) ||
          (buildingId !== null && (!Number.isSafeInteger(buildingId) || buildingId < 1)) ||
          (floorId !== null && (!Number.isSafeInteger(floorId) || floorId < 1))) {
        return respond(res, 400, { success: false, message: 'Project, building or floor selection is invalid.' });
      }
      const configurationName = requiredText(u.configurationName, 'Configuration name', 100);
      const bedroomCount = optionalNumber(u.bedroomCount, 'Bedroom count', 0, 20);
      const areaMin = optionalNumber(u.carpetAreaMin, 'Carpet area', 0, 10000000);
      const areaMax = optionalNumber(u.carpetAreaMax, 'Carpet area', 0, 10000000);
      const priceMin = optionalNumber(u.priceMin, 'Price', 0, 1000000000000);
      const priceMax = optionalNumber(u.priceMax, 'Price', 0, 1000000000000);
      if (areaMin !== null && areaMax !== null && areaMax < areaMin) throw new Error('Maximum carpet area cannot be less than minimum carpet area.');
      if (priceMin !== null && priceMax !== null && priceMax < priceMin) throw new Error('Maximum price cannot be less than minimum price.');
      const areaUnit = optionalText(u.areaUnit || 'sq_ft', 'Area unit', 20);
      const priceCurrency = optionalText(u.priceCurrency || 'INR', 'Price currency', 3);
      if (!/^[A-Z]{3}$/.test(priceCurrency)) throw new Error('Price currency must be a 3-letter currency code.');
      const availabilityStatus = u.availabilityStatus || 'unknown';
      if (!['unknown','available','limited','sold_out','not_launched','on_hold'].includes(availabilityStatus)) throw new Error('Availability status is invalid.');
      const verificationStatus = u.verificationStatus || 'unverified';
      if (!['unverified','reported','document_verified','government_record_verified','disputed'].includes(verificationStatus)) throw new Error('Verification status is invalid.');
      if (buildingId !== null) {
        const building = await pool.query('SELECT id FROM project_buildings WHERE id = $1 AND project_id = $2', [buildingId, projectId]);
        if (!building.rowCount) return respond(res, 404, { success: false, message: 'Selected building does not belong to this project.' });
      }
      if (floorId !== null) {
        const floor = await pool.query(
          `SELECT f.id FROM project_floors f
           INNER JOIN project_buildings b ON b.id = f.building_id
           WHERE f.id = $1 AND b.project_id = $2 AND ($3::bigint IS NULL OR b.id = $3)`,
          [floorId, projectId, buildingId]
        );
        if (!floor.rowCount) return respond(res, 404, { success: false, message: 'Selected floor does not belong to the selected project and building.' });
      }
      const result = await pool.query(
        `INSERT INTO project_unit_configurations
          (project_id, building_id, floor_id, configuration_name, bedroom_count,
           carpet_area_min, carpet_area_max, area_unit, price_min, price_max,
           price_currency, availability_status, source_text, verification_status, notes)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
         RETURNING *`,
        [projectId, buildingId, floorId, configurationName, bedroomCount,
         areaMin, areaMax, areaUnit, priceMin, priceMax, priceCurrency,
         availabilityStatus, optionalText(u.sourceText,'Source text',5000),
         verificationStatus, optionalText(u.notes,'Notes',5000)]
      );
      const row = result.rows[0];
      return respond(res, 201, { success: true, message: 'Unit configuration saved.', configuration: {
        id: row.id, projectId: row.project_id, buildingId: row.building_id, floorId: row.floor_id,
        configurationName: row.configuration_name, bedroomCount: row.bedroom_count,
        carpetAreaMin: row.carpet_area_min, carpetAreaMax: row.carpet_area_max,
        areaUnit: row.area_unit, priceMin: row.price_min, priceMax: row.price_max,
        priceCurrency: row.price_currency, availabilityStatus: row.availability_status,
        sourceText: row.source_text, verificationStatus: row.verification_status, notes: row.notes
      }});
    }

    if (req.method === 'POST' && req.query?.resource === 'buildings') {
      const b = body.building;
      if (!b || typeof b !== 'object' || Array.isArray(b)) {
        return respond(res, 400, { success: false, message: 'A building object is required.' });
      }
      const projectId = typeof b.projectId === 'string' ? b.projectId : '';
      if (!/^prj-[A-Za-z0-9-]{10,80}$/.test(projectId)) {
        return respond(res, 400, { success: false, message: 'A valid project ID is required.' });
      }
      const buildingName = requiredText(b.buildingName, 'Building name', 255);
      const buildingType = b.buildingType || 'tower';
      const constructionStatus = b.constructionStatus || 'unknown';
      const verificationStatus = b.verificationStatus || 'unverified';
      if (!['tower','wing','block','phase','other'].includes(buildingType)) throw new Error('Building type is invalid.');
      if (!['unknown','planning','upcoming','under_construction','ready','completed','on_hold'].includes(constructionStatus)) throw new Error('Construction status is invalid.');
      if (!['unverified','reported','document_verified','government_record_verified','disputed'].includes(verificationStatus)) throw new Error('Verification status is invalid.');
      const integerOrNull = (value, field, max = 300) => {
        if (value === '' || value === undefined || value === null) return null;
        const n = Number(value);
        if (!Number.isInteger(n) || n < 0 || n > max) throw new Error(field + ' must be a whole number between 0 and ' + max + '.');
        return n;
      };
      const totalFloorCount = integerOrNull(b.totalFloorCount, 'Total floors');
      const basementLevels = integerOrNull(b.basementLevels, 'Basement levels');
      const podiumLevels = integerOrNull(b.podiumLevels, 'Podium levels');
      const possessionDate = optionalText(b.possessionDate, 'Possession date', 10);
      if (possessionDate && !/^\d{4}-\d{2}-\d{2}$/.test(possessionDate)) throw new Error('Possession date must use YYYY-MM-DD.');
      const result = await pool.query(
        `INSERT INTO project_buildings
          (project_id, building_name, building_code, building_type, construction_status,
           total_floor_count, ground_floor_included, basement_levels, podium_levels,
           possession_date, possession_text, rera_registration_no, notes, verification_status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
         RETURNING *`,
        [projectId, buildingName, optionalText(b.buildingCode,'Building code',80), buildingType,
         constructionStatus, totalFloorCount, b.groundFloorIncluded !== false, basementLevels,
         podiumLevels, possessionDate, optionalText(b.possessionText,'Possession text',120),
         optionalText(b.reraRegistrationNo,'RERA registration number',100),
         optionalText(b.notes,'Notes',5000), verificationStatus]
      );
      const row = result.rows[0];
      return respond(res, 201, { success: true, message: 'Building saved.', building: {
        id: row.id, projectId: row.project_id, buildingName: row.building_name,
        buildingCode: row.building_code, buildingType: row.building_type,
        constructionStatus: row.construction_status, totalFloorCount: row.total_floor_count,
        groundFloorIncluded: row.ground_floor_included, basementLevels: row.basement_levels,
        podiumLevels: row.podium_levels, possessionDate: row.possession_date,
        possessionText: row.possession_text, reraRegistrationNo: row.rera_registration_no,
        notes: row.notes, verificationStatus: row.verification_status
      }});
    }

    if (req.method === 'POST' && req.query?.resource === 'floors') {
      const f = body.floor;
      if (!f || typeof f !== 'object' || Array.isArray(f)) return respond(res, 400, { success: false, message: 'A floor object is required.' });
      const projectId = typeof f.projectId === 'string' ? f.projectId : '';
      const buildingId = Number(f.buildingId);
      if (!/^prj-[A-Za-z0-9-]{10,80}$/.test(projectId) || !Number.isSafeInteger(buildingId) || buildingId < 1) {
        return respond(res, 400, { success: false, message: 'A valid project and building are required.' });
      }
      const floorLabel = requiredText(f.floorLabel, 'Floor label', 100);
      const floorNumber = f.floorNumber === '' || f.floorNumber === undefined || f.floorNumber === null ? null : Number(f.floorNumber);
      if (floorNumber !== null && (!Number.isInteger(floorNumber) || floorNumber < -20 || floorNumber > 300)) throw new Error('Floor number must be a whole number between -20 and 300.');
      const floorType = f.floorType || 'habitable';
      if (!['basement','ground','podium','habitable','terrace','mechanical','amenity','other'].includes(floorType)) throw new Error('Floor type is invalid.');
      if (f.isHabitable !== undefined && typeof f.isHabitable !== 'boolean') throw new Error('Habitable must be true or false.');
      const result = await pool.query(
        `INSERT INTO project_floors (building_id, floor_number, floor_label, floor_type, is_habitable, notes)
         SELECT b.id, $3, $4, $5, $6, $7 FROM project_buildings b
         WHERE b.id = $1 AND b.project_id = $2
         RETURNING *`,
        [buildingId, projectId, floorNumber, floorLabel, floorType, f.isHabitable !== false, optionalText(f.notes,'Notes',3000)]
      );
      if (!result.rowCount) return respond(res, 404, { success: false, message: 'Building not found under this project.' });
      const row = result.rows[0];
      return respond(res, 201, { success: true, message: 'Floor saved.', floor: {
        id: row.id, buildingId: row.building_id, floorNumber: row.floor_number,
        floorLabel: row.floor_label, floorType: row.floor_type,
        isHabitable: row.is_habitable, notes: row.notes
      }});
    }

    if (req.method === 'POST') {
      const project = validateProject(body.project, false);
      const id = `prj-${randomUUID()}`;
      const columns = Object.keys(project);
      const values = Object.values(project);
      const placeholders = values.map((_, i) => `$${i + 1}`);

      const result = await pool.query(
        `INSERT INTO projects (id, ${columns.join(', ')})
         VALUES ($${values.length + 1}, ${placeholders.join(', ')})
         RETURNING *`,
        [...values, id]
      );

      return respond(res, 201, {
        success: true,
        message: 'Project created.',
        project: toPublicShape(result.rows[0])
      });
    }

    const id = typeof req.query?.id === 'string' ? req.query.id : '';
    if (!/^prj-[A-Za-z0-9-]{10,80}$/.test(id)) {
      return respond(res, 400, {
        success: false,
        message: 'A valid project ID is required in the URL.'
      });
    }

    const project = validateProject(body.project, true);
    const columns = Object.keys(project);

    if (!columns.length) {
      return respond(res, 400, {
        success: false,
        message: 'Provide at least one project field to update.'
      });
    }

    const values = Object.values(project);
    const assignments = columns.map(
      (column, i) => `${column} = $${i + 1}`
    );
    values.push(id);

    const result = await pool.query(
      `UPDATE projects
       SET ${assignments.join(', ')}, updated_at = CURRENT_TIMESTAMP
       WHERE id = $${values.length}
       RETURNING *`,
      values
    );

    if (!result.rowCount) {
      return respond(res, 404, {
        success: false,
        message: 'Project not found.'
      });
    }

    return respond(res, 200, {
      success: true,
      message: 'Project updated. Individual property details were not changed.',
      project: toPublicShape(result.rows[0])
    });
  } catch (error) {
    if (error instanceof Error && /required|must be|invalid|too long|valid list/i.test(error.message)) {
      return respond(res, 400, {
        success: false,
        message: error.message
      });
    }

    console.error('Project API error:', error?.message || 'Unknown error');
    return respond(res, 500, {
      success: false,
      message: 'Project operation failed. Check the server logs.'
    });
  }
}
+(i+1)).join(',')})
        ON CONFLICT (project_id) DO UPDATE SET
        project_title=EXCLUDED.project_title,redevelopment_type=EXCLUDED.redevelopment_type,society_name=EXCLUDED.society_name,
        society_registration_number=EXCLUDED.society_registration_number,society_registration_date=EXCLUDED.society_registration_date,
        existing_developer_name=EXCLUDED.existing_developer_name,proposed_developer_name=EXCLUDED.proposed_developer_name,
        existing_building_count=EXCLUDED.existing_building_count,existing_wing_count=EXCLUDED.existing_wing_count,
        existing_member_count=EXCLUDED.existing_member_count,consented_member_count=EXCLUDED.consented_member_count,
        rehabilitation_units_count=EXCLUDED.rehabilitation_units_count,free_sale_units_count=EXCLUDED.free_sale_units_count,
        transit_rent_amount=EXCLUDED.transit_rent_amount,transit_rent_frequency=EXCLUDED.transit_rent_frequency,
        corpus_amount=EXCLUDED.corpus_amount,shifting_charges=EXCLUDED.shifting_charges,
        transit_accommodation_details=EXCLUDED.transit_accommodation_details,development_agreement_date=EXCLUDED.development_agreement_date,
        development_agreement_reference=EXCLUDED.development_agreement_reference,paaa_status=EXCLUDED.paaa_status,
        maharera_number=EXCLUDED.maharera_number,approval_status=EXCLUDED.approval_status,notes=EXCLUDED.notes,updated_at=CURRENT_TIMESTAMP
        RETURNING id`,vals);
      return respond(res,200,{success:true,message:'Redevelopment profile saved.',id:result.rows[0].id});
    }

    if (req.method === 'POST' && req.query?.resource === 'redevelopment-milestones') {
      const m=body.milestone;
      if(!m||typeof m!=='object'||Array.isArray(m))return respond(res,400,{success:false,message:'A milestone object is required.'});
      const projectId=typeof m.projectId==='string'?m.projectId:'';
      if(!/^prj-[A-Za-z0-9-]{10,80}$/.test(projectId))return respond(res,400,{success:false,message:'A valid project ID is required.'});
      const name=requiredText(m.milestoneName,'Milestone name',255);
      const workstream=m.workstream||'general';
      if(!['society','legal','land_title','approvals','finance','vacating','demolition','construction','rehabilitation','free_sale','handover','maharera','general'].includes(workstream))throw new Error('Milestone workstream is invalid.');
      const status=m.status||'not_started';
      if(!['not_started','planned','in_progress','blocked','completed','cancelled','on_hold'].includes(status))throw new Error('Milestone status is invalid.');
      const progress=Number(m.progressPercentage||0);
      if(!Number.isFinite(progress)||progress<0||progress>100)throw new Error('Progress must be between 0 and 100.');
      const date=(value,label)=>{if(!value)return null;if(!/^\d{4}-\d{2}-\d{2}$/.test(value)||Number.isNaN(Date.parse(value)))throw new Error(label+' must be a valid date.');return value;};
      const start=date(m.plannedStartDate,'Planned start'),due=date(m.plannedCompletionDate,'Planned completion');
      if(start&&due&&due<start)throw new Error('Planned completion cannot be before planned start.');
      const result=await pool.query(
        `INSERT INTO project_redevelopment_milestones (project_id,milestone_name,workstream,status,planned_start_date,planned_completion_date,progress_percentage,blocker_details,notes)
         SELECT p.id,$2,$3,$4,$5,$6,$7,$8,$9 FROM projects p WHERE p.id=$1 RETURNING id`,
        [projectId,name,workstream,status,start,due,progress,optionalText(m.blockerDetails,'Blocker details',5000),optionalText(m.notes,'Notes',5000)]
      );
      if(!result.rowCount)return respond(res,404,{success:false,message:'Project not found.'});
      return respond(res,201,{success:true,message:'Redevelopment milestone saved.',id:result.rows[0].id});
    }

    if (req.method === 'POST' && req.query?.resource === 'documents') {
      const d = body.document;
      if (!d || typeof d !== 'object' || Array.isArray(d)) return respond(res, 400, { success: false, message: 'A document object is required.' });
      const projectId = typeof d.projectId === 'string' ? d.projectId : '';
      if (!/^prj-[A-Za-z0-9-]{10,80}$/.test(projectId)) return respond(res, 400, { success: false, message: 'A valid project ID is required.' });
      const category = d.category || 'other';
      const categories = ['society_resolution','society_registration','member_consent','developer_appointment','title_document','property_card','seven_twelve_extract','survey_plan','architect_report','feasibility_report','development_agreement','paaa','power_of_attorney','approval_application','approval_order','maharera','transit_rent','handover','other'];
      if (!categories.includes(category)) throw new Error('Document category is invalid.');
      const verificationStatus = d.verificationStatus || 'unverified';
      if (!['unverified','reported','document_verified','government_record_verified','disputed'].includes(verificationStatus)) throw new Error('Verification status is invalid.');
      const date = optionalText(d.documentDate, 'Document date', 10);
      if (date && (!/^\\d{4}-\\d{2}-\\d{2}$/.test(date) || Number.isNaN(Date.parse(date)))) throw new Error('Document date must be a valid YYYY-MM-DD date.');
      const result = await pool.query(
        `INSERT INTO project_redevelopment_documents
         (project_id, document_category, document_title, document_reference, document_date,
          issuing_authority, storage_reference, verification_status, notes)
         SELECT p.id, $2, $3, $4, $5, $6, $7, $8, $9 FROM projects p WHERE p.id = $1 RETURNING *`,
        [projectId, category, requiredText(d.title, 'Document title', 255),
         optionalText(d.reference, 'Document reference', 255), date,
         optionalText(d.issuingAuthority, 'Issuing authority', 255),
         optionalText(d.storageReference, 'Storage reference', 2000), verificationStatus,
         optionalText(d.notes, 'Notes', 5000)]
      );
      if (!result.rowCount) return respond(res, 404, { success: false, message: 'Project was not found.' });
      const row = result.rows[0];
      return respond(res, 201, { success: true, message: 'Project document reference saved.', document: {
        id: row.id, projectId: row.project_id, category: row.document_category, title: row.document_title,
        reference: row.document_reference, documentDate: row.document_date, issuingAuthority: row.issuing_authority,
        storageReference: row.storage_reference, verificationStatus: row.verification_status, notes: row.notes
      }});
    }

    if (req.method === 'POST' && req.query?.resource === 'maharera') {
      const m = body.registration;
      if (!m || typeof m !== 'object' || Array.isArray(m)) return respond(res, 400, { success: false, message: 'A MahaRERA registration object is required.' });
      const projectId = typeof m.projectId === 'string' ? m.projectId : '';
      if (!/^prj-[A-Za-z0-9-]{10,80}$/.test(projectId)) return respond(res, 400, { success: false, message: 'A valid project ID is required.' });
      const status = m.status || 'not_started';
      if (!['not_started','preparation','submitted','under_review','query_raised','resubmission_required','approved','rejected','expired','not_applicable','disputed','on_hold'].includes(status)) throw new Error('MahaRERA status is invalid.');
      const verificationStatus = m.verificationStatus || 'unverified';
      if (!['unverified','reported','document_verified','government_record_verified','disputed'].includes(verificationStatus)) throw new Error('Verification status is invalid.');
      const responsibleContactId = optionalText(a.responsibleContactId, 'Responsible Contact ID', 128);
      if (responsibleContactId) {
        const contact = await pool.query('SELECT id FROM contacts WHERE id = $1', [responsibleContactId]);
        if (!contact.rowCount) throw new Error('Responsible CRM Contact ID was not found.');
      }
      let sourceDocumentRefs = [];
      if (a.sourceDocumentRefs !== undefined && a.sourceDocumentRefs !== null && a.sourceDocumentRefs !== '') {
        const rawRefs = Array.isArray(a.sourceDocumentRefs) ? a.sourceDocumentRefs : String(a.sourceDocumentRefs).split(/\\r?\\n/);
        if (rawRefs.length > 50 || rawRefs.some(ref => typeof ref !== 'string' || !ref.trim() || ref.trim().length > 500)) {
          throw new Error('Enter up to 50 valid source document references, one per line.');
        }
        sourceDocumentRefs = [...new Set(rawRefs.map(ref => ref.trim()))];
      }
      const dateValue = (value, field) => {
        const date = optionalText(value, field, 10);
        if (date && (!/^\\d{4}-\\d{2}-\\d{2}$/.test(date) || Number.isNaN(Date.parse(date)))) throw new Error(field + ' must be a valid YYYY-MM-DD date.');
        return date;
      };
      const result = await pool.query(
        `INSERT INTO project_redevelopment_approvals
         (project_id, approval_category, approval_name, issuing_authority, application_reference,
          application_date, approval_reference, approval_date, expiry_date, status, conditions,
          source_document_refs, verification_status, notes)
         SELECT p.id, 'maharera', $2, $3, $4, $5, $6, $7, $8, $9, $10, '[]'::jsonb, $11, $12
         FROM projects p WHERE p.id = $1 RETURNING *`,
        [projectId, requiredText(m.name || 'MahaRERA Registration', 'Registration name', 255),
         optionalText(m.authority || 'Maharashtra Real Estate Regulatory Authority', 'Issuing authority', 255),
         optionalText(m.applicationReference, 'Application reference', 255),
         dateValue(m.applicationDate, 'Application date'), optionalText(m.registrationNumber, 'Registration number', 100),
         dateValue(m.registrationDate, 'Registration date'), dateValue(m.expiryDate, 'Expiry date'),
         status, optionalText(m.conditions, 'Conditions', 5000), verificationStatus, optionalText(m.notes, 'Notes', 5000)]
      );
      if (!result.rowCount) return respond(res, 404, { success: false, message: 'Project was not found.' });
      const row = result.rows[0];
      return respond(res, 201, { success: true, message: 'MahaRERA register entry saved.', registration: {
        id: row.id, projectId: row.project_id, name: row.approval_name, authority: row.issuing_authority,
        applicationReference: row.application_reference, applicationDate: row.application_date,
        registrationNumber: row.approval_reference, registrationDate: row.approval_date,
        expiryDate: row.expiry_date, status: row.status, verificationStatus: row.verification_status, notes: row.notes
      }});
    }

    if (req.method === 'GET' && req.query?.resource === 'approvals') {
      const projectId = typeof req.query?.projectId === 'string' ? req.query.projectId : '';
      if (!/^prj-[A-Za-z0-9-]{10,80}$/.test(projectId)) return respond(res, 400, { success: false, message: 'A valid project ID is required.' });
      const result = await pool.query(
        `SELECT * FROM project_redevelopment_approvals WHERE project_id = $1 AND approval_category <> 'maharera'
         ORDER BY approval_date DESC NULLS LAST, created_at DESC LIMIT 500`, [projectId]
      );
      return respond(res, 200, { success: true, count: result.rows.length, approvals: result.rows.map(row => ({
        id: row.id, category: row.approval_category, name: row.approval_name, authority: row.issuing_authority,
        applicationReference: row.application_reference, applicationDate: row.application_date,
        approvalReference: row.approval_reference, approvalDate: row.approval_date, expiryDate: row.expiry_date,
        status: row.status, conditions: row.conditions, responsibleContactId: row.responsible_contact_id,
        sourceDocumentRefs: row.source_document_refs || [], verificationStatus: row.verification_status, notes: row.notes
      })) });
    }

    if (req.method === 'POST' && req.query?.resource === 'approvals') {
      const a = body.approval;
      if (!a || typeof a !== 'object' || Array.isArray(a)) return respond(res, 400, { success: false, message: 'An approval object is required.' });
      const projectId = typeof a.projectId === 'string' ? a.projectId : '';
      if (!/^prj-[A-Za-z0-9-]{10,80}$/.test(projectId)) return respond(res, 400, { success: false, message: 'A valid project ID is required.' });
      const categories = ['society_resolution','member_consent','society_registration','deemed_conveyance','land_title','property_card_7_12','dp_remark','cfo_noc','fire_noc','environmental_clearance','tree_authority','traffic_noc','airport_noc','heritage_noc','crz_clearance','slum_rehabilitation_authority','mhada_approval','municipal_approval','building_proposal','ioA','cc','plinth_cc','oc','development_agreement','paaa','other'];
      if (!categories.includes(a.category)) throw new Error('Approval category is invalid.');
      const status = a.status || 'not_started';
      if (!['not_started','preparation','submitted','under_review','query_raised','resubmission_required','approved','rejected','expired','not_applicable','disputed','on_hold'].includes(status)) throw new Error('Approval status is invalid.');
      const verificationStatus = a.verificationStatus || 'unverified';
      if (!['unverified','reported','document_verified','government_record_verified','disputed'].includes(verificationStatus)) throw new Error('Verification status is invalid.');
      const responsibleContactId = optionalText(a.responsibleContactId, 'Responsible Contact ID', 128);
      if (responsibleContactId) {
        const contact = await pool.query('SELECT id FROM contacts WHERE id = $1', [responsibleContactId]);
        if (!contact.rowCount) throw new Error('Responsible CRM Contact ID was not found.');
      }
      let sourceDocumentRefs = [];
      if (a.sourceDocumentRefs !== undefined && a.sourceDocumentRefs !== null && a.sourceDocumentRefs !== '') {
        const rawRefs = Array.isArray(a.sourceDocumentRefs) ? a.sourceDocumentRefs : String(a.sourceDocumentRefs).split(/\\r?\\n/);
        if (rawRefs.length > 50 || rawRefs.some(ref => typeof ref !== 'string' || !ref.trim() || ref.trim().length > 500)) {
          throw new Error('Enter up to 50 valid source document references, one per line.');
        }
        sourceDocumentRefs = [...new Set(rawRefs.map(ref => ref.trim()))];
      }
      const dateValue = (value, field) => {
        const date = optionalText(value, field, 10);
        if (date && (!/^\\d{4}-\\d{2}-\\d{2}$/.test(date) || Number.isNaN(Date.parse(date)))) throw new Error(field + ' must be a valid YYYY-MM-DD date.');
        return date;
      };
      const result = await pool.query(
        `INSERT INTO project_redevelopment_approvals
         (project_id, approval_category, approval_name, issuing_authority, application_reference,
          application_date, approval_reference, approval_date, expiry_date, status, conditions,
          responsible_contact_id, source_document_refs, verification_status, notes)
         SELECT p.id, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13::jsonb, $14, $15
         FROM projects p WHERE p.id = $1 RETURNING *`,
        [projectId, a.category, requiredText(a.name, 'Approval name', 255),
         optionalText(a.authority, 'Issuing authority', 255), optionalText(a.applicationReference, 'Application reference', 255),
         dateValue(a.applicationDate, 'Application date'), optionalText(a.approvalReference, 'Approval reference', 255),
         dateValue(a.approvalDate, 'Approval date'), dateValue(a.expiryDate, 'Expiry date'), status,
         optionalText(a.conditions, 'Conditions', 5000), responsibleContactId, JSON.stringify(sourceDocumentRefs),
         verificationStatus, optionalText(a.notes, 'Notes', 5000)]
      );
      if (!result.rowCount) return respond(res, 404, { success: false, message: 'Project was not found.' });
      const row = result.rows[0];
      return respond(res, 201, { success: true, message: 'Approval record saved.', approval: {
        id: row.id, projectId: row.project_id, category: row.approval_category, name: row.approval_name,
        authority: row.issuing_authority, applicationReference: row.application_reference, applicationDate: row.application_date,
        approvalReference: row.approval_reference, approvalDate: row.approval_date, expiryDate: row.expiry_date,
        status: row.status, conditions: row.conditions, responsibleContactId: row.responsible_contact_id,
        sourceDocumentRefs: row.source_document_refs || [], verificationStatus: row.verification_status, notes: row.notes
      }});
    }

    if (req.method === 'POST' && req.query?.resource === 'amenities') {
      const a = body.amenity;
      if (!a || typeof a !== 'object' || Array.isArray(a)) {
        return respond(res, 400, { success: false, message: 'An amenity object is required.' });
      }
      const projectId = typeof a.projectId === 'string' ? a.projectId : '';
      const buildingId = a.buildingId === '' || a.buildingId === undefined || a.buildingId === null ? null : Number(a.buildingId);
      if (!/^prj-[A-Za-z0-9-]{10,80}$/.test(projectId) ||
          (buildingId !== null && (!Number.isSafeInteger(buildingId) || buildingId < 1))) {
        return respond(res, 400, { success: false, message: 'Project or building selection is invalid.' });
      }
      const amenityName = requiredText(a.amenityName, 'Amenity name', 255);
      const verificationStatus = a.verificationStatus || 'unverified';
      if (!['unverified','reported','document_verified','government_record_verified','disputed'].includes(verificationStatus)) {
        throw new Error('Verification status is invalid.');
      }
      const category = optionalText(a.amenityCategory, 'Amenity category', 100);
      const locationDescription = optionalText(a.locationDescription, 'Amenity location', 255);
      const sourceText = optionalText(a.sourceText, 'Source text', 5000);
      const notes = optionalText(a.notes, 'Notes', 5000);
      let result;
      if (buildingId === null) {
        result = await pool.query(
          `INSERT INTO project_amenities
           (project_id, building_id, amenity_name, amenity_category, location_description, source_text, verification_status, notes)
           SELECT p.id, NULL, $2, $3, $4, $5, $6, $7 FROM projects p WHERE p.id = $1
           RETURNING *`,
          [projectId, amenityName, category, locationDescription, sourceText, verificationStatus, notes]
        );
      } else {
        result = await pool.query(
          `INSERT INTO project_amenities
           (project_id, building_id, amenity_name, amenity_category, location_description, source_text, verification_status, notes)
           SELECT b.project_id, b.id, $3, $4, $5, $6, $7, $8
           FROM project_buildings b WHERE b.id = $1 AND b.project_id = $2
           RETURNING *`,
          [buildingId, projectId, amenityName, category, locationDescription, sourceText, verificationStatus, notes]
        );
      }
      if (!result.rowCount) return respond(res, 404, { success: false, message: 'Project or selected building was not found.' });
      const row = result.rows[0];
      return respond(res, 201, { success: true, message: 'Amenity saved.', amenity: {
        id: row.id, projectId: row.project_id, buildingId: row.building_id,
        amenityName: row.amenity_name, amenityCategory: row.amenity_category,
        locationDescription: row.location_description, sourceText: row.source_text,
        verificationStatus: row.verification_status, notes: row.notes
      }});
    }

    if (req.method === 'POST' && req.query?.resource === 'unit-configurations') {
      const u = body.configuration;
      if (!u || typeof u !== 'object' || Array.isArray(u)) {
        return respond(res, 400, { success: false, message: 'A unit configuration object is required.' });
      }
      const projectId = typeof u.projectId === 'string' ? u.projectId : '';
      const buildingId = u.buildingId === '' || u.buildingId === undefined || u.buildingId === null ? null : Number(u.buildingId);
      const floorId = u.floorId === '' || u.floorId === undefined || u.floorId === null ? null : Number(u.floorId);
      if (!/^prj-[A-Za-z0-9-]{10,80}$/.test(projectId) ||
          (buildingId !== null && (!Number.isSafeInteger(buildingId) || buildingId < 1)) ||
          (floorId !== null && (!Number.isSafeInteger(floorId) || floorId < 1))) {
        return respond(res, 400, { success: false, message: 'Project, building or floor selection is invalid.' });
      }
      const configurationName = requiredText(u.configurationName, 'Configuration name', 100);
      const bedroomCount = optionalNumber(u.bedroomCount, 'Bedroom count', 0, 20);
      const areaMin = optionalNumber(u.carpetAreaMin, 'Carpet area', 0, 10000000);
      const areaMax = optionalNumber(u.carpetAreaMax, 'Carpet area', 0, 10000000);
      const priceMin = optionalNumber(u.priceMin, 'Price', 0, 1000000000000);
      const priceMax = optionalNumber(u.priceMax, 'Price', 0, 1000000000000);
      if (areaMin !== null && areaMax !== null && areaMax < areaMin) throw new Error('Maximum carpet area cannot be less than minimum carpet area.');
      if (priceMin !== null && priceMax !== null && priceMax < priceMin) throw new Error('Maximum price cannot be less than minimum price.');
      const areaUnit = optionalText(u.areaUnit || 'sq_ft', 'Area unit', 20);
      const priceCurrency = optionalText(u.priceCurrency || 'INR', 'Price currency', 3);
      if (!/^[A-Z]{3}$/.test(priceCurrency)) throw new Error('Price currency must be a 3-letter currency code.');
      const availabilityStatus = u.availabilityStatus || 'unknown';
      if (!['unknown','available','limited','sold_out','not_launched','on_hold'].includes(availabilityStatus)) throw new Error('Availability status is invalid.');
      const verificationStatus = u.verificationStatus || 'unverified';
      if (!['unverified','reported','document_verified','government_record_verified','disputed'].includes(verificationStatus)) throw new Error('Verification status is invalid.');
      if (buildingId !== null) {
        const building = await pool.query('SELECT id FROM project_buildings WHERE id = $1 AND project_id = $2', [buildingId, projectId]);
        if (!building.rowCount) return respond(res, 404, { success: false, message: 'Selected building does not belong to this project.' });
      }
      if (floorId !== null) {
        const floor = await pool.query(
          `SELECT f.id FROM project_floors f
           INNER JOIN project_buildings b ON b.id = f.building_id
           WHERE f.id = $1 AND b.project_id = $2 AND ($3::bigint IS NULL OR b.id = $3)`,
          [floorId, projectId, buildingId]
        );
        if (!floor.rowCount) return respond(res, 404, { success: false, message: 'Selected floor does not belong to the selected project and building.' });
      }
      const result = await pool.query(
        `INSERT INTO project_unit_configurations
          (project_id, building_id, floor_id, configuration_name, bedroom_count,
           carpet_area_min, carpet_area_max, area_unit, price_min, price_max,
           price_currency, availability_status, source_text, verification_status, notes)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
         RETURNING *`,
        [projectId, buildingId, floorId, configurationName, bedroomCount,
         areaMin, areaMax, areaUnit, priceMin, priceMax, priceCurrency,
         availabilityStatus, optionalText(u.sourceText,'Source text',5000),
         verificationStatus, optionalText(u.notes,'Notes',5000)]
      );
      const row = result.rows[0];
      return respond(res, 201, { success: true, message: 'Unit configuration saved.', configuration: {
        id: row.id, projectId: row.project_id, buildingId: row.building_id, floorId: row.floor_id,
        configurationName: row.configuration_name, bedroomCount: row.bedroom_count,
        carpetAreaMin: row.carpet_area_min, carpetAreaMax: row.carpet_area_max,
        areaUnit: row.area_unit, priceMin: row.price_min, priceMax: row.price_max,
        priceCurrency: row.price_currency, availabilityStatus: row.availability_status,
        sourceText: row.source_text, verificationStatus: row.verification_status, notes: row.notes
      }});
    }

    if (req.method === 'POST' && req.query?.resource === 'buildings') {
      const b = body.building;
      if (!b || typeof b !== 'object' || Array.isArray(b)) {
        return respond(res, 400, { success: false, message: 'A building object is required.' });
      }
      const projectId = typeof b.projectId === 'string' ? b.projectId : '';
      if (!/^prj-[A-Za-z0-9-]{10,80}$/.test(projectId)) {
        return respond(res, 400, { success: false, message: 'A valid project ID is required.' });
      }
      const buildingName = requiredText(b.buildingName, 'Building name', 255);
      const buildingType = b.buildingType || 'tower';
      const constructionStatus = b.constructionStatus || 'unknown';
      const verificationStatus = b.verificationStatus || 'unverified';
      if (!['tower','wing','block','phase','other'].includes(buildingType)) throw new Error('Building type is invalid.');
      if (!['unknown','planning','upcoming','under_construction','ready','completed','on_hold'].includes(constructionStatus)) throw new Error('Construction status is invalid.');
      if (!['unverified','reported','document_verified','government_record_verified','disputed'].includes(verificationStatus)) throw new Error('Verification status is invalid.');
      const integerOrNull = (value, field, max = 300) => {
        if (value === '' || value === undefined || value === null) return null;
        const n = Number(value);
        if (!Number.isInteger(n) || n < 0 || n > max) throw new Error(field + ' must be a whole number between 0 and ' + max + '.');
        return n;
      };
      const totalFloorCount = integerOrNull(b.totalFloorCount, 'Total floors');
      const basementLevels = integerOrNull(b.basementLevels, 'Basement levels');
      const podiumLevels = integerOrNull(b.podiumLevels, 'Podium levels');
      const possessionDate = optionalText(b.possessionDate, 'Possession date', 10);
      if (possessionDate && !/^\d{4}-\d{2}-\d{2}$/.test(possessionDate)) throw new Error('Possession date must use YYYY-MM-DD.');
      const result = await pool.query(
        `INSERT INTO project_buildings
          (project_id, building_name, building_code, building_type, construction_status,
           total_floor_count, ground_floor_included, basement_levels, podium_levels,
           possession_date, possession_text, rera_registration_no, notes, verification_status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
         RETURNING *`,
        [projectId, buildingName, optionalText(b.buildingCode,'Building code',80), buildingType,
         constructionStatus, totalFloorCount, b.groundFloorIncluded !== false, basementLevels,
         podiumLevels, possessionDate, optionalText(b.possessionText,'Possession text',120),
         optionalText(b.reraRegistrationNo,'RERA registration number',100),
         optionalText(b.notes,'Notes',5000), verificationStatus]
      );
      const row = result.rows[0];
      return respond(res, 201, { success: true, message: 'Building saved.', building: {
        id: row.id, projectId: row.project_id, buildingName: row.building_name,
        buildingCode: row.building_code, buildingType: row.building_type,
        constructionStatus: row.construction_status, totalFloorCount: row.total_floor_count,
        groundFloorIncluded: row.ground_floor_included, basementLevels: row.basement_levels,
        podiumLevels: row.podium_levels, possessionDate: row.possession_date,
        possessionText: row.possession_text, reraRegistrationNo: row.rera_registration_no,
        notes: row.notes, verificationStatus: row.verification_status
      }});
    }

    if (req.method === 'POST' && req.query?.resource === 'floors') {
      const f = body.floor;
      if (!f || typeof f !== 'object' || Array.isArray(f)) return respond(res, 400, { success: false, message: 'A floor object is required.' });
      const projectId = typeof f.projectId === 'string' ? f.projectId : '';
      const buildingId = Number(f.buildingId);
      if (!/^prj-[A-Za-z0-9-]{10,80}$/.test(projectId) || !Number.isSafeInteger(buildingId) || buildingId < 1) {
        return respond(res, 400, { success: false, message: 'A valid project and building are required.' });
      }
      const floorLabel = requiredText(f.floorLabel, 'Floor label', 100);
      const floorNumber = f.floorNumber === '' || f.floorNumber === undefined || f.floorNumber === null ? null : Number(f.floorNumber);
      if (floorNumber !== null && (!Number.isInteger(floorNumber) || floorNumber < -20 || floorNumber > 300)) throw new Error('Floor number must be a whole number between -20 and 300.');
      const floorType = f.floorType || 'habitable';
      if (!['basement','ground','podium','habitable','terrace','mechanical','amenity','other'].includes(floorType)) throw new Error('Floor type is invalid.');
      if (f.isHabitable !== undefined && typeof f.isHabitable !== 'boolean') throw new Error('Habitable must be true or false.');
      const result = await pool.query(
        `INSERT INTO project_floors (building_id, floor_number, floor_label, floor_type, is_habitable, notes)
         SELECT b.id, $3, $4, $5, $6, $7 FROM project_buildings b
         WHERE b.id = $1 AND b.project_id = $2
         RETURNING *`,
        [buildingId, projectId, floorNumber, floorLabel, floorType, f.isHabitable !== false, optionalText(f.notes,'Notes',3000)]
      );
      if (!result.rowCount) return respond(res, 404, { success: false, message: 'Building not found under this project.' });
      const row = result.rows[0];
      return respond(res, 201, { success: true, message: 'Floor saved.', floor: {
        id: row.id, buildingId: row.building_id, floorNumber: row.floor_number,
        floorLabel: row.floor_label, floorType: row.floor_type,
        isHabitable: row.is_habitable, notes: row.notes
      }});
    }

    if (req.method === 'POST') {
      const project = validateProject(body.project, false);
      const id = `prj-${randomUUID()}`;
      const columns = Object.keys(project);
      const values = Object.values(project);
      const placeholders = values.map((_, i) => `$${i + 1}`);

      const result = await pool.query(
        `INSERT INTO projects (id, ${columns.join(', ')})
         VALUES ($${values.length + 1}, ${placeholders.join(', ')})
         RETURNING *`,
        [...values, id]
      );

      return respond(res, 201, {
        success: true,
        message: 'Project created.',
        project: toPublicShape(result.rows[0])
      });
    }

    const id = typeof req.query?.id === 'string' ? req.query.id : '';
    if (!/^prj-[A-Za-z0-9-]{10,80}$/.test(id)) {
      return respond(res, 400, {
        success: false,
        message: 'A valid project ID is required in the URL.'
      });
    }

    const project = validateProject(body.project, true);
    const columns = Object.keys(project);

    if (!columns.length) {
      return respond(res, 400, {
        success: false,
        message: 'Provide at least one project field to update.'
      });
    }

    const values = Object.values(project);
    const assignments = columns.map(
      (column, i) => `${column} = $${i + 1}`
    );
    values.push(id);

    const result = await pool.query(
      `UPDATE projects
       SET ${assignments.join(', ')}, updated_at = CURRENT_TIMESTAMP
       WHERE id = $${values.length}
       RETURNING *`,
      values
    );

    if (!result.rowCount) {
      return respond(res, 404, {
        success: false,
        message: 'Project not found.'
      });
    }

    return respond(res, 200, {
      success: true,
      message: 'Project updated. Individual property details were not changed.',
      project: toPublicShape(result.rows[0])
    });
  } catch (error) {
    if (error instanceof Error && /required|must be|invalid|too long|valid list/i.test(error.message)) {
      return respond(res, 400, {
        success: false,
        message: error.message
      });
    }

    console.error('Project API error:', error?.message || 'Unknown error');
    return respond(res, 500, {
      success: false,
      message: 'Project operation failed. Check the server logs.'
    });
  }
}
