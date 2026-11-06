import { createHmac, timingSafeEqual, randomUUID } from 'node:crypto';
import { Pool } from 'pg';

const COOKIE = '__Host-pfre_session';
const ROLES = new Set(['owner', 'admin', 'super_admin', 'agent']);
const databaseUrl = process.env.POSTGRES_URL || process.env.DATABASE_URL;
const pool = databaseUrl ? new Pool({
  connectionString: databaseUrl,
  ssl: process.env.PGSSLMODE === 'disable' ? false : { rejectUnauthorized: true },
  max: 3,
  idleTimeoutMillis: 10000,
  connectionTimeoutMillis: 5000
}) : null;

function send(res, status, data) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return res.status(status).json(data);
}
function cookie(req) {
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === COOKIE) return part.slice(i + 1).trim();
  }
  return '';
}
function session(req) {
  const secret = process.env.SESSION_SECRET;
  const token = cookie(req);
  if (!secret || secret.length < 32 || !token || token.length > 4096) return false;
  const i = token.lastIndexOf('.');
  if (i < 1 || i === token.length - 1) return false;
  const payload = token.slice(0, i);
  const supplied = Buffer.from(token.slice(i + 1));
  const expected = Buffer.from(createHmac('sha256', secret).update(payload).digest('base64url'));
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) return false;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!data || typeof data.email !== 'string' || !ROLES.has(data.role) ||
      !Number.isInteger(data.exp) || data.exp <= Math.floor(Date.now() / 1000)) return null;
    return { email: data.email.trim().toLowerCase(), role: data.role, teamMemberId: data.teamMemberId ? String(data.teamMemberId) : '', staffAccountId: data.staffAccountId ? String(data.staffAccountId) : '' };
  } catch { return false; }
}
function sameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return false;
  try {
    const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim().toLowerCase();
    const parsed = new URL(origin);
    return parsed.protocol === 'https:' && parsed.host.toLowerCase() === host;
  } catch { return false; }
}
function textField(value, name, max, required = false) {
  if (value === undefined || value === null) value = '';
  if (typeof value !== 'string') throw new Error(name + ' must be text.');
  const result = value.trim();
  if (required && !result) throw new Error(name + ' is required.');
  if (result.length > max) throw new Error(name + ' is too long.');
  return result;
}
function normalize(input, partial = false) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('A lead object is required.');
  const out = {};
  const fields = {
    name: ['name', 255, true], phone: ['phone', 40, true], email: ['email', 255, false],
    intent: ['intent', 40, true], locality: ['locality', 128, false], budget: ['budget', 128, false],
    stage: ['stage', 32, false], source: ['source', 64, false], notes: ['notes', 10000, false],
    assignedTo: ['assigned_to', 255, false]
  };
  for (const [key, [column, max, required]] of Object.entries(fields)) {
    if (partial && !(key in input)) continue;
    out[column] = textField(input[key], key, max, required && !partial);
  }
  if (!partial || Object.prototype.hasOwnProperty.call(input, 'assignedTeamMemberId')) {
    const rawId = input.assignedTeamMemberId;
    if (rawId === undefined || rawId === null || rawId === '') {
      out.assigned_team_member_id = null;
    } else {
      const id = Number(rawId);
      if (!Number.isSafeInteger(id) || id < 1) throw new Error('Choose a valid team member for lead assignment.');
      out.assigned_team_member_id = id;
    }
  }
  if (out.stage && !['new','contacted','visit_scheduled','negotiation','closed','lost'].includes(out.stage)) throw new Error('Invalid lead stage.');
  if (out.intent && !['buy','rent','commercial','lease','legal','sell','loan'].includes(out.intent)) throw new Error('Invalid lead intent.');
  if (out.source && !['website_form','whatsapp_direct','phone_call','walk_in','referral','google_ads','meta_ads','other'].includes(out.source)) throw new Error('Invalid lead source.');
  if (!partial) {
    out.stage = out.stage || 'new';
    out.source = out.source || 'other';
  }
  if (out.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(out.email)) throw new Error('Enter a valid email address.');
  return out;
}
function map(row) {
  return { id: row.id, name: row.name, phone: row.phone, email: row.email || '',
    intent: row.intent, locality: row.locality || '', budget: row.budget || '',
    stage: row.stage, source: row.source, notes: row.notes || '',
    assignedTo: row.assigned_to || '', assignedTeamMemberId: row.assigned_team_member_id == null ? '' : String(row.assigned_team_member_id), followUpAt: row.follow_up_at || null, followUpNote: row.follow_up_note || '', createdAt: row.created_at, updatedAt: row.updated_at };
}
async function ensureSchema() {
  await pool.query(`CREATE TABLE IF NOT EXISTS pfre_leads (
    id VARCHAR(64) PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    phone VARCHAR(40) NOT NULL,
    email VARCHAR(255) NOT NULL DEFAULT '',
    intent VARCHAR(40) NOT NULL,
    locality VARCHAR(128) NOT NULL DEFAULT '',
    budget VARCHAR(128) NOT NULL DEFAULT '',
    stage VARCHAR(32) NOT NULL DEFAULT 'new' CHECK (stage IN ('new','contacted','visit_scheduled','negotiation','closed','lost')),
    source VARCHAR(64) NOT NULL DEFAULT 'other',
    notes TEXT NOT NULL DEFAULT '',
    assigned_to VARCHAR(255) NOT NULL DEFAULT '',
    is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`);
  // Preserve the legacy assignment label and add a verified team-member reference.
  await pool.query('ALTER TABLE pfre_leads ADD COLUMN IF NOT EXISTS assigned_team_member_id BIGINT');
  await pool.query('DO $block$ BEGIN IF to_regclass(' + "'public.pfre_team_members'" + ') IS NOT NULL AND NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = ' + "'pfre_leads_assigned_team_member_fk'" + ' AND conrelid = ' + "'public.pfre_leads'::regclass" + ') THEN ALTER TABLE public.pfre_leads ADD CONSTRAINT pfre_leads_assigned_team_member_fk FOREIGN KEY (assigned_team_member_id) REFERENCES public.pfre_team_members(id) ON DELETE SET NULL; END IF; END; $block$');
  await pool.query('CREATE INDEX IF NOT EXISTS pfre_leads_stage_created_idx ON pfre_leads (stage, created_at DESC)');
  await pool.query('CREATE INDEX IF NOT EXISTS pfre_leads_assigned_to_idx ON pfre_leads (assigned_to)');
  await pool.query('CREATE INDEX IF NOT EXISTS pfre_leads_assigned_team_member_id_idx ON pfre_leads (assigned_team_member_id)');
  await pool.query(`CREATE TABLE IF NOT EXISTS pfre_public_lead_limits (
    ip_hash CHAR(64) NOT NULL,
    window_start TIMESTAMPTZ NOT NULL,
    request_count INTEGER NOT NULL DEFAULT 1,
    PRIMARY KEY (ip_hash, window_start)
  )`);
}
// Read-only capability check: never creates or alters follow-up schema.
async function followUpCapabilities() {
  const result = await pool.query(`
    SELECT
      EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'pfre_leads'
          AND column_name = 'follow_up_at'
      ) AS has_follow_up_at,
      EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'pfre_leads'
          AND column_name = 'follow_up_note'
      ) AS has_follow_up_note,
      (to_regclass('public.pfre_lead_activities') IS NOT NULL) AS has_activity_table
  `);
  const row = result.rows[0] || {};
  return {
    followUpScheduling: row.has_follow_up_at === true && row.has_follow_up_note === true,
    activityHistory: row.has_activity_table === true
  };
}


