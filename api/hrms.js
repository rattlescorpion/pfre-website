import { Pool } from 'pg';
import { createHmac, timingSafeEqual } from 'node:crypto';

const COOKIE_NAME = '__Host-pfre_session';
const SESSION_SECRET = process.env.SESSION_SECRET || '';
const DATABASE_URL = process.env.POSTGRES_URL || process.env.DATABASE_URL;
const pool = DATABASE_URL ? new Pool({
  connectionString: DATABASE_URL,
  ssl: process.env.PGSSLMODE === 'disable' ? false : { rejectUnauthorized: true },
  max: 3,
  connectionTimeoutMillis: 5000,
  idleTimeoutMillis: 10000
}) : null;

const RESOURCES = {
  credentials: {
    table: 'pfre_hrms_professional_credentials',
    columns: {
      credentialType: 'credential_type',
      registrationNumber: 'registration_number',
      issuingAuthority: 'issuing_authority',
      credentialStatus: 'credential_status',
      trainingProvider: 'training_provider',
      trainingCompletedOn: 'training_completed_on',
      examDate: 'exam_date',
      issueDate: 'issue_date',
      expiryDate: 'expiry_date',
      documentStorageKey: 'document_storage_key',
      documentFileName: 'document_file_name',
      notes: 'notes'
    },
    required: ['credentialType'],
    enums: {
      credentialType: ['maharera_agent', 'maharera_training', 'other_professional'],
      credentialStatus: ['not_started', 'training_in_progress', 'exam_scheduled', 'exam_passed', 'application_pending', 'pending_verification', 'registered', 'expired', 'suspended', 'rejected', 'cancelled']
    },
    max: { registrationNumber: 120, issuingAuthority: 180, trainingProvider: 180, documentStorageKey: 1000, documentFileName: 255, notes: 4000 }
  },
  attendance: {
    table: 'pfre_hrms_attendance',
    columns: {
      attendanceDate: 'attendance_date',
      attendanceStatus: 'attendance_status',
      checkInAt: 'check_in_at',
      checkOutAt: 'check_out_at',
      attendanceNotes: 'attendance_notes'
    },
    required: ['attendanceDate', 'attendanceStatus'],
    enums: {
      attendanceStatus: ['present', 'absent', 'half_day', 'leave', 'weekly_off', 'holiday', 'work_from_home', 'field_duty']
    },
    max: { attendanceNotes: 2000 }
  },
  commissionPlans: {
    table: 'pfre_hrms_commission_plans',
    columns: {
      transactionType: 'transaction_type',
      commissionPercent: 'commission_percent',
      effectiveFrom: 'effective_from',
      effectiveTo: 'effective_to',
      planStatus: 'plan_status',
      notes: 'notes'
    },
    required: ['commissionPercent', 'effectiveFrom'],
    enums: {
      transactionType: ['all', 'residential_sale', 'commercial_sale', 'residential_rental', 'commercial_lease', 'new_project', 'other'],
      planStatus: ['draft', 'active', 'superseded', 'cancelled']
    },
    max: { notes: 4000 }
  },
  targets: {
    table: 'pfre_hrms_performance_targets',
    columns: {
      targetType: 'target_type',
      periodType: 'period_type',
      periodStart: 'period_start',
      periodEnd: 'period_end',
      targetValue: 'target_value',
      currency: 'currency',
      notes: 'notes'
    },
    required: ['targetType', 'periodType', 'periodStart', 'periodEnd', 'targetValue'],
    enums: {
      targetType: ['qualified_leads', 'site_visits', 'deals_closed', 'brokerage_revenue', 'followups_completed'],
      periodType: ['monthly', 'quarterly', 'yearly']
    },
    max: { currency: 3, notes: 4000 }
  }
};

function respond(res, status, payload) {
  res.setHeader('Cache-Control', 'no-store, private');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Vary', 'Origin');
  return res.status(status).json(payload);
}

