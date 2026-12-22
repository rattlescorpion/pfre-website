import { encryptIdentityValue, maskAccountNumber, maskHolderName, getIdentityEncryptionStatus } from './security/identity-encryption.js';

const SIM_TYPES = new Set(['physical_sim','esim','other']);
const SIM_STATUSES = new Set(['active','suspended','terminated','ported','unknown']);
const VERIFY = new Set(['unverified','verified','rejected','under_review']);
const ACCOUNT_TYPES = new Set(['savings','current','salary','cash_credit','overdraft','fixed_deposit','recurring_deposit','nre','nro','other']);
const ACCOUNT_STATUSES = new Set(['active','inactive','closed','frozen','dormant','unknown']);
const HOLDER_ROLES = new Set(['primary','joint','beneficial_owner','trustee','other']);
const OPERATOR_ROLES = new Set(['signatory','authorised_operator','online_banking_operator','mandate_holder','accountant','approver','other']);
const USAGE_TYPES = new Set(['business_operations','collections','payments','payroll','reimbursements','other']);
const METHOD_ROLES = new Set(['bank_registered_mobile','sms_alert','transaction_alert','otp_delivery','email_statement','account_notice','internet_banking_contact','other']);

function fail(message, status = 400) {
  const error = new Error(message);
  error.statusCode = status;
  throw error;
}
function text(value, field, max = 255, required = false) {
  if (value === undefined || value === null || value === '') {
    if (required) fail(field + ' is required.');
    return null;
  }
  if (typeof value !== 'string' || value.trim().length > max) fail(field + ' is invalid.');
  const result = value.trim();
  if (required && !result) fail(field + ' is required.');
  return result || null;
}
function id(value, field) {
  const v = String(value ?? '').trim();
  if (!v || v.length > 64) fail(field + ' is required.');
  return v;
}
function oneOf(value, set, field, fallback) {
  const v = value || fallback;
  if (!set.has(v)) fail(field + ' is invalid.');
  return v;
}
function exactlyOne(a, b, fieldA, fieldB) {
  const hasA = a !== undefined && a !== null && a !== '';
  const hasB = b !== undefined && b !== null && b !== '';
  if (hasA === hasB) fail('Provide exactly one of ' + fieldA + ' or ' + fieldB + '.');
}
function dateValue(value, field) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) fail(field + ' must be YYYY-MM-DD.');
  const parsed = new Date(value + 'T00:00:00Z');
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0,10) !== value) {
    fail(field + ' must be a real calendar date.');
  }
  return value;
}
function assertFeatureEnabled() {
  if (process.env.PFRE_CONTACT_IDENTITY_ENABLED !== 'true') {
    fail('SIM and bank management is not enabled until the Preview schema and security configuration are verified.', 503);
  }
}
function accountNumber(value) {
  const v = String(value || '').replace(/[\s-]/g, '');
  if (!/^[0-9]{6,24}$/.test(v)) fail('Enter a valid account number (6–24 digits).');
  return v;
}
function accountContext() { return 'financial_accounts.account_number'; }
function holderContext() { return 'financial_account_holders.holder_name_on_record'; }
function simHolderContext() { return 'sim_subscriptions.registered_holder_name'; }

async function listSims(db, org) {
  const r = await db.query(`
    SELECT s.id, s.contact_phone_number_id, p.phone_number, p.country_code, p.phone_type,
           s.subscriber_contact_id, c.display_name AS subscriber_contact_name,
           s.subscriber_company_id, COALESCE(co.trade_name,co.legal_name) AS subscriber_company_name,
           s.registered_holder_name_masked, s.service_provider, s.service_type,
           s.subscription_status, s.valid_from, s.valid_to, s.verification_status,
           s.evidence_ref, s.notes
      FROM sim_subscriptions s
      JOIN contact_phone_numbers p
        ON p.organization_id=s.organization_id AND p.id=s.contact_phone_number_id
      LEFT JOIN contacts c
        ON c.organization_id=s.organization_id AND c.id=s.subscriber_contact_id
      LEFT JOIN companies co
        ON co.organization_id=s.organization_id AND co.id=s.subscriber_company_id
     WHERE s.organization_id=$1
     ORDER BY s.updated_at DESC, s.id DESC
  `, [org]);
  return r.rows;
}
async function listAssignments(db, org) {
  const r = await db.query(`
    SELECT a.id, a.contact_phone_number_id, p.phone_number, p.country_code, p.phone_type,
           a.assigned_contact_id, c.display_name AS assigned_contact_name,
           a.assigned_company_id, COALESCE(co.trade_name,co.legal_name) AS assigned_company_name,
           a.company_context_id, COALESCE(ctx.trade_name,ctx.legal_name) AS company_context_name,
           a.assignment_type, a.valid_from, a.valid_to, a.verification_status, a.notes
      FROM phone_number_assignments a
      JOIN contact_phone_numbers p
        ON p.organization_id=a.organization_id AND p.id=a.contact_phone_number_id
      LEFT JOIN contacts c
        ON c.organization_id=a.organization_id AND c.id=a.assigned_contact_id
      LEFT JOIN companies co
        ON co.organization_id=a.organization_id AND co.id=a.assigned_company_id
      LEFT JOIN companies ctx
        ON ctx.organization_id=a.organization_id AND ctx.id=a.company_context_id
     WHERE a.organization_id=$1
     ORDER BY a.created_at DESC, a.id DESC
  `, [org]);
  return r.rows;
}
async function listServiceProviders(db, org) {
  const defaults = ['Airtel','Jio','Vi','BSNL','MTNL'];
  await db.query(`INSERT INTO sim_service_providers (organization_id,provider_name,normalized_name,is_system)
    SELECT $1, name, lower(name), TRUE FROM unnest($2::text[]) AS name
    ON CONFLICT (organization_id,normalized_name) DO NOTHING`, [org, defaults]);
  const result = await db.query(`SELECT id,provider_name,is_system FROM sim_service_providers
    WHERE organization_id=$1 AND is_active=TRUE ORDER BY is_system DESC, lower(provider_name)`, [org]);
  return result.rows;
}
async function saveServiceProvider(db, org, input) {
  const providerName=text(input.providerName,'providerName',80,true);
  const result=await db.query(`INSERT INTO sim_service_providers (organization_id,provider_name,normalized_name,is_system)
    VALUES ($1,$2,lower($2),FALSE)
    ON CONFLICT (organization_id,normalized_name) DO UPDATE SET is_active=TRUE
    RETURNING id,provider_name,is_system`, [org,providerName]);
  return result.rows[0];
}

