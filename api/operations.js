import leadsHandler from '../lib/operations-leads.js';
import expensesHandler from '../lib/operations-expenses.js';
import dailyReportHandler from '../lib/operations-daily-report.js';

const handlers = { leads: leadsHandler, expenses: expensesHandler, 'daily-report': dailyReportHandler };
export default async function handler(req, res) {
  const raw = req.query?.action;
  const action = String(Array.isArray(raw) ? raw[0] : raw || '').toLowerCase();
  const selected = handlers[action];
  if (!selected) {
    res.setHeader('Cache-Control', 'no-store, max-age=0');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.status(404).json({ success: false, error: 'Unknown operations action.' });
  }
  return selected(req, res);
}