function sameOrigin(req) {
  if (!req.headers.origin) return true;
  try {
    const origin = new URL(req.headers.origin);
    const host = String(req.headers['x-forwarded-host'] || req.headers.host || '')
      .split(',')[0].trim().toLowerCase();
    return origin.protocol === 'https:' && Boolean(host) && origin.host.toLowerCase() === host;
  } catch { return false; }
}

function authenticate(req) {
  if (SESSION_SECRET.length < 32) return { ok: false, status: 503, error: 'Authentication is not configured.' };
  let token = '';
  for (const part of String(req.headers.cookie || '').split(';')) {
    const index = part.indexOf('=');
    if (index >= 0 && part.slice(0, index).trim() === COOKIE_NAME) token = part.slice(index + 1).trim();
  }
  const pieces = token.split('.');
  if (pieces.length !== 2) return { ok: false, status: 401, error: 'Authentication required.' };
  const expected = createHmac('sha256', SESSION_SECRET).update(pieces[0]).digest();
  const supplied = Buffer.from(pieces[1], 'base64url');
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
    return { ok: false, status: 401, error: 'Invalid session.' };
  }
  try {
    const session = JSON.parse(Buffer.from(pieces[0], 'base64url').toString('utf8'));
    if (!session || !Number.isInteger(session.exp) || session.exp <= Math.floor(Date.now() / 1000) ||
        !['super_admin', 'admin', 'owner'].includes(session.role) || typeof session.email !== 'string') {
      return { ok: false, status: 401, error: 'Session expired or unauthorized.' };
    }
    return { ok: true, user: { email: session.email.toLowerCase(), role: session.role } };
  } catch {
    return { ok: false, status: 401, error: 'Invalid session.' };
  }
}

function readBody(req) {
  let body = req.body;
  if (typeof body === 'string') {
    if (Buffer.byteLength(body, 'utf8') > 20000) throw Object.assign(new Error('Request body is too large.'), { status: 413 });
    try { body = JSON.parse(body); } catch { throw Object.assign(new Error('Request body must be valid JSON.'), { status: 400 }); }
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw Object.assign(new Error('A valid JSON request body is required.'), { status: 400 });
  }
  if (Buffer.byteLength(JSON.stringify(body), 'utf8') > 20000) {
    throw Object.assign(new Error('Request body is too large.'), { status: 413 });
  }
  return body;
}

function positiveId(value, label) {
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < 1) throw Object.assign(new Error(label + ' must be a valid team member ID.'), { status: 400 });
  return number;
}

function validDate(value, label, nullable = true) {
  if ((value === undefined || value === null || value === '') && nullable) return null;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw Object.assign(new Error(label + ' must use YYYY-MM-DD.'), { status: 400 });
  }
  const parsed = new Date(value + 'T00:00:00Z');
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw Object.assign(new Error(label + ' must be a real calendar date.'), { status: 400 });
  }
  return value;
}

function normalize(resource, input, partial = false) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw Object.assign(new Error('Resource details are required.'), { status: 400 });
  }
  const values = {};
  for (const [key, column] of Object.entries(resource.columns)) {
    if (!(key in input)) continue;
    let value = input[key];
    if (value === undefined) continue;
    if (resource.enums && resource.enums[key]) {
      if (!resource.enums[key].includes(value)) throw Object.assign(new Error('Invalid value for ' + key + '.'), { status: 400 });
    }
    if (['trainingCompletedOn', 'examDate', 'issueDate', 'expiryDate', 'attendanceDate', 'effectiveFrom', 'effectiveTo', 'periodStart', 'periodEnd'].includes(key)) {
      value = validDate(value, key, true);
    } else if (['checkInAt', 'checkOutAt'].includes(key)) {
      if (value === '') value = null;
      if (value !== null && (typeof value !== 'string' || Number.isNaN(Date.parse(value)))) {
        throw Object.assign(new Error(key + ' must be a valid date and time.'), { status: 400 });
      }
    } else if (key === 'commissionPercent' || key === 'targetValue') {
      value = Number(value);
      if (!Number.isFinite(value) || value < 0 || (key === 'commissionPercent' && value > 100)) {
        throw Object.assign(new Error('Invalid numeric value for ' + key + '.'), { status: 400 });
      }
    } else {
      if (value === null) value = '';
      if (typeof value !== 'string') throw Object.assign(new Error(key + ' must be text.'), { status: 400 });
      value = value.trim();
      const max = resource.max?.[key] || 255;
      if (value.length > max) throw Object.assign(new Error(key + ' is too long.'), { status: 400 });
      if (key === 'currency' && value && !/^[A-Z]{3}$/.test(value)) {
        throw Object.assign(new Error('Currency must be a three-letter uppercase code.'), { status: 400 });
      }
    }
    values[column] = value === '' ? null : value;
  }
  if (!partial) for (const key of resource.required) {
    const column = resource.columns[key];
    if (values[column] === undefined || values[column] === null || values[column] === '') {
      throw Object.assign(new Error(key + ' is required.'), { status: 400 });
    }
  }
  if (resource.table === 'pfre_hrms_professional_credentials') {
    const status = input.credentialStatus || 'not_started';
    if (status === 'registered' && !input.registrationNumber) {
      throw Object.assign(new Error('A registration number is required when status is registered.'), { status: 400 });
    }
  }
  return values;
}

