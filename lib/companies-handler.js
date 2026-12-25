/**
 * PFRE Company 360° API — tenant-scoped legal business entity registry.
 * Requires companies.view/create/update/delete permissions in the RBAC catalogue.
 * Does not expose global communication endpoint matches.
 */
import { randomUUID } from 'node:crypto';
import { getPool } from './db/pool.js';
import { getTenantContext } from './auth/tenant-context.js';
import { withTenantQuery, setTenantContextInTransaction } from './db/tenant-transaction.js';
import { requirePermission, permissionErrorResponse } from './auth/permissions.js';

const pool = getPool();
const ENTITY_TYPES = new Set([
  'sole_proprietorship','partnership','llp','opc','private_limited','public_limited',
  'section_8','trust','society','cooperative','huf','government','psu','ngo','association','other'
]);
const STATUSES = new Set(['active','inactive','dissolved','under_liquidation','unknown']);
const REGISTRATION_STATUSES = new Set(['unverified','verified','expired','cancelled','under_review','not_applicable']);
const ORIGINS = new Set([
  'https://www.propertyfinderrealestate.com',
  'https://propertyfinderrealestate.com',
  'https://pfre-website.vercel.app',
  ...(process.env.ALLOWED_ORIGINS || '').split(',').map(v => v.trim()).filter(Boolean)
]);

