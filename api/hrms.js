import { Pool } from 'pg';
import { createHmac, timingSafeEqual } from 'node:crypto';

const COOKIE_NAME = '__Host-pfre_session';
const SESSION_SECRET = process.env.SESSION_SECRET || '';
const DATABASE_URL = process.env.POSTGRES_URL || process.env.DATABASE_URL;
const pool = DATABASE_URL ? new Pool({
  connectionString: DATABASE_URL,
  ssl: process.env.PGSSLMODE === 'disable' ? false : { rejectUnauthorized: true },
  max: 3, connectionTimeoutMillis: 5000, idleTimeoutMillis: 10000
}) : null;

const RESOURCES = {
  credentials: {
    table: 'pfre_hrms_professional_credentials',
    columns: {
      credentialType: 'credential_type', registrationNumber: 'registration_number',
      issuingAuthority: 'issuing_authority', credentialStatus: 'credential_status',
      trainingProvider: 'training_provider', trainingCompletedOn: 'training_completed_on',
      examDate: 'exam_date', issueDate: 'issue_date', expiryDate: 'expiry_date',
      documentStorageKey: 'document_storage_key', documentFileName: 'document_file_name', notes: 'notes'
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
      attendanceDate: 'attendance_date', attendanceStatus: 'attendance_status',
      checkInAt: 'check_in_at', checkOutAt: 'check_out_at', attendanceNotes: 'attendance_notes'
    },
    required: ['attendanceDate', 'attendanceStatus'],
    enums: { attendanceStatus: ['present', 'absent', 'half_day', 'leave', 'weekly_off', 'holiday', 'work_from_home', 'field_duty'] },
    max: { attendanceNotes: 2000 }
  },
  commissionPlans: {
    table: 'pfre_hrms_commission_plans',
    columns: {
      transactionType: 'transaction_type', commissionPercent: 'commission_percent',
      effectiveFrom: 'effective_from', effectiveTo: 'effective_to', planStatus: 'plan_status', notes: 'notes'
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
      targetType: 'target_type', periodType: 'period_type', periodStart: 'period_start',
      periodEnd: 'period_end', targetValue: 'target_value', currency: 'currency', notes: 'notes'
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
    const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim().toLowerCase();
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
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) return { ok: false, status: 401, error: 'Invalid session.' };
  try {
    const session = JSON.parse(Buffer.from(pieces[0], 'base64url').toString('utf8'));
    if (!session || !Number.isInteger(session.exp) || session.exp <= Math.floor(Date.now() / 1000) ||
        !['super_admin', 'admin', 'owner'].includes(session.role) || typeof session.email !== 'string') {
      return { ok: false, status: 401, error: 'Session expired or unauthorized.' };
    }
    return { ok: true, user: { email: session.email.toLowerCase(), role: session.role } };
  } catch { return { ok: false, status: 401, error: 'Invalid session.' }; }
}

function readBody(req) {
  let body = req.body;
  if (typeof body === 'string') {
    if (Buffer.byteLength(body, 'utf8') > 20000) throw Object.assign(new Error('Request body is too large.'), { status: 413 });
    try { body = JSON.parse(body); } catch { throw Object.assign(new Error('Request body must be valid JSON.'), { status: 400 }); }
  }
  if (!body || typeof body !== 'object' || Array.isArray(body) || Buffer.byteLength(JSON.stringify(body), 'utf8') > 20000) {
    throw Object.assign(new Error('A valid JSON request body is required and must be under 20 KB.'), { status: 400 });
  }
  return body;
}

function positiveId(value, label) {
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < 1) throw Object.assign(new Error(label + ' must be a valid ID.'), { status: 400 });
  return number;
}

function validDate(value, label) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw Object.assign(new Error(label + ' must use YYYY-MM-DD.'), { status: 400 });
  const date = new Date(value + 'T00:00:00Z');
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) throw Object.assign(new Error(label + ' must be a real calendar date.'), { status: 400 });
  return value;
}

