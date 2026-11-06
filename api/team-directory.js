import { Pool } from 'pg';
import { createHmac, timingSafeEqual } from 'node:crypto';

const cookieName = '__Host-pfre_session';
const secret = process.env.SESSION_SECRET || '';
const dbUrl = process.env.POSTGRES_URL || process.env.DATABASE_URL;
const pool = dbUrl ? new Pool({ connectionString: dbUrl, ssl: process.env.PGSSLMODE === 'disable' ? false : { rejectUnauthorized: true }, max: 3, connectionTimeoutMillis: 5000, idleTimeoutMillis: 10000 }) : null;
const roles = new Set(['super_admin', 'admin', 'owner']);

function response(res, status, data) {
  res.setHeader('Cache-Control', 'no-store, private');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return res.status(status).json(data);
}
function authenticated(req) {
  if (secret.length < 32) return false;
  let token = '';
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > -1 && part.slice(0, i).trim() === cookieName) token = part.slice(i + 1).trim();
  }
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const expected = createHmac('sha256', secret).update(parts[0]).digest();
  const supplied = Buffer.from(parts[1], 'base64url');
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) return false;
  try {
    const session = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
    return Boolean(session.exp > Math.floor(Date.now() / 1000) && roles.has(session.role));
  } catch { return false; }
}
function clean(value, max, required = false) {
  if (value === undefined || value === null) value = '';
  if (typeof value !== 'string') throw new Error('Fields must be text.');
  const out = value.trim();
  if (required && !out) throw new Error('Employee code and full name are required.');
  if (out.length > max) throw new Error('A field is too long.');
  return out;
}
function normalize(member) {
  if (!member || typeof member !== 'object' || Array.isArray(member)) throw new Error('Team member details are required.');
  const email = clean(member.email, 254).toLowerCase();
  const phone = clean(member.phone, 32);
  const status = member.status || 'active';
  const roleKey = member.roleKey || 'team_member';
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Enter a valid email address.');
  if (phone && !/^\+?[0-9 ()-]{7,25}$/.test(phone)) throw new Error('Enter a valid phone number.');
  if (!['active', 'inactive'].includes(status)) throw new Error('Invalid status.');
  if (!['team_member', 'manager', 'admin'].includes(roleKey)) throw new Error('Invalid team role.');
  return { employeeCode: clean(member.employeeCode, 40, true), fullName: clean(member.fullName, 180, true), email: email || null, phone: phone || null, jobTitle: clean(member.jobTitle, 120) || null, department: clean(member.department, 120) || null, roleKey, status, notes: clean(member.notes, 4000) || null };
}
function mapRow(r) {
  return { id: String(r.id), employeeCode: r.employee_code, fullName: r.full_name, email: r.email || '', phone: r.phone || '', jobTitle: r.job_title || '', department: r.department || '', roleKey: r.role_key, status: r.status, notes: r.notes || '', createdAt: r.created_at, updatedAt: r.updated_at };
}

async function sendTwilio(to, body, from) {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  if (!sid || !token || !from) throw new Error('SMS provider is not configured in Vercel.');
  const result = await fetch('https://api.twilio.com/2010-04-01/Accounts/' + encodeURIComponent(sid) + '/Messages.json', {
    method: 'POST',
    headers: { Authorization: 'Basic ' + Buffer.from(sid + ':' + token).toString('base64'), 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ To: to, From: from, Body: body }).toString()
  });
  if (!result.ok) throw new Error('SMS/WhatsApp provider rejected the message.');
}
async function sendEmail(to, subject, textBody) {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.NOTIFICATION_FROM_EMAIL;
  if (!key || !from) throw new Error('Email provider is not configured in Vercel.');
  const result = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from, to: [to], subject, text: textBody })
  });
  if (!result.ok) throw new Error('Email provider rejected the message.');
}