async function listDirectory(db, org) {
  const [contacts, companies, phones, emails] = await Promise.all([
    db.query(`SELECT id, display_name FROM contacts WHERE organization_id=$1 ORDER BY display_name LIMIT 2000`,[org]),
    db.query(`SELECT id, legal_name, trade_name FROM companies WHERE organization_id=$1 AND deleted_at IS NULL ORDER BY legal_name LIMIT 2000`,[org]),
    db.query(`SELECT id, contact_id, phone_number, country_code, phone_type, is_primary
                FROM contact_phone_numbers WHERE organization_id=$1 AND is_active=TRUE
               ORDER BY is_primary DESC, id DESC LIMIT 5000`,[org]),
    db.query(`SELECT id, contact_id, email_address, email_type, is_primary
                FROM contact_email_addresses WHERE organization_id=$1 AND is_active=TRUE
               ORDER BY is_primary DESC, id DESC LIMIT 5000`,[org])
  ]);
  return {
    contacts:contacts.rows,
    companies:companies.rows.map(row=>({...row,display_name:row.trade_name||row.legal_name})),
    contactPhones:phones.rows,
    contactEmails:emails.rows
  };
}

async function listBankAccounts(db, org) {
  const accounts = await db.query(`
    SELECT id, bank_institution_name, branch_name, ifsc_code, account_type,
           currency_code, masked_account_number, account_status, verification_status,
           valid_from, valid_to, evidence_ref, notes, created_at, updated_at
      FROM financial_accounts WHERE organization_id=$1
     ORDER BY updated_at DESC, bank_institution_name ASC
  `, [org]);
  const ids = accounts.rows.map(row => row.id);
  if (!ids.length) return [];
  const [holders, usages, operators, methods] = await Promise.all([
    db.query(`SELECT h.id, h.financial_account_id, h.holder_contact_id, c.display_name AS holder_contact_name,
                     h.holder_company_id, COALESCE(co.trade_name,co.legal_name) AS holder_company_name, h.holder_name_on_record_masked,
                     h.holder_role, h.verification_status, h.valid_from, h.valid_to
                FROM financial_account_holders h
                LEFT JOIN contacts c ON c.organization_id=h.organization_id AND c.id=h.holder_contact_id
                LEFT JOIN companies co ON co.organization_id=h.organization_id AND co.id=h.holder_company_id
               WHERE h.organization_id=$1 AND h.financial_account_id=ANY($2::uuid[]) AND h.is_active=TRUE
               ORDER BY h.holder_role, h.id`, [org, ids]),
    db.query(`SELECT u.id, u.financial_account_id, u.company_id, COALESCE(co.trade_name,co.legal_name) AS company_name,
                     u.usage_type, u.authorization_reference, u.verification_status,
                     u.valid_from, u.valid_to, u.notes
                FROM financial_account_company_usages u
                JOIN companies co ON co.organization_id=u.organization_id AND co.id=u.company_id
               WHERE u.organization_id=$1 AND u.financial_account_id=ANY($2::uuid[])
               ORDER BY u.id`, [org, ids]),
    db.query(`SELECT o.id, o.financial_account_id, o.operator_contact_id, c.display_name AS operator_name,
                     o.company_id, COALESCE(co.trade_name,co.legal_name) AS company_name, o.operator_role, o.authority_scope,
                     o.authorization_reference, o.verification_status, o.valid_from, o.valid_to, o.notes
                FROM financial_account_operators o
                JOIN contacts c ON c.organization_id=o.organization_id AND c.id=o.operator_contact_id
                LEFT JOIN companies co ON co.organization_id=o.organization_id AND co.id=o.company_id
               WHERE o.organization_id=$1 AND o.financial_account_id=ANY($2::uuid[])
               ORDER BY o.id`, [org, ids]),
    db.query(`SELECT m.id, m.financial_account_id, m.contact_phone_number_id, p.phone_number,
                     m.contact_email_address_id, e.email_address, m.recipient_contact_id,
                     c.display_name AS recipient_name, m.method_role, m.verification_status,
                     m.valid_from, m.valid_to, m.notes
                FROM financial_account_contact_methods m
                LEFT JOIN contact_phone_numbers p ON p.organization_id=m.organization_id AND p.id=m.contact_phone_number_id
                LEFT JOIN contact_email_addresses e ON e.organization_id=m.organization_id AND e.id=m.contact_email_address_id
                LEFT JOIN contacts c ON c.organization_id=m.organization_id AND c.id=m.recipient_contact_id
               WHERE m.organization_id=$1 AND m.financial_account_id=ANY($2::uuid[])
               ORDER BY m.id`, [org, ids])
  ]);
  const group = (rows) => {
    const map = new Map();
    for (const row of rows) {
      const key = row.financial_account_id;
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(row);
    }
    return map;
  };
  const hm=group(holders.rows), um=group(usages.rows), om=group(operators.rows), mm=group(methods.rows);
  return accounts.rows.map(account => ({
    ...account, holders:hm.get(account.id)||[], companyUsages:um.get(account.id)||[],
    operators:om.get(account.id)||[], notificationMethods:mm.get(account.id)||[]
  }));
}