function normalize(resource, input, partial = false) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw Object.assign(new Error('Resource details are required.'), { status: 400 });
  const values = {};
  for (const [key, column] of Object.entries(resource.columns)) {
    if (!Object.prototype.hasOwnProperty.call(input, key)) continue;
    let value = input[key];
    if (resource.enums?.[key] && !resource.enums[key].includes(value)) throw Object.assign(new Error('Invalid value for ' + key + '.'), { status: 400 });
    if (['trainingCompletedOn', 'examDate', 'issueDate', 'expiryDate', 'attendanceDate', 'effectiveFrom', 'effectiveTo', 'periodStart', 'periodEnd'].includes(key)) {
      value = validDate(value, key);
    } else if (key === 'checkInAt' || key === 'checkOutAt') {
      if (value === '') value = null;
      if (value !== null && (typeof value !== 'string' || !Number.isFinite(Date.parse(value)))) throw Object.assign(new Error(key + ' must be a valid date and time.'), { status: 400 });
    } else if (key === 'commissionPercent' || key === 'targetValue') {
      value = Number(value);
      if (!Number.isFinite(value) || value < 0 || (key === 'commissionPercent' && value > 100)) throw Object.assign(new Error('Invalid numeric value for ' + key + '.'), { status: 400 });
    } else {
      if (value === null) value = '';
      if (typeof value !== 'string') throw Object.assign(new Error(key + ' must be text.'), { status: 400 });
      value = value.trim();
      if (value.length > (resource.max?.[key] || 255)) throw Object.assign(new Error(key + ' is too long.'), { status: 400 });
      if (key === 'currency' && value && !/^[A-Z]{3}$/.test(value)) throw Object.assign(new Error('Currency must be a three-letter uppercase code.'), { status: 400 });
    }
    values[column] = value === '' ? null : value;
  }
  if (!partial) {
    for (const key of resource.required) {
      const column = resource.columns[key];
      if (values[column] === undefined || values[column] === null) throw Object.assign(new Error(key + ' is required.'), { status: 400 });
    }
  }
  if (resource.table === 'pfre_hrms_professional_credentials' && input.credentialStatus === 'registered' && !input.registrationNumber) {
    throw Object.assign(new Error('A registration number is required when status is registered.'), { status: 400 });
  }
  if (resource.table === 'pfre_hrms_commission_plans' && values.effective_to && values.effective_to < values.effective_from) {
    throw Object.assign(new Error('Effective-to date cannot be earlier than effective-from date.'), { status: 400 });
  }
  if (resource.table === 'pfre_hrms_attendance' && values.check_in_at && values.check_out_at && Date.parse(values.check_out_at) < Date.parse(values.check_in_at)) {
    throw Object.assign(new Error('Check-out cannot be earlier than check-in.'), { status: 400 });
  }
  if (resource.table === 'pfre_hrms_performance_targets' && values.target_type && values.target_type !== 'brokerage_revenue' && values.target_value !== undefined && !Number.isInteger(values.target_value)) {
    throw Object.assign(new Error('Count-based performance targets must be whole numbers.'), { status: 400 });
  }
  if (resource.table === 'pfre_hrms_performance_targets' && values.period_start && values.period_end && values.period_end < values.period_start) {
    throw Object.assign(new Error('Target period end cannot be earlier than its start.'), { status: 400 });
  }
  return values;
}

function camelize(row) {
  const result = {};
  for (const [key, value] of Object.entries(row)) result[key.replace(/_([a-z])/g, (_, letter) => letter.toUpperCase())] = value;
  return result;
}

async function ensureMember(client, id, requireActive) {
  const result = await client.query(
    'SELECT id FROM public.pfre_team_members WHERE id=$1' + (requireActive ? " AND status='active'" : ''),
    [id]
  );
  if (!result.rowCount) throw Object.assign(new Error('The selected team member does not exist or is inactive.'), { status: 400 });
}