const cols = 'id, employee_code, full_name, email, phone, job_title, department, role_key, status, notes, created_at, updated_at';
export default async function handler(req, res) {
  res.setHeader('Allow', 'GET, POST, PUT, DELETE');
  if (!['GET', 'POST', 'PUT', 'DELETE'].includes(req.method)) return response(res, 405, { success: false, error: 'Method not allowed.' });
  // Require an explicit same-origin Origin header for every mutation.
  // Read-only GET requests may omit Origin, but a state-changing request may not.
  if (req.method !== 'GET' && !req.headers.origin) {
    return response(res, 403, { success: false, error: 'Origin header required for team directory changes.' });
  }
  if (req.headers.origin) {
    const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim().toLowerCase();
    try {
      const origin = new URL(req.headers.origin);
      if (origin.protocol !== 'https:' || origin.host.toLowerCase() !== host) return response(res, 403, { success: false, error: 'Cross-origin request rejected.' });
    } catch { return response(res, 403, { success: false, error: 'Invalid origin.' }); }
  }
  if (!authenticated(req)) return response(res, secret.length < 32 ? 503 : 401, { success: false, error: secret.length < 32 ? 'Authentication is not configured.' : 'Authentication required.' });
  if (!pool) return response(res, 503, { success: false, error: 'PostgreSQL is not configured.' });

  // Admin staff sessions must still belong to an active account and active team member.
  // The Owner's existing environment-based session remains compatible.
  let sessionToken = '';
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > -1 && part.slice(0, i).trim() === cookieName) sessionToken = part.slice(i + 1).trim();
  }
  try {
    const payloadPart = sessionToken.split('.')[0];
    const session = JSON.parse(Buffer.from(payloadPart, 'base64url').toString('utf8'));
    if (session.role === 'admin') {
      const staffAccountId = String(session.staffAccountId || '');
      const teamMemberId = String(session.teamMemberId || '');
      if (!/^[0-9]+$/.test(staffAccountId) || !/^[0-9]+$/.test(teamMemberId) ||
          typeof session.email !== 'string') {
        return response(res, 401, { success: false, error: 'Admin staff session is no longer valid.' });
      }
      const live = await pool.query(
        `SELECT a.id FROM pfre_staff_accounts a
           JOIN pfre_team_members m ON m.id=a.team_member_id
          WHERE a.id=$1 AND a.team_member_id=$2
            AND LOWER(BTRIM(a.email))=$3 AND a.role_key='admin'
            AND a.status='active' AND m.status='active'
          LIMIT 1`,
        [staffAccountId, teamMemberId, session.email.trim().toLowerCase()]
      );
      if (!live.rows.length) {
        return response(res, 401, { success: false, error: 'Admin account is inactive or has changed. Please sign in again.' });
      }
    }
  } catch (error) {
    console.error('PFRE team directory session verification failed:', error?.message || 'unknown');
    return response(res, 503, { success: false, error: 'Account verification is temporarily unavailable.' });
  }
  let client;
  try {
    client = await pool.connect();
    const action = String(req.query?.action || '');
    if (req.method === 'POST' && action === 'notify') {
      const channels = Array.isArray(req.body?.channels) ? [...new Set(req.body.channels)] : [];
      if (!channels.length || channels.some(c => !['sms', 'whatsapp', 'email'].includes(c))) return response(res, 400, { success: false, error: 'Select SMS, WhatsApp, and/or email.' });
      const memberId = String(req.body?.teamMemberId || '');
      if (!/^\d+$/.test(memberId)) return response(res, 400, { success: false, error: 'Choose a team member from the central directory.' });
      const found = await client.query('SELECT id, full_name, email, phone, status FROM pfre_team_members WHERE id=$1', [memberId]);
      if (!found.rowCount) return response(res, 404, { success: false, error: 'Assigned team member was not found.' });
      const member = found.rows[0];
      if (member.status !== 'active') return response(res, 409, { success: false, error: 'This team member is inactive.' });
      const phone = String(member.phone || '').trim();
      const emailAddress = String(member.email || '').trim();
      if (channels.some(c => c === 'sms' || c === 'whatsapp') && !/^\+[1-9]\d{7,14}$/.test(phone)) return response(res, 400, { success: false, error: 'The selected team member needs a valid mobile number with country code.' });
      if (channels.includes('email') && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailAddress)) return response(res, 400, { success: false, error: 'The selected team member needs a valid email address.' });
      const contact = req.body?.contact || {};
      const clean = (v, max=180) => typeof v === 'string' ? v.trim().slice(0,max) : '';
      const summary = ['PFRE contact assigned to you','Contact: '+clean(contact.name),'Category: '+clean(contact.category,64),'Locality: '+clean(contact.locality,100),'Building: '+clean(contact.building,150),'Please sign in to the PFRE contact directory for the full record.'].join('\n');
      const results = {};
      try {
        for (const channel of channels) {
          if (channel === 'sms') { await sendTwilio(phone, summary, process.env.TWILIO_PHONE_NUMBER); results.sms = 'accepted'; }
          if (channel === 'whatsapp') {
            const from = process.env.TWILIO_WHATSAPP_FROM;
            if (!from) throw new Error('WhatsApp provider is not configured in Vercel.');
            await sendTwilio('whatsapp:' + phone, summary, from.startsWith('whatsapp:') ? from : 'whatsapp:' + from);
            results.whatsapp = 'accepted';
          }
          if (channel === 'email') { await sendEmail(emailAddress, 'PFRE contact assignment: ' + clean(contact.name,120), 'Hello '+member.full_name+',\n\n'+summary+'\n\nProperty Finder Real Estate'); results.email = 'accepted'; }
        }
        return response(res, 200, { success: true, teamMemberId: String(member.id), results, message: 'Selected notification(s) accepted by provider.' });
      } catch (error) {
        console.error('Contact notification error:', error?.message || 'unknown');
        return response(res, 502, { success: false, results, error: error?.message || 'Notification failed.' });
      }
    }
    const id = String(req.body?.id ?? req.query?.id ?? '').trim();
    if (req.method === 'GET') {
      const all = String(req.query?.includeInactive || '') === 'true';
      const result = await client.query('SELECT ' + cols + ' FROM pfre_team_members ' + (all ? '' : "WHERE status = 'active' ") + 'ORDER BY full_name ASC');
      return response(res, 200, { success: true, teamMembers: result.rows.map(mapRow) });
    }
    if (req.method === 'POST' || req.method === 'PUT') {
      const m = normalize(req.body?.teamMember);
      let result;
      if (req.method === 'POST') {
        result = await client.query(`INSERT INTO pfre_team_members (employee_code,full_name,email,phone,job_title,department,role_key,status,notes) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING ${cols}`, [m.employeeCode,m.fullName,m.email,m.phone,m.jobTitle,m.department,m.roleKey,m.status,m.notes]);
      } else {
        if (!/^\d+$/.test(id)) return response(res, 400, { success: false, error: 'Valid team member ID required.' });
        result = await client.query(`UPDATE pfre_team_members SET employee_code=$2,full_name=$3,email=$4,phone=$5,job_title=$6,department=$7,role_key=$8,status=$9,notes=$10,updated_at=CURRENT_TIMESTAMP WHERE id=$1 RETURNING ${cols}`, [id,m.employeeCode,m.fullName,m.email,m.phone,m.jobTitle,m.department,m.roleKey,m.status,m.notes]);
        if (!result.rowCount) return response(res, 404, { success: false, error: 'Team member not found.' });
      }
      return response(res, req.method === 'POST' ? 201 : 200, { success: true, teamMember: mapRow(result.rows[0]) });
    }
    if (!/^\d+$/.test(id)) return response(res, 400, { success: false, error: 'Valid team member ID required.' });
    const result = await client.query("UPDATE pfre_team_members SET status='inactive',updated_at=CURRENT_TIMESTAMP WHERE id=$1 RETURNING id", [id]);
    if (!result.rowCount) return response(res, 404, { success: false, error: 'Team member not found.' });
    return response(res, 200, { success: true, message: 'Team member deactivated.' });
  } catch (error) {
    const msg = error?.message || '';
    console.error('Team directory API error:', msg);
    if (/duplicate key|unique constraint/i.test(msg)) return response(res, 409, { success: false, error: 'Employee code or email already exists.' });
    if (/employee code|full name|valid email|valid phone|invalid status|invalid team role|too long|text\./i.test(msg)) return response(res, 400, { success: false, error: msg });
    if (/relation .* does not exist/i.test(msg)) return response(res, 503, { success: false, error: 'Team directory table is not installed. Apply the migration in Neon.' });
    return response(res, 500, { success: false, error: 'Team directory operation failed.' });
  } finally { if (client) client.release(); }
}
