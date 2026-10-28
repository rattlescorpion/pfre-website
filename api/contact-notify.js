/**
 * PFRE contact assignment notifications.
 * Configure Twilio and Resend environment variables in Vercel to enable delivery.
 * No messages are sent unless the signed-in admin explicitly selects channels.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';

const SESSION_SECRET = process.env.SESSION_SECRET || '';
const COOKIE = '__Host-pfre_session';
const ALLOWED_ORIGINS = new Set([
  'https://www.propertyfinderrealestate.com',
  'https://propertyfinderrealestate.com',
  'https://pfre-website.vercel.app',
  ...(process.env.ALLOWED_ORIGINS || '').split(',').map(v => v.trim()).filter(Boolean)
]);

function cookie(req, name) {
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > -1 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return null;
}
function authenticated(req) {
  if (SESSION_SECRET.length < 32) throw new Error('SESSION_CONFIGURATION_ERROR');
  const token = cookie(req, COOKIE);
  if (!token) return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const expected = createHmac('sha256', SESSION_SECRET).update(parts[0]).digest();
  let supplied;
  try { supplied = Buffer.from(parts[1], 'base64url'); } catch { return false; }
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) return false;
  let session;
  try { session = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8')); } catch { return false; }
  return Boolean(session && typeof session.exp === 'number' && session.exp > Math.floor(Date.now() / 1000) && ['super_admin', 'admin', 'owner'].includes(session.role));
}
function clean(value, max = 180) { return typeof value === 'string' ? value.trim().slice(0, max) : ''; }
async function twilioSend(to, body, from) {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  if (!sid || !token || !from) throw new Error('TWILIO_NOT_CONFIGURED');
  const form = new URLSearchParams({ To: to, From: from, Body: body });
  const response = await fetch('https://api.twilio.com/2010-04-01/Accounts/' + encodeURIComponent(sid) + '/Messages.json', {
    method: 'POST',
    headers: { Authorization: 'Basic ' + Buffer.from(sid + ':' + token).toString('base64'), 'Content-Type': 'application/x-www-form-urlencoded' },
    body: form.toString()
  });
  if (!response.ok) throw new Error('TWILIO_DELIVERY_FAILED');
  return true;
}
async function sendEmail(to, subject, textBody) {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.NOTIFICATION_FROM_EMAIL;
  if (!key || !from) throw new Error('EMAIL_NOT_CONFIGURED');
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from, to: [to], subject, text: textBody })
  });
  if (!response.ok) throw new Error('EMAIL_DELIVERY_FAILED');
  return true;
}
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, private');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Vary', 'Origin');
  const origin = req.headers.origin;
  if (origin && !ALLOWED_ORIGINS.has(origin)) return res.status(403).json({ success: false, error: 'Origin not permitted.' });
  if (origin) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
  }
  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    return res.status(204).end();
  }
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST, OPTIONS');
    return res.status(405).json({ success: false, error: 'Method not allowed.' });
  }
  try {
    if (!authenticated(req)) return res.status(401).json({ success: false, error: 'Authentication required.' });
  } catch (error) {
    return res.status(503).json({ success: false, error: error.message === 'SESSION_CONFIGURATION_ERROR' ? 'Authentication is not configured.' : 'Authentication failed.' });
  }
  const body = req.body || {};
  const channels = Array.isArray(body.channels) ? [...new Set(body.channels)] : [];
  const allowed = new Set(['sms', 'whatsapp', 'email']);
  if (!channels.length || channels.some(c => !allowed.has(c))) return res.status(400).json({ success: false, error: 'Select SMS, WhatsApp, and/or email.' });
  const recipient = body.recipient || {};
  const name = clean(recipient.name, 120);
  const phone = clean(recipient.phone, 32);
  const email = clean(recipient.email, 254);
  if (!name || (channels.some(c => c === 'sms' || c === 'whatsapp') && !/^\+[1-9]\d{7,14}$/.test(phone)) || (channels.includes('email') && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) {
    return res.status(400).json({ success: false, error: 'Enter the assigned team member name and valid recipient details for each selected channel. Phone must include country code, e.g. +919876543210.' });
  }
  const contact = body.contact || {};
  const summary = [
    'PFRE contact assigned to you',
    'Contact: ' + clean(contact.name, 180),
    'Category: ' + clean(contact.category, 64),
    'Locality: ' + clean(contact.locality, 100),
    'Building: ' + clean(contact.building, 150),
    'Please sign in to the PFRE contact directory for the full record.'
  ].join('\n');
  const results = {};
  try {
    for (const channel of channels) {
      if (channel === 'sms') await twilioSend(phone, summary, process.env.TWILIO_PHONE_NUMBER);
      if (channel === 'whatsapp') {
        const waFrom = process.env.TWILIO_WHATSAPP_FROM;
        if (!waFrom) throw new Error('WHATSAPP_NOT_CONFIGURED');
        await twilioSend('whatsapp:' + phone, summary, waFrom.startsWith('whatsapp:') ? waFrom : 'whatsapp:' + waFrom.replace(/^\+/, '+'));
      }
      if (channel === 'email') await sendEmail(email, 'PFRE contact assignment: ' + clean(contact.name, 120), 'Hello ' + name + ',\n\n' + summary + '\n\nProperty Finder Real Estate');
      results[channel] = 'sent';
    }
    return res.status(200).json({ success: true, results, message: 'Selected notification(s) accepted by provider.' });
  } catch (error) {
    const code = error.message || '';
    const messages = {
      TWILIO_NOT_CONFIGURED: 'SMS provider is not configured in Vercel.',
      WHATSAPP_NOT_CONFIGURED: 'WhatsApp provider is not configured in Vercel.',
      EMAIL_NOT_CONFIGURED: 'Email provider is not configured in Vercel.',
      TWILIO_DELIVERY_FAILED: 'SMS/WhatsApp provider rejected the message.',
      EMAIL_DELIVERY_FAILED: 'Email provider rejected the message.'
    };
    return res.status(502).json({ success: false, results, error: messages[code] || 'A notification could not be sent. Check provider configuration and delivery logs.' });
  }
}
