import { Pool } from 'pg';
import { createHmac, timingSafeEqual } from 'node:crypto';

const secret = process.env.SESSION_SECRET || '';
const dbUrl = process.env.POSTGRES_URL || process.env.DATABASE_URL;
const pool = dbUrl ? new Pool({ connectionString: dbUrl, ssl: process.env.PGSSLMODE === 'disable' ? false : { rejectUnauthorized: true }, max: 2, connectionTimeoutMillis: 5000 }) : null;
function cookie(req) { for (const p of String(req.headers.cookie || '').split(';')) { const i=p.indexOf('='); if(i>0&&p.slice(0,i).trim()==='__Host-pfre_session') return p.slice(i+1).trim(); } return ''; }
function auth(req) {
 if(secret.length<32)return false; const p=cookie(req).split('.'); if(p.length!==2)return false;
 const sig=createHmac('sha256',secret).update(p[0]).digest(); const got=Buffer.from(p[1],'base64url');
 if(got.length!==sig.length||!timingSafeEqual(got,sig))return false;
 try {const s=JSON.parse(Buffer.from(p[0],'base64url').toString('utf8'));return Boolean(s.exp>Math.floor(Date.now()/1000)&&['super_admin','admin','owner'].includes(s.role));}catch{return false;}
}
function clean(v,max=180){return typeof v==='string'?v.trim().slice(0,max):'';}
async function twilio(to,body,from) {
 const sid=process.env.TWILIO_ACCOUNT_SID, token=process.env.TWILIO_AUTH_TOKEN;
 if(!sid||!token||!from)throw new Error('SMS provider is not configured in Vercel.');
 const r=await fetch('https://api.twilio.com/2010-04-01/Accounts/'+encodeURIComponent(sid)+'/Messages.json',{method:'POST',headers:{Authorization:'Basic '+Buffer.from(sid+':'+token).toString('base64'),'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({To:to,From:from,Body:body}).toString()});
 if(!r.ok)throw new Error('SMS/WhatsApp provider rejected the message.');
}
async function email(to,subject,text) {
 const key=process.env.RESEND_API_KEY,from=process.env.NOTIFICATION_FROM_EMAIL;
 if(!key||!from)throw new Error('Email provider is not configured in Vercel.');
 const r=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify({from,to:[to],subject,text})});
 if(!r.ok)throw new Error('Email provider rejected the message.');
}
export default async function handler(req,res) {
 res.setHeader('Cache-Control','no-store, private');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Allow','POST');
 if(req.method!=='POST')return res.status(405).json({success:false,error:'Method not allowed.'});
 if(req.headers.origin){try{const origin=new URL(req.headers.origin);const host=String(req.headers['x-forwarded-host']||req.headers.host||'').split(',')[0].trim();if(origin.protocol!=='https:'||origin.host.toLowerCase()!==host.toLowerCase())return res.status(403).json({success:false,error:'Cross-origin request rejected.'});}catch{return res.status(403).json({success:false,error:'Invalid origin.'});}}
 if(!auth(req))return res.status(secret.length<32?503:401).json({success:false,error:secret.length<32?'Authentication is not configured.':'Authentication required.'});
 if(!pool)return res.status(503).json({success:false,error:'PostgreSQL is not configured.'});
 const channels=Array.isArray(req.body?.channels)?[...new Set(req.body.channels)]:[];
 if(!channels.length||channels.some(c=>!['sms','whatsapp','email'].includes(c)))return res.status(400).json({success:false,error:'Select SMS, WhatsApp, and/or email.'});
 const id=String(req.body?.teamMemberId||'');
 if(!/^\d+$/.test(id))return res.status(400).json({success:false,error:'Choose a team member from the central directory.'});
 let client;
 try {
  client=await pool.connect();
  const q=await client.query("SELECT id,full_name,email,phone,status FROM pfre_team_members WHERE id=$1",[id]);
  if(!q.rowCount)return res.status(404).json({success:false,error:'Assigned team member was not found.'});
  const member=q.rows[0];
  if(member.status!=='active')return res.status(409).json({success:false,error:'This team member is inactive.'});
  const phone=clean(member.phone,32), emailAddress=clean(member.email,254);
  if(channels.some(c=>c==='sms'||c==='whatsapp')&&!/^\+[1-9]\d{7,14}$/.test(phone))return res.status(400).json({success:false,error:'The selected team member needs a valid mobile number with country code.'});
  if(channels.includes('email')&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailAddress))return res.status(400).json({success:false,error:'The selected team member needs a valid email address.'});
  const c=req.body?.contact||{};
  const summary=['PFRE contact assigned to you','Contact: '+clean(c.name,180),'Category: '+clean(c.category,64),'Locality: '+clean(c.locality,100),'Building: '+clean(c.building,150),'Please sign in to the PFRE contact directory for the full record.'].join('\n');
  const results={};
  for(const channel of channels){
   if(channel==='sms'){await twilio(phone,summary,process.env.TWILIO_PHONE_NUMBER);results.sms='accepted';}
   if(channel==='whatsapp'){const from=process.env.TWILIO_WHATSAPP_FROM;if(!from)throw new Error('WhatsApp provider is not configured in Vercel.');await twilio('whatsapp:'+phone,summary,from.startsWith('whatsapp:')?from:'whatsapp:'+from);results.whatsapp='accepted';}
   if(channel==='email'){await email(emailAddress,'PFRE contact assignment: '+clean(c.name,120),'Hello '+member.full_name+',\n\n'+summary+'\n\nProperty Finder Real Estate');results.email='accepted';}
  }
  return res.status(200).json({success:true,teamMemberId:String(member.id),results,message:'Selected notification(s) accepted by provider.'});
 }catch(error){console.error('Contact notification error:',error?.message||'unknown');return res.status(502).json({success:false,results,error:error?.message||'Notification failed.'});}
 finally{if(client)client.release();}
}
