/**
 * PFRE CRM — Centralized leads API.
 * All operations require a valid signed __Host-pfre_session cookie.
 * PostgreSQL is the system of record; the migration must be applied first.
 */
import crypto from 'node:crypto';
import { Pool } from 'pg';

const COOKIE_NAME = '__Host-pfre_session';
const MAX_BODY_BYTES = 100_000;
const ALLOWED_ROLES = new Set(['owner', 'super_admin', 'admin', 'agent']);
const STAGES = new Set(['new', 'contacted', 'visit_scheduled', 'negotiation', 'closed', 'lost']);
const INTENTS = new Set(['buy', 'rent', 'commercial', 'lease', 'legal', 'other']);

const databaseUrl = process.env.POSTGRES_URL || process.env.DATABASE_URL;
const pool = databaseUrl ? new Pool({
  connectionString: databaseUrl,
  ssl: process.env.PGSSLMODE === 'disable' ? false : { rejectUnauthorized: true },
  max: 3,
  idleTimeoutMillis: 10_000,
  connectionTimeoutMillis: 5_000
}) : null;

function respond(res, status, payload) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  return res.status(status).json(payload);
}

function getCookie(req) {
  for (const part of String(req.headers.cookie || '').split(';')) {
    const index = part.indexOf('=');
    if (index > 0 && part.slice(0, index).trim() === COOKIE_NAME) {
      return part.slice(index + 1).trim();
    }
  }
  return '';
}

function authenticate(req) {
  const secret = process.env.SESSION_SECRET || '';
  if (secret.length < 32) return { ok: false, status: 503, error: 'Server authentication is not configured.' };

  const token = getCookie(req);
  if (!token || token.length > 4096) return { ok: false, status: 401, error: 'Authentication required. Please sign in again.' };

  const separator = token.lastIndexOf('.');
  if (separator < 1 || separator === token.length - 1) return { ok: false, status: 401, error: 'Invalid session. Please sign in again.' };

  const encodedPayload = token.slice(0, separator);
  const supplied = Buffer.from(token.slice(separator + 1));
  const expected = Buffer.from(crypto.createHmac('sha256', secret).update(encodedPayload).digest('base64url'));
  if (supplied.length !== expected.length || !crypto.timingSafeEqual(supplied, expected)) {
    return { ok: false, status: 401, error: 'Invalid session. Please sign in again.' };
  }

  try {
    const user = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8'));
    if (!user || typeof user.email !== 'string' || !ALLOWED_ROLES.has(user.role) ||
        !Number.isInteger(user.exp) || user.exp <= Math.floor(Date.now() / 1000)) {
      return { ok: false, status: 401, error: 'Session expired. Please sign in again.' };
    }
    return { ok: true, user: { email: user.email.toLowerCase(), role: user.role } };
  } catch {
    return { ok: false, status: 401, error: 'Invalid session. Please sign in again.' };
  }
}

function sameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    const url = new URL(origin);
    const host = String(req.headers['x-forwarded-host'] || req.headers.host || '')
      .split(',')[0].trim().toLowerCase();
    return url.protocol === 'https:' && Boolean(host) && url.host.toLowerCase() === host;
  } catch { return false; }
}

function readBody(req) {
  let body = req.body;
  if (typeof body === 'string') {
    if (Buffer.byteLength(body, 'utf8') > MAX_BODY_BYTES) throw Object.assign(new Error('Request body is too large.'), { status: 413 });
    try { body = JSON.parse(body); } catch { throw Object.assign(new Error('Request body must be valid JSON.'), { status: 400 }); }
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw Object.assign(new Error('A valid JSON request body is required.'), { status: 400 });
  }
  if (Buffer.byteLength(JSON.stringify(body), 'utf8') > MAX_BODY_BYTES) {
    throw Object.assign(new Error('Request body is too large.'), { status: 413 });
  }
  return body;
}

function field(value, label, max, required = false) {
  if (value === undefined || value === null) {
    if (required) throw Object.assign(new Error(label + ' is required.'), { status: 400 });
    return '';
  }
  if (typeof value !== 'string') throw Object.assign(new Error(label + ' must be text.'), { status: 400 });
  const result = value.trim();
  if (required && !result) throw Object.assign(new Error(label + ' is required.'), { status: 400 });
  if (result.length > max) throw Object.assign(new Error(label + ' is too long.'), { status: 400 });
  return result;
}

