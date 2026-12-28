import { getPool } from '../lib/db/pool.js';
import legacyTeamDirectoryHandler from '../lib/legacy-team-directory-handler.js';
import { getTenantContext } from '../lib/auth/tenant-context.js';
import { withTenantTransaction } from '../lib/db/tenant-transaction.js';
import { requirePermission, permissionErrorResponse } from '../lib/auth/permissions.js';

const pool = getPool();

function response(res, status, data) {
  res.setHeader('Cache-Control', 'no-store, private');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return res.status(status).json(data);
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
  return {
    employeeCode: clean(member.employeeCode, 40, true),
    fullName: clean(member.fullName, 180, true),
    email: email || null, phone: phone || null,
    jobTitle: clean(member.jobTitle, 120) || null,
    department: clean(member.department, 120) || null,
    roleKey, status, notes: clean(member.notes, 4000) || null
  };
}
function mapRow(r) {
  return {
    id: String(r.id), employeeCode: r.employee_code, fullName: r.full_name,
    email: r.email || '', phone: r.phone || '', jobTitle: r.job_title || '',
    department: r.department || '', roleKey: r.role_key, status: r.status,
    notes: r.notes || '', createdAt: r.created_at, updatedAt: r.updated_at
  };
}
async function sendTwilio(to, body, from) {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  if (!sid || !token || !from) throw new Error('SMS provider is not configured in Vercel.');
  const result = await fetch('https://api.twilio.com/2010-04-01/Accounts/' + encodeURIComponent(sid) + '/Messages.json', {
    method: 'POST',
    headers: {
      Authorization: 'Basic ' + Buffer.from(sid + ':' + token).toString('base64'),
      'Content-Type': 'application/x-www-form-urlencoded'
    },
    body: new URLSearchParams({ To: to, From: from, Body: body }).toString()
  });
  if (!result.ok) throw new Error('SMS/WhatsApp provider rejected the message.');
}
async function sendEmail(to, subject, textBody) {
  const key = process.env.RESEND_API_KEY;
  const fromAddress = process.env.MAIL_FROM_ADDRESS || process.env.NOTIFICATION_FROM_EMAIL || '';
  const fromName = process.env.MAIL_FROM_NAME || 'Property Finder Real Estate';
  if (!key || !fromAddress) throw new Error('Email provider is not configured in Vercel.');
  const from = fromAddress.includes('<') ? fromAddress : `${fromName} <${fromAddress}>`;
  const result = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from, to: [to], subject, text: textBody })
  });
  if (!result.ok) throw new Error('Email provider rejected the message.');
}

const columns = 'id, employee_code, full_name, email, phone, job_title, department, role_key, status, notes, created_at, updated_at';