const ACTIVITY_TYPES = new Set(['note','call','whatsapp','email','meeting','stage_change','follow_up_set','follow_up_completed']);
function normalizeActivity(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('An activity object is required.');
  const type = textField(input.type, 'activity type', 40, true);
  const details = textField(input.details, 'activity details', 3000, true);
  if (!ACTIVITY_TYPES.has(type)) throw new Error('Choose a valid activity type.');
  return { type, details };
}
function normalizeFollowUp(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('A follow-up object is required.');
  const raw = input.followUpAt;
  let followUpAt = null;
  if (raw !== null && raw !== undefined && raw !== '') {
    if (typeof raw !== 'string' || !/^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}(?::\\d{2})?(?:Z|[+-]\\d{2}:\\d{2})$/.test(raw) || Number.isNaN(Date.parse(raw))) {
      throw new Error('Follow-up date and time must be a valid ISO date with timezone.');
    }
    followUpAt = new Date(raw).toISOString();
    if (Date.parse(followUpAt) <= Date.now()) throw new Error('Choose a future follow-up date and time.');
  }
  const followUpNote = textField(input.followUpNote, 'follow-up note', 1000, false);
  if (followUpAt && !followUpNote) throw new Error('Enter a short follow-up note.');
  return { followUpAt, followUpNote };
}
function mapActivity(row) {
  return { id: row.id, leadId: row.lead_id, type: row.activity_type, details: row.details,
    createdByEmail: row.created_by_email, createdAt: row.created_at };
}
async function canAccessLead(id, agentMemberId) {
  const values = [id];
  let sql = 'SELECT id FROM pfre_leads WHERE id=$1 AND is_deleted=FALSE';
  if (agentMemberId !== null) {
    values.push(agentMemberId);
    sql += ' AND assigned_team_member_id=$2';
  }
  const result = await pool.query(sql, values);
  return result.rowCount > 0;
}

