import { timingSafeEqual } from 'node:crypto';
import { Pool } from 'pg';

const databaseUrl = process.env.POSTGRES_URL || process.env.DATABASE_URL;
const pool = databaseUrl ? new Pool({
  connectionString: databaseUrl,
  ssl: process.env.PGSSLMODE === 'disable' ? false : { rejectUnauthorized: true },
  max: 1,
  idleTimeoutMillis: 10000,
  connectionTimeoutMillis: 5000
}) : null;

function send(res, status, data) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return res.status(status).json(data);
}
function authorized(req) {
  const secret = process.env.CRON_SECRET || '';
  const supplied = String(req.headers.authorization || '');
  const expected = 'Bearer ' + secret;
  if (secret.length < 32 || supplied.length !== expected.length) return false;
  return timingSafeEqual(Buffer.from(supplied), Buffer.from(expected));
}
function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
export default async function dailyCrmReport(req, res) {
  if (req.method !== 'GET') { res.setHeader('Allow', 'GET'); return send(res, 405, { success: false, error: 'Method not allowed.' }); }
  if (!authorized(req)) return send(res, 401, { success: false, error: 'Scheduled report authorization failed.' });
  const apiKey = process.env.RESEND_API_KEY || '';
  const recipient = process.env.DAILY_REPORT_TO || '';
  const sender = process.env.DAILY_REPORT_FROM || '';
  if (!pool) return send(res, 503, { success: false, error: 'PostgreSQL is not configured for daily reports.' });
  if (!apiKey || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(sender)) {
    return send(res, 503, { success: false, error: 'Configure RESEND_API_KEY, DAILY_REPORT_TO and DAILY_REPORT_FROM before enabling email delivery.' });
  }
  try {
    const summaryResult = await pool.query(
      "WITH bounds AS (SELECT ((CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::date::timestamp AT TIME ZONE 'Asia/Kolkata') AS day_start, (((CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::date + 1)::timestamp AT TIME ZONE 'Asia/Kolkata') AS day_end) " +
      "SELECT COUNT(*)::int AS total_leads, COUNT(*) FILTER (WHERE stage NOT IN ('closed','lost'))::int AS active_leads, COUNT(*) FILTER (WHERE stage='closed')::int AS closed_leads, COUNT(*) FILTER (WHERE created_at >= bounds.day_start AND created_at < bounds.day_end)::int AS new_today FROM pfre_leads, bounds WHERE is_deleted=FALSE"
    );
    const capability = await pool.query(
      "SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='pfre_leads' AND column_name='follow_up_at') AS has_follow_up_at, EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='pfre_leads' AND column_name='follow_up_note') AS has_follow_up_note"
    );
    const hasFollowUps = capability.rows[0]?.has_follow_up_at === true && capability.rows[0]?.has_follow_up_note === true;
    let followUps = null;
    if (hasFollowUps) {
      const result = await pool.query(
        "SELECT COUNT(*) FILTER (WHERE follow_up_at >= ((CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::date::timestamp AT TIME ZONE 'Asia/Kolkata') AND follow_up_at < (((CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::date + 1)::timestamp AT TIME ZONE 'Asia/Kolkata'))::int AS due_today, COUNT(*) FILTER (WHERE follow_up_at < CURRENT_TIMESTAMP)::int AS overdue FROM pfre_leads WHERE is_deleted=FALSE AND stage NOT IN ('closed','lost') AND follow_up_at IS NOT NULL"
      );
      followUps = result.rows[0] || { due_today: 0, overdue: 0 };
    }
    const staffResult = await pool.query(
      "SELECT COALESCE(NULLIF(BTRIM(assigned_to),''),'Unassigned') AS assigned_to, COUNT(*)::int AS lead_count FROM pfre_leads WHERE is_deleted=FALSE GROUP BY 1 ORDER BY lead_count DESC, assigned_to ASC LIMIT 20"
    );
    const counts = summaryResult.rows[0] || {};
    const dateLabel = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'full' }).format(new Date());
    const subject = 'PFRE Daily CRM Summary — ' + dateLabel;
    const staffText = staffResult.rows.map(row => (row.assigned_to || 'Unassigned') + ': ' + row.lead_count).join('\n') || 'No assigned leads';
    const followUpText = followUps ? 'Follow-ups due today: ' + followUps.due_today + '\nOverdue follow-ups: ' + followUps.overdue : 'Follow-up counts unavailable (database fields not detected).';
    const textBody = [
      'PROPERTY FINDER REAL ESTATE — DAILY CRM SUMMARY', dateLabel, '',
      'New leads today: ' + counts.new_today, 'Active leads: ' + counts.active_leads,
      'Closed leads: ' + counts.closed_leads, 'Total current leads: ' + counts.total_leads,
      followUpText, '', 'LEADS BY ASSIGNED STAFF', staffText, '',
      'Revenue and deal values are not included because linked deal and commission records are not part of this report.'
    ].join('\n');
    const staffHtml = staffResult.rows.length
      ? staffResult.rows.map(row => '<tr><td style="padding:8px;border-bottom:1px solid #e5e7eb">' + escapeHtml(row.assigned_to || 'Unassigned') + '</td><td style="padding:8px;text-align:right;border-bottom:1px solid #e5e7eb">' + Number(row.lead_count || 0) + '</td></tr>').join('')
      : '<tr><td colspan="2">No assigned leads found.</td></tr>';
    const htmlBody = '<div style="font-family:Arial,sans-serif;color:#172033;max-width:680px;margin:auto"><h2 style="color:#1155CC">PROPERTY FINDER REAL ESTATE</h2><p>Daily CRM Summary — ' + escapeHtml(dateLabel) + '</p><table style="border-collapse:collapse;width:100%"><tr><td>New leads today</td><th>' + Number(counts.new_today || 0) + '</th></tr><tr><td>Active leads</td><th>' + Number(counts.active_leads || 0) + '</th></tr><tr><td>Closed leads</td><th>' + Number(counts.closed_leads || 0) + '</th></tr><tr><td>Total current leads</td><th>' + Number(counts.total_leads || 0) + '</th></tr></table><h3>Follow-ups</h3><p>' + (followUps ? 'Due today: ' + Number(followUps.due_today || 0) + ' · Overdue: ' + Number(followUps.overdue || 0) : 'Unavailable until follow-up database fields are present.') + '</p><h3>Leads by assigned staff</h3><table style="border-collapse:collapse;width:100%">' + staffHtml + '</table><p style="font-size:12px;color:#64748b">Revenue and deal values are not included.</p></div>';
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + apiKey,
        'Content-Type': 'application/json',
        'Idempotency-Key': 'pfre-daily-crm-' + new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
      },
      body: JSON.stringify({ from: sender, to: [recipient], subject, text: textBody, html: htmlBody })
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      console.error('PFRE daily report email provider error:', response.status, result?.message || 'unknown');
      return send(res, 502, { success: false, error: 'The daily report could not be delivered by the email provider.' });
    }
    return send(res, 200, { success: true, message: 'Daily CRM summary email sent.', date: dateLabel, emailId: result.id || null });
  } catch (error) {
    console.error('PFRE daily CRM report error:', error?.message || 'unknown');
    return send(res, 500, { success: false, error: 'Daily CRM summary generation failed.' });
  }
}