function normalizeLead(input, creating) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw Object.assign(new Error('Lead details are required.'), { status: 400 });
  }
  const name = field(input.name, 'Client name', 255, true);
  const phone = field(input.phone, 'Phone number', 32, true);
  if (!/^[+0-9][0-9+ ()-]{6,31}$/.test(phone)) {
    throw Object.assign(new Error('Enter a valid phone number.'), { status: 400 });
  }
  const email = field(input.email, 'Email address', 254);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw Object.assign(new Error('Enter a valid email address.'), { status: 400 });
  }
  const intent = field(input.intent || 'buy', 'Requirement intent', 40, true);
  const stage = field(input.stage || 'new', 'Lead stage', 32, true);
  const source = field(input.source || 'manual', 'Lead source', 80, true);
  if (!INTENTS.has(intent)) throw Object.assign(new Error('Invalid requirement intent.'), { status: 400 });
  if (!STAGES.has(stage)) throw Object.assign(new Error('Invalid lead stage.'), { status: 400 });
  const followUpAt = input.followUpAt ? field(input.followUpAt, 'Follow-up date', 10) : '';
  if (followUpAt && !/^\d{4}-\d{2}-\d{2}$/.test(followUpAt)) {
    throw Object.assign(new Error('Follow-up date must use YYYY-MM-DD.'), { status: 400 });
  }
  const notes = field(input.notes, 'Notes', 20000);
  const locality = field(input.locality, 'Locality', 128);
  const budget = field(input.budget, 'Budget', 128);
  const assigned = input.assignedTeamMemberId === undefined || input.assignedTeamMemberId === null || input.assignedTeamMemberId === ''
    ? null : Number(input.assignedTeamMemberId);
  if (assigned !== null && (!Number.isSafeInteger(assigned) || assigned < 1)) {
    throw Object.assign(new Error('Choose a valid team member.'), { status: 400 });
  }
  return {
    id: creating ? 'lead-' + crypto.randomUUID() : field(input.id, 'Lead ID', 64, true),
    name, phone, email: email || null, intent, locality: locality || null, budget: budget || null,
    stage, source, followUpAt: followUpAt || null, notes: notes || null, assignedTeamMemberId: assigned
  };
}

function formatLead(row) {
  return {
    id: row.id, name: row.name, phone: row.phone, email: row.email || '',
    intent: row.intent, locality: row.locality || '', budget: row.budget || '',
    stage: row.stage, source: row.source, followUpAt: row.follow_up_at || null,
    notes: row.notes || '', assignedTeamMemberId: row.assigned_team_member_id,
    createdAt: row.created_at, updatedAt: row.updated_at
  };
}

async function validateAssignee(client, id) {
  if (id === null) return;
  const result = await client.query(
    "SELECT id FROM public.pfre_team_members WHERE id = $1 AND status = 'active'",
    [id]
  );
  if (!result.rowCount) throw Object.assign(new Error('The selected team member does not exist or is inactive.'), { status: 400 });
}

async function logActivity(client, leadId, eventType, description, email, data = {}) {
  await client.query(
    'INSERT INTO public.pfre_crm_lead_activity (lead_id, event_type, description, actor_email, event_data) VALUES ($1,$2,$3,$4,$5::jsonb)',
    [leadId, eventType, description, email, JSON.stringify(data)]
  );
}

