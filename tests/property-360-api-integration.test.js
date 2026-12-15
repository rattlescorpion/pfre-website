import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../property-360.html', import.meta.url), 'utf8');

test('Property 360 uses tenant-scoped Laravel read endpoints', () => {
  assert.ok(html.includes("request('/api/website/v1/properties/360?limit=500')"));
  assert.ok(html.includes("request('/api/website/v1/properties/'+encodeURIComponent(selected.id)+'/360')"));
  assert.ok(!html.includes('/api/properties/360'));
});

test('Property 360 writes measurements and internal timeline events through separate endpoints', () => {
  assert.ok(html.includes("request('/api/website/v1/properties/'+encodeURIComponent(selected.id)+'/measurements'"));
  assert.ok(html.includes("request('/api/website/v1/properties/'+encodeURIComponent(selected.id)+'/timeline'"));
  assert.ok(html.includes('measurement_type:measurement.measurementType'));
  assert.ok(html.includes('event_type:event.eventType'));
  assert.ok(html.includes('data-permission="sales.manage"'));
});

test('Property 360 inline application script parses', () => {
  const scripts = [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)]
    .map(match => match[1].trim())
    .filter(source => source.includes('async function selectProperty(id)'));
  assert.equal(scripts.length, 1);
  assert.doesNotThrow(() => new vm.Script(scripts[0], { filename: 'property-360-inline.js' }));
});
