import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Script } from 'node:vm';

const migration = await readFile(new URL('../migrations/20261222_contact_name_dictionary.sql', import.meta.url), 'utf8');
const api = await readFile(new URL('../api/contacts.js', import.meta.url), 'utf8');
const ui = await readFile(new URL('../contacts.html', import.meta.url), 'utf8');

test('Contacts 360 stores first, middle and last names in separate contact columns', () => {
  assert.match(migration, /ADD COLUMN IF NOT EXISTS middle_name VARCHAR\(120\)/);
  assert.match(api, /middle_name/);
  assert.match(api, /middleName/);
  assert.match(api, /middle_name=\$25/);
});

test('name dictionary has two independent, organisation-scoped autocomplete columns', () => {
  assert.match(migration, /CREATE TABLE IF NOT EXISTS public\.contact_name_dictionary/);
  assert.match(migration, /first_middle_name VARCHAR\(120\)/);
  assert.match(migration, /last_name VARCHAR\(120\)/);
  assert.match(migration, /contact_name_dictionary_first_middle_uq/);
  assert.match(migration, /contact_name_dictionary_last_uq/);
  assert.match(migration, /organization_id UUID NOT NULL REFERENCES public\.organizations/);
  assert.match(migration, /FROM public\.contacts[\s\S]*middle_name/);
});

test('contact API returns name suggestions and adds newly entered names within the contact transaction', () => {
  assert.match(api, /nameDictionary:/);
  assert.match(api, /firstMiddleNames:/);
  assert.match(api, /lastNames:/);
  assert.match(api, /async function upsertContactNameDictionary/);
  assert.match(api, /await upsertContactNameDictionary\(client, context\.organizationId, contact\)/);
  assert.match(api, /ON CONFLICT DO NOTHING/);
});

test('Contacts 360 exposes separate first, middle and last name inputs with autocomplete', () => {
  assert.match(ui, /id="cFirstName"[^>]*list="firstMiddleNameOptions"/);
  assert.match(ui, /id="cMiddleName"[^>]*list="firstMiddleNameOptions"/);
  assert.match(ui, /id="cLastName"[^>]*list="lastNameOptions"/);
  assert.match(ui, /id="firstMiddleNameOptions"/);
  assert.match(ui, /id="lastNameOptions"/);
  assert.match(ui, /middleName:/);
  assert.match(ui, /renderNameDictionaries\(data\.nameDictionary/);
  assert.match(ui, /addNameDictionaryOptions\(item\)/);
});

test('Contacts 360 JavaScript parses after the name editor changes', () => {
  const scripts = [...ui.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)]
    .map(match => match[1].trim())
    .filter(Boolean);
  assert.ok(scripts.length > 0);
  for (const script of scripts) new Script(script);
});