async function handleFinanceRequest(req, res, client, auth, resourceKey) {
  if (auth.user.role !== 'super_admin') {
    return respond(res, 403, { success: false, error: 'Only Super Admin can access the finance ledger.' });
  }

  if (req.method === 'GET') {
    if (resourceKey === 'financeInvoices') {
      const result = await client.query(
        `SELECT i.*,
          COALESCE(SUM(p.amount), 0)::numeric(16,2) AS paid_amount,
          GREATEST(i.invoice_total - COALESCE(SUM(p.amount), 0), 0)::numeric(16,2) AS balance_due
         FROM public.pfre_finance_invoices i
         LEFT JOIN public.pfre_finance_payments p ON p.invoice_id = i.id
         GROUP BY i.id
         ORDER BY i.invoice_date DESC, i.id DESC
         LIMIT 1000`
      );
      return respond(res, 200, { success: true, resource: resourceKey, records: result.rows.map(camelize) });
    }
    const params = [];
    let where = '';
    if (req.query?.invoiceId !== undefined && req.query.invoiceId !== '') {
      params.push(positiveId(req.query.invoiceId, 'Invoice ID'));
      where = ' WHERE invoice_id=$1';
    }
    const result = await client.query(
      'SELECT * FROM public.pfre_finance_payments' + where + ' ORDER BY payment_date DESC, id DESC LIMIT 2000',
      params
    );
    return respond(res, 200, { success: true, resource: resourceKey, records: result.rows.map(camelize) });
  }

  const body = readBody(req);
  if (req.method === 'POST' && resourceKey === 'financeInvoices') {
    const record = body.record;
    if (!record || typeof record !== 'object' || Array.isArray(record)) {
      throw Object.assign(new Error('Invoice details are required.'), { status: 400 });
    }
    const invoiceNumber = String(record.invoiceNumber || '').trim();
    const invoiceDate = validDate(record.invoiceDate, 'Invoice date');
    const propertyTitle = String(record.propertyTitle || '').trim();
    const locality = String(record.locality || '').trim();
    const billedTo = String(record.billedTo || '').trim();
    const transactionType = String(record.transactionType || '');
    const dealValue = Number(record.dealValue);
    const brokerageRate = Number(record.brokerageRate);
    const gstRate = record.gstRate === undefined ? 18 : Number(record.gstRate);
    const notes = String(record.notes || '').trim();
    const teamMemberId = record.teamMemberId ? positiveId(record.teamMemberId, 'Team member ID') : null;
    const allowedTypes = ['residential_sale','commercial_sale','residential_lease','commercial_lease','new_project','other'];
    if (!invoiceNumber || invoiceNumber.length > 40 || !invoiceDate || !propertyTitle || propertyTitle.length > 240 ||
        locality.length > 120 || !billedTo || billedTo.length > 200 || !allowedTypes.includes(transactionType)) {
      throw Object.assign(new Error('Complete the invoice number, date, property, billed client and valid transaction type.'), { status: 400 });
    }
    if (!Number.isFinite(dealValue) || dealValue < 0 || !Number.isFinite(brokerageRate) || brokerageRate < 0 || brokerageRate > 100 ||
        !Number.isFinite(gstRate) || gstRate < 0 || gstRate > 100 || notes.length > 10000) {
      throw Object.assign(new Error('Enter valid non-negative deal, brokerage and GST values.'), { status: 400 });
    }
    if (teamMemberId) await ensureMember(client, teamMemberId, false);
    const round2 = value => Math.round((value + Number.EPSILON) * 100) / 100;
    const gross = round2(dealValue * brokerageRate / 100);
    const gst = round2(gross * gstRate / 100);
    const total = round2(gross + gst);
    const result = await client.query(
      `INSERT INTO public.pfre_finance_invoices
       (invoice_number, invoice_date, property_title, locality, billed_to, transaction_type,
        deal_value, brokerage_rate, gross_brokerage, gst_rate, gst_amount, invoice_total,
        invoice_status, team_member_id, notes, created_by, updated_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'issued',$13,$14,$15,$15)
       RETURNING *`,
      [invoiceNumber, invoiceDate, propertyTitle, locality || null, billedTo, transactionType,
       dealValue, brokerageRate, gross, gstRate, gst, total, teamMemberId, notes || null, auth.user.email]
    );
    return respond(res, 201, { success: true, resource: resourceKey, record: camelize(result.rows[0]) });
  }

  if (req.method === 'POST' && resourceKey === 'financePayments') {
    const invoiceId = positiveId(body.invoiceId, 'Invoice ID');
    const record = body.record;
    if (!record || typeof record !== 'object' || Array.isArray(record)) {
      throw Object.assign(new Error('Payment details are required.'), { status: 400 });
    }
    const paymentDate = validDate(record.paymentDate, 'Payment date');
    const amount = Number(record.amount);
    const paymentMethod = String(record.paymentMethod || 'other');
    const referenceNumber = String(record.referenceNumber || '').trim();
    const notes = String(record.notes || '').trim();
    const methods = ['cash','bank_transfer','upi','cheque','card','razorpay','other'];
    if (!paymentDate || !Number.isFinite(amount) || amount <= 0 || !methods.includes(paymentMethod) ||
        referenceNumber.length > 120 || notes.length > 4000) {
      throw Object.assign(new Error('Enter a valid payment date, positive amount and payment method.'), { status: 400 });
    }
    await client.query('BEGIN');
    try {
      const invoice = await client.query(
        'SELECT id, invoice_total, invoice_status FROM public.pfre_finance_invoices WHERE id=$1 FOR UPDATE',
        [invoiceId]
      );
      if (!invoice.rowCount || invoice.rows[0].invoice_status === 'void') {
        throw Object.assign(new Error('Invoice not found or has been voided.'), { status: 404 });
      }
      const paid = await client.query(
        'SELECT COALESCE(SUM(amount),0) AS total FROM public.pfre_finance_payments WHERE invoice_id=$1',
        [invoiceId]
      );
      const outstanding = Number(invoice.rows[0].invoice_total) - Number(paid.rows[0].total);
      if (amount > outstanding + 0.005) {
        throw Object.assign(new Error('Payment exceeds the remaining invoice balance.'), { status: 400 });
      }
      const result = await client.query(
        `INSERT INTO public.pfre_finance_payments
         (invoice_id, payment_date, amount, payment_method, reference_number, notes, created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
        [invoiceId, paymentDate, amount, paymentMethod, referenceNumber || null, notes || null, auth.user.email]
      );
      return respond(res, 201, { success: true, resource: resourceKey, record: camelize(result.rows[0]) });
      await client.query('COMMIT');
    } catch (paymentError) {
      try { await client.query('ROLLBACK'); } catch {}
      throw paymentError;
    }
  }

  if (req.method === 'PUT' && resourceKey === 'financeInvoices') {
    const id = positiveId(body.id, 'Invoice ID');
    const status = String(body.record?.invoiceStatus || '');
    if (!['draft','issued','void'].includes(status)) {
      throw Object.assign(new Error('Invoice status must be draft, issued or void.'), { status: 400 });
    }
    if (status === 'void') {
      const payments = await client.query('SELECT 1 FROM public.pfre_finance_payments WHERE invoice_id=$1 LIMIT 1', [id]);
      if (payments.rowCount) throw Object.assign(new Error('An invoice with recorded payments cannot be voided. Reconcile it first.'), { status: 409 });
    }
    const result = await client.query(
      'UPDATE public.pfre_finance_invoices SET invoice_status=$1, updated_by=$2, updated_at=CURRENT_TIMESTAMP WHERE id=$3 RETURNING *',
      [status, auth.user.email, id]
    );
    if (!result.rowCount) throw Object.assign(new Error('Invoice not found.'), { status: 404 });
    return respond(res, 200, { success: true, resource: resourceKey, record: camelize(result.rows[0]) });
  }

  return respond(res, 405, { success: false, error: 'This finance operation is not supported.' });
}

export default async function handler(req, res) {
  res.setHeader('Allow', 'GET, POST, PUT');
  if (!['GET', 'POST', 'PUT'].includes(req.method)) return respond(res, 405, { success: false, error: 'Method not allowed.' });
  if (!sameOrigin(req)) return respond(res, 403, { success: false, error: 'Cross-origin request rejected.' });
  const auth = authenticate(req);
  if (!auth.ok) return respond(res, auth.status, { success: false, error: auth.error });
  if (!pool) return respond(res, 503, { success: false, error: 'PostgreSQL is not configured.' });

  const resourceKey = String(req.query?.resource || '');
  const financeResource = ['financeInvoices', 'financePayments'].includes(resourceKey);
  const resource = RESOURCES[resourceKey];
  if (!resource && !financeResource) return respond(res, 400, { success: false, error: 'Choose credentials, attendance, commissionPlans, targets, financeInvoices, or financePayments.' });
  if (resourceKey === 'commissionPlans' && req.method !== 'GET' && auth.user.role !== 'super_admin') {
    return respond(res, 403, { success: false, error: 'Only Super Admin can create or change commission plans.' });
  }

  let client;
  let transactionStarted = false;
  try {
    client = await pool.connect();
    if (financeResource) return await handleFinanceRequest(req, res, client, auth.user, resourceKey);
    if (req.method === 'GET') {
      const params = [];
      let where = '';
      if (req.query?.teamMemberId !== undefined && req.query.teamMemberId !== '') {
        params.push(positiveId(req.query.teamMemberId, 'Team member ID'));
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
      const columns = ['team_member_id', ...entries.map(([column]) => column), 'created_by', 'updated_by'];
      const params = [memberId, ...entries.map(([, value]) => value), auth.user.email, auth.user.email];
      if (resourceKey === 'commissionPlans' && values.plan_status === 'active') {
        columns.push('approved_by', 'approved_at');
        params.push(auth.user.email, new Date().toISOString());
      }
      const placeholders = columns.map((_, index) => '$' + (index + 1));
      result = await client.query(
        'INSERT INTO public.' + resource.table + ' (' + columns.join(',') + ') VALUES (' + placeholders.join(',') + ') RETURNING *',
        params
      );
    } else {
      const id = positiveId(body.id, 'Record ID');
      const entries = Object.entries(values);
      if (!entries.length) throw Object.assign(new Error('Provide at least one field to update.'), { status: 400 });
      const sets = entries.map(([column], index) => column + '=$' + (index + 1));
      const params = [...entries.map(([, value]) => value), auth.user.email];
      sets.push('updated_by=$' + params.length, 'updated_at=CURRENT_TIMESTAMP');
      if (resourceKey === 'commissionPlans' && Object.prototype.hasOwnProperty.call(values, 'plan_status')) {
        if (values.plan_status === 'active') {
          sets.push('approved_by=$' + (params.length + 1), 'approved_at=CURRENT_TIMESTAMP');
          params.push(auth.user.email);
        } else {
          sets.push('approved_by=NULL', 'approved_at=NULL');
        }
      }
      params.push(id, memberId);
      const idPlaceholder = params.length - 1;
      const memberPlaceholder = params.length;
      result = await client.query(
        'UPDATE public.' + resource.table + ' SET ' + sets.join(', ') + ' WHERE id=$' + idPlaceholder + ' AND team_member_id=$' + memberPlaceholder + ' RETURNING *',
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
    const messageText = error?.message || '';
    const status = error.status || (/duplicate key|unique constraint/i.test(messageText) ? 409 :
      /relation .* does not exist/i.test(messageText) ? 503 : 500);
    const message = status === 503
      ? (financeResource ? 'Finance database tables are not installed yet. Apply the Finance Preview migration first.' : 'HRMS database tables are not installed yet. Apply the HRMS Preview migration first.')
      : status === 409
        ? (financeResource ? (messageText || 'A conflicting finance record already exists.') : 'A conflicting HRMS record already exists.')
        : status < 500 ? messageText : 'HRMS operation failed.';
    console.error('PFRE HRMS API error:', messageText || 'unknown');
    return respond(res, status, { success: false, error: message });
  } finally {
    if (client) client.release();
  }
}