function camelize(row) {
  const result = {};
  for (const [key, value] of Object.entries(row)) {
    result[key.replace(/_([a-z])/g, (_, letter) => letter.toUpperCase())] = value;
  }
  return result;
}

async function ensureMember(client, memberId, requireActive = true) {
  const result = await client.query(
    'SELECT id FROM public.pfre_team_members WHERE id=$1' + (requireActive ? " AND status='active'" : ''),
    [memberId]
  );
  if (!result.rowCount) throw Object.assign(new Error('The selected team member does not exist or is inactive.'), { status: 400 });
}

export default async function handler(req, res) {
  res.setHeader('Allow', 'GET, POST, PUT');
  if (!['GET', 'POST', 'PUT'].includes(req.method)) {
    return respond(res, 405, { success: false, error: 'Method not allowed.' });
  }
  if (!sameOrigin(req)) return respond(res, 403, { success: false, error: 'Cross-origin request rejected.' });
  const auth = authenticate(req);
  if (!auth.ok) return respond(res, auth.status, { success: false, error: auth.error });
  if (!pool) return respond(res, 503, { success: false, error: 'PostgreSQL is not configured.' });

  const resourceKey = String(req.query?.resource || '');
  const resource = RESOURCES[resourceKey];
  if (!resource) return respond(res, 400, { success: false, error: 'Choose credentials, attendance, commissionPlans, or targets.' });
  // Commission terms are financial controls: only Super Admin may create or amend them.
  if (resourceKey === 'commissionPlans' && req.method !== 'GET' && auth.user.role !== 'super_admin') {
    return respond(res, 403, { success: false, error: 'Only Super Admin can create or change commission plans.' });
  }

  let client;
  let transactionStarted = false;
  try {
    client = await pool.connect();
    if (req.method === 'GET') {
      const memberIdRaw = req.query?.teamMemberId;
      const params = [];
      let where = '';
      if (memberIdRaw !== undefined && memberIdRaw !== '') {
        params.push(positiveId(memberIdRaw, 'Team member ID'));
        where = ' WHERE team_member_id=$1';
      }
      const result = await client.query(
        'SELECT * FROM public.' + resource.table + where + ' ORDER BY created_at DESC LIMIT 1000',
        params
      );
      return respond(res, 200, { success: true, resource: resourceKey, records: result.rows.map(camelize) });
    }

    const body = readBody(req);
    const memberId = positiveId(body.teamMemberId, 'Team member ID');
    await ensureMember(client, memberId, req.method === 'POST');
    const values = normalize(resource, body.record, req.method === 'PUT');

    await client.query('BEGIN');
    transactionStarted = true;
    let result;
    if (req.method === 'POST') {
      const entries = Object.entries(values);
      const isCommission = resourceKey === 'commissionPlans';
      const approved = isCommission && values.plan_status === 'active';
      const columns = ['team_member_id', ...entries.map(([column]) => column), 'created_by', 'updated_by'];
      const params = [memberId, ...entries.map(([, value]) => value), auth.user.email, auth.user.email];
      if (approved) {
        columns.push('approved_by', 'approved_at');
        params.push(auth.user.email, new Date().toISOString());
      }
      const placeholders = columns.map((_, index) => '
    } else {
      const id = positiveId(body.id, 'Record ID');
      const entries = Object.entries(values);
      if (!entries.length) throw Object.assign(new Error('Provide at least one field to update.'), { status: 400 });
      const sets = entries.map(([column], index) => column + '=
      result = await client.query(
        'UPDATE public.' + resource.table + ' SET ' + sets.join(', ') + ' WHERE id=$' + (entries.length + 2) + ' AND team_member_id=$' + (entries.length + 3) + ' RETURNING *',
        params
      );
      if (!result.rowCount) throw Object.assign(new Error('Record not found for this team member.'), { status: 404 });
    }
    await client.query('COMMIT');
    transactionStarted = false;
    return respond(res, req.method === 'POST' ? 201 : 200, {
      success: true, resource: resourceKey, record: camelize(result.rows[0])
    });
  } catch (error) {
    if (client && transactionStarted) {
      try { await client.query('ROLLBACK'); } catch {}
    }
    const status = error.status || (/duplicate key|unique constraint/i.test(error.message || '') ? 409 :
      /relation .* does not exist/i.test(error.message || '') ? 503 : 500);
    const message = status === 503
      ? 'HRMS database tables are not installed yet. Apply the HRMS Preview migration first.'
      : status === 409
        ? 'A conflicting HRMS record already exists.'
        : status < 500 ? error.message : 'HRMS operation failed.';
    console.error('PFRE HRMS API error:', error.message || 'unknown');
    return respond(res, status, { success: false, error: message });
  } finally {
    if (client) client.release();
  }
}
 + (index + 1));
      result = await client.query(
        'INSERT INTO public.' + resource.table + ' (' + columns.join(',') + ') VALUES (' + placeholders.join(',') + ') RETURNING *',
        params
      );
    } else {
      const id = positiveId(body.id, 'Record ID');
      const entries = Object.entries(values);
      if (!entries.length) throw Object.assign(new Error('Provide at least one field to update.'), { status: 400 });
      const sets = entries.map(([column], index) => column + '=$' + (index + 1));
      sets.push('updated_by=$' + (entries.length + 1), 'updated_at=CURRENT_TIMESTAMP');
      const params = [...entries.map(([, value]) => value), auth.user.email, id, memberId];
      result = await client.query(
        'UPDATE public.' + resource.table + ' SET ' + sets.join(', ') + ' WHERE id=$' + (entries.length + 2) + ' AND team_member_id=$' + (entries.length + 3) + ' RETURNING *',
        params
      );
      if (!result.rowCount) throw Object.assign(new Error('Record not found for this team member.'), { status: 404 });
    }
    await client.query('COMMIT');
    transactionStarted = false;
    return respond(res, req.method === 'POST' ? 201 : 200, {
      success: true, resource: resourceKey, record: camelize(result.rows[0])
    });
  } catch (error) {
    if (client && transactionStarted) {
      try { await client.query('ROLLBACK'); } catch {}
    }
    const status = error.status || (/duplicate key|unique constraint/i.test(error.message || '') ? 409 :
      /relation .* does not exist/i.test(error.message || '') ? 503 : 500);
    const message = status === 503
      ? 'HRMS database tables are not installed yet. Apply the HRMS Preview migration first.'
      : status === 409
        ? 'A conflicting HRMS record already exists.'
        : status < 500 ? error.message : 'HRMS operation failed.';
    console.error('PFRE HRMS API error:', error.message || 'unknown');
    return respond(res, status, { success: false, error: message });
  } finally {
    if (client) client.release();
  }
}
 + (index + 1));
      sets.push('updated_by=
      result = await client.query(
        'UPDATE public.' + resource.table + ' SET ' + sets.join(', ') + ' WHERE id=$' + (entries.length + 2) + ' AND team_member_id=$' + (entries.length + 3) + ' RETURNING *',
        params
      );
      if (!result.rowCount) throw Object.assign(new Error('Record not found for this team member.'), { status: 404 });
    }
    await client.query('COMMIT');
    transactionStarted = false;
    return respond(res, req.method === 'POST' ? 201 : 200, {
      success: true, resource: resourceKey, record: camelize(result.rows[0])
    });
  } catch (error) {
    if (client && transactionStarted) {
      try { await client.query('ROLLBACK'); } catch {}
    }
    const status = error.status || (/duplicate key|unique constraint/i.test(error.message || '') ? 409 :
      /relation .* does not exist/i.test(error.message || '') ? 503 : 500);
    const message = status === 503
      ? 'HRMS database tables are not installed yet. Apply the HRMS Preview migration first.'
      : status === 409
        ? 'A conflicting HRMS record already exists.'
        : status < 500 ? error.message : 'HRMS operation failed.';
    console.error('PFRE HRMS API error:', error.message || 'unknown');
    return respond(res, status, { success: false, error: message });
  } finally {
    if (client) client.release();
  }
}
 + (index + 1));
      result = await client.query(
        'INSERT INTO public.' + resource.table + ' (' + columns.join(',') + ') VALUES (' + placeholders.join(',') + ') RETURNING *',
        params
      );
    } else {
      const id = positiveId(body.id, 'Record ID');
      const entries = Object.entries(values);
      if (!entries.length) throw Object.assign(new Error('Provide at least one field to update.'), { status: 400 });
      const sets = entries.map(([column], index) => column + '=$' + (index + 1));
      sets.push('updated_by=$' + (entries.length + 1), 'updated_at=CURRENT_TIMESTAMP');
      const params = [...entries.map(([, value]) => value), auth.user.email, id, memberId];
      result = await client.query(
        'UPDATE public.' + resource.table + ' SET ' + sets.join(', ') + ' WHERE id=$' + (entries.length + 2) + ' AND team_member_id=$' + (entries.length + 3) + ' RETURNING *',
        params
      );
      if (!result.rowCount) throw Object.assign(new Error('Record not found for this team member.'), { status: 404 });
    }
    await client.query('COMMIT');
    transactionStarted = false;
    return respond(res, req.method === 'POST' ? 201 : 200, {
      success: true, resource: resourceKey, record: camelize(result.rows[0])
    });
  } catch (error) {
    if (client && transactionStarted) {
      try { await client.query('ROLLBACK'); } catch {}
    }
    const status = error.status || (/duplicate key|unique constraint/i.test(error.message || '') ? 409 :
      /relation .* does not exist/i.test(error.message || '') ? 503 : 500);
    const message = status === 503
      ? 'HRMS database tables are not installed yet. Apply the HRMS Preview migration first.'
      : status === 409
        ? 'A conflicting HRMS record already exists.'
        : status < 500 ? error.message : 'HRMS operation failed.';
    console.error('PFRE HRMS API error:', error.message || 'unknown');
    return respond(res, status, { success: false, error: message });
  } finally {
    if (client) client.release();
  }
}
 + (entries.length + 1), 'updated_at=CURRENT_TIMESTAMP');
      const params = [...entries.map(([, value]) => value), auth.user.email];
      if (resourceKey === 'commissionPlans' && values.plan_status === 'active') {
        sets.push('approved_by=
      result = await client.query(
        'UPDATE public.' + resource.table + ' SET ' + sets.join(', ') + ' WHERE id=$' + (entries.length + 2) + ' AND team_member_id=$' + (entries.length + 3) + ' RETURNING *',
        params
      );
      if (!result.rowCount) throw Object.assign(new Error('Record not found for this team member.'), { status: 404 });
    }
    await client.query('COMMIT');
    transactionStarted = false;
    return respond(res, req.method === 'POST' ? 201 : 200, {
      success: true, resource: resourceKey, record: camelize(result.rows[0])
    });
  } catch (error) {
    if (client && transactionStarted) {
      try { await client.query('ROLLBACK'); } catch {}
    }
    const status = error.status || (/duplicate key|unique constraint/i.test(error.message || '') ? 409 :
      /relation .* does not exist/i.test(error.message || '') ? 503 : 500);
    const message = status === 503
      ? 'HRMS database tables are not installed yet. Apply the HRMS Preview migration first.'
      : status === 409
        ? 'A conflicting HRMS record already exists.'
        : status < 500 ? error.message : 'HRMS operation failed.';
    console.error('PFRE HRMS API error:', error.message || 'unknown');
    return respond(res, status, { success: false, error: message });
  } finally {
    if (client) client.release();
  }
}
 + (index + 1));
      result = await client.query(
        'INSERT INTO public.' + resource.table + ' (' + columns.join(',') + ') VALUES (' + placeholders.join(',') + ') RETURNING *',
        params
      );
    } else {
      const id = positiveId(body.id, 'Record ID');
      const entries = Object.entries(values);
      if (!entries.length) throw Object.assign(new Error('Provide at least one field to update.'), { status: 400 });
      const sets = entries.map(([column], index) => column + '=$' + (index + 1));
      sets.push('updated_by=$' + (entries.length + 1), 'updated_at=CURRENT_TIMESTAMP');
      const params = [...entries.map(([, value]) => value), auth.user.email, id, memberId];
      result = await client.query(
        'UPDATE public.' + resource.table + ' SET ' + sets.join(', ') + ' WHERE id=$' + (entries.length + 2) + ' AND team_member_id=$' + (entries.length + 3) + ' RETURNING *',
        params
      );
      if (!result.rowCount) throw Object.assign(new Error('Record not found for this team member.'), { status: 404 });
    }
    await client.query('COMMIT');
    transactionStarted = false;
    return respond(res, req.method === 'POST' ? 201 : 200, {
      success: true, resource: resourceKey, record: camelize(result.rows[0])
    });
  } catch (error) {
    if (client && transactionStarted) {
      try { await client.query('ROLLBACK'); } catch {}
    }
    const status = error.status || (/duplicate key|unique constraint/i.test(error.message || '') ? 409 :
      /relation .* does not exist/i.test(error.message || '') ? 503 : 500);
    const message = status === 503
      ? 'HRMS database tables are not installed yet. Apply the HRMS Preview migration first.'
      : status === 409
        ? 'A conflicting HRMS record already exists.'
        : status < 500 ? error.message : 'HRMS operation failed.';
    console.error('PFRE HRMS API error:', error.message || 'unknown');
    return respond(res, status, { success: false, error: message });
  } finally {
    if (client) client.release();
  }
}
 + (params.length + 1), 'approved_at=CURRENT_TIMESTAMP');
        params.push(auth.user.email);
      }
      params.push(id, memberId);
      const idPlaceholder = params.length - 1;
      const memberPlaceholder = params.length;
      result = await client.query(
        'UPDATE public.' + resource.table + ' SET ' + sets.join(', ') + ' WHERE id=
      if (!result.rowCount) throw Object.assign(new Error('Record not found for this team member.'), { status: 404 });
    }
    await client.query('COMMIT');
    transactionStarted = false;
    return respond(res, req.method === 'POST' ? 201 : 200, {
      success: true, resource: resourceKey, record: camelize(result.rows[0])
    });
  } catch (error) {
    if (client && transactionStarted) {
      try { await client.query('ROLLBACK'); } catch {}
    }
    const status = error.status || (/duplicate key|unique constraint/i.test(error.message || '') ? 409 :
      /relation .* does not exist/i.test(error.message || '') ? 503 : 500);
    const message = status === 503
      ? 'HRMS database tables are not installed yet. Apply the HRMS Preview migration first.'
      : status === 409
        ? 'A conflicting HRMS record already exists.'
        : status < 500 ? error.message : 'HRMS operation failed.';
    console.error('PFRE HRMS API error:', error.message || 'unknown');
    return respond(res, status, { success: false, error: message });
  } finally {
    if (client) client.release();
  }
}
 + (index + 1));
      result = await client.query(
        'INSERT INTO public.' + resource.table + ' (' + columns.join(',') + ') VALUES (' + placeholders.join(',') + ') RETURNING *',
        params
      );
    } else {
      const id = positiveId(body.id, 'Record ID');
      const entries = Object.entries(values);
      if (!entries.length) throw Object.assign(new Error('Provide at least one field to update.'), { status: 400 });
      const sets = entries.map(([column], index) => column + '=$' + (index + 1));
      sets.push('updated_by=$' + (entries.length + 1), 'updated_at=CURRENT_TIMESTAMP');
      const params = [...entries.map(([, value]) => value), auth.user.email, id, memberId];
      result = await client.query(
        'UPDATE public.' + resource.table + ' SET ' + sets.join(', ') + ' WHERE id=$' + (entries.length + 2) + ' AND team_member_id=$' + (entries.length + 3) + ' RETURNING *',
        params
      );
      if (!result.rowCount) throw Object.assign(new Error('Record not found for this team member.'), { status: 404 });
    }
    await client.query('COMMIT');
    transactionStarted = false;
    return respond(res, req.method === 'POST' ? 201 : 200, {
      success: true, resource: resourceKey, record: camelize(result.rows[0])
    });
  } catch (error) {
    if (client && transactionStarted) {
      try { await client.query('ROLLBACK'); } catch {}
    }
    const status = error.status || (/duplicate key|unique constraint/i.test(error.message || '') ? 409 :
      /relation .* does not exist/i.test(error.message || '') ? 503 : 500);
    const message = status === 503
      ? 'HRMS database tables are not installed yet. Apply the HRMS Preview migration first.'
      : status === 409
        ? 'A conflicting HRMS record already exists.'
        : status < 500 ? error.message : 'HRMS operation failed.';
    console.error('PFRE HRMS API error:', error.message || 'unknown');
    return respond(res, status, { success: false, error: message });
  } finally {
    if (client) client.release();
  }
}
 + idPlaceholder + ' AND team_member_id=
      if (!result.rowCount) throw Object.assign(new Error('Record not found for this team member.'), { status: 404 });
    }
    await client.query('COMMIT');
    transactionStarted = false;
    return respond(res, req.method === 'POST' ? 201 : 200, {
      success: true, resource: resourceKey, record: camelize(result.rows[0])
    });
  } catch (error) {
    if (client && transactionStarted) {
      try { await client.query('ROLLBACK'); } catch {}
    }
    const status = error.status || (/duplicate key|unique constraint/i.test(error.message || '') ? 409 :
      /relation .* does not exist/i.test(error.message || '') ? 503 : 500);
    const message = status === 503
      ? 'HRMS database tables are not installed yet. Apply the HRMS Preview migration first.'
      : status === 409
        ? 'A conflicting HRMS record already exists.'
        : status < 500 ? error.message : 'HRMS operation failed.';
    console.error('PFRE HRMS API error:', error.message || 'unknown');
    return respond(res, status, { success: false, error: message });
  } finally {
    if (client) client.release();
  }
}
 + (index + 1));
      result = await client.query(
        'INSERT INTO public.' + resource.table + ' (' + columns.join(',') + ') VALUES (' + placeholders.join(',') + ') RETURNING *',
        params
      );
    } else {
      const id = positiveId(body.id, 'Record ID');
      const entries = Object.entries(values);
      if (!entries.length) throw Object.assign(new Error('Provide at least one field to update.'), { status: 400 });
      const sets = entries.map(([column], index) => column + '=$' + (index + 1));
      sets.push('updated_by=$' + (entries.length + 1), 'updated_at=CURRENT_TIMESTAMP');
      const params = [...entries.map(([, value]) => value), auth.user.email, id, memberId];
      result = await client.query(
        'UPDATE public.' + resource.table + ' SET ' + sets.join(', ') + ' WHERE id=$' + (entries.length + 2) + ' AND team_member_id=$' + (entries.length + 3) + ' RETURNING *',
        params
      );
      if (!result.rowCount) throw Object.assign(new Error('Record not found for this team member.'), { status: 404 });
    }
    await client.query('COMMIT');
    transactionStarted = false;
    return respond(res, req.method === 'POST' ? 201 : 200, {
      success: true, resource: resourceKey, record: camelize(result.rows[0])
    });
  } catch (error) {
    if (client && transactionStarted) {
      try { await client.query('ROLLBACK'); } catch {}
    }
    const status = error.status || (/duplicate key|unique constraint/i.test(error.message || '') ? 409 :
      /relation .* does not exist/i.test(error.message || '') ? 503 : 500);
    const message = status === 503
      ? 'HRMS database tables are not installed yet. Apply the HRMS Preview migration first.'
      : status === 409
        ? 'A conflicting HRMS record already exists.'
        : status < 500 ? error.message : 'HRMS operation failed.';
    console.error('PFRE HRMS API error:', error.message || 'unknown');
    return respond(res, status, { success: false, error: message });
  } finally {
    if (client) client.release();
  }
}
 + memberPlaceholder + ' RETURNING *',
        params
      );
      if (!result.rowCount) throw Object.assign(new Error('Record not found for this team member.'), { status: 404 });
    }
    await client.query('COMMIT');
    transactionStarted = false;
    return respond(res, req.method === 'POST' ? 201 : 200, {
      success: true, resource: resourceKey, record: camelize(result.rows[0])
    });
  } catch (error) {
    if (client && transactionStarted) {
      try { await client.query('ROLLBACK'); } catch {}
    }
    const status = error.status || (/duplicate key|unique constraint/i.test(error.message || '') ? 409 :
      /relation .* does not exist/i.test(error.message || '') ? 503 : 500);
    const message = status === 503
      ? 'HRMS database tables are not installed yet. Apply the HRMS Preview migration first.'
      : status === 409
        ? 'A conflicting HRMS record already exists.'
        : status < 500 ? error.message : 'HRMS operation failed.';
    console.error('PFRE HRMS API error:', error.message || 'unknown');
    return respond(res, status, { success: false, error: message });
  } finally {
    if (client) client.release();
  }
}
 + (index + 1));
      result = await client.query(
        'INSERT INTO public.' + resource.table + ' (' + columns.join(',') + ') VALUES (' + placeholders.join(',') + ') RETURNING *',
        params
      );
    } else {
      const id = positiveId(body.id, 'Record ID');
      const entries = Object.entries(values);
      if (!entries.length) throw Object.assign(new Error('Provide at least one field to update.'), { status: 400 });
      const sets = entries.map(([column], index) => column + '=$' + (index + 1));
      sets.push('updated_by=$' + (entries.length + 1), 'updated_at=CURRENT_TIMESTAMP');
      const params = [...entries.map(([, value]) => value), auth.user.email, id, memberId];
      result = await client.query(
        'UPDATE public.' + resource.table + ' SET ' + sets.join(', ') + ' WHERE id=$' + (entries.length + 2) + ' AND team_member_id=$' + (entries.length + 3) + ' RETURNING *',
        params
      );
      if (!result.rowCount) throw Object.assign(new Error('Record not found for this team member.'), { status: 404 });
    }
    await client.query('COMMIT');
    transactionStarted = false;
    return respond(res, req.method === 'POST' ? 201 : 200, {
      success: true, resource: resourceKey, record: camelize(result.rows[0])
    });
  } catch (error) {
    if (client && transactionStarted) {
      try { await client.query('ROLLBACK'); } catch {}
    }
    const status = error.status || (/duplicate key|unique constraint/i.test(error.message || '') ? 409 :
      /relation .* does not exist/i.test(error.message || '') ? 503 : 500);
    const message = status === 503
      ? 'HRMS database tables are not installed yet. Apply the HRMS Preview migration first.'
      : status === 409
        ? 'A conflicting HRMS record already exists.'
        : status < 500 ? error.message : 'HRMS operation failed.';
    console.error('PFRE HRMS API error:', error.message || 'unknown');
    return respond(res, status, { success: false, error: message });
  } finally {
    if (client) client.release();
  }
}