async function createPhoneAssignment(db, org, input) {
  const phoneId = Number(input.contactPhoneNumberId);
  if (!Number.isSafeInteger(phoneId) || phoneId <= 0) fail('A valid central phone record is required.');
  exactlyOne(input.assignedContactId, input.assignedCompanyId, 'assignedContactId', 'assignedCompanyId');
  const assignedContact = text(input.assignedContactId, 'assignedContactId', 64);
  const assignedCompany = text(input.assignedCompanyId, 'assignedCompanyId', 64);
  const companyContext = text(input.companyContextId, 'companyContextId', 64);
  const r = await db.query(`
    INSERT INTO phone_number_assignments
      (organization_id, contact_phone_number_id, assigned_contact_id, assigned_company_id,
       company_context_id, assignment_type, valid_from, valid_to, verification_status, notes)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
    RETURNING id
  `, [org, phoneId, assignedContact, assignedCompany, companyContext,
    oneOf(input.assignmentType, new Set(['regular_user','employee','director','authorised_user','shared_device','other']), 'assignmentType', 'regular_user'),
    dateValue(input.validFrom,'validFrom'), dateValue(input.validTo,'validTo'),
    oneOf(input.verificationStatus, VERIFY, 'verificationStatus', 'unverified'), text(input.notes,'notes',2000)]);
  return {id:r.rows[0].id};
}
async function createSimSubscription(db, org, input) {
  const phoneId = Number(input.contactPhoneNumberId);
  if (!Number.isSafeInteger(phoneId) || phoneId <= 0) fail('A valid central phone record is required.');
  exactlyOne(input.subscriberContactId, input.subscriberCompanyId, 'subscriberContactId', 'subscriberCompanyId');
  const holderName = text(input.registeredHolderName, 'registeredHolderName', 120);
  const encryption = getIdentityEncryptionStatus();
  if (holderName && !encryption.configured) fail('Identity encryption is not configured. Registered SIM holder names cannot be stored yet.', 503);
  const encrypted = holderName ? encryptIdentityValue(holderName, simHolderContext()) : null;
  const r = await db.query(`
    INSERT INTO sim_subscriptions
      (organization_id, contact_phone_number_id, subscriber_contact_id, subscriber_company_id,
       registered_holder_name_encrypted, registered_holder_name_masked, service_provider,
       service_type, subscription_status, valid_from, valid_to, verification_status, evidence_ref, notes)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
    RETURNING id
  `, [org, phoneId, text(input.subscriberContactId,'subscriberContactId',64),
    text(input.subscriberCompanyId,'subscriberCompanyId',64), encrypted,
    holderName ? maskHolderName(holderName) : null, text(input.serviceProvider,'serviceProvider',80),
    oneOf(input.serviceType,SIM_TYPES,'serviceType','physical_sim'),
    oneOf(input.subscriptionStatus,SIM_STATUSES,'subscriptionStatus','active'),
    dateValue(input.validFrom,'validFrom'), dateValue(input.validTo,'validTo'),
    oneOf(input.verificationStatus,VERIFY,'verificationStatus','unverified'),
    text(input.evidenceRef,'evidenceRef',1000), text(input.notes,'notes',2000)]);
  return {id:r.rows[0].id};
}
async function createBankAccount(db, org, input) {
  const bank = text(input.bankInstitutionName,'bankInstitutionName',160,true);
  const number = accountNumber(input.accountNumber);
  const enc = getIdentityEncryptionStatus();
  if (!enc.configured) fail('Identity encryption is not configured. Bank account numbers cannot be stored yet.',503);
  const encrypted = encryptIdentityValue(number, accountContext());
  const masked = maskAccountNumber(number);
  const holder = input.holder || {};
  exactlyOne(holder.contactId,holder.companyId,'holder.contactId','holder.companyId');
  const holderName = text(holder.nameOnRecord,'holder.nameOnRecord',160);
  const holderEncrypted = holderName ? encryptIdentityValue(holderName,holderContext()) : null;
  const holderMasked = holderName ? maskHolderName(holderName) : null;
  await db.query('BEGIN');
  try {
    const account = await db.query(`
      INSERT INTO financial_accounts
       (organization_id,bank_institution_name,branch_name,ifsc_code,account_type,currency_code,
        encrypted_account_number,masked_account_number,account_status,verification_status,valid_from,valid_to,evidence_ref,notes)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
      RETURNING id,bank_institution_name,branch_name,ifsc_code,account_type,currency_code,
                masked_account_number,account_status,verification_status
    `, [org,bank,text(input.branchName,'branchName',160),text(input.ifscCode,'ifscCode',20)?.toUpperCase()||null,
      oneOf(input.accountType,ACCOUNT_TYPES,'accountType','savings'),
      text(input.currencyCode,'currencyCode',3)?.toUpperCase()||'INR',encrypted,masked,
      oneOf(input.accountStatus,ACCOUNT_STATUSES,'accountStatus','active'),
      oneOf(input.verificationStatus,VERIFY,'verificationStatus','unverified'),
      dateValue(input.validFrom,'validFrom'),dateValue(input.validTo,'validTo'),
      text(input.evidenceRef,'evidenceRef',1000),text(input.notes,'notes',2000)]);
    await db.query(`
      INSERT INTO financial_account_holders
       (organization_id,financial_account_id,holder_contact_id,holder_company_id,
        holder_name_on_record_encrypted,holder_name_on_record_masked,holder_role,verification_status,valid_from,valid_to)
      VALUES ($1,$2,$3,$4,$5,$6,'primary',$7,$8,$9)
    `,[org,account.rows[0].id,text(holder.contactId,'holder.contactId',64),
      text(holder.companyId,'holder.companyId',64),holderEncrypted,holderMasked,
      oneOf(holder.verificationStatus,VERIFY,'holder.verificationStatus','unverified'),
      dateValue(holder.validFrom,'holder.validFrom'),dateValue(holder.validTo,'holder.validTo')]);
    await db.query('COMMIT');
    return {...account.rows[0],holders:[{holderContactId:holder.contactId||null,holderCompanyId:holder.companyId||null,holderNameMasked:holderMasked,holderRole:'primary'}]};
  } catch (error) {
    try { await db.query('ROLLBACK'); } catch {}
    throw error;
  }
}
async function createBankRelationship(db, org, resource, input) {
  const accountId = id(input.financialAccountId,'financialAccountId');
  if (resource === 'bank-holder') {
    exactlyOne(input.contactId,input.companyId,'contactId','companyId');
    const name = text(input.nameOnRecord,'nameOnRecord',160);
    if (name && !getIdentityEncryptionStatus().configured) fail('Identity encryption is not configured. Holder names cannot be stored yet.',503);
    const encrypted = name ? encryptIdentityValue(name,holderContext()) : null;
    const r=await db.query(`
      INSERT INTO financial_account_holders
       (organization_id,financial_account_id,holder_contact_id,holder_company_id,
        holder_name_on_record_encrypted,holder_name_on_record_masked,holder_role,verification_status,valid_from,valid_to)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id
    `,[org,accountId,text(input.contactId,'contactId',64),text(input.companyId,'companyId',64),
      encrypted,name?maskHolderName(name):null,oneOf(input.holderRole,HOLDER_ROLES,'holderRole','joint'),
      oneOf(input.verificationStatus,VERIFY,'verificationStatus','unverified'),
      dateValue(input.validFrom,'validFrom'),dateValue(input.validTo,'validTo')]);
    return {id:r.rows[0].id};
  }
  if (resource === 'bank-operator') {
    const r=await db.query(`
      INSERT INTO financial_account_operators
       (organization_id,financial_account_id,operator_contact_id,company_id,operator_role,
        authority_scope,authorization_reference,verification_status,valid_from,valid_to,notes)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id
    `,[org,accountId,id(input.contactId,'contactId'),text(input.companyId,'companyId',64),
      oneOf(input.operatorRole,OPERATOR_ROLES,'operatorRole','authorised_operator'),
      text(input.authorityScope,'authorityScope',2000),text(input.authorizationReference,'authorizationReference',1000),
      oneOf(input.verificationStatus,new Set(['unverified','verified','revoked','under_review']),'verificationStatus','unverified'),
      dateValue(input.validFrom,'validFrom'),dateValue(input.validTo,'validTo'),text(input.notes,'notes',2000)]);
    return {id:r.rows[0].id};
  }
  if (resource === 'bank-company-usage') {
    const r=await db.query(`
      INSERT INTO financial_account_company_usages
       (organization_id,financial_account_id,company_id,usage_type,authorization_reference,verification_status,valid_from,valid_to,notes)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id
    `,[org,accountId,id(input.companyId,'companyId'),
      oneOf(input.usageType,USAGE_TYPES,'usageType','business_operations'),
      text(input.authorizationReference,'authorizationReference',1000),
      oneOf(input.verificationStatus,VERIFY,'verificationStatus','unverified'),
      dateValue(input.validFrom,'validFrom'),dateValue(input.validTo,'validTo'),text(input.notes,'notes',2000)]);
    return {id:r.rows[0].id};
  }
  if (resource === 'bank-notification') {
    exactlyOne(input.phoneNumberId,input.emailAddressId,'phoneNumberId','emailAddressId');
    const r=await db.query(`
      INSERT INTO financial_account_contact_methods
       (organization_id,financial_account_id,contact_phone_number_id,contact_email_address_id,
        recipient_contact_id,method_role,verification_status,valid_from,valid_to,notes)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id
    `,[org,accountId,input.phoneNumberId?Number(input.phoneNumberId):null,
      input.emailAddressId?Number(input.emailAddressId):null,text(input.recipientContactId,'recipientContactId',64),
      oneOf(input.methodRole,METHOD_ROLES,'methodRole','bank_registered_mobile'),
      oneOf(input.verificationStatus,new Set(['unverified','verified','revoked','under_review']),'verificationStatus','unverified'),
      dateValue(input.validFrom,'validFrom'),dateValue(input.validTo,'validTo'),text(input.notes,'notes',2000)]);
    return {id:r.rows[0].id};
  }
  fail('Unsupported identity resource.');
}

