import { createHash, randomUUID } from 'node:crypto';
import { syncContactNormalizedDetails } from './contact-normalized-sync.js';
import { assertTenantContextInTransaction } from './db/tenant-transaction.js';

function text(value, max = 20000) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

/**
 * Creates a new canonical Contact 360 record from an approved VCF item.
 * Existing candidates are deliberately not updated or merged here.
 * Caller must hold the staged item row lock and its transaction.
 */
export async function createCanonicalContactFromVCard(client, organizationId, payload, provenance = {}) {
  if (!payload || typeof payload !== 'object' || !payload.name || typeof payload.name !== 'object') {
    throw new Error('OMNI_IMPORT_CONTACT_INVALID');
  }
  await assertTenantContextInTransaction(client, provenance.tenantContext, organizationId);
  const displayName = text(payload.name.displayName, 255);
  if (!displayName || displayName === 'Unnamed contact') {
    throw new Error('OMNI_IMPORT_CONTACT_NAME_REQUIRED');
  }
  const phones = (Array.isArray(payload.phones) ? payload.phones : [])
    .map((item, index) => ({
      type: text(item?.type, 40) || 'mobile',
      number: text(item?.number, 40),
      isPrimary: index === 0,
      isWhatsApp: Boolean(item?.isWhatsApp)
    })).filter(item => item.number).slice(0, 20);
  const emails = (Array.isArray(payload.emails) ? payload.emails : [])
    .map((item, index) => ({
      type: text(item?.type, 40) || 'personal',
      address: text(item?.address, 320).toLowerCase(),
      isPrimary: index === 0
    })).filter(item => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(item.address)).slice(0, 20);
  const firstName = text(payload.name.firstName, 120) || displayName;
  const lastName = text(payload.name.lastName, 120);
  const company = text(payload.organization, 255);
  const birthday = /^\d{4}-\d{2}-\d{2}$/.test(payload.birthday || '') ? payload.birthday : null;
  const addresses = (Array.isArray(payload.addresses) ? payload.addresses : []).slice(0, 30).map(address => {
    const parts = Array.isArray(address.components) ? address.components.map(v => text(v, 255)) : [];
    return {
      type: text(address.type, 40) || 'home',
      formatted: text(address.formatted, 1000),
      poBox: parts[0] || '',
      extendedAddress: parts[1] || '',
      street: [parts[2], parts[1], parts[0]].filter(Boolean).join(', '),
      city: parts[3] || '',
      state: parts[4] || '',
      postalCode: parts[5] || '',
      country: parts[6] || ''
    };
  });
  const contactId = 'c-' + randomUUID();
  const now = new Date().toISOString();
  const contact = {
    id: contactId,
    name: { firstName, lastName, displayName },
    organization: { company },
    phones, emails,
    dates: { birthday },
    addresses,
    notes: text(payload.notes),
    importMetadata: payload.importMetadata && typeof payload.importMetadata === 'object' ? payload.importMetadata : null,
    sourceOrganizationTitle: text(payload.organizationTitle, 255),
    sourceOrganizationDepartment: text(payload.organizationDepartment, 255),
    sourceNameMetadata: payload.name ? {
      middleName: text(payload.name.middleName, 120), prefix: text(payload.name.prefix, 40), suffix: text(payload.name.suffix, 40),
      phoneticFirstName: text(payload.name.phoneticFirstName, 120), phoneticMiddleName: text(payload.name.phoneticMiddleName, 120),
      phoneticLastName: text(payload.name.phoneticLastName, 120), nickname: text(payload.name.nickname, 120)
    } : null,
    rems: { contactType: 'Other' },
    createdAt: now,
    updatedAt: now
  };
  const primaryPhone = phones[0]?.number || '';
  const whatsappPhone = phones.find(phone => phone.isWhatsApp)?.number || primaryPhone;
  const primaryEmail = emails[0]?.address || null;
  const primaryAddress = addresses[0] || {};
  const rawJson = JSON.stringify(contact);
  const inserted = await client.query(
    `INSERT INTO contacts (
      organization_id,id,prefix,first_name,last_name,display_name,nickname,company,
      primary_phone,wa_phone,email,birthday,anniversary,contact_type,budget_range,
      pan_number,address,city,notes,vip_starred,raw_json,created_at,updated_at,assigned_team_member_id
    ) VALUES (
      $1,$2,NULL,$3,$4,$5,NULL,$6,$7,$8,$9,$10,NULL,'Other',NULL,
      NULL,$11,$12,$13,false,$14::jsonb,$15,$15,NULL
    ) RETURNING id`,
    [organizationId, contactId, firstName, lastName || null, displayName, company || null,
      primaryPhone, whatsappPhone, primaryEmail, birthday, primaryAddress.street || null,
      primaryAddress.city || 'Mumbai', contact.notes || null, rawJson, now]
  );
  if (!inserted.rowCount) throw new Error('OMNI_IMPORT_CONTACT_CREATE_FAILED');
  await syncContactNormalizedDetails(client, organizationId, contactId, contact, provenance.tenantContext);
  const provenanceFields = [
    ['name.displayName', displayName],
    ['name.firstName', firstName],
    ['name.lastName', lastName],
    ['organization', company],
    ['birthday', birthday],
    ['notes', contact.notes],
    ...phones.map((item, index) => [`phones[${index}].number`, item.number]),
    ...emails.map((item, index) => [`emails[${index}].address`, item.address]),
    ...addresses.map((item, index) => [`addresses[${index}]`, item])
  ].filter(([, value]) => value !== null && value !== undefined && value !== '');
  if (provenance.batchId && provenance.itemId && provenance.sourceType) {
    for (const [fieldPath, value] of provenanceFields) {
      const valueHash = createHash('sha256').update(
        typeof value === 'string' ? value : JSON.stringify(value)
      ).digest('hex');
      await client.query(
        `INSERT INTO omni_contact_field_provenance
          (organization_id,contact_id,field_path,source_type,source_batch_id,source_item_id,
           source_value_sha256,verification_status,recorded_by_user_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,'unverified',$8)`,
        [organizationId, contactId, fieldPath, provenance.sourceType,
          provenance.batchId, provenance.itemId, valueHash, provenance.actorUserId || null]
      );
    }
  }
  await client.query(
    `INSERT INTO contact_timeline_events
      (organization_id,contact_id,event_type,title,description,source_type,source_id,visibility)
     VALUES ($1,$2,'contact_created','Contact created from approved import',
       'A new Contact 360 record was created from an explicitly approved VCF import item.',
       'omni_import',$3,'internal')`,
    [organizationId, contactId, contactId]
  );
  return { id: contactId, displayName };
}

