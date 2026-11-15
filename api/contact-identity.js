import { Pool } from 'pg';
import { createHmac, timingSafeEqual } from 'node:crypto';

const secret = process.env.SESSION_SECRET || '';
const databaseUrl = process.env.POSTGRES_URL || process.env.DATABASE_URL;
const pool = databaseUrl ? new Pool({ connectionString: databaseUrl, ssl: { rejectUnauthorized: false }, max: 2, connectionTimeoutMillis: 5000, idleTimeoutMillis: 10000 }) : null;
const cookieName = '__Host-pfre_session';

function authenticated(req) {
  if (secret.length < 32) return false;
  const cookie = String(req.headers.cookie || '').split(';').map(x => x.trim()).find(x => x.startsWith(cookieName + '='));
  const token = cookie ? cookie.slice(cookieName.length + 1) : '';
  const parts = token.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) return false;
  try {
    const supplied = Buffer.from(parts[1], 'base64url');
    const expected = createHmac('sha256', secret).update(parts[0]).digest();
    if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) return false;
    const session = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
    return !!session && typeof session.exp === 'number' && session.exp > Math.floor(Date.now() / 1000) && ['super_admin', 'admin', 'owner'].includes(session.role);
  } catch { return false; }
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, private');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Vary', 'Origin');
  if (req.method !== 'GET') { res.setHeader('Allow', 'GET'); return res.status(405).json({ success: false, error: 'Method not allowed.' }); }
  if (!authenticated(req)) return res.status(401).json({ success: false, error: 'Authentication required.' });
  const contactId = String(req.query?.contactId || '').trim();
  if (!contactId || contactId.length > 64) return res.status(400).json({ success: false, error: 'A valid contact ID is required.' });
  if (!pool) return res.status(503).json({ success: false, error: 'Preview contact database is unavailable.' });
  let client;
  try {
    client = await pool.connect();
    const exists = await client.query('SELECT id FROM public.contacts WHERE id = $1', [contactId]);
    if (!exists.rowCount) return res.status(404).json({ success: false, error: 'Contact not found.' });
    const [names, documents, relationships, marriages, adoptions, phones, emails] = await Promise.all([
      client.query('SELECT id, name_type, full_name, valid_from, valid_to, is_current, reason, notes FROM public.contact_names WHERE contact_id=$1 ORDER BY is_current DESC, valid_from DESC NULLS LAST, id', [contactId]),
      client.query(`SELECT d.id, t.code AS document_type, t.label AS document_label, d.name_as_printed, d.masked_number, d.issuing_authority, d.issuing_country_code, d.issue_date, d.expiry_date, d.status, d.verification_notes FROM public.contact_identity_documents d JOIN public.identity_document_types t ON t.id=d.document_type_id WHERE d.contact_id=$1 ORDER BY d.id`, [contactId]),
      client.query(`SELECT r.id, r.relationship_type, r.relationship_detail, r.valid_from, r.valid_to, r.is_verified, r.notes, c.id AS related_contact_id, c.display_name AS related_contact_name FROM public.contact_relationships r JOIN public.contacts c ON c.id=CASE WHEN r.person_contact_id=$1 THEN r.related_contact_id ELSE r.person_contact_id END WHERE r.person_contact_id=$1 OR r.related_contact_id=$1 ORDER BY r.id`, [contactId]),
      client.query(`SELECT m.id, m.marriage_date, m.marriage_place, m.end_date, m.end_reason, m.status, c.id AS spouse_contact_id, c.display_name AS spouse_name FROM public.contact_marriages m JOIN public.contacts c ON c.id=CASE WHEN m.person_contact_id=$1 THEN m.spouse_contact_id ELSE m.person_contact_id END WHERE m.person_contact_id=$1 OR m.spouse_contact_id=$1 ORDER BY m.marriage_date DESC NULLS LAST, m.id`, [contactId]),
      client.query(`SELECT a.id, a.adoption_type, a.legal_status, a.adoption_date, a.order_date, a.order_reference, a.issuing_authority, a.notes, a.child_contact_id, child.display_name AS child_name, a.adoptive_parent_contact_id, parent.display_name AS adoptive_parent_name FROM public.contact_adoptions a JOIN public.contacts child ON child.id=a.child_contact_id JOIN public.contacts parent ON parent.id=a.adoptive_parent_contact_id WHERE a.child_contact_id=$1 OR a.adoptive_parent_contact_id=$1 ORDER BY a.adoption_date DESC NULLS LAST, a.id`, [contactId]),
      client.query('SELECT id, phone_number, phone_type, is_primary, is_whatsapp, verified_at FROM public.contact_phone_numbers WHERE contact_id=$1 ORDER BY is_primary DESC, id', [contactId]),
      client.query('SELECT id, email_address, email_type, is_primary, verified_at FROM public.contact_email_addresses WHERE contact_id=$1 ORDER BY is_primary DESC, id', [contactId])
    ]);
    return res.status(200).json({ success: true, identity: { names: names.rows, documents: documents.rows, relationships: relationships.rows, marriages: marriages.rows, adoptions: adoptions.rows, phones: phones.rows, emails: emails.rows } });
  } catch (error) {
    console.error('Contact identity profile read failed:', error?.message || 'UNKNOWN_ERROR');
    return res.status(500).json({ success: false, error: 'Unable to load the identity profile.' });
  } finally { if (client) client.release(); }
}
