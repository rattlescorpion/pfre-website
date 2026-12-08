export function normalizePhoneForMatch(value) {
  const digits = String(value ?? '').replace(/\D/g, '');
  if (digits.length === 10) return '91' + digits;
  if (digits.length === 11 && digits.startsWith('0')) return '91' + digits.slice(1);
  if (digits.length >= 8 && digits.length <= 15) return digits;
  return '';
}

export function normalizeEmailForMatch(value) {
  const email = String(value ?? '').trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : '';
}

function unique(values) {
  return [...new Set(values.filter(Boolean))];
}

/**
 * Finds exact endpoint candidates within one organisation. WhatsApp sender
 * labels are weak, name-only candidates and are never an auto-merge signal.
 */
export async function findImportCandidates(client, organizationId, sourceType, items) {
  const phoneKeys = unique(items.flatMap(item =>
    (item.payload?.phones || []).map(phone => normalizePhoneForMatch(phone?.number))
  ));
  const emailKeys = unique(items.flatMap(item =>
    (item.payload?.emails || []).map(email => normalizeEmailForMatch(email?.address))
  ));
  const nameKeys = sourceType === 'personal_whatsapp_export'
    ? unique(items.map(item => String(item.payload?.sender || '').trim().toLowerCase()).filter(v => v.length > 1))
    : [];

  const phoneMatches = new Map();
  const emailMatches = new Map();
  const nameMatches = new Map();

  if (phoneKeys.length) {
    const result = await client.query(
      `WITH endpoints AS (
         SELECT id AS contact_id, primary_phone AS endpoint
         FROM contacts WHERE organization_id=$1 AND COALESCE(primary_phone,'') <> ''
         UNION ALL
         SELECT id, wa_phone FROM contacts
         WHERE organization_id=$1 AND COALESCE(wa_phone,'') <> ''
         UNION ALL
         SELECT p.contact_id, p.phone_number
         FROM contact_phone_numbers p
         JOIN contacts c ON c.organization_id=p.organization_id AND c.id=p.contact_id
         WHERE p.organization_id=$1
       ), digits AS (
         SELECT contact_id, regexp_replace(endpoint, '[^0-9]', '', 'g') AS value
         FROM endpoints
       ), normalized AS (
         SELECT contact_id,
           CASE
             WHEN length(value)=10 THEN '91'||value
             WHEN length(value)=11 AND left(value,1)='0' THEN '91'||right(value,10)
             ELSE value
           END AS match_key
         FROM digits
       )
       SELECT DISTINCT contact_id, match_key
       FROM normalized
       WHERE match_key = ANY($2::text[])`,
      [organizationId, phoneKeys]
    );
    for (const row of result.rows) {
      if (!phoneMatches.has(row.match_key)) phoneMatches.set(row.match_key, new Set());
      phoneMatches.get(row.match_key).add(String(row.contact_id));
    }
  }

  if (emailKeys.length) {
    const result = await client.query(
      `WITH endpoints AS (
         SELECT id AS contact_id, email AS endpoint
         FROM contacts WHERE organization_id=$1 AND COALESCE(email,'') <> ''
         UNION ALL
         SELECT e.contact_id, e.email_address
         FROM contact_email_addresses e
         JOIN contacts c ON c.organization_id=e.organization_id AND c.id=e.contact_id
         WHERE e.organization_id=$1
       )
       SELECT DISTINCT contact_id, lower(trim(endpoint)) AS match_key
       FROM endpoints
       WHERE lower(trim(endpoint)) = ANY($2::text[])`,
      [organizationId, emailKeys]
    );
    for (const row of result.rows) {
      if (!emailMatches.has(row.match_key)) emailMatches.set(row.match_key, new Set());
      emailMatches.get(row.match_key).add(String(row.contact_id));
    }
  }

  if (nameKeys.length) {
    const result = await client.query(
      `WITH names AS (
         SELECT id AS contact_id, lower(trim(display_name)) AS match_key
         FROM contacts WHERE organization_id=$1
         UNION ALL
         SELECT contact_id, lower(trim(full_name))
         FROM contact_names WHERE organization_id=$1
       )
       SELECT DISTINCT contact_id, match_key
       FROM names
       WHERE match_key = ANY($2::text[])`,
      [organizationId, nameKeys]
    );
    for (const row of result.rows) {
      if (!nameMatches.has(row.match_key)) nameMatches.set(row.match_key, new Set());
      nameMatches.get(row.match_key).add(String(row.contact_id));
    }
  }

  return items.map(item => {
    const ids = new Set();
    let phoneSignalCount = 0;
    let emailSignalCount = 0;
    let nameOnlySignal = false;

    for (const phone of item.payload?.phones || []) {
      const key = normalizePhoneForMatch(phone?.number);
      const matches = key ? phoneMatches.get(key) : null;
      if (matches?.size) {
        phoneSignalCount += 1;
        for (const id of matches) ids.add(id);
      }
    }
    for (const email of item.payload?.emails || []) {
      const key = normalizeEmailForMatch(email?.address);
      const matches = key ? emailMatches.get(key) : null;
      if (matches?.size) {
        emailSignalCount += 1;
        for (const id of matches) ids.add(id);
      }
    }
    if (sourceType === 'personal_whatsapp_export') {
      const key = String(item.payload?.sender || '').trim().toLowerCase();
      const matches = nameMatches.get(key);
      if (matches?.size) {
        nameOnlySignal = true;
        for (const id of matches) ids.add(id);
      }
    }
    return {
      candidateContactIds: [...ids].slice(0, 20),
      matchSignals: {
        exactPhoneCount: phoneSignalCount,
        exactEmailCount: emailSignalCount,
        nameOnlyCandidate: nameOnlySignal,
        requiresHumanReview: ids.size > 0
      }
    };
  });
}