export default async function handler(req, res) {
  if (['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'].includes(req.method)) {
    res.setHeader('Allow', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  }
  if (req.method === 'OPTIONS') {
    res.setHeader('Cache-Control', 'no-store, max-age=0');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.status(204).end();
  }
  if (!['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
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
      const result = await client.query(
        'SELECT * FROM public.pfre_crm_leads WHERE deleted_at IS NULL ORDER BY created_at DESC LIMIT 1000'
      );
      const activityResult = await client.query(
        \`SELECT a.id, a.event_type, a.description, a.actor_email, a.created_at,
                l.name AS lead_name
         FROM public.pfre_crm_lead_activity a
         LEFT JOIN public.pfre_crm_leads l ON l.id = a.lead_id
         ORDER BY a.created_at DESC
         LIMIT 30\`
      );
      const activity = activityResult.rows.map(row => ({
        id: row.id,
        type: row.event_type,
        title: row.event_type === 'lead_created' ? 'Lead created' :
          row.event_type === 'lead_archived' ? 'Lead archived' :
          row.event_type === 'lead_updated' ? 'Lead updated' :
          row.event_type === 'stage_changed' ? 'Lead stage changed' :
          row.event_type === 'followup_completed' ? 'Follow-up completed' : 'CRM activity',
        description: [row.lead_name, row.description, row.actor_email].filter(Boolean).join(' · '),
        at: row.created_at
      }));
      return respond(res, 200, { success: true, leads: result.rows.map(formatLead), activity });
    }

    const body = readBody(req);
    await client.query('BEGIN');
    transactionStarted = true;

    if (req.method === 'POST' && body.activity) {
      const input = body.activity;
      const leadId = field(input.leadId, 'Lead ID', 64, true);
      const type = field(input.type, 'Activity type', 40, true);
      const description = field(input.description, 'Activity description', 240, true);
      if (!['stage_changed', 'followup_completed'].includes(type)) {
        throw Object.assign(new Error('Unsupported CRM activity type.'), { status: 400 });
      }
      const leadCheck = await client.query(
        'SELECT id FROM public.pfre_crm_leads WHERE id=$1 AND deleted_at IS NULL',
        [leadId]
      );
      if (!leadCheck.rowCount) {
        await client.query('ROLLBACK');
        transactionStarted = false;
        return respond(res, 404, { success: false, error: 'Lead not found.' });
      }
      const inserted = await client.query(
        \`INSERT INTO public.pfre_crm_lead_activity
          (lead_id,event_type,description,actor_email,event_data)
         VALUES ($1,$2,$3,$4,$5::jsonb)
         RETURNING id,event_type,description,actor_email,created_at\`,
        [leadId, type, description, auth.user.email, JSON.stringify({ source: 'crm_ui' })]
      );
      await client.query('COMMIT');
      transactionStarted = false;
      const row = inserted.rows[0];
      return respond(res, 201, {
        success: true,
        activity: {
          id: row.id, type: row.event_type,
          title: type === 'stage_changed' ? 'Lead stage changed' : 'Follow-up completed',
          description: row.description, actorEmail: row.actor_email, at: row.created_at
        }
      });
    }

    if (req.method === 'POST') {
      const lead = normalizeLead(body.lead, true);
      await validateAssignee(client, lead.assignedTeamMemberId);
      const result = await client.query(
        \`INSERT INTO public.pfre_crm_leads
          (id,name,phone,email,intent,locality,budget,stage,source,follow_up_at,notes,assigned_team_member_id,created_by,updated_by,legacy_payload)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$13,$14::jsonb)
         RETURNING *\`,
        [lead.id,lead.name,lead.phone,lead.email,lead.intent,lead.locality,lead.budget,lead.stage,lead.source,lead.followUpAt,lead.notes,lead.assignedTeamMemberId,auth.user.email,JSON.stringify(body.lead)]
      );
      await logActivity(client, lead.id, 'lead_created', 'Lead created', auth.user.email, { source: lead.source });
      await client.query('COMMIT');
      transactionStarted = false;
      return respond(res, 201, { success: true, lead: formatLead(result.rows[0]) });
    }

    if (req.method === 'PUT' || req.method === 'PATCH') {
      const lead = normalizeLead(body.lead, false);
      await validateAssignee(client, lead.assignedTeamMemberId);
      const result = await client.query(
        \`UPDATE public.pfre_crm_leads SET
          name=$2,phone=$3,email=$4,intent=$5,locality=$6,budget=$7,stage=$8,source=$9,
          follow_up_at=$10,notes=$11,assigned_team_member_id=$12,updated_by=$13,updated_at=CURRENT_TIMESTAMP
         WHERE id=$1 AND deleted_at IS NULL RETURNING *\`,
        [lead.id,lead.name,lead.phone,lead.email,lead.intent,lead.locality,lead.budget,lead.stage,lead.source,lead.followUpAt,lead.notes,lead.assignedTeamMemberId,auth.user.email]
      );
      if (!result.rowCount) {
        await client.query('ROLLBACK');
        transactionStarted = false;
        return respond(res, 404, { success: false, error: 'Lead not found.' });
      }
      await logActivity(client, lead.id, 'lead_updated', 'Lead details updated', auth.user.email, { stage: lead.stage });
      await client.query('COMMIT');
      transactionStarted = false;
      return respond(res, 200, { success: true, lead: formatLead(result.rows[0]) });
    }

    if (req.method === 'DELETE') {
      const id = field(body.id, 'Lead ID', 64, true);
      const result = await client.query(
        'UPDATE public.pfre_crm_leads SET deleted_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP,updated_by=$2 WHERE id=$1 AND deleted_at IS NULL RETURNING id',
        [id, auth.user.email]
      );
      if (!result.rowCount) {
        await client.query('ROLLBACK');
        transactionStarted = false;
        return respond(res, 404, { success: false, error: 'Lead not found.' });
      }
      await logActivity(client, id, 'lead_archived', 'Lead archived', auth.user.email);
      await client.query('COMMIT');
      transactionStarted = false;
      return respond(res, 200, { success: true, message: 'Lead archived.' });
    }
  } catch (error) {
    if (transactionStarted && client) {
      try { await client.query('ROLLBACK'); } catch (rollbackError) {
        console.error('PFRE leads API rollback failed:', rollbackError?.message || 'unknown error');
      }
    }
    const status = Number.isInteger(error?.status) ? error.status : 500;
    if (status === 500) console.error('PFRE leads API failed:', error?.message || 'unknown error');
    if (status === 500 && /relation .* does not exist/i.test(String(error?.message || ''))) {
      return respond(res, 503, { success: false, error: 'CRM database tables are not ready. Apply the Preview CRM leads migration first.' });
    }
    return respond(res, status, { success: false, error: status === 500 ? 'Lead operation failed. Check server logs.' : error.message });
  } finally {
    if (client) client.release();
  }
}