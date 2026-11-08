/**
 * PFRE CRM — Shared site inspection visits API.
 * Requires migrations/20261108_create_crm_site_visits.sql on Preview.
 */
import crypto from 'node:crypto';
import { Pool } from 'pg';

const COOKIE_NAME = '__Host-pfre_session';
const ROLES = new Set(['owner', 'super_admin', 'admin', 'agent']);
const STATUSES = new Set(['pending', 'confirmed', 'completed', 'rescheduled', 'cancelled']);
const INTENTS = new Set(['buy', 'rent', 'commercial', 'lease', 'legal', 'other']);
const DATABASE_URL = process.env.POSTGRES_URL || process.env.DATABASE_URL;
const pool = DATABASE_URL ? new Pool({
  connectionString: DATABASE_URL,
  ssl: process.env.PGSSLMODE === 'disable' ? false : { rejectUnauthorized: true },
  max: 3,
  connectionTimeoutMillis: 5000,
  idleTimeoutMillis: 10000
}) : null;

function respond(res, status, payload) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  return res.status(status).json(payload);
}

function authenticate(req) {
  const secret = process.env.SESSION_SECRET || '';
  if (secret.length < 32) return { ok: false, status: 503, error: 'Server authentication is not configured.' };
  let token = '';
  for (const part of String(req.headers.cookie || '').split(';')) {
    const index = part.indexOf('=');
    if (index > 0 && part.slice(0, index).trim() === COOKIE_NAME) token = part.slice(index + 1).trim();
  }
  if (!token || token.length > 4096) return { ok: false, status: 401, error: 'Authentication required.' };
  const separator = token.lastIndexOf('.');
  if (separator < 1) return { ok: false, status: 401, error: 'Invalid session.' };
  const encoded = token.slice(0, separator);
  const supplied = Buffer.from(token.slice(separator + 1));
  const expected = Buffer.from(crypto.createHmac('sha256', secret).update(encoded).digest('base64url'));
  if (supplied.length !== expected.length || !crypto.timingSafeEqual(supplied, expected)) {
    return { ok: false, status: 401, error: 'Invalid session.' };
  }
  try {
    const session = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (!session || typeof session.email !== 'string' || !ROLES.has(session.role) ||
        !Number.isInteger(session.exp) || session.exp <= Math.floor(Date.now() / 1000)) {
      return { ok: false, status: 401, error: 'Session expired or unauthorized.' };
    }
    return { ok: true, user: { email: session.email.toLowerCase(), role: session.role } };
  } catch {
    return { ok: false, status: 401, error: 'Invalid session.' };
  }
}

function sameOrigin(req) {
  if (!req.headers.origin) return true;
  try {
    const origin = new URL(req.headers.origin);
    const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim().toLowerCase();
    return origin.protocol === 'https:' && Boolean(host) && origin.host.toLowerCase() === host;
  } catch { return false; }
}

function bodyOf(req) {
  let body = req.body;
  if (typeof body === 'string') {
    if (Buffer.byteLength(body, 'utf8') > 30000) throw Object.assign(new Error('Request body is too large.'), { status: 413 });
    try { body = JSON.parse(body); } catch { throw Object.assign(new Error('Request body must be valid JSON.'), { status: 400 }); }
  }
  if (!body || typeof body !== 'object' || Array.isArray(body) ||
      Buffer.byteLength(JSON.stringify(body), 'utf8') > 30000) {
    throw Object.assign(new Error('A valid JSON request body is required.'), { status: 400 });
  }
  return body;
}

function textField(value, label, max, required = false) {
  if (value === undefined || value === null) value = '';
  if (typeof value !== 'string') throw Object.assign(new Error(label + ' must be text.'), { status: 400 });
  const result = value.trim();
  if (required && !result) throw Object.assign(new Error(label + ' is required.'), { status: 400 });
  if (result.length > max) throw Object.assign(new Error(label + ' is too long.'), { status: 400 });
  return result;
}

function positiveId(value, label, optional = false) {
  if ((value === undefined || value === null || value === '') && optional) return null;
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id < 1) throw Object.assign(new Error(label + ' must be a valid ID.'), { status: 400 });
  return id;
}

function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw Object.assign(new Error('Visit date must use YYYY-MM-DD.'), { status: 400 });
  }
  const date = new Date(value + 'T00:00:00Z');
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw Object.assign(new Error('Visit date must be a real calendar date.'), { status: 400 });
  }
  return value;
}

function normalize(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw Object.assign(new Error('Visit details are required.'), { status: 400 });
  }
  const teamMemberId = positiveId(input.teamMemberId, 'Assigned advisor');
  const leadId = input.leadId ? textField(input.leadId, 'Lead ID', 64) : null;
  const clientName = textField(input.clientName, 'Client name', 255, true);
  const clientPhone = textField(input.clientPhone, 'Client phone', 32);
  if (clientPhone && !/^[+0-9][0-9+ ()-]{6,31}$/.test(clientPhone)) {
    throw Object.assign(new Error('Enter a valid client phone number.'), { status: 400 });
  }
  const propertyTitle = textField(input.propertyTitle, 'Property title', 255, true);
  const locality = textField(input.locality, 'Locality', 128);
  const visitDate = validDate(input.visitDate);
  const visitTime = textField(input.visitTime, 'Visit time', 5, true);
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(visitTime)) {
    throw Object.assign(new Error('Visit time must use 24-hour HH:MM format.'), { status: 400 });
  }
  const intent = textField(input.intent || 'buy', 'Requirement intent', 40, true);
  const status = textField(input.status || 'confirmed', 'Visit status', 24, true);
  if (!INTENTS.has(intent)) throw Object.assign(new Error('Invalid requirement intent.'), { status: 400 });
  if (!STATUSES.has(status)) throw Object.assign(new Error('Invalid visit status.'), { status: 400 });
  const notes = textField(input.notes, 'Notes', 5000);
  return { teamMemberId, leadId, clientName, clientPhone, propertyTitle, locality, visitDate, visitTime, intent, status, notes };
}

function format(row) {
  return {
    id: String(row.id), leadId: row.lead_id || '',
    teamMemberId: row.team_member_id, advisor: row.advisor_name || '',
    clientName: row.client_name, clientPhone: row.client_phone,
    propertyTitle: row.property_title, locality: row.locality,
    date: row.visit_date, time: String(row.visit_time).slice(0, 5),
    intent: row.intent, status: row.status, notes: row.notes || '',
    createdAt: row.created_at, updatedAt: row.updated_at
  };
}

async function ensureReferences(client, visit, requireActiveMember = true) {
  const member = await client.query(
    'SELECT id FROM public.pfre_team_members WHERE id=$1' + (requireActiveMember ? " AND status='active'" : ''),
    [visit.teamMemberId]
  );
  if (!member.rowCount) throw Object.assign(new Error('The assigned advisor does not exist or is inactive.'), { status: 400 });
  if (visit.leadId) {
    const lead = await client.query('SELECT id FROM public.pfre_crm_leads WHERE id=$1 AND deleted_at IS NULL', [visit.leadId]);
    if (!lead.rowCount) throw Object.assign(new Error('The linked CRM lead was not found.'), { status: 400 });
  }
}

const SELECT_SQL = `
  SELECT v.*, m.full_name AS advisor_name
  FROM public.pfre_crm_site_visits v
  JOIN public.pfre_team_members m ON m.id=v.team_member_id
`;

