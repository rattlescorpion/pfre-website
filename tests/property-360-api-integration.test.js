import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../property-360.html', import.meta.url), 'utf8');

test('Property 360 uses tenant-scoped Laravel read endpoints', () => {
  assert.match(html, /\/api\/website\/v1\/properties\/360\?limit=500/);
  assert.match(html, /\/api\/website\/v1\/properties\/'+encodeURIComponent\(selected\.id\)\+'\/360/);
  assert.doesNotMatch(html, /\/api\/properties\/360/);
});

test('Property 360 writes measurements and internal timeline events through separate endpoints', () => {
  assert.match(html, /\/api\/website\/v1\/properties\/'+encodeURIComponent\(selected\.id\)\+'\/measurements/);
  assert.match(html, /\/api\/website\/v1\/properties\/'+encodeURIComponent\(selected\.id\)\+'\/timeline/);
  assert.match(html, /measurement_type:measurement\.measurementType/);
  assert.match(html, /event_type:event\.eventType/);
  assert.match(html, /data-permission="sales\.manage"/);
});

test('Property 360 inline application script parses', () => {
  const scripts = [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)]
    .map(match => match[1].trim())
    .filter(source => source.includes('async function selectProperty(id)') || source.includes('async function selectProperty'));
  assert.equal(scripts.length, 1);
  assert.doesNotThrow(() => new vm.Script(scripts[0], { filename: 'property-360-inline.js' }));
});
