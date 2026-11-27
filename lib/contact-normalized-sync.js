/**
 * Append-safe synchronization for Contact 360's normalized name, phone and email records.
 * Only explicitly supplied arrays are synchronized. Existing records are never deleted.
 */
function clean(value, max = 255) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}
function phoneType(value) {
  const v = clean(value, 40).toLowerCase();
  return v || 'mobile';
}
function emailType(value) {
  const v = clean(value, 40).toLowerCase();
  return v || 'personal';
}
export async function syncContactNormalizedDetails(client, organizationId, contactId, contact) {
  if (contact.name?.displayName) {
    const fullName = clean(contact.name.displayName);
    const existing = await client.query(
      `SELECT id FROM contact_names
       WHERE organization_id=$1 AND contact_id=$2 AND name_type='legal' AND full_name=$3
       LIMIT 1`,
      [organizationId, contactId, fullName]
    );
    if (!existing.rowCount) {
      await client.query(
        `UPDATE contact_names SET is_current=false
         WHERE organization_id=$1 AND contact_id=$2 AND name_type='legal' AND is_current=true`,
        [organizationId, contactId]
      );
      await client.query(
        `INSERT INTO contact_names
          (organization_id, contact_id, name_type, full_name, is_current)
         VALUES ($1,$2,'legal',$3,true)`,
        [organizationId, contactId, fullName]
      );
    }
  }

  if (Array.isArray(contact.phones)) {
    const seen = new Set();
    const phones = contact.phones.map((item, index) => ({
      number: clean(item?.number, 40),
      type: phoneType(item?.type),
      whatsapp: Boolean(item?.isWhatsApp || item?.isWhatsapp || /whatsapp/i.test(clean(item?.type, 40))),
      primary: item?.isPrimary === true || (index === 0 && !contact.phones.some(p => p?.isPrimary === true))
    })).filter(item => item.number && !seen.has(item.number) && seen.add(item.number));
    if (phones.length) {
      await client.query(
        'UPDATE contact_phone_numbers SET is_primary=false WHERE organization_id=$1 AND contact_id=$2',
        [organizationId, contactId]
      );
      for (const item of phones) {
        const found = await client.query(
          `SELECT id FROM contact_phone_numbers
           WHERE organization_id=$1 AND contact_id=$2 AND phone_number=$3 AND phone_type=$4
           LIMIT 1`,
          [organizationId, contactId, item.number, item.type]
        );
        if (found.rowCount) {
          await client.query(
            `UPDATE contact_phone_numbers SET is_primary=$3, is_whatsapp=$4
             WHERE id=$1 AND organization_id=$2`,
            [found.rows[0].id, organizationId, item.primary, item.whatsapp]
          );
        } else {
          await client.query(
            `INSERT INTO contact_phone_numbers
              (organization_id, contact_id, phone_number, phone_type, is_primary, is_whatsapp)
             VALUES ($1,$2,$3,$4,$5,$6)`,
            [organizationId, contactId, item.number, item.type, item.primary, item.whatsapp]
          );
        }
      }
    }
  }

  if (Array.isArray(contact.emails)) {
    const seen = new Set();
    const emails = contact.emails.map((item, index) => ({
      address: clean(item?.address, 320).toLowerCase(),
      type: emailType(item?.type),
      primary: item?.isPrimary === true || (index === 0 && !contact.emails.some(e => e?.isPrimary === true))
    })).filter(item => item.address && !seen.has(item.address) && seen.add(item.address));
    if (emails.length) {
      await client.query(
        'UPDATE contact_email_addresses SET is_primary=false WHERE organization_id=$1 AND contact_id=$2',
        [organizationId, contactId]
      );
      for (const item of emails) {
        const found = await client.query(
          `SELECT id FROM contact_email_addresses
           WHERE organization_id=$1 AND contact_id=$2 AND lower(email_address)=lower($3)
           LIMIT 1`,
          [organizationId, contactId, item.address]
        );
        if (found.rowCount) {
          await client.query(
            `UPDATE contact_email_addresses SET is_primary=$3, email_type=$4
             WHERE id=$1 AND organization_id=$2`,
            [found.rows[0].id, organizationId, item.primary, item.type]
          );
        } else {
          await client.query(
            `INSERT INTO contact_email_addresses
              (organization_id, contact_id, email_address, email_type, is_primary)
             VALUES ($1,$2,$3,$4,$5)`,
            [organizationId, contactId, item.address, item.type, item.primary]
          );
        }
      }
    }
  }
}
