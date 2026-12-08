import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const page = readFileSync(new URL('../omni-import.html', import.meta.url), 'utf8');
const guard = readFileSync(new URL('../js/auth-guard.js', import.meta.url), 'utf8');
const contacts = readFileSync(new URL('../contacts.html', import.meta.url), 'utf8');
const api = readFileSync(new URL('../lib/omni-import-handler.js', import.meta.url), 'utf8');
const vercel = readFileSync(new URL('../vercel.json', import.meta.url), 'utf8');

test('Omni import workspace is linked from Contacts 360 and protected by server session guard', () => {
  assert.match(contacts, /href="\/omni-import\.html"/);
  assert.match(guard, /'omni-import\.html': \['super_admin', 'admin'\]/);
  assert.match(guard, /'omni-import\.html': 'contacts\.view'/);
  assert.match(page, /\/api\/omni-import/);
  assert.match(page, /Stage encrypted for review/);
  assert.match(vercel, /omni-import/);
});

test('review UI exposes explicit non-destructive duplicate linking and no automatic merge', () => {
  assert.match(page, /data-action="link_existing"/);
  assert.match(page, /without merging/);
  assert.match(api, /operation: 'link_existing_contact'/);
  assert.match(api, /No contact fields were overwritten or merged/);
  assert.match(api, /candidateIds\.includes\(body\.contactId\)/);
});

test('review UI escapes imported labels before inserting generated markup', () => {
  assert.match(page, /function escapeHtml\(value\)/);
  assert.match(page, /escapeHtml\(name\)/);
  assert.match(page, /escapeHtml\(contact\.displayName\|\|contact\.id\)/);
});
