import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const migration = await readFile(new URL('../migrations/20261218_normalize_contact_methods.sql', import.meta.url), 'utf8');
const api = await readFile(new URL('../api/contacts.js', import.meta.url), 'utf8');

test('contact phone numbers have a single extensible organisation-scoped collection', () => {
  assert.match(migration, /CREATE TABLE IF NOT EXISTS public\.contact_phone_numbers/);
  for (const column of ['phone_type', 'country_code', 'phone_number', 'extension', 'label', 'is_primary', 'whatsapp_enabled']) {
    assert.match(migration, new RegExp('\\b' + column + '\\b'));
  }
  assert.match(migration, /organization_id UUID NOT NULL REFERENCES public\.organizations/);
});

test('email addresses extend the existing central email collection', () => {
  assert.match(migration, /ALTER TABLE public\.contact_email_addresses/);
  assert.doesNotMatch(migration, /CREATE TABLE IF NOT EXISTS public\.contact_email_addresses/);
  assert.match(migration, /LOWER\(email_address\)/);
});

test('legacy contact phone and email values are backfilled without deleting source fields', () => {
  assert.match(migration, /FROM public\.contacts c[\s\S]*c\.primary_phone/);
  assert.match(migration, /FROM public\.contacts c[\s\S]*c\.wa_phone/);
  assert.match(migration, /FROM public\.contacts c[\s\S]*c\.email/);
  assert.match(api, /replaceContactMethods\(client, context\.organizationId/);
  assert.match(api, /attachContactMethods\(client, context\.organizationId/);
});

test('partial contact updates preserve phone and email collections when omitted', () => {
  const start = api.indexOf('async function replaceContactMethods');
  const end = api.indexOf('async function attachContactMethods', start);
  const method = api.slice(start, end);
  assert.match(method, /if \(Array\.isArray\(contact\.phones\)\)/);
  assert.match(method, /if \(Array\.isArray\(contact\.emails\)\)/);
});
