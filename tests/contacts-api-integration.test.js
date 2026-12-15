import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../contacts.html', import.meta.url), 'utf8');

test('Contacts 360 uses tenant-scoped Laravel endpoints and the current flat contact contract', () => {
  assert.match(html, /const API_URL = '\/api\/website\/v1\/contacts'/);
  assert.match(html, /response\.data\.map\(fromApi\)/);
  assert.match(html, /contact\.first_name/);
  assert.match(html, /contact\.primary_phone/);
  assert.match(html, /contact_type: item\.category/);
  assert.match(html, /apiRequest\(editId \? 'PATCH' : 'POST', contact, editId \|\| null\)/);
  assert.match(html, /apiRequest\('DELETE', \{ reason:/);
  assert.doesNotMatch(html, /const API_URL = '\/api\/contacts'/);
  assert.match(html, /Alternate phone storage is not exposed by the current backend contract/);
  assert.match(html, /\/timeline\?limit=100/);
  assert.match(html, /data-contact-timeline=/);
  assert.match(html, /function openContactTimeline\(contactId\)/);
});

test('Contacts 360 main inline application script parses', () => {
  const scripts = [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)]
    .map(match => match[1].trim())
    .filter(source => source.includes('function fromApi(contact)'));
  assert.equal(scripts.length, 1);
  assert.doesNotThrow(() => new vm.Script(scripts[0], { filename: 'contacts-inline.js' }));
});