export default async function handler(req, res) {
  // Production stays on the pre-SaaS implementation until its separate Neon migration is approved.
  if (process.env.VERCEL_ENV === 'production' && process.env.PFRE_SAAS_TENANT_AUTH_ENABLED !== 'true') {
    return legacyTeamDirectoryHandler(req, res);
  }
  res.setHeader('Allow', 'GET, POST, PUT, DELETE');
  if (!['GET', 'POST', 'PUT', 'DELETE'].includes(req.method)) return response(res, 405, { success:false, error:'Method not allowed.' });
  if (req.headers.origin) {
    const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim().toLowerCase();
    try {
      const origin = new URL(req.headers.origin);
      if (origin.protocol !== 'https:' || origin.host.toLowerCase() !== host) return response(res, 403, { success:false, error:'Cross-origin request rejected.' });
    } catch {
      return response(res, 403, { success:false, error:'Invalid origin.' });
    }
  }
  if (!pool) return response(res, 503, { success:false, error:'PostgreSQL is not configured.' });

  try {
    const context = await getTenantContext(req);
    const action = String(req.query?.action || '');
    if (req.method === 'POST' && action === 'notify') {
      requirePermission(context, 'employees.view');
      requirePermission(context, 'contacts.update');
      const channels = Array.isArray(req.body?.channels) ? [...new Set(req.body.channels)] : [];
      if (!channels.length || channels.some(c => !['sms','whatsapp','email'].includes(c))) {
        return response(res, 400, { success:false, error:'Select SMS, WhatsApp, and/or email.' });
      }
      const memberId = String(req.body?.teamMemberId || '');
      if (!/^\d+$/.test(memberId)) return response(res, 400, { success:false, error:'Choose a team member from the central directory.' });
      const found = await withTenantTransaction(pool, context, (client) => client.query(
        'SELECT id, full_name, email, phone, status FROM pfre_team_members WHERE id=$1 AND organization_id=$2',
        [memberId, context.organizationId]
      ));
      if (!found.rowCount) return response(res, 404, { success:false, error:'Assigned team member was not found in this organisation.' });
      const member = found.rows[0];
      if (member.status !== 'active') return response(res, 409, { success:false, error:'This team member is inactive.' });
      const phone = String(member.phone || '').trim();
      const emailAddress = String(member.email || '').trim();
      if (channels.some(c => c === 'sms' || c === 'whatsapp') && !/^\+[1-9]\d{7,14}$/.test(phone)) {
        return response(res, 400, { success:false, error:'The selected team member needs a valid mobile number with country code.' });
      }
      if (channels.includes('email') && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailAddress)) {
        return response(res, 400, { success:false, error:'The selected team member needs a valid email address.' });
      }
      const contact = req.body?.contact || {};
      const safeText = (value, max=180) => typeof value === 'string' ? value.trim().slice(0,max) : '';
      const summary = [
        'PFRE contact assigned to you',
        'Contact: ' + safeText(contact.name),
        'Category: ' + safeText(contact.category,64),
        'Locality: ' + safeText(contact.locality,100),
        'Building: ' + safeText(contact.building,150),
        'Please sign in to the PFRE contact directory for the full record.'
      ].join('\n');
      const results = {};
      try {
        for (const channel of channels) {
          if (channel === 'sms') {
            await sendTwilio(phone, summary, process.env.TWILIO_PHONE_NUMBER);
            results.sms = 'accepted';
          }
          if (channel === 'whatsapp') {
            const from = process.env.TWILIO_WHATSAPP_FROM;
            if (!from) throw new Error('WhatsApp provider is not configured in Vercel.');
            await sendTwilio('whatsapp:' + phone, summary, from.startsWith('whatsapp:') ? from : 'whatsapp:' + from);
            results.whatsapp = 'accepted';
          }
          if (channel === 'email') {
            await sendEmail(emailAddress, 'PFRE contact assignment: ' + safeText(contact.name,120),
              'Hello ' + member.full_name + ',\n\n' + summary + '\n\nProperty Finder Real Estate');
            results.email = 'accepted';
          }
        }
        return response(res, 200, { success:true, teamMemberId:String(member.id), results, message:'Selected notification(s) accepted by provider.' });
      } catch (error) {
        console.error('Contact notification error:', error?.message || 'unknown');
        return response(res, 502, { success:false, results, error:error?.message || 'Notification failed.' });
      }
    }

    const id = String(req.body?.id ?? req.query?.id ?? '').trim();
    if (req.method === 'GET') {
      requirePermission(context, 'employees.view');
      const all = String(req.query?.includeInactive || '') === 'true';
      const result = await withTenantTransaction(pool, context, (client) => client.query(
        'SELECT ' + columns + ' FROM pfre_team_members WHERE organization_id=$1 ' +
        (all ? '' : "AND status='active' ") + 'ORDER BY full_name ASC',
        [context.organizationId]
      ));
      return response(res, 200, { success:true, teamMembers:result.rows.map(mapRow) });
    }

    if (req.method === 'POST' || req.method === 'PUT') {
      requirePermission(context, req.method === 'POST' ? 'employees.create' : 'employees.update');
      const member = normalize(req.body?.teamMember);
      let result;
      if (req.method === 'POST') {
        result = await withTenantTransaction(pool, context, (client) => client.query(
          `INSERT INTO pfre_team_members
            (organization_id,employee_code,full_name,email,phone,job_title,department,role_key,status,notes,created_by,updated_by)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$11)
           RETURNING ${columns}`,
          [context.organizationId,member.employeeCode,member.fullName,member.email,member.phone,member.jobTitle,member.department,member.roleKey,member.status,member.notes,context.email]
        ));
      } else {
        if (!/^\d+$/.test(id)) return response(res, 400, { success:false, error:'Valid team member ID required.' });
        result = await withTenantTransaction(pool, context, (client) => client.query(
          `UPDATE pfre_team_members SET employee_code=$3,full_name=$4,email=$5,phone=$6,
             job_title=$7,department=$8,role_key=$9,status=$10,notes=$11,
             updated_at=CURRENT_TIMESTAMP,updated_by=$12
           WHERE id=$1 AND organization_id=$2 RETURNING ${columns}`,
          [id,context.organizationId,member.employeeCode,member.fullName,member.email,member.phone,member.jobTitle,member.department,member.roleKey,member.status,member.notes,context.email]
        ));
        if (!result.rowCount) return response(res, 404, { success:false, error:'Team member not found in this organisation.' });
      }
      return response(res, req.method === 'POST' ? 201 : 200, { success:true, teamMember:mapRow(result.rows[0]) });
    }

    requirePermission(context, 'employees.delete');
    if (!/^\d+$/.test(id)) return response(res, 400, { success:false, error:'Valid team member ID required.' });
    const result = await withTenantTransaction(pool, context, (client) => client.query(
      "UPDATE pfre_team_members SET status='inactive',updated_at=CURRENT_TIMESTAMP,updated_by=$3 WHERE id=$1 AND organization_id=$2 RETURNING id",
      [id,context.organizationId,context.email]
    ));
    if (!result.rowCount) return response(res, 404, { success:false, error:'Team member not found in this organisation.' });
    return response(res, 200, { success:true, message:'Team member deactivated.' });
  } catch (error) {
    const msg = error?.message || '';
    if (['AUTHENTICATION_REQUIRED','PERMISSION_DENIED','ACTIVE_ORGANIZATION_MEMBERSHIP_REQUIRED','ORGANIZATION_SELECTION_REQUIRED','DATABASE_NOT_CONFIGURED','SESSION_CONFIGURATION_ERROR','TENANT_DATABASE_CONTEXT_REQUIRED'].includes(msg)) {
      return permissionErrorResponse(res, error);
    }
    console.error('Team directory API error:', msg);
    if (/duplicate key|unique constraint/i.test(msg)) return response(res, 409, { success:false, error:'Employee code or email already exists in this organisation.' });
    if (/employee code|full name|valid email|valid phone|invalid status|invalid team role|too long|text\./i.test(msg)) return response(res, 400, { success:false, error:msg });
    return response(res, 500, { success:false, error:'Team directory operation failed.' });
  }
}