function headers(res) {
  res.setHeader('Cache-Control','no-store, private');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Vary','Origin');
}
function originAllowed(req,res) {
  const origin=req.headers.origin;
  if (origin && !ORIGINS.has(origin)) {
    res.status(403).json({success:false,error:'Origin not permitted.'});
    return false;
  }
  if (origin) {
    res.setHeader('Access-Control-Allow-Origin',origin);
    res.setHeader('Access-Control-Allow-Credentials','true');
  }
  res.setHeader('Access-Control-Allow-Methods','GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers','Content-Type');
  return true;
}
function parseBody(body) {
  if (typeof body==='string') {
    try { return JSON.parse(body); } catch { throw new Error('Request body must be valid JSON.'); }
  }
  if (!body || typeof body!=='object' || Array.isArray(body)) throw new Error('A JSON object is required.');
  return body;
}
function text(value,field,max=255,required=false) {
  if (value===undefined || value===null || value==='') {
    if (required) throw new Error(field+' is required.');
    return null;
  }
  if (typeof value!=='string' || value.trim().length>max) throw new Error(field+' is invalid or too long.');
  const v=value.trim();
  if (required && !v) throw new Error(field+' is required.');
  return v || null;
}
function validateCompany(input,partial=false) {
  if (!input || typeof input!=='object' || Array.isArray(input)) throw new Error('A company object is required.');
  const out={};
  const fields=[
    ['legal_name','legalName',255,true],['trade_name','tradeName',255,false],
    ['short_name','shortName',100,false],['jurisdiction','jurisdiction',120,false],
    ['website','website',500,false],['industry_code','industryCode',80,false],
    ['business_description','businessDescription',10000,false],
    ['source_reference','sourceReference',500,false],['notes','notes',10000,false]
  ];
  for (const [column,key,max,required] of fields) {
    if (partial && !(key in input)) continue;
    out[column]=text(input[key],key,max,required && !partial);
  }
  if (!partial || 'entityType' in input) {
    if (!ENTITY_TYPES.has(input.entityType)) throw new Error('Select a valid legal entity type.');
    out.entity_type=input.entityType;
  }
  if (!partial || 'businessStatus' in input) {
    const status=input.businessStatus || (partial ? null : 'active');
    if (status!==null && !STATUSES.has(status)) throw new Error('Select a valid business status.');
    out.business_status=status;
  }
  if (!partial || 'incorporationDate' in input) {
    const value=text(input.incorporationDate,'incorporationDate',10,false);
    if (value && !/^\\d{4}-\\d{2}-\\d{2}$/.test(value)) throw new Error('Incorporation date must use YYYY-MM-DD.');
    out.incorporation_date=value;
  }
  if (!partial || 'registeredAddress' in input) {
    const address=input.registeredAddress ?? {};
    if (!address || typeof address!=='object' || Array.isArray(address)) throw new Error('Registered address must be an object.');
    if (JSON.stringify(address).length>12000) throw new Error('Registered address is too large.');
    out.registered_address=address;
  }
  if (!partial || 'formerNames' in input) {
    const names=input.formerNames ?? [];
    if (!Array.isArray(names) || names.length>50 || names.some(v=>typeof v!=='string'||!v.trim()||v.length>255)) throw new Error('Former names must be a list of up to 50 names.');
    out.former_names=[...new Set(names.map(v=>v.trim()))];
  }
  return out;
}
function validateRegistrations(input) {
  if (input===undefined) return [];
  if (!Array.isArray(input) || input.length>50) throw new Error('Registrations must be a list of up to 50 records.');
  return input.map((r)=>{
    if (!r || typeof r!=='object' || Array.isArray(r)) throw new Error('Invalid registration record.');
    const type=text(r.registrationType,'registrationType',60,true);
    const number=text(r.registrationNumber,'registrationNumber',160,true);
    const status=r.status || 'unverified';
    if (!REGISTRATION_STATUSES.has(status)) throw new Error('Invalid registration verification status.');
    return {
      registration_type:type, registration_number:number,
      jurisdiction:text(r.jurisdiction,'jurisdiction',160),
      state_code:text(r.stateCode,'stateCode',10),
      issued_on:text(r.issuedOn,'issuedOn',10),
      expires_on:text(r.expiresOn,'expiresOn',10),
      status, verification_source:text(r.verificationSource,'verificationSource',500),
      document_ref:text(r.documentRef,'documentRef',2000),
      notes:text(r.notes,'notes',5000)
    };
  });
}
function shape(row) {
  return {
    id:row.id, legalName:row.legal_name, tradeName:row.trade_name,
    shortName:row.short_name, entityType:row.entity_type,
    businessStatus:row.business_status, incorporationDate:row.incorporation_date,
    jurisdiction:row.jurisdiction, website:row.website, industryCode:row.industry_code,
    businessDescription:row.business_description, registeredAddress:row.registered_address||{},
    formerNames:row.former_names||[], sourceReference:row.source_reference, notes:row.notes,
    registrations:row.registrations||[], branches:row.branches||[],
    contactCount:Number(row.contact_count||0), projectCount:Number(row.project_count||0),
    createdAt:row.created_at, updatedAt:row.updated_at
  };
}
const SELECT_COMPANIES = `
 SELECT c.*,
   COALESCE((SELECT jsonb_agg(jsonb_build_object(
     'id',r.id,'registrationType',r.registration_type,'registrationNumber',r.registration_number,
     'jurisdiction',r.jurisdiction,'stateCode',r.state_code,'issuedOn',r.issued_on,
     'expiresOn',r.expires_on,'status',r.status,'verifiedAt',r.verified_at,
     'verificationSource',r.verification_source,'documentRef',r.document_ref,'notes',r.notes
   ) ORDER BY r.created_at DESC) FROM company_registrations r
     WHERE r.organization_id=c.organization_id AND r.company_id=c.id AND r.deleted_at IS NULL),'[]'::jsonb) AS registrations,
   COALESCE((SELECT jsonb_agg(jsonb_build_object(
     'id',b.id,'branchId',br.id,'branchCode',br.branch_code,'name',br.name,
     'branchRole',b.branch_role,'validFrom',b.valid_from,'validTo',b.valid_to
   ) ORDER BY br.name) FROM company_branch_links b JOIN branches br
     ON br.organization_id=b.organization_id AND br.id=b.branch_id
     WHERE b.organization_id=c.organization_id AND b.company_id=c.id AND b.valid_to IS NULL),'[]'::jsonb) AS branches,
   (SELECT count(*) FROM contact_company_links l WHERE l.organization_id=c.organization_id AND l.company_id=c.id AND l.deleted_at IS NULL) AS contact_count,
   (SELECT count(*) FROM project_company_links l WHERE l.organization_id=c.organization_id AND l.company_id=c.id AND l.deleted_at IS NULL) AS project_count
 FROM companies c
 WHERE c.organization_id=$1 AND c.deleted_at IS NULL
`;
function errorResponse(res,error) {
  const message=error?.message||'';
  if (['AUTHENTICATION_REQUIRED','PERMISSION_DENIED','ACTIVE_ORGANIZATION_MEMBERSHIP_REQUIRED','ORGANIZATION_SELECTION_REQUIRED','DATABASE_NOT_CONFIGURED','SESSION_CONFIGURATION_ERROR','TENANT_DATABASE_CONTEXT_REQUIRED'].includes(message)) return permissionErrorResponse(res,error);
  if (message.startsWith('duplicate key')) return res.status(409).json({success:false,error:'A conflicting company record already exists.'});
  if (message.startsWith('violates foreign key')) return res.status(400).json({success:false,error:'A linked branch, contact or project is not available in this organisation.'});
  return res.status(400).json({success:false,error:message||'Company operation failed.'});
}
export default async function handler(req,res) {
  headers(res);
  if (!originAllowed(req,res)) return;
  if (req.method==='OPTIONS') return res.status(204).end();
  if (!['GET','POST','PUT','DELETE'].includes(req.method)) {
    res.setHeader('Allow','GET, POST, PUT, DELETE, OPTIONS');
    return res.status(405).json({success:false,error:'Method not allowed.'});
  }
  if (!pool) return res.status(503).json({success:false,error:'PostgreSQL is not configured.'});
  let client;
  try {
    const context=await getTenantContext(req);
    const permission=req.method==='GET'?'companies.view':req.method==='POST'?'companies.create':req.method==='PUT'?'companies.update':'companies.delete';
    requirePermission(context,permission);
    client=await pool.connect();
    if (req.method==='GET') {
      const id=typeof req.query?.id==='string'?req.query.id.trim():'';
      const result=id
        ? await withTenantQuery(client, context, (tenantClient) => tenantClient.query(SELECT_COMPANIES+' AND c.id=$2 LIMIT 1',[context.organizationId,id]))
        : await withTenantQuery(client, context, (tenantClient) => tenantClient.query(SELECT_COMPANIES+' ORDER BY c.updated_at DESC,c.legal_name ASC LIMIT 500',[context.organizationId]));
      return res.status(200).json({success:true,count:result.rows.length,companies:result.rows.map(shape)});
    }
    const body=parseBody(req.body);
    if (req.method==='POST' || req.method==='PUT') {
      const id=req.method==='PUT'?text(body.id,'id',64,true):randomUUID();
      const company=validateCompany(body.company,req.method==='PUT');
      const registrations=validateRegistrations(body.registrations);
      await client.query('BEGIN');
      try {
         await setTenantContextInTransaction(client, context);
        let saved;
        if (req.method==='POST') {
          const columns=['id','organization_id',...Object.keys(company)];
          const values=[id,context.organizationId,...Object.values(company)];
          saved=await client.query(
            `INSERT INTO companies (${columns.join(',')}) VALUES (${values.map((_,i)=>'$'+(i+1)).join(',')}) RETURNING id`,values
          );
        } else {
          const columns=Object.keys(company);
          if (!columns.length && !registrations.length) throw new Error('No company changes were supplied.');
          if (columns.length) {
            const sets=columns.map((column,i)=>column+'=$'+(i+3));
            saved=await client.query(
              `UPDATE companies SET ${sets.join(',')},updated_at=now() WHERE organization_id=$1 AND id=$2 AND deleted_at IS NULL RETURNING id`,
              [context.organizationId,id,...columns.map(k=>company[k])]
            );
          } else {
            saved=await client.query('SELECT id FROM companies WHERE organization_id=$1 AND id=$2 AND deleted_at IS NULL',[context.organizationId,id]);
          }
          if (!saved.rowCount) { await client.query('ROLLBACK'); return res.status(404).json({success:false,error:'Company not found in this organisation.'}); }
        }
        for (const r of registrations) {
          // Treat registration type + number as the active natural key. This makes
          // repeated Company 360 saves idempotent instead of duplicating the same record.
          await client.query(`INSERT INTO company_registrations
            (organization_id,company_id,registration_type,registration_number,jurisdiction,state_code,issued_on,expires_on,status,verification_source,document_ref,notes)
            SELECT $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12
            WHERE NOT EXISTS (
              SELECT 1 FROM company_registrations existing
              WHERE existing.organization_id=$1 AND existing.company_id=$2
                AND lower(existing.registration_type)=lower($3)
                AND lower(existing.registration_number)=lower($4)
                AND existing.deleted_at IS NULL
            )`,
            [context.organizationId,id,r.registration_type,r.registration_number,r.jurisdiction,r.state_code,r.issued_on,r.expires_on,r.status,r.verification_source,r.document_ref,r.notes]);
        }
        await client.query('COMMIT');
      } catch (e) { try { await client.query('ROLLBACK'); } catch {} throw e; }
      const result=await withTenantQuery(client, context, (tenantClient) => tenantClient.query(SELECT_COMPANIES+' AND c.id=$2',[context.organizationId,id]));
      return res.status(req.method==='POST'?201:200).json({success:true,company:shape(result.rows[0])});
    }
    const id=text(body.id,'id',64,true);
    const reason=text(body.reason,'reason',1000,true);
    const result=await withTenantQuery(client, context, (tenantClient) => tenantClient.query(
      'UPDATE companies SET deleted_at=now(),business_status=CASE WHEN business_status=\'active\' THEN \'inactive\' ELSE business_status END,notes=concat_ws(E\'\\n\',notes,$3),updated_at=now() WHERE organization_id=$1 AND id=$2 AND deleted_at IS NULL RETURNING id',
      [context.organizationId,id,'Archived: '+reason]
    ));
    if (!result.rowCount) return res.status(404).json({success:false,error:'Company not found in this organisation.'});
    return res.status(200).json({success:true,message:'Company archived. Historical links and registrations were retained.'});
  } catch(error) { return errorResponse(res,error); }
  finally { if (client) client.release(); }
}