async function updateIdentityRecord(db, org, resource, input) {
  const recordId=id(input.id,'id');
  const today=new Date().toISOString().slice(0,10);
  let result;
  if (resource === 'sim') {
    const subscriberProvided=Object.prototype.hasOwnProperty.call(input,'subscriberContactId') || Object.prototype.hasOwnProperty.call(input,'subscriberCompanyId');
    if (subscriberProvided) exactlyOne(input.subscriberContactId,input.subscriberCompanyId,'subscriberContactId','subscriberCompanyId');
    const holderProvided=Object.prototype.hasOwnProperty.call(input,'registeredHolderName');
    const holderName=holderProvided?text(input.registeredHolderName,'registeredHolderName',120):undefined;
    if (holderName && !getIdentityEncryptionStatus().configured) fail('Identity encryption is not configured. Registered SIM holder names cannot be stored yet.',503);
    const encrypted=holderName?encryptIdentityValue(holderName,simHolderContext()):null;
    result=await db.query(`
      UPDATE sim_subscriptions SET
        contact_phone_number_id=COALESCE($3,contact_phone_number_id),
        subscriber_contact_id=CASE WHEN $19::boolean THEN $4::varchar ELSE subscriber_contact_id END,
        subscriber_company_id=CASE WHEN $19::boolean THEN $5::uuid ELSE subscriber_company_id END,
        registered_holder_name_encrypted=CASE WHEN $6::boolean THEN $7::bytea ELSE registered_holder_name_encrypted END,
        registered_holder_name_masked=CASE WHEN $6::boolean THEN $8::varchar ELSE registered_holder_name_masked END,
        service_provider=COALESCE($9,service_provider), service_type=COALESCE($10,service_type),
        subscription_status=COALESCE($11,subscription_status), valid_from=CASE WHEN $12::boolean THEN $13::date ELSE valid_from END,
        valid_to=CASE WHEN $14::boolean THEN $15::date ELSE valid_to END,
        verification_status=COALESCE($16,verification_status), evidence_ref=COALESCE($17,evidence_ref),
        notes=COALESCE($18,notes), updated_at=now()
      WHERE organization_id=$1 AND id=$2 RETURNING id
    `,[org,recordId,
      input.contactPhoneNumberId?Number(input.contactPhoneNumberId):null,
      input.subscriberContactId||null,input.subscriberCompanyId||null,
      holderProvided,encrypted,holderName?maskHolderName(holderName):null,
      input.serviceProvider!==undefined?text(input.serviceProvider,'serviceProvider',80):null,
      input.serviceType?oneOf(input.serviceType,SIM_TYPES,'serviceType'):null,
      input.subscriptionStatus?oneOf(input.subscriptionStatus,SIM_STATUSES,'subscriptionStatus'):null,
      input.validFrom!==undefined,dateValue(input.validFrom,'validFrom'),
      input.validTo!==undefined,dateValue(input.validTo,'validTo'),
      input.verificationStatus?oneOf(input.verificationStatus,VERIFY,'verificationStatus'):null,
      input.evidenceRef!==undefined?text(input.evidenceRef,'evidenceRef',1000):null,
      input.notes!==undefined?text(input.notes,'notes',2000):null,subscriberProvided]);
  } else if (resource === 'phone-assignment') {
    const hasContact=Object.prototype.hasOwnProperty.call(input,'assignedContactId');
    const hasCompany=Object.prototype.hasOwnProperty.call(input,'assignedCompanyId');
    if (hasContact || hasCompany) exactlyOne(input.assignedContactId,input.assignedCompanyId,'assignedContactId','assignedCompanyId');
    result=await db.query(`
      UPDATE phone_number_assignments SET
        contact_phone_number_id=COALESCE($3,contact_phone_number_id),
        assigned_contact_id=CASE WHEN $4::boolean THEN $5::varchar ELSE assigned_contact_id END,
        assigned_company_id=CASE WHEN $4::boolean THEN $6::uuid ELSE assigned_company_id END,
        company_context_id=CASE WHEN $7::boolean THEN $8::uuid ELSE company_context_id END,
        assignment_type=COALESCE($9,assignment_type),
        valid_from=CASE WHEN $10::boolean THEN $11::date ELSE valid_from END,
        valid_to=CASE WHEN $12::boolean THEN $13::date ELSE valid_to END,
        verification_status=COALESCE($14,verification_status), notes=COALESCE($15,notes)
      WHERE organization_id=$1 AND id=$2 RETURNING id
    `,[org,recordId,input.contactPhoneNumberId?Number(input.contactPhoneNumberId):null,
      hasContact||hasCompany,input.assignedContactId||null,input.assignedCompanyId||null,
      Object.prototype.hasOwnProperty.call(input,'companyContextId'),input.companyContextId||null,
      input.assignmentType?oneOf(input.assignmentType,new Set(['regular_user','employee','director','authorised_user','shared_device','other']),'assignmentType'):null,
      input.validFrom!==undefined,dateValue(input.validFrom,'validFrom'),
      input.validTo!==undefined,dateValue(input.validTo,'validTo'),
      input.verificationStatus?oneOf(input.verificationStatus,VERIFY,'verificationStatus'):null,
      input.notes!==undefined?text(input.notes,'notes',2000):null]);
  } else if (resource === 'bank-account') {
    const numberProvided=Object.prototype.hasOwnProperty.call(input,'accountNumber') && String(input.accountNumber||'').trim()!=='';
    let encrypted=null,masked=null;
    if(numberProvided) {
      const number=accountNumber(input.accountNumber);
      if(!getIdentityEncryptionStatus().configured) fail('Identity encryption is not configured. Bank account numbers cannot be stored yet.',503);
      encrypted=encryptIdentityValue(number,accountContext());masked=maskAccountNumber(number);
    }
    result=await db.query(`
      UPDATE financial_accounts SET
        bank_institution_name=COALESCE($3,bank_institution_name), branch_name=COALESCE($4,branch_name),
        ifsc_code=COALESCE($5,ifsc_code), account_type=COALESCE($6,account_type),
        account_status=COALESCE($7,account_status), verification_status=COALESCE($8,verification_status),
        encrypted_account_number=CASE WHEN $9::boolean THEN $10::bytea ELSE encrypted_account_number END,
        masked_account_number=CASE WHEN $9::boolean THEN $11::varchar ELSE masked_account_number END,
        notes=COALESCE($12,notes), updated_at=now()
      WHERE organization_id=$1 AND id=$2 RETURNING id
    `,[org,recordId,
      input.bankInstitutionName!==undefined?text(input.bankInstitutionName,'bankInstitutionName',160,true):null,
      input.branchName!==undefined?text(input.branchName,'branchName',160):null,
      input.ifscCode!==undefined?text(input.ifscCode,'ifscCode',20)?.toUpperCase()||null:null,
      input.accountType?oneOf(input.accountType,ACCOUNT_TYPES,'accountType'):null,
      input.accountStatus?oneOf(input.accountStatus,ACCOUNT_STATUSES,'accountStatus'):null,
      input.verificationStatus?oneOf(input.verificationStatus,VERIFY,'verificationStatus'):null,
      numberProvided,encrypted,masked,
      input.notes!==undefined?text(input.notes,'notes',2000):null]);
  } else {
    fail('Editing this identity relationship type is not yet supported.',405);
  }
  if(!result?.rowCount) fail('Identity record not found in this organisation.',404);
  return {id:result.rows[0].id,updatedAt:today};
}