export default async function handler(req, res) {
  res.setHeader('Allow', 'GET, POST, PUT, DELETE, OPTIONS');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (!['GET', 'POST', 'PUT', 'DELETE'].includes(req.method)) {
    return respond(res, 405, { success: false, error: 'Method not allowed.' });
  }
  if (!sameOrigin(req)) return respond(res, 403, { success: false, error: 'Cross-origin request rejected.' });
  const auth = authenticate(req);
  if (!auth.ok) return respond(res, auth.status, { success: false, error: auth.error });
  if (!pool) return respond(res, 503, { success: false, error: 'PostgreSQL is not configured.' });

  let client;
  let transactionStarted = false;
  try {
    client = await pool.connect();
    if (req.method === 'GET') {
      if (String(req.query?.reference || '') === 'teamMembers') {
        const members = await client.query(
          "SELECT id, full_name FROM public.pfre_team_members WHERE status='active' ORDER BY full_name ASC"
        );
        return respond(res, 200, {
          success: true,
          teamMembers: members.rows.map(row => ({ id: String(row.id), fullName: row.full_name }))
        });
      }
      const params = [];
      const where = [];
      const from = req.query?.from;
      const to = req.query?.to;
      if (from) { params.push(validDate(String(from))); where.push('v.visit_date >= $' + params.length); }
      if (to) { params.push(validDate(String(to))); where.push('v.visit_date <= $' + params.length); }
      if (req.query?.teamMemberId) {
        params.push(positiveId(req.query.teamMemberId, 'Team member ID'));
        where.push('v.team_member_id = $' + params.length);
      }
      if (req.query?.status && req.query.status !== 'all') {
        if (!STATUSES.has(String(req.query.status))) throw Object.assign(new Error('Invalid visit status filter.'), { status: 400 });
        params.push(String(req.query.status)); where.push('v.status = $' + params.length);
      }
      const sql = SELECT_SQL + (where.length ? ' WHERE ' + where.join(' AND ') : '') +
        ' ORDER BY v.visit_date ASC, v.visit_time ASC, v.id ASC LIMIT 1000';
      const result = await client.query(sql, params);
      return respond(res, 200, { success: true, visits: result.rows.map(format) });
    }

    const body = bodyOf(req);
    if (req.method === 'DELETE') {
      const id = positiveId(body.id, 'Visit ID');
      const result = await client.query(
        "UPDATE public.pfre_crm_site_visits SET status='cancelled',updated_at=CURRENT_TIMESTAMP,updated_by=$2 WHERE id=$1 AND status <> 'cancelled' RETURNING id",
        [id, auth.user.email]
      );
      if (!result.rowCount) return respond(res, 404, { success: false, error: 'Visit not found or already cancelled.' });
      return respond(res, 200, { success: true, message: 'Visit cancelled.' });
    }

    const visit = normalize(body.visit);
    await ensureReferences(client, visit, req.method === 'POST');
    await client.query('BEGIN');
    transactionStarted = true;
    let result;
    if (req.method === 'POST') {
      result = await client.query(
        `INSERT INTO public.pfre_crm_site_visits
          (lead_id,team_member_id,client_name,client_phone,property_title,locality,visit_date,visit_time,intent,status,notes,created_by,updated_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$12)
         RETURNING *`,
        [visit.leadId,visit.teamMemberId,visit.clientName,visit.clientPhone,visit.propertyTitle,visit.locality,
          visit.visitDate,visit.visitTime,visit.intent,visit.status,visit.notes,auth.user.email]
      );
    } else {
      const id = positiveId(body.id, 'Visit ID');
      result = await client.query(
        `UPDATE public.pfre_crm_site_visits SET
          lead_id=$2,team_member_id=$3,client_name=$4,client_phone=$5,property_title=$6,locality=$7,
          visit_date=$8,visit_time=$9,intent=$10,status=$11,notes=$12,updated_by=$13,updated_at=CURRENT_TIMESTAMP
         WHERE id=$1 RETURNING *`,
        [id,visit.leadId,visit.teamMemberId,visit.clientName,visit.clientPhone,visit.propertyTitle,visit.locality,
          visit.visitDate,visit.visitTime,visit.intent,visit.status,visit.notes,auth.user.email]
      );
      if (!result.rowCount) throw Object.assign(new Error('Visit not found.'), { status: 404 });
    }
    await client.query('COMMIT');
    transactionStarted = false;
    const full = await client.query(SELECT_SQL + ' WHERE v.id=$1', [result.rows[0].id]);
    return respond(res, req.method === 'POST' ? 201 : 200, { success: true, visit: format(full.rows[0]) });
  } catch (error) {
    if (client && transactionStarted) { try { await client.query('ROLLBACK'); } catch {} }
    const message = error?.message || '';
    const status = error.status || (/duplicate key|unique constraint/i.test(message) ? 409 :
      /relation .* does not exist/i.test(message) ? 503 : 500);
    console.error('PFRE site visits API error:', message || 'unknown');
    return respond(res, status, {
      success: false,
      error: status === 503 ? 'Site visit database is not installed. Apply the Preview site visits migration first.' :
        status < 500 ? message : 'Site visit operation failed. Check server logs.'
    });
  } finally {
    if (client) client.release();
  }
}
