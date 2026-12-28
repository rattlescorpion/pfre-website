import { assertTenantContextInTransaction } from './db/tenant-transaction.js';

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
export async function syncContactNormalizedDetails(client, organizationId, contactId, contact, tenantContext = null) {
  await assertTenantContextInTransaction(client, tenantContext, organizationId);
  if (contact.name?.displayName) {
    const fullName = clean(contact.name.displayName);
    const existing = await client.query(
      `SELECT id FROM contact_names
       WHERE organization_id=$1 AND contact_id=$2 AND name_type='legal' AND full_name=$3
       LIMIT 1`,
      [organizationId, contactId, fullName]
    );
    await client.query(
      `UPDATE contact_names SET is_current=false
       WHERE organization_id=$1 AND contact_id=$2 AND name_type='legal' AND is_current=true`,
      [organizationId, contactId]
    );
    if (existing.rowCount) {
      await client.query(
        `UPDATE contact_names SET is_current=true
         WHERE id=$1 AND organization_id=$2 AND contact_id=$3`,
        [existing.rows[0].id, organizationId, contactId]
      );
    } else {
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
    const primaryPhoneIndex = Math.max(0, contact.phones.findIndex(item => item?.isPrimary === true));
    const phones = contact.phones.map((item, index) => ({
      number: clean(item?.number, 40),
      type: phoneType(item?.type),
      whatsapp: Boolean(item?.isWhatsApp || item?.isWhatsapp || /whatsapp/i.test(clean(item?.type, 40))),
      primary: index === primaryPhoneIndex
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
    const primaryEmailIndex = Math.max(0, contact.emails.findIndex(item => item?.isPrimary === true));
    const emails = contact.emails.map((item, index) => ({
      address: clean(item?.address, 320).toLowerCase(),
      type: emailType(item?.type),
      primary: index === primaryEmailIndex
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
  if (Array.isArray(contact.professions)) {
    for (const item of contact.professions) {
      const name = clean(item?.professionName || item?.name, 160);
      if (!name) continue;
      const found = await client.query(
        `SELECT id FROM contact_professions
         WHERE organization_id=$1 AND contact_id=$2 AND lower(profession_name)=lower($3)
           AND COALESCE(specialization,'')=COALESCE($4,'')
         ORDER BY id LIMIT 1`,
        [organizationId, contactId, name, clean(item?.specialization,160) || null]
      );
      const values = [organizationId, contactId, name, clean(item?.specialization,160)||null,
        clean(item?.industry,120)||null, item?.validFrom||null, item?.validTo||null,
        item?.isCurrent !== false, clean(item?.sourceReference,255)||null, clean(item?.notes,2000)||null];
      if (found.rowCount) {
        await client.query(
          `UPDATE contact_professions SET industry=$4,valid_from=$5,valid_to=$6,is_current=$7,
            source_reference=$8,notes=$9 WHERE id=$1 AND organization_id=$2 AND contact_id=$3`,
          [found.rows[0].id, organizationId, contactId, ...values.slice(4)]
        );
      } else {
        await client.query(
          `INSERT INTO contact_professions
           (organization_id,contact_id,profession_name,specialization,industry,valid_from,valid_to,is_current,source_reference,notes)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`, values
        );
      }
    }
  }

  if (Array.isArray(contact.qualifications)) {
    for (const item of contact.qualifications) {
      const name = clean(item?.qualificationName || item?.name,160);
      if (!name) continue;
      const institution = clean(item?.institution,180)||null;
      const found = await client.query(
        `SELECT id FROM contact_qualifications WHERE organization_id=$1 AND contact_id=$2
         AND lower(qualification_name)=lower($3) AND COALESCE(institution,'')=COALESCE($4,'')
         AND COALESCE(year_awarded,0)=COALESCE($5,0) ORDER BY id LIMIT 1`,
        [organizationId,contactId,name,institution,item?.yearAwarded||null]
      );
      const values=[organizationId,contactId,name,clean(item?.qualificationLevel,100)||null,institution,
        clean(item?.universityOrBoard,180)||null,item?.yearAwarded||null,item?.certificateNumber?clean(item.certificateNumber,120):null,
        item?.issueDate||null,item?.expiryDate||null,item?.verificationStatus||'unverified',
        item?.documentRef||null,clean(item?.notes,2000)||null];
      if (found.rowCount) {
        await client.query(
          `UPDATE contact_qualifications SET qualification_level=$4,university_or_board=$5,
           certificate_number=$6,issue_date=$7,expiry_date=$8,verification_status=$9,
           document_ref=$10,notes=$11 WHERE id=$1 AND organization_id=$2 AND contact_id=$3`,
          [found.rows[0].id,organizationId,contactId,values[3],values[5],values[7],values[8],values[9],values[10],values[11],values[12]]
        );
      } else {
        await client.query(
          `INSERT INTO contact_qualifications
           (organization_id,contact_id,qualification_name,qualification_level,institution,university_or_board,
            year_awarded,certificate_number,issue_date,expiry_date,verification_status,document_ref,notes)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,values
        );
      }
    }
  }

  if (Array.isArray(contact.professionalRegistrations)) {
    for (const item of contact.professionalRegistrations) {
      const authority=clean(item?.authorityName,160), type=clean(item?.registrationType,120),
        number=clean(item?.registrationNumber,120);
      if (!authority || !type || !number) continue;
      const found=await client.query(
        `SELECT id FROM contact_professional_registrations WHERE organization_id=$1 AND contact_id=$2
         AND lower(authority_name)=lower($3) AND lower(registration_type)=lower($4)
         AND lower(registration_number)=lower($5) ORDER BY id LIMIT 1`,
        [organizationId,contactId,authority,type,number]
      );
      const values=[organizationId,contactId,authority,type,number,clean(item?.jurisdiction,120)||null,
        clean(item?.registrationClass,120)||null,item?.issuedOn||null,item?.expiresOn||null,
        item?.status||'unverified',item?.verificationSource||null,item?.documentRef||null,clean(item?.notes,2000)||null];
      if(found.rowCount) {
        await client.query(
          `UPDATE contact_professional_registrations SET jurisdiction=$4,registration_class=$5,
           issued_on=$6,expires_on=$7,status=$8,verification_source=$9,document_ref=$10,notes=$11,updated_at=now()
           WHERE id=$1 AND organization_id=$2 AND contact_id=$3`,
          [found.rows[0].id,organizationId,contactId,...values.slice(5)]
        );
      } else {
        await client.query(
          `INSERT INTO contact_professional_registrations
           (organization_id,contact_id,authority_name,registration_type,registration_number,jurisdiction,
            registration_class,issued_on,expires_on,status,verification_source,document_ref,notes)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,values
        );
      }
    }
  }

  if (Array.isArray(contact.employment)) {
    for (const item of contact.employment) {
      const companyId=clean(item?.companyId,64), relationshipType=clean(item?.relationshipType,80);
      if (!companyId || !relationshipType) continue;
      const found=await client.query(
        `SELECT id FROM contact_employment_links WHERE organization_id=$1 AND contact_id=$2
         AND company_id=$3 AND relationship_type=$4 AND deleted_at IS NULL ORDER BY id LIMIT 1`,
        [organizationId,contactId,companyId,relationshipType]
      );
      const values=[clean(item?.designation,160)||null,clean(item?.department,160)||null,
        clean(item?.employeeReference,120)||null,clean(item?.reportingContactId,64)||null,
        item?.validFrom||null,item?.validTo||null,item?.isPrimary===true,item?.verificationStatus||'unverified',
        clean(item?.sourceReference,255)||null,clean(item?.notes,2000)||null];
      if(found.rowCount) {
        await client.query(
          `UPDATE contact_employment_links SET designation=$4,department=$5,employee_reference=$6,
           reporting_contact_id=$7,valid_from=$8,valid_to=$9,is_primary=$10,verification_status=$11,
           source_reference=$12,notes=$13,updated_at=now()
           WHERE id=$1 AND organization_id=$2 AND contact_id=$3`,
          [found.rows[0].id,organizationId,contactId,...values]
        );
      } else {
        await client.query(
          `INSERT INTO contact_employment_links
           (organization_id,contact_id,company_id,relationship_type,designation,department,employee_reference,
            reporting_contact_id,valid_from,valid_to,is_primary,verification_status,source_reference,notes)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
          [organizationId,contactId,companyId,relationshipType,...values]
        );
      }
    }
  }

  if (Array.isArray(contact.relationships)) {
    for (const item of contact.relationships) {
      const relatedId=clean(item?.relatedContactId,64), type=clean(item?.relationshipType,40).toLowerCase();
      if (!relatedId || !type || relatedId===contactId) continue;
      const found=await client.query(
        `SELECT id FROM contact_relationships WHERE organization_id=$1 AND person_contact_id=$2
         AND related_contact_id=$3 AND relationship_type=$4 ORDER BY id LIMIT 1`,
        [organizationId,contactId,relatedId,type]
      );
      const values=[clean(item?.relationshipDetail,160)||null,item?.validFrom||null,item?.validTo||null,
        item?.isVerified===true,clean(item?.notes,2000)||null];
      if(found.rowCount) {
        await client.query(
          `UPDATE contact_relationships SET relationship_detail=$4,valid_from=$5,valid_to=$6,is_verified=$7,notes=$8
           WHERE id=$1 AND organization_id=$2 AND person_contact_id=$3`,
          [found.rows[0].id,organizationId,contactId,...values]
        );
      } else {
        await client.query(
          `INSERT INTO contact_relationships
           (organization_id,person_contact_id,related_contact_id,relationship_type,relationship_detail,valid_from,valid_to,is_verified,notes)
           SELECT $1,$2,c.id,$4,$5,$6,$7,$8,$9 FROM contacts c
           WHERE c.organization_id=$1 AND c.id=$3 AND c.deleted_at IS NULL`,
          [organizationId,contactId,relatedId,type,...values]
        );
      }
    }
  }

  if (Array.isArray(contact.addresses)) {
    for (const item of contact.addresses) {
      const label=clean(item?.label || item?.type,40).toLowerCase();
      const allowed=new Set(['registered','project','property','current_residential','permanent','correspondence','office','previous','other']);
      const addressLabel=allowed.has(label)?label:'other';
      const line=clean(item?.addressLine || item?.street,1000);
      const locality=clean(item?.locality || item?.area,160)||null;
      const city=clean(item?.city,160)||null;
      const pin=clean(item?.pinCode || item?.postalCode,12)||null;
      if(!line && !locality && !city && !pin) continue;
      const existing=await client.query(
        `SELECT ar.id FROM contact_address_links l JOIN address_records ar
         ON ar.id=l.address_record_id AND ar.organization_id=l.organization_id
         WHERE l.organization_id=$1 AND l.contact_id=$2 AND l.address_role=$3
         AND COALESCE(ar.address_line,'')=COALESCE($4,'')
         AND COALESCE(ar.locality_area,'')=COALESCE($5,'')
         AND COALESCE(ar.city_town_name,'')=COALESCE($6,'')
         AND COALESCE(ar.pin_code,'')=COALESCE($7,'') ORDER BY ar.id LIMIT 1`,
        [organizationId,contactId,addressLabel,line||null,locality,city,pin]
      );
      let addressId=existing.rows[0]?.id;
      if(!addressId) {
        const inserted=await client.query(
          `INSERT INTO address_records
           (organization_id,address_label,address_line,road_street,locality_area,city_town_name,district_name,
            state_id,pin_code,landmark_text,source_type,verification_status,is_primary)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'manual','unverified',$11) RETURNING id`,
          [organizationId,addressLabel,line||null,clean(item?.road,180)||null,locality,city,
           clean(item?.district,160)||null,item?.stateId||null,pin,clean(item?.landmark,300)||null,item?.isPrimary===true]
        );
        addressId=inserted.rows[0].id;
      }
      await client.query(
        `INSERT INTO contact_address_links (organization_id,contact_id,address_record_id,address_role)
         VALUES ($1,$2,$3,$4) ON CONFLICT (contact_id,address_record_id,address_role) DO NOTHING`,
        [organizationId,contactId,addressId,addressLabel]
      );
    }
  }

}