const COMPANY_TYPES = new Set(['sole_proprietorship','partnership','llp','opc','private_limited','public_limited','section_8','trust','society','cooperative','huf','government','psu','ngo','association','other']);
const COMPANY_STATUSES = new Set(['active','inactive','dissolved','under_liquidation','unknown']);

function normalizeCompany(input) {
  const legalName=text(input.legalName,'legalName',255,true);
  const entityType=oneOf(input.entityType,COMPANY_TYPES,'entityType','other');
  const businessStatus=oneOf(input.businessStatus,COMPANY_STATUSES,'businessStatus','active');
  let address=input.registeredAddress;
  if(address===undefined||address===null) address={};
  if(typeof address!=='object'||Array.isArray(address)) fail('registeredAddress must be an object.');
  let formerNames=input.formerNames;
  if(formerNames===undefined||formerNames===null) formerNames=[];
  if(!Array.isArray(formerNames)||formerNames.length>30||formerNames.some(v=>typeof v!=='string'||!v.trim()||v.length>255)) fail('formerNames must be a list of up to 30 names.');
  return {
    legalName,tradeName:text(input.tradeName,'tradeName',255),shortName:text(input.shortName,'shortName',80),
    entityType,businessStatus,incorporationDate:dateValue(input.incorporationDate,'incorporationDate'),
    jurisdiction:text(input.jurisdiction,'jurisdiction',160),website:text(input.website,'website',255),
    industryCode:text(input.industryCode,'industryCode',80),businessDescription:text(input.businessDescription,'businessDescription',4000),
    registeredAddress:JSON.stringify(address),formerNames:JSON.stringify([...new Set(formerNames.map(v=>v.trim()))]),
    sourceReference:text(input.sourceReference,'sourceReference',255),notes:text(input.notes,'notes',5000)
  };
}
async function handleCompanies(req,res,db,org) {
  if(req.method==='GET') {
    const result=await db.query(`
      SELECT id,legal_name,trade_name,short_name,entity_type,business_status,
             incorporation_date,jurisdiction,website,industry_code,business_description,
             registered_address,former_names,source_reference,notes,created_at,updated_at
        FROM companies WHERE organization_id=$1 AND deleted_at IS NULL
       ORDER BY lower(legal_name),id
    `,[org]);
    return res.status(200).json({success:true,companies:result.rows});
  }
  if(req.method==='POST') {
    const v=normalizeCompany(req.body||{});
    const result=await db.query(`
      INSERT INTO companies
       (organization_id,legal_name,trade_name,short_name,entity_type,business_status,
        incorporation_date,jurisdiction,website,industry_code,business_description,
        registered_address,former_names,source_reference,notes)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb,$13::jsonb,$14,$15)
      RETURNING id,legal_name,trade_name,short_name,entity_type,business_status,registered_address,former_names
    `,[org,v.legalName,v.tradeName,v.shortName,v.entityType,v.businessStatus,v.incorporationDate,
      v.jurisdiction,v.website,v.industryCode,v.businessDescription,v.registeredAddress,v.formerNames,v.sourceReference,v.notes]);
    return res.status(201).json({success:true,company:result.rows[0]});
  }
  if(req.method==='PUT') {
    const companyId=id(req.body?.id,'id');
    const current=await db.query('SELECT id FROM companies WHERE organization_id=$1 AND id=$2 AND deleted_at IS NULL',[org,companyId]);
    if(!current.rowCount) fail('Company not found in this organisation.',404);
    const v=normalizeCompany(req.body||{});
    const result=await db.query(`
      UPDATE companies SET legal_name=$3,trade_name=$4,short_name=$5,entity_type=$6,business_status=$7,
        incorporation_date=$8,jurisdiction=$9,website=$10,industry_code=$11,business_description=$12,
        registered_address=$13::jsonb,former_names=$14::jsonb,source_reference=$15,notes=$16,updated_at=now()
       WHERE organization_id=$1 AND id=$2 AND deleted_at IS NULL
       RETURNING id,legal_name,trade_name,short_name,entity_type,business_status,registered_address,former_names
    `,[org,companyId,v.legalName,v.tradeName,v.shortName,v.entityType,v.businessStatus,v.incorporationDate,
      v.jurisdiction,v.website,v.industryCode,v.businessDescription,v.registeredAddress,v.formerNames,v.sourceReference,v.notes]);
    return res.status(200).json({success:true,company:result.rows[0]});
  }
  if(req.method==='DELETE') {
    const companyId=id(req.body?.id,'id');
    const result=await db.query(`
      UPDATE companies SET deleted_at=now(),business_status='inactive',updated_at=now()
       WHERE organization_id=$1 AND id=$2 AND deleted_at IS NULL RETURNING id
    `,[org,companyId]);
    if(!result.rowCount) fail('Company not found or already archived.',404);
    return res.status(200).json({success:true,id:result.rows[0].id,message:'Company archived. Linked historical records are retained.'});
  }
  fail('Unsupported Companies 360 operation.',405);
}

