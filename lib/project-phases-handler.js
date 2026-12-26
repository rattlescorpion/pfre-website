import { randomUUID } from 'node:crypto';
import { getPool } from './db/pool.js';
import { getTenantContext } from './auth/tenant-context.js';
import { requirePermission, permissionErrorResponse } from './auth/permissions.js';
import { setTenantContextInTransaction, withTenantQuery } from './db/tenant-transaction.js';

const pool=getPool();
const statuses=new Set(['unknown','proposed','registered','under_construction','completed','on_hold','cancelled']);
const verification=new Set(['unverified','reported','document_verified','government_record_verified','disputed']);
const approvalStatuses=new Set(['unknown','pending','approved','rejected','expired','revoked']);
function str(v,max=255){if(v===undefined||v===null||v==='')return null;if(typeof v!=='string'||v.trim().length>max)throw new Error('Invalid text field.');return v.trim()||null;}
function date(v){if(v===undefined||v===null||v==='')return null;if(typeof v!=='string'||!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(v)||Number.isNaN(Date.parse(v))||new Date(v+'T00:00:00Z').toISOString().slice(0,10)!==v)throw new Error('Dates must be real calendar dates in YYYY-MM-DD format.');return v;}
function parse(req){let b=req.body;if(typeof b==='string'){try{b=JSON.parse(b)}catch{throw new Error('Request body must be valid JSON.')}}if(!b||typeof b!=='object'||Array.isArray(b))throw new Error('Request body is required.');return b;}
function phaseInput(v,partial=false){
 if(!v||typeof v!=='object'||Array.isArray(v))throw new Error('A phase object is required.');
 const out={};
 if(!partial||'phaseName'in v)out.phase_name=str(v.phaseName,180);
 if(!partial&&!out.phase_name)throw new Error('Phase name is required.');
 if('phaseNumber'in v||!partial){const n=v.phaseNumber==null||v.phaseNumber===''?null:Number(v.phaseNumber);if(n!==null&&(!Number.isInteger(n)||n<1||n>9999))throw new Error('Phase number must be a positive integer.');out.phase_number=n;}
 for(const [col,key,max] of [['phase_status','phaseStatus',40],['rera_authority','reraAuthority',100],['rera_registration_number','reraRegistrationNumber',100],['source_reference','sourceReference',255],['notes','notes',4000]])if(!partial||key in v)out[col]=str(v[key],max);
 if(!partial){out.phase_status=out.phase_status||'unknown';out.rera_authority=out.rera_authority||'MahaRERA';}
 if(out.phase_status&&!statuses.has(out.phase_status))throw new Error('Invalid phase status.');
 if('verificationStatus'in v||!partial)out.verification_status=str(v.verificationStatus,50)||'unverified';
 if(out.verification_status&&!verification.has(out.verification_status))throw new Error('Invalid verification status.');
 for(const [col,key] of [['rera_registration_date','reraRegistrationDate'],['proposed_completion_date','proposedCompletionDate'],['actual_completion_date','actualCompletionDate'],['commencement_date','commencementDate'],['possession_date','possessionDate']])if(!partial||key in v)out[col]=date(v[key]);
 if(!partial||'promoterCompanyId'in v)out.promoter_company_id=str(v.promoterCompanyId,64);
 if(out.proposed_completion_date&&out.commencement_date&&out.proposed_completion_date<out.commencement_date)throw new Error('Proposed completion cannot precede commencement.');
 if(out.actual_completion_date&&out.commencement_date&&out.actual_completion_date<out.commencement_date)throw new Error('Actual completion cannot precede commencement.');
 return out;
}
async function shape(client,tenant,id){
 const org=tenant.organizationId;
 const r=await withTenantQuery(client,tenant,(tx)=>tx.query(`SELECT p.*,
 COALESCE((SELECT jsonb_agg(to_jsonb(a)-'organization_id' ORDER BY a.issued_on DESC NULLS LAST,a.id)
 FROM project_phase_approvals a WHERE a.organization_id=p.organization_id AND a.phase_id=p.id AND a.deleted_at IS NULL),'[]'::jsonb) approvals,
 COALESCE((SELECT jsonb_agg(to_jsonb(l)-'organization_id' ORDER BY l.professional_role,l.id)
 FROM project_phase_professional_links l WHERE l.organization_id=p.organization_id AND l.phase_id=p.id AND l.deleted_at IS NULL),'[]'::jsonb) professionals
 FROM project_phases p WHERE p.organization_id=$1 AND p.id=$2 AND p.deleted_at IS NULL`,[org,id]));
 return r.rows[0]||null;
}
function fail(res,e){
 const m=e?.message||'';
 if(['AUTHENTICATION_REQUIRED','PERMISSION_DENIED','ACTIVE_ORGANIZATION_MEMBERSHIP_REQUIRED','ORGANIZATION_SELECTION_REQUIRED','DATABASE_NOT_CONFIGURED','SESSION_CONFIGURATION_ERROR','TENANT_DATABASE_CONTEXT_REQUIRED'].includes(m))return permissionErrorResponse(res,e);
 if(m.startsWith('duplicate key'))return res.status(409).json({success:false,error:'A phase or MahaRERA registration with these details already exists.'});
 if(m.startsWith('violates foreign key'))return res.status(400).json({success:false,error:'The project, promoter, contact or company is not available in this organisation.'});
 if(/required|invalid|must|cannot|Dates/.test(m))return res.status(400).json({success:false,error:m});
 console.error('Project phase API error:',m);return res.status(500).json({success:false,error:'Project phase operation failed.'});
}
export default async function projectPhasesHandler(req,res){
 res.setHeader('Cache-Control','no-store, private');res.setHeader('X-Content-Type-Options','nosniff');
 if(!['GET','POST','PUT','DELETE'].includes(req.method)){res.setHeader('Allow','GET, POST, PUT, DELETE');return res.status(405).json({success:false,error:'Method not allowed.'});}
 if(!pool)return res.status(503).json({success:false,error:'PostgreSQL is not configured.'});
 let client;
 try{
  const ctx=await getTenantContext(req);
  const permission=req.method==='GET'?'real_estate_projects.view':req.method==='POST'?'real_estate_projects.create':req.method==='PUT'?'real_estate_projects.update':'real_estate_projects.delete';
  requirePermission(ctx,permission);
  client=await pool.connect();
  if(req.method==='GET' && (req.query?.directory==='1' || req.query?.directory===1)){
   const projects=await withTenantQuery(client,ctx,(tx)=>tx.query(`SELECT id,name,developer_name,project_status,project_rera_id,locality,city,state FROM projects WHERE organization_id=$1 ORDER BY updated_at DESC NULLS LAST,name ASC LIMIT 500`,[ctx.organizationId]));
   return res.status(200).json({success:true,count:projects.rowCount,projects:projects.rows});
  }
  const caps=await client.query(`SELECT to_regclass('public.project_phases') IS NOT NULL AS phases,
    to_regclass('public.project_phase_approvals') IS NOT NULL AS approvals,
    to_regclass('public.project_phase_professional_links') IS NOT NULL AS professionals`);
  if(!caps.rows[0]?.phases||!caps.rows[0]?.approvals||!caps.rows[0]?.professionals)return res.status(503).json({success:false,code:'PROJECT_PHASE_MIGRATION_REQUIRED',error:'Project phase registry is not installed in this environment.'});
  if(req.method==='GET'){
   const id=typeof req.query?.id==='string'?req.query.id.trim():'';
   const projectId=typeof req.query?.projectId==='string'?req.query.projectId.trim():'';
    const r=await withTenantQuery(client,ctx,(tx)=>id
     ? tx.query(`SELECT id FROM project_phases WHERE organization_id=$1 AND id=$2 AND deleted_at IS NULL`,[ctx.organizationId,id])
     : tx.query(`SELECT id FROM project_phases WHERE organization_id=$1 AND ($2='' OR project_id=$2) AND deleted_at IS NULL ORDER BY project_id,phase_number NULLS LAST,phase_name LIMIT 500`,[ctx.organizationId,projectId]));
   const phases=[];for(const row of r.rows){const item=await shape(client,ctx,row.id);if(item)phases.push(item);}
   return res.status(200).json({success:true,count:phases.length,phases});
  }
  const body=parse(req);
  if(req.method==='POST'||req.method==='PUT'){
   const id=req.method==='PUT'?str(body.id,36):randomUUID();
   if(req.method==='PUT'&&!id)throw new Error('Phase ID is required.');
   const projectId=str(body.projectId,80);
   const data=phaseInput(body.phase,req.method==='PUT');
   const approvals=body.approvals===undefined?[]:body.approvals;
   const professionals=body.professionals===undefined?[]:body.professionals;
   if(!Array.isArray(approvals)||approvals.length>100||!Array.isArray(professionals)||professionals.length>100)throw new Error('Approvals and professionals must be arrays of at most 100 entries.');
   await client.query('BEGIN');
   try{
    await setTenantContextInTransaction(client,ctx);
    if(req.method==='POST'){
     if(!projectId)throw new Error('Project ID is required.');
     const cols=Object.keys(data),vals=[id,ctx.organizationId,projectId,...Object.values(data)];
     await client.query(`INSERT INTO project_phases (id,organization_id,project_id,${cols.join(',')}) VALUES (${vals.map((_,i)=>'$'+(i+1)).join(',')})`,vals);
    }else{
     const cols=Object.keys(data);if(!cols.length&&!approvals.length&&!professionals.length)throw new Error('No phase changes were supplied.');
     const exists=await client.query('SELECT id FROM project_phases WHERE organization_id=$1 AND id=$2 AND deleted_at IS NULL FOR UPDATE',[ctx.organizationId,id]);
     if(!exists.rowCount){await client.query('ROLLBACK');return res.status(404).json({success:false,error:'Active phase not found in this organisation.'});}
     if(cols.length)await client.query(`UPDATE project_phases SET ${cols.map((k,i)=>k+'=$'+(i+3)).join(',')},updated_at=now() WHERE organization_id=$1 AND id=$2`,[ctx.organizationId,id,...cols.map(k=>data[k])]);
    }
    for(const a of approvals){
     const type=str(a?.approvalType,120),authority=str(a?.issuingAuthority,180);if(!type||!authority)throw new Error('Each approval requires approvalType and issuingAuthority.');
     const status=a.status||'unknown',verify=a.verificationStatus||'unverified';if(!approvalStatuses.has(status)||!verification.has(verify))throw new Error('Approval status or verification status is invalid.');
     await client.query(`INSERT INTO project_phase_approvals
      (organization_id,phase_id,approval_type,issuing_authority,reference_number,issued_on,valid_until,status,verification_status,document_ref,source_reference,notes)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
      [ctx.organizationId,id,type,authority,str(a.referenceNumber,160),date(a.issuedOn),date(a.validUntil),status,verify,str(a.documentRef,1000),str(a.sourceReference,255),str(a.notes,3000)]);
    }
    for(const l of professionals){
     const role=str(l?.professionalRole,120),linkVerification=l.verificationStatus||'unverified';if(!role||Boolean(l.contactId)===Boolean(l.companyId))throw new Error('Each professional link needs a role and exactly one contactId or companyId.');if(!verification.has(linkVerification))throw new Error('Professional verification status is invalid.');
     await client.query(`INSERT INTO project_phase_professional_links
      (organization_id,phase_id,contact_id,company_id,professional_role,registration_number,valid_from,valid_to,verification_status,source_reference,notes)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      [ctx.organizationId,id,str(l.contactId,64),str(l.companyId,64),role,str(l.registrationNumber,120),date(l.validFrom),date(l.validTo),linkVerification,str(l.sourceReference,255),str(l.notes,2000)]);
    }
    await client.query('COMMIT');
   }catch(e){try{await client.query('ROLLBACK')}catch{}throw e;}
   const phase=await shape(client,ctx,id);
   return res.status(req.method==='POST'?201:200).json({success:true,phase});
  }
  const id=str(body.id,36);if(!id)throw new Error('Phase ID is required.');
  const result=await withTenantQuery(client,ctx,(tx)=>tx.query('UPDATE project_phases SET deleted_at=now(),updated_at=now() WHERE organization_id=$1 AND id=$2 AND deleted_at IS NULL RETURNING id',[ctx.organizationId,id]));
  if(!result.rowCount)return res.status(404).json({success:false,error:'Active phase not found in this organisation.'});
  return res.status(200).json({success:true,message:'Project phase archived; approvals and professional history retained.'});
 }catch(e){return fail(res,e)}finally{if(client)client.release();}
}