async function resolveAssignment(lead) {
  if (!Object.prototype.hasOwnProperty.call(lead, 'assigned_team_member_id')) return;
  if (lead.assigned_team_member_id === null) {
    // Clearing the selector must also clear the old display label.
    lead.assigned_to = '';
    return;
  }
  const result = await pool.query(
    "SELECT id, full_name FROM pfre_team_members WHERE id=$1 AND status='active'",
    [lead.assigned_team_member_id]
  );
  if (!result.rowCount) throw new Error('The selected team member does not exist or is inactive.');
  lead.assigned_to = result.rows[0].full_name;
}
async function allowPublicSubmission(req) {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) throw new Error('Session security is not configured.');
  const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  const address = forwarded || String(req.headers['x-real-ip'] || '').trim() || 'unknown';
  const ipHash = createHmac('sha256', secret).update(address).digest('hex');
  const now = new Date();
  const windowMs = 15 * 60 * 1000;
  const windowStart = new Date(Math.floor(now.getTime() / windowMs) * windowMs);
  const result = await pool.query(
    `INSERT INTO pfre_public_lead_limits (ip_hash, window_start, request_count)
     VALUES ($1, $2, 1)
     ON CONFLICT (ip_hash, window_start)
     DO UPDATE SET request_count = pfre_public_lead_limits.request_count + 1
     RETURNING request_count`,
    [ipHash, windowStart]
  );
  // Keep the small rate-limit table bounded; old hashed identifiers are not needed.
  await pool.query('DELETE FROM pfre_public_lead_limits WHERE window_start < CURRENT_TIMESTAMP - INTERVAL \'48 hours\'');
  return Number(result.rows[0]?.request_count || 0) <= 10;
}