/**
 * Records an organisation-scoped source identity for an imported item.
 * The key identifies this selected export item; it does not imply a live
 * device account connection or a merge of canonical contacts.
 */
export async function recordOmniSourceIdentity(client, {
  organizationId, contactId, sourceType, itemFingerprint, batchId, tenantContext
}) {
  if (!organizationId || !contactId || !batchId ||
      !['android_contacts_vcf', 'google_contacts_csv', 'personal_whatsapp_export', 'whatsapp_business_cloud'].includes(sourceType) ||
      !/^[a-f0-9]{64}$/i.test(itemFingerprint || '')) {
    throw new Error('OMNI_IMPORT_SOURCE_IDENTITY_INVALID');
  }
  await assertTenantContextInTransaction(client, tenantContext, organizationId);
  const result = await client.query(
    `INSERT INTO omni_source_identities
      (organization_id,contact_id,source_type,source_account_key,source_identity_hash,created_from_batch_id)
     VALUES ($1,$2,$3,'user-selected-export',$4,$5)
     ON CONFLICT (organization_id,source_type,source_account_key,source_identity_hash)
     DO UPDATE SET last_seen_at=now()
       WHERE omni_source_identities.contact_id = EXCLUDED.contact_id
     RETURNING contact_id`,
    [organizationId, contactId, sourceType, itemFingerprint, batchId]
  );
  // A matching source identity may be refreshed only for its existing contact.
  // If the same export identity is already attached to another contact, fail
  // the surrounding transaction rather than marking the item committed.
  if (!result.rowCount || String(result.rows?.[0]?.contact_id) !== String(contactId)) {
    throw new Error('OMNI_IMPORT_SOURCE_IDENTITY_CONFLICT');
  }
}