export async function handleContactIdentity(req,res,db,context) {
  try {
    const resource = String(req.query?.kind || req.body?.kind || 'overview');
    if(resource!=='companies') assertFeatureEnabled();
    const org = context.organizationId;
    if(resource==='companies') return await handleCompanies(req,res,db,org);
    if(resource==='service-providers' && req.method==='GET') return res.status(200).json({success:true,providers:await listServiceProviders(db,org)});
    if(resource==='service-provider' && req.method==='POST') return res.status(201).json({success:true,provider:await saveServiceProvider(db,org,req.body||{})});
    if (req.method === 'GET') {
      if (resource === 'sim' || resource === 'overview') {
        const [simSubscriptions,phoneAssignments] = await Promise.all([listSims(db,org),listAssignments(db,org)]);
        if (resource === 'sim') return res.status(200).json({success:true,simSubscriptions,phoneAssignments});
        const bankAccounts=await listBankAccounts(db,org);
        return res.status(200).json({success:true,simSubscriptions,phoneAssignments,bankAccounts,security:{encryptionConfigured:getIdentityEncryptionStatus().configured}});
      }
      if (resource === 'bank' || resource === 'bank-accounts') {
        return res.status(200).json({success:true,bankAccounts:await listBankAccounts(db,org)});
      }
      fail('Unsupported identity resource.');
    }
    if (req.method === 'PUT') {
      const input=req.body || {};
      return res.status(200).json({success:true,record:await updateIdentityRecord(db,org,resource,input)});
    }
    if (req.method === 'POST') {
      const input=req.body || {};
      if (resource === 'phone-assignment') return res.status(201).json({success:true,phoneAssignment:await createPhoneAssignment(db,org,input)});
      if (resource === 'sim') return res.status(201).json({success:true,simSubscription:await createSimSubscription(db,org,input)});
      if (resource === 'bank-account') return res.status(201).json({success:true,bankAccount:await createBankAccount(db,org,input)});
      if (['bank-holder','bank-operator','bank-company-usage','bank-notification'].includes(resource)) {
        return res.status(201).json({success:true,relationship:await createBankRelationship(db,org,resource,input)});
      }
      fail('Unsupported identity resource.');
    }
    if (req.method === 'DELETE') {
      const recordId = id(req.body?.id,'id');
      const today = new Date().toISOString().slice(0,10);
      let result;
      if (resource === 'sim') result = await db.query(
        `UPDATE sim_subscriptions SET subscription_status='terminated', valid_to=COALESCE(valid_to,$3), updated_at=now()
          WHERE organization_id=$1 AND id=$2 AND subscription_status <> 'terminated' RETURNING id`,
        [org,recordId,today]
      );
      else if (resource === 'phone-assignment') result = await db.query(
        `UPDATE phone_number_assignments SET valid_to=COALESCE(valid_to,$3), verification_status='revoked'
          WHERE organization_id=$1 AND id=$2 AND valid_to IS NULL RETURNING id`,
        [org,recordId,today]
      );
      else if (resource === 'bank-account') result = await db.query(
        `UPDATE financial_accounts SET account_status='inactive', updated_at=now()
          WHERE organization_id=$1 AND id=$2 AND account_status <> 'inactive' RETURNING id`,
        [org,recordId]
      );
      else if (resource === 'bank-holder') result = await db.query(
        `UPDATE financial_account_holders SET is_active=FALSE, valid_to=COALESCE(valid_to,$3)
          WHERE organization_id=$1 AND id=$2 AND is_active=TRUE RETURNING id`,
        [org,recordId,today]
      );
      else if (resource === 'bank-operator') result = await db.query(
        `UPDATE financial_account_operators SET valid_to=COALESCE(valid_to,$3), verification_status='revoked'
          WHERE organization_id=$1 AND id=$2 AND valid_to IS NULL RETURNING id`,
        [org,recordId,today]
      );
      else if (resource === 'bank-company-usage') result = await db.query(
        `UPDATE financial_account_company_usages SET valid_to=COALESCE(valid_to,$3)
          WHERE organization_id=$1 AND id=$2 AND valid_to IS NULL RETURNING id`,
        [org,recordId,today]
      );
      else if (resource === 'bank-notification') result = await db.query(
        `UPDATE financial_account_contact_methods SET valid_to=COALESCE(valid_to,$3), verification_status='revoked'
          WHERE organization_id=$1 AND id=$2 AND valid_to IS NULL RETURNING id`,
        [org,recordId,today]
      );
      else fail('Unsupported identity resource.');
      if (!result.rowCount) fail('Identity record not found or already inactive.',404);
      return res.status(200).json({success:true,id:result.rows[0].id,message:'Record deactivated. History has been retained.'});
    }
    fail('Unsupported method for identity records.',405);
  } catch (error) {
    const status=error.statusCode || 500;
    if (status>=500 && status!==503) console.error('Contact identity API failure:',error.message);
    return res.status(status).json({success:false,error:status===500?'The identity operation failed. Check server logs.':error.message});
  }
}
