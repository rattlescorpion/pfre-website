import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../company-360.html', import.meta.url), 'utf8');

test('Company 360 UI uses tenant-scoped Laravel create and update endpoints', () => {
  assert.ok(html.includes("'/api/website/v1/companies'"));
  assert.ok(html.includes("'/api/website/v1/companies/'+encodeURIComponent(id)"));
  assert.ok(html.includes("method:id?'PATCH':'POST'"));
  assert.ok(html.includes('id="createCompanyBtn"'));
  assert.ok(html.includes('id="editCompanyBtn"'));
});

test('Company 360 form exposes only approved basic legal-entity fields', () => {
  for (const field of ['legal_name', 'trade_name', 'short_name', 'entity_type', 'business_status', 'incorporation_date', 'jurisdiction', 'website', 'industry_code', 'business_description']) {
    assert.ok(html.includes('name="' + field + '"') || html.includes('id="' + field + '"'), 'missing field ' + field);
  }
  assert.ok(html.includes('name="registered_address"') === false);
  assert.ok(!/name="(?:pan|gstin|cin|llpin|registration_number)"/i.test(html));
  assert.match(html, /Registration numbers, PAN, GSTIN and communication endpoints are not collected/);
});

test('Company 360 duplicate conflict requires an explicit separate-company confirmation', () => {
  assert.ok(html.includes('duplicate_candidates'));
  assert.ok(html.includes('confirm_duplicate=true') || html.includes('payload.confirm_duplicate=true'));
  assert.ok(html.includes('Create Separate Company Anyway'));
  assert.match(html, /No records will be merged/);
});

test('Company 360 renders validation and permission errors without claiming success', () => {
  assert.ok(html.includes('response.ok||!data.success'));
  assert.ok(html.includes('error.status=response.status'));
  assert.ok(html.includes('Confirm Company 360 view permission and that the Preview API is deployed.'));
});

test('Company 360 only renders external company websites with HTTP or HTTPS protocols', () => {
  assert.ok(html.includes("function safeWebsite(value)"));
  assert.ok(html.includes("['http:','https:'].includes(url.protocol)"));
  assert.ok(html.includes('rel="noopener noreferrer"'));
});
