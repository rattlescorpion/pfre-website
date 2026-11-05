import { createHmac, timingSafeEqual } from 'node:crypto';
import { Pool } from 'pg';

const COOKIE = '__Host-pfre_session';
const ROLES = new Set(['owner', 'admin', 'super_admin']);
const pool = process.env.POSTGRES_URL || process.env.DATABASE_URL
  ? new Pool({ connectionString: process.env.POSTGRES_URL || process.env.DATABASE_URL, ssl: process.env.PGSSLMODE === 'disable' ? false : { rejectUnauthorized: true }, max: 3 })
  : null;

function send(res, status, data) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return res.status(status).json(data);
}
function getCookie(req) {
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === COOKIE) return part.slice(i + 1).trim();
  }
  return '';
}
function auth(req) {
  const secret = process.env.SESSION_SECRET, token = getCookie(req);
  if (!secret || secret.length < 32) return { status: 503, message: 'Server authentication is not configured.' };
  if (!token || token.length > 4096) return { status: 401, message: 'Please sign in first.' };
  const i = token.lastIndexOf('.');
  if (i < 1 || i === token.length - 1) return { status: 401, message: 'Invalid session.' };
  const part = token.slice(0, i);
  const expected = Buffer.from(createHmac('sha256', secret).update(part).digest('base64url'));
  const supplied = Buffer.from(token.slice(i + 1));
  if (expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) return { status: 401, message: 'Invalid session.' };
  try {
    const p = JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));
    if (typeof p.email !== 'string' || !ROLES.has(p.role) || !Number.isInteger(p.exp) || p.exp <= Date.now() / 1000) return { status: 401, message: 'Session expired.' };
  } catch { return { status: 401, message: 'Invalid session.' }; }
  return null;
}
function sameOrigin(req) {
  if (!req.headers.origin) return true;
  try {
    const origin = new URL(req.headers.origin);
    const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
    return origin.protocol === 'https:' && origin.host.toLowerCase() === host.toLowerCase();
  } catch { return false; }
}
async function schema(client) {
  await client.query(`CREATE TABLE IF NOT EXISTS properties (
    id VARCHAR(64) PRIMARY KEY, title VARCHAR(255) NOT NULL, intent VARCHAR(32) NOT NULL,
    bhk INTEGER DEFAULT 2, locality VARCHAR(128) NOT NULL, address TEXT,
    price_display VARCHAR(64) NOT NULL, price_numeric BIGINT DEFAULT 0,
    carpet_area NUMERIC(12,2) DEFAULT 0, usable_area NUMERIC(12,2) DEFAULT 0, mofa_area NUMERIC(12,2) DEFAULT 0, builder_area NUMERIC(12,2) DEFAULT 0, built_up_area NUMERIC(12,2) DEFAULT 0, super_built_up_area NUMERIC(12,2) DEFAULT 0, water_availability VARCHAR(24) DEFAULT 'Not specified', water_frequency VARCHAR(32) DEFAULT '', water_timing VARCHAR(500) DEFAULT '', plot_area NUMERIC(12,2) DEFAULT 0, area_type VARCHAR(16) DEFAULT 'carpet',
    security_deposit_display VARCHAR(100) DEFAULT '', brokerage_display VARCHAR(100) DEFAULT '',
    bathrooms INTEGER DEFAULT 2, floor VARCHAR(64), rera_id VARCHAR(64), featured BOOLEAN DEFAULT FALSE,
    images JSONB DEFAULT '[]'::jsonb, amenities JSONB DEFAULT '[]'::jsonb, created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
  )`);
  await client.query(`ALTER TABLE properties ADD COLUMN IF NOT EXISTS property_type VARCHAR(150) NOT NULL DEFAULT '';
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
    ALTER TABLE properties ADD COLUMN IF NOT EXISTS plot_area NUMERIC(12,2) DEFAULT 0;
    ALTER TABLE properties ALTER COLUMN carpet_area TYPE NUMERIC(12,2) USING carpet_area::NUMERIC(12,2);
    ALTER TABLE properties ALTER COLUMN built_up_area TYPE NUMERIC(12,2) USING built_up_area::NUMERIC(12,2);
    ALTER TABLE properties ADD COLUMN IF NOT EXISTS rental_arrangement VARCHAR(32) NOT NULL DEFAULT 'standard_rent';
    ALTER TABLE properties ADD COLUMN IF NOT EXISTS is_deleted BOOLEAN NOT NULL DEFAULT FALSE;
    ALTER TABLE properties ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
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
    ALTER TABLE properties ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ;`);
}
const fields = {
  title:['title','text',255], intent:['intent','enum',['buy','rent','commercial']], bhk:['bhk','int',0,1000],
  locality:['locality','text',128], propertyType:['property_type','text',150],
  propertyCategory:['property_category','text',150], authorityName:['authority_name','text',150],
  authorityDetails:['authority_details','text',2000], furnishing:['furnishing','text',150], rentalArrangement:['rental_arrangement','enum',['standard_rent','heavy_deposit','co_living','paying_guest','serviced_apartment','short_term','other']],
  address:['address','text',500], priceDisplay:['price_display','text',64],
  priceNumeric:['price_numeric','int',0,9000000000000], carpetArea:['carpet_area','decimal',0,1000000], usableArea:['usable_area','decimal',0,1000000], mofaArea:['mofa_area','decimal',0,1000000], builderArea:['builder_area','decimal',0,1000000], superBuiltUpArea:['super_built_up_area','decimal',0,1000000], waterAvailability:['water_availability','enum',['Not specified','Available','Unavailable']], waterFrequency:['water_frequency','enum',['','Not specified','24 Hours','Once a Day','Twice a Day','Alternate Days','Once in Two Days','Other']], waterTiming:['water_timing','text',500],
  builtUpArea:['built_up_area','decimal',0,1000000], plotArea:['plot_area','decimal',0,100000000], areaType:['area_type','enum',['carpet','built-up']],
  securityDepositDisplay:['security_deposit_display','text',100], brokerageDisplay:['brokerage_display','text',100],
  bathrooms:['bathrooms','int',0,30], floor:['floor','text',64], reraId:['rera_id','text',64],
  lift:['lift','enum',['Yes','No','Not specified']], petsAllowed:['pets_allowed','enum',['Yes','No','Not specified']],
  tenantPreference:['tenant_preference','enum',['Not specified','Any','Family','Bachelors','Bachelorettes','Working professionals']],
  toiletType:['toilet_type','enum',['Not specified','Western','Indian','Both']],
  facing:['facing','enum',['Not specified','North','South','East','West','North-East','North-West','South-East','South-West']],
  parking2W:['parking_2w','enum',['Yes','No','Not specified']], parking4W:['parking_4w','enum',['Yes','No','Not specified']],
  parkingType:['parking_type','enum',['Not specified','Open','Covered','Stack','Stilt','Podium','Basement','Mechanical']],
  gatedCommunity:['gated_community','enum',['Yes','No','Not specified']],
  foodPreference:['food_preference','enum',['Not specified','Vegetarian','Non-vegetarian allowed','Both']],
  rentalPolicy:['rental_policy','text',1000],
  featured:['featured','bool'], images:['images','json'], amenities:['amenities','json']
};
function validate(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Provide property fields to update.');
  const sets=[], values=[];
  for (const [key,value] of Object.entries(input)) {
    const spec=fields[key]; if (!spec) throw new Error('Unsupported property field: '+key);
    let v=value;
    if (spec[1]==='text') { if(typeof v!=='string'||v.trim().length>spec[2]) throw new Error(key+' is invalid.'); v=v.trim(); if(['title','locality','priceDisplay'].includes(key)&&!v) throw new Error(key+' is required.'); }
    if (spec[1]==='int') { v=Number(v); if(!Number.isSafeInteger(v)||v<spec[2]||v>spec[3]) throw new Error(key+' is outside the allowed range.'); }
    if (spec[1]==='decimal') { v=Number(v); if(!Number.isFinite(v)||v<spec[2]||v>spec[3]) throw new Error(key+' is outside the allowed range.'); v=Math.round(v*100)/100; }
    if (spec[1]==='enum'&&!spec[2].includes(v)) throw new Error(key+' has an invalid value.');
    if (spec[1]==='bool'&&typeof v!=='boolean') throw new Error(key+' must be true or false.');
    if (spec[1]==='json') { const max=key==='images'?10:30; if(!Array.isArray(v)||v.length>max||v.some(x=>typeof x!=='string'||x.length>(key==='images'?2048:100))) throw new Error(key+' must be a valid array.'); v=JSON.stringify(v); }
    sets.push(spec[0]+' = $'+(values.length+1)+(spec[1]==='json'?'::jsonb':'')); values.push(v);
  }
  if(!sets.length) throw new Error('No fields provided.');
  sets.push('updated_at = CURRENT_TIMESTAMP');
  return {sets,values};
}
function mapRow(r) {
  return { id:r.id,title:r.title,intent:r.intent,bhk:Number(r.bhk??2),locality:r.locality,
    propertyType:r.property_type??'',propertyCategory:r.property_category??'',authorityName:r.authority_name??'',
    authorityDetails:r.authority_details??'',furnishing:r.furnishing??'',rentalArrangement:r.rental_arrangement??'standard_rent',address:r.address??'',
    priceDisplay:r.price_display,priceNumeric:Number(r.price_numeric??0),carpetArea:Number(r.carpet_area??0),usableArea:Number(r.usable_area??0),mofaArea:Number(r.mofa_area??0),builderArea:Number(r.builder_area??0),superBuiltUpArea:Number(r.super_built_up_area??0),waterAvailability:r.water_availability??'Not specified',waterFrequency:r.water_frequency??'',waterTiming:r.water_timing??'',
    builtUpArea:Number(r.built_up_area??0),plotArea:Number(r.plot_area??0),areaType:r.area_type??'carpet',securityDepositDisplay:r.security_deposit_display??'',
    brokerageDisplay:r.brokerage_display??'',bathrooms:Number(r.bathrooms??2),floor:r.floor??'Not specified',
    reraId:r.rera_id??'',featured:r.featured===true,images:Array.isArray(r.images)?r.images:[],
    lift:r.lift??'Not specified',petsAllowed:r.pets_allowed??'Not specified',tenantPreference:r.tenant_preference??'Not specified',
    toiletType:r.toilet_type??'Not specified',facing:r.facing??'Not specified',parking2W:r.parking_2w??'Not specified',
    parking4W:r.parking_4w??'Not specified',parkingType:r.parking_type??'Not specified',gatedCommunity:r.gated_community??'Not specified',
    foodPreference:r.food_preference??'Not specified',rentalPolicy:r.rental_policy??'',
    amenities:Array.isArray(r.amenities)?r.amenities:[],createdAt:r.created_at??null,isDeleted:r.is_deleted===true,
    deletedAt:r.deleted_at??null,updatedAt:r.updated_at??null };
}
async function syncGithubBackup(property) {
  const token=process.env.GITHUB_TOKEN, owner=process.env.REPO_OWNER, repo=process.env.REPO_NAME;
  if(!token||!owner||!repo) throw new Error('GitHub backup is not configured.');
  const url='https://api.github.com/repos/'+encodeURIComponent(owner)+'/'+encodeURIComponent(repo)+'/contents/data/properties.json';
  const headers={Authorization:'Bearer '+token,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28','User-Agent':'PFRE-Property-Management'};
  const response=await fetch(url,{headers,cache:'no-store'});
  if(!response.ok) throw new Error('GitHub read failed with HTTP '+response.status+'.');
  const file=await response.json();
  if(file.encoding!=='base64'||typeof file.content!=='string') throw new Error('GitHub property catalog format is invalid.');
  let list;
  try { list=JSON.parse(Buffer.from(file.content,'base64').toString('utf8')); } catch { throw new Error('GitHub property catalog contains invalid JSON.'); }
  if(!Array.isArray(list)) throw new Error('GitHub property catalog must be an array.');
  const index=list.findIndex(item=>item&&item.id===property.id);
  if(index<0) throw new Error('This property exists in PostgreSQL but not in the GitHub catalogue; backup was not allowed to create or duplicate a listing.');
  list[index]={...list[index],...property};
  const saved=await fetch(url,{method:'PUT',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify({message:'Sync property '+property.id+' via PFRE management',content:Buffer.from(JSON.stringify(list,null,2),'utf8').toString('base64'),sha:file.sha})});
  if(!saved.ok) throw new Error('GitHub backup update failed with HTTP '+saved.status+'.');
}
export default async function handler(req,res) {
  if(req.method!=='POST'){res.setHeader('Allow','POST');return send(res,405,{success:false,message:'Method not allowed.'});}
  if(!sameOrigin(req)) return send(res,403,{success:false,message:'Cross-origin requests are not allowed.'});
  const denied=auth(req); if(denied) return send(res,denied.status,{success:false,message:denied.message});
  let body=req.body;
  if(typeof body==='string'){if(Buffer.byteLength(body)>100000)return send(res,413,{success:false,message:'Request too large.'});try{body=JSON.parse(body)}catch{return send(res,400,{success:false,message:'Invalid JSON.'})}}
  if(!body||typeof body!=='object'||Array.isArray(body)||Buffer.byteLength(JSON.stringify(body))>100000)return send(res,400,{success:false,message:'Invalid request body.'});
  if(!pool)return send(res,503,{success:false,message:'PostgreSQL is not configured; no changes were made.'});
  if(!['list','update','soft_delete','restore'].includes(body.action))return send(res,400,{success:false,message:'Action must be list, update, soft_delete, or restore.'});
  const client=await pool.connect();
  try {
    await schema(client);
    if(body.action==='list'){
      const include=body.includeDeleted===true;
      const q=await client.query('SELECT * FROM properties '+(include?'':'WHERE is_deleted=FALSE ')+'ORDER BY created_at DESC NULLS LAST LIMIT 100');
      return send(res,200,{success:true,count:q.rows.length,properties:q.rows.map(mapRow)});
    }
    const id=typeof body.id==='string'?body.id.trim():'';
    if(!/^[A-Za-z0-9_-]{1,64}$/.test(id))return send(res,400,{success:false,message:'A valid existing property ID is required.'});
    let q;
    if(body.action==='update'){
      let v;try{v=validate(body.fields)}catch(e){return send(res,400,{success:false,message:e.message})}
      const vals=[...v.values,id];
      q=await client.query('UPDATE properties SET '+v.sets.join(', ')+' WHERE id=$'+vals.length+' AND is_deleted=FALSE RETURNING *',vals);
    } else if(body.action==='soft_delete') {
      q=await client.query('UPDATE properties SET is_deleted=TRUE,deleted_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=$1 AND is_deleted=FALSE RETURNING *',[id]);
    } else {
      q=await client.query('UPDATE properties SET is_deleted=FALSE,deleted_at=NULL,updated_at=CURRENT_TIMESTAMP WHERE id=$1 AND is_deleted=TRUE RETURNING *',[id]);
    }
    if(!q.rows.length)return send(res,404,{success:false,message:'Property not found in PostgreSQL or its current status does not allow this action.'});
    const mapped=mapRow(q.rows[0]);
    let github=true;
    try { await syncGithubBackup(mapped); } catch(e) {
      github=false;
      console.error('PFRE GitHub backup sync failed:',e?.message||'unknown');
    }
    return send(res,200,{success:true,message:github?'Property change saved to PostgreSQL and synchronized to GitHub.':'Property change saved to PostgreSQL, but GitHub backup synchronization failed; reconcile the backup before making further changes.',property:mapped,storage:{database:true,github}});
  } catch(e) {
    console.error('PFRE property management API error:',e?.message||'unknown');
    return send(res,500,{success:false,message:'Property management request failed; no permanent deletion was performed.'});
  } finally { client.release(); }
}
