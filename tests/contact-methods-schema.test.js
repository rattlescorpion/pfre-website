import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Script } from 'node:vm';

const migration = await readFile(new URL('../migrations/20261218_normalize_contact_methods.sql', import.meta.url), 'utf8');
const api = await readFile(new URL('../api/contacts.js', import.meta.url), 'utf8');

test('contact phone numbers have a single extensible organisation-scoped collection', () => {
  assert.match(migration, /CREATE TABLE IF NOT EXISTS public\.contact_phone_numbers/);
  for (const column of ['phone_type', 'country_code', 'phone_number', 'extension', 'label', 'is_primary', 'is_whatsapp']) {
    assert.match(migration, new RegExp('\\b' + column + '\\b'));
  }
  assert.match(migration, /organization_id UUID NOT NULL REFERENCES public\.organizations/);
});

test('email addresses extend the existing central email collection', () => {
  assert.match(migration, /ALTER TABLE public\.contact_email_addresses/);
  assert.doesNotMatch(migration, /CREATE TABLE IF NOT EXISTS public\.contact_email_addresses/);
  assert.match(migration, /LOWER\(email_address\)/);
  assert.match(migration, /DO \$block\$/);
  assert.match(migration, /contact_phone_numbers_one_primary_idx/);
  assert.match(migration, /contact_email_addresses_one_primary_idx/);
});

test('legacy contact phone and email values are backfilled without deleting source fields', () => {
  assert.match(migration, /FROM public\.contacts c[\s\S]*c\.primary_phone/);
  assert.match(migration, /FROM public\.contacts c[\s\S]*c\.wa_phone/);
  assert.match(migration, /FROM public\.contacts c[\s\S]*c\.email/);
  assert.match(api, /replaceContactMethods\(client, context\.organizationId/);
  assert.match(api, /attachContactMethods\(client, context\.organizationId/);
});

test('replacing contact methods retires old records instead of deleting linked history', () => {
  const start = api.indexOf('async function replaceContactMethods');
  const end = api.indexOf('async function attachContactMethods', start);
  const method = api.slice(start, end);
  assert.match(method, /UPDATE contact_phone_numbers SET is_active=FALSE/);
  assert.match(method, /UPDATE contact_email_addresses SET is_active=FALSE/);
  assert.doesNotMatch(method, /DELETE FROM contact_phone_numbers/);
  assert.doesNotMatch(method, /DELETE FROM contact_email_addresses/);
});

test('partial contact updates preserve phone and email collections when omitted', () => {
  const start = api.indexOf('async function replaceContactMethods');
  const end = api.indexOf('async function attachContactMethods', start);
  const method = api.slice(start, end);
  assert.match(method, /if \(Array\.isArray\(contact\.phones\)\)/);
  assert.match(method, /if \(Array\.isArray\(contact\.emails\)\)/);
});

test('Contacts 360 editor supports multiple typed phone and email methods', async () => {
  const ui = await readFile(new URL('../contacts.html', import.meta.url), 'utf8');
  for (const type of ['Landline', 'Extension', 'Toll Free', 'Customer Care', 'Emergency Contact']) {
    assert.ok(ui.includes(type), 'missing phone type ' + type);
  }
  for (const type of ['Personal', 'Work', 'Office', 'Support', 'Billing', 'Accounts']) {
    assert.ok(ui.includes(type), 'missing email type ' + type);
  }
  assert.match(ui, /addPhoneMethodBtn/);
  assert.match(ui, /addEmailMethodBtn/);
  assert.match(ui, /readMethodRows\('phone'\)/);
  assert.match(ui, /readMethodRows\('email'\)/);
});

test('Contacts 360 inline JavaScript parses after the dynamic method editor changes', async () => {
  const ui = await readFile(new URL('../contacts.html', import.meta.url), 'utf8');
  const scripts = [...ui.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)]
    .map(match => match[1].trim())
    .filter(Boolean);
  assert.ok(scripts.length > 0);
  for (const script of scripts) new Script(script);
});

test('legacy contact columns reflect explicitly primary methods rather than array position', async () => {
  const api = await readFile(new URL('../api/contacts.js', import.meta.url), 'utf8');
  assert.match(api, /find\(phone => phone\?\.isPrimary\)/);
  assert.match(api, /find\(phone => phone\?\.whatsappEnabled/);
  assert.match(api, /find\(email => email\?\.isPrimary\)/);
});

test('SIM subscriber and actual phone user are modelled independently', async () => {
  const migration = await readFile(new URL('../migrations/20261218_contact_sim_and_bank_identity.sql', import.meta.url), 'utf8');
  assert.match(migration, /CREATE TABLE IF NOT EXISTS public\.sim_subscriptions/);
  assert.match(migration, /subscriber_contact_id VARCHAR\(64\)/);
  assert.match(migration, /subscriber_company_id UUID/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS public\.phone_number_assignments/);
  assert.match(migration, /contact_phone_number_id BIGINT NOT NULL/);
  assert.match(migration, /FOREIGN KEY \(organization_id, contact_phone_number_id\)/);
  assert.match(migration, /sim_subscriptions_phone_fk/);
  assert.match(migration, /sim_subscriptions_subscriber_one_ck/);
});

test('bank account legal holders, company usage, and authorised operators remain separate', async () => {
  const migration = await readFile(new URL('../migrations/20261218_contact_sim_and_bank_identity.sql', import.meta.url), 'utf8');
  assert.match(migration, /CREATE TABLE IF NOT EXISTS public\.financial_accounts/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS public\.financial_account_holders/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS public\.financial_account_company_usages/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS public\.financial_account_operators/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS public\.financial_account_contact_methods/);
  assert.match(migration, /ux_financial_account_holders_one_active_primary/);
  assert.match(migration, /encrypted_account_number BYTEA/);
  assert.match(migration, /holder_contact_id VARCHAR\(64\)/);
  assert.match(migration, /holder_company_id UUID/);
  assert.match(migration, /operator_contact_id VARCHAR\(64\) NOT NULL/);
  assert.match(migration, /company_id UUID,/);
  assert.doesNotMatch(migration, /(?:password|pin|otp|cvv)_(?:hash|code|number|secret)/i);
});

test('contact method API uses the existing canonical WhatsApp database field', () => {
  assert.match(api, /is_primary, is_whatsapp/);
  assert.match(api, /whatsappEnabled: row\.is_whatsapp/);
  assert.doesNotMatch(api, /whatsapp_enabled/);
});