export default async function handler(req, res) {
  if (!['GET','POST','PATCH','DELETE'].includes(req.method)) {
    res.setHeader('Allow','GET, POST, PATCH, DELETE');
    return send(res,405,{success:false,error:'Method not allowed.'});
  }
  const userSession = session(req);
  const authenticated = Boolean(userSession);
  if (req.method !== 'POST' && !authenticated) return send(res,401,{success:false,error:'Authentication required. Please sign in again.'});
  let agentMemberId = null;
  if (authenticated && ['admin', 'agent'].includes(userSession.role)) {
    if (!pool || !userSession.staffAccountId || !userSession.teamMemberId) {
      return send(res,401,{success:false,error:'Staff session is incomplete. Please sign in again.'});
    }
    const staff = await pool.query(
      `SELECT a.id, a.team_member_id, a.email, a.role_key, a.status,
              m.status AS member_status
         FROM pfre_staff_accounts a
         JOIN pfre_team_members m ON m.id = a.team_member_id
        WHERE a.id=$1 AND a.team_member_id=$2
          AND LOWER(BTRIM(a.email))=$3
        LIMIT 1`,
      [userSession.staffAccountId, userSession.teamMemberId, userSession.email]
    );
    const account = staff.rows[0];
    if (!account || account.status !== 'active' || account.member_status !== 'active' ||
        account.role_key !== userSession.role) {
      return send(res,401,{success:false,error:'Staff account is inactive or has changed. Please sign in again.'});
    }
    if (userSession.role === 'agent') agentMemberId = Number(account.team_member_id);
  }
  if (req.method !== 'GET' && !sameOrigin(req)) return send(res,403,{success:false,error:'Cross-origin requests are not allowed.'});
  if (!pool) return send(res,503,{success:false,error:'PostgreSQL is not configured. No changes were made.'});
  try {
    await ensureSchema();
    if (req.method === 'GET') {
      const activityFlag = String(req.query?.activity || '') === '1';
      if (activityFlag) {
        const rawId = req.query?.id;
        const leadId = typeof rawId === 'string' ? rawId.trim() : '';
        if (!/^lead-[A-Za-z0-9-]{10,80}$/.test(leadId)) return send(res,400,{success:false,error:'A valid lead ID is required.'});
        const features = await followUpCapabilities();
        if (!features.activityHistory) return send(res,409,{success:false,error:'Activity history is unavailable until the approved database migration is applied.'});
        if (!await canAccessLead(leadId, agentMemberId)) return send(res,404,{success:false,error:'Lead not found or not assigned to your account.'});
        const result = await pool.query('SELECT id, lead_id, activity_type, details, created_by_email, created_at FROM pfre_lead_activities WHERE lead_id=$1 ORDER BY created_at DESC LIMIT 200',[leadId]);
        return send(res,200,{success:true,count:result.rows.length,activities:result.rows.map(mapActivity)});
      }
      const features = await followUpCapabilities();
      const result = agentMemberId === null
        ? await pool.query('SELECT * FROM pfre_leads WHERE is_deleted = FALSE ORDER BY created_at DESC LIMIT 1000')
        : await pool.query('SELECT * FROM pfre_leads WHERE is_deleted = FALSE AND assigned_team_member_id=$1 ORDER BY created_at DESC LIMIT 1000', [agentMemberId]);
      return send(res,200,{success:true,count:result.rows.length,features,leads:result.rows.map(map)});
    }
    let body = req.body;
    if (typeof body === 'string') { try { body = JSON.parse(body); } catch { return send(res,400,{success:false,error:'Request body must be valid JSON.'}); } }
    if (!body || typeof body !== 'object' || Array.isArray(body)) return send(res,400,{success:false,error:'Request body must be an object.'});
    if (req.method === 'POST') {
      if (body.action === 'follow_up') {
        if (!authenticated) return send(res,401,{success:false,error:'Authentication required.'});
        const leadId = typeof body.id === 'string' ? body.id.trim() : '';
        if (!/^lead-[A-Za-z0-9-]{10,80}$/.test(leadId)) return send(res,400,{success:false,error:'A valid lead ID is required.'});
        const features = await followUpCapabilities();
        if (!features.followUpScheduling) return send(res,409,{success:false,error:'Follow-up scheduling is unavailable until the approved database migration is applied.'});
        if (!await canAccessLead(leadId, agentMemberId)) return send(res,404,{success:false,error:'Lead not found or not assigned to your account.'});
        const followUp = normalizeFollowUp(body.followUp);
        const activityType = followUp.followUpAt ? 'follow_up_set' : 'note';
        const activityDetails = followUp.followUpAt
          ? 'Follow-up scheduled for ' + followUp.followUpAt + (followUp.followUpNote ? ': ' + followUp.followUpNote : '')
          : 'Follow-up cleared.';
        const result = await pool.query(
          `WITH updated AS (
             UPDATE pfre_leads
                SET follow_up_at=$1, follow_up_note=$2, updated_at=CURRENT_TIMESTAMP
              WHERE id=$3 AND is_deleted=FALSE
              RETURNING *
           ), logged AS (
             INSERT INTO pfre_lead_activities (lead_id, activity_type, details, created_by_email)
             SELECT id, $4, $5, $6 FROM updated
             RETURNING id
           )
           SELECT updated.* FROM updated`,
          [followUp.followUpAt, followUp.followUpNote, leadId, activityType, activityDetails, userSession.email]
        );
        if (!result.rowCount) return send(res,404,{success:false,error:'Lead not found.'});
        return send(res,200,{success:true,message:followUp.followUpAt?'Follow-up scheduled.':'Follow-up cleared.',lead:map(result.rows[0])});
      }
      if (body.action === 'complete_follow_up') {
        if (!authenticated) return send(res,401,{success:false,error:'Authentication required.'});
        const leadId = typeof body.id === 'string' ? body.id.trim() : '';
        if (!/^lead-[A-Za-z0-9-]{10,80}$/.test(leadId)) return send(res,400,{success:false,error:'A valid lead ID is required.'});
        const features = await followUpCapabilities();
        if (!features.followUpScheduling || !features.activityHistory) return send(res,409,{success:false,error:'Follow-up completion requires the approved follow-up and activity database structures.'});
        if (!await canAccessLead(leadId, agentMemberId)) return send(res,404,{success:false,error:'Lead not found or not assigned to your account.'});
        const outcome = textField(body.outcome, 'follow-up outcome', 1000, true);
        const result = await pool.query(
          `WITH updated AS (
             UPDATE pfre_leads
                SET follow_up_at=NULL, follow_up_note='', updated_at=CURRENT_TIMESTAMP
              WHERE id=$1 AND is_deleted=FALSE AND follow_up_at IS NOT NULL
              RETURNING *
           ), logged AS (
             INSERT INTO pfre_lead_activities (lead_id, activity_type, details, created_by_email)
             SELECT id, 'follow_up_completed', $2, $3 FROM updated
             RETURNING id
           )
           SELECT updated.* FROM updated`,
          [leadId, outcome, userSession.email]
        );
        if (!result.rowCount) return send(res,409,{success:false,error:'This lead has no scheduled follow-up to complete. Refresh the CRM and try again.'});
        return send(res,200,{success:true,message:'Follow-up completed and outcome recorded.',lead:map(result.rows[0])});
      }
      if (body.action === 'activity') {
        if (!authenticated) return send(res,401,{success:false,error:'Authentication required.'});
        const leadId = typeof body.id === 'string' ? body.id.trim() : '';
        if (!/^lead-[A-Za-z0-9-]{10,80}$/.test(leadId)) return send(res,400,{success:false,error:'A valid lead ID is required.'});
        const features = await followUpCapabilities();
        if (!features.activityHistory) return send(res,409,{success:false,error:'Activity history is unavailable until the approved database migration is applied.'});
        if (!await canAccessLead(leadId, agentMemberId)) return send(res,404,{success:false,error:'Lead not found or not assigned to your account.'});
        const activity = normalizeActivity(body.activity);
        const result = await pool.query(
          'INSERT INTO pfre_lead_activities (lead_id, activity_type, details, created_by_email) VALUES ($1,$2,$3,$4) RETURNING id, lead_id, activity_type, details, created_by_email, created_at',
          [leadId, activity.type, activity.details, userSession.email]
        );
        return send(res,201,{success:true,message:'Lead activity recorded.',activity:mapActivity(result.rows[0])});
      }
      let leadInput;
      if (!authenticated) {
        if (String(body.honeypot || '').trim()) return send(res, 200, { success: true, message: 'Submission received.' });
        if (!body.lead || body.lead.source !== 'website_form') return send(res, 403, { success: false, error: 'Public submissions must use the website enquiry form.' });
        leadInput = { ...body.lead, stage: 'new', source: 'website_form', assignedTo: '' };
        if (JSON.stringify(leadInput).length > 20000) return send(res, 413, { success: false, error: 'Submission is too large.' });
      } else { leadInput = body.lead; }
      // Count every non-honeypot public attempt before field validation so malformed
      // submissions cannot bypass the per-IP request limit.
      if (!authenticated) {
        if (!await allowPublicSubmission(req)) {
          res.setHeader('Retry-After', '900');
          return send(res, 429, { success: false, error: 'Too many enquiries from this connection. Please try again in 15 minutes.' });
        }
      }
      const lead = normalize(leadInput);
      await resolveAssignment(lead);
      const id = 'lead-' + randomUUID();
      const cols = Object.keys(lead);
      const vals = Object.values(lead);
      const placeholders = vals.map((_, i) => '$' + (i + 1));
      const sql = 'INSERT INTO pfre_leads (id,' + cols.join(',') + ') VALUES ($' + (vals.length + 1) + ',' + placeholders.join(',') + ') RETURNING *';
      const result = await pool.query(sql, [...vals, id]);
      if (!authenticated) return send(res, 201, { success: true, message: 'Enquiry received.', lead: { id } });
      return send(res, 201, { success: true, message: 'Lead saved to PostgreSQL.', lead: map(result.rows[0]) });
    }
    const id = typeof body.id === 'string' ? body.id.trim() : '';
    if (!/^lead-[A-Za-z0-9-]{10,80}$/.test(id)) return send(res,400,{success:false,error:'A valid lead ID is required.'});
    if (req.method === 'PATCH') {
      if (agentMemberId !== null) {
        const owned = await pool.query(
          'SELECT id FROM pfre_leads WHERE id=$1 AND is_deleted=FALSE AND assigned_team_member_id=$2',
          [id, agentMemberId]
        );
        if (!owned.rowCount) return send(res,404,{success:false,error:'Lead not found in your assigned leads.'});
        const allowed = new Set(['stage', 'notes']);
        if (!body.lead || Object.keys(body.lead).some(key => !allowed.has(key))) {
          return send(res,403,{success:false,error:'Agents may update only the stage and notes of their assigned leads.'});
        }
      }
      const lead = normalize(body.lead, true);
      await resolveAssignment(lead);
      const cols = Object.keys(lead);
      if (!cols.length) return send(res,400,{success:false,error:'Provide at least one lead field to update.'});
      const vals = Object.values(lead);
      const sets = cols.map((col,i)=>col+' = $'+(i+1));
      vals.push(id);
      const result = await pool.query(`UPDATE pfre_leads SET ${sets.join(',')}, updated_at=CURRENT_TIMESTAMP WHERE id=$${vals.length} AND is_deleted=FALSE RETURNING *`,vals);
      if (!result.rowCount) return send(res,404,{success:false,error:'Lead not found.'});
      return send(res,200,{success:true,message:'Lead updated.',lead:map(result.rows[0])});
    }
    if (agentMemberId !== null) return send(res,403,{success:false,error:'Agents cannot archive leads.'});
    const result = await pool.query('UPDATE pfre_leads SET is_deleted=TRUE, updated_at=CURRENT_TIMESTAMP WHERE id=$1 AND is_deleted=FALSE RETURNING id',[id]);
    if (!result.rowCount) return send(res,404,{success:false,error:'Lead not found or already archived.'});
    return send(res,200,{success:true,message:'Lead archived. The database record was retained.'});
  } catch (error) {
    if (error instanceof Error && /required|must be|invalid|too long|valid email|lead stage|lead intent|lead source|activity type|follow-up/i.test(error.message)) return send(res,400,{success:false,error:error.message});
    console.error('PFRE leads API error:',error?.message || 'unknown');
    return send(res,500,{success:false,error:'Lead operation failed. Check server logs.'});
  }
}
