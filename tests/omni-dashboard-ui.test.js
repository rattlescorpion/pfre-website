import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../admin.html', import.meta.url), 'utf8');
const css = readFileSync(new URL('../css/omni-dashboard.css', import.meta.url), 'utf8');

test('Omni dashboard uses a light-first persisted theme with an accessible toggle', () => {
  assert.match(html, /omni-dashboard-theme/);
  assert.match(html, /id="themeToggle"/);
  assert.match(html, /function toggleDashboardTheme\(\)/);
  assert.match(css, /:root\[data-theme="light"\]/);
  assert.match(css, /:root\[data-theme="dark"\]/);
});

test('Reel-inspired dashboard modules are backed by existing CRM data rather than Reel sample metrics', () => {
  assert.match(html, /id="dashboardGreeting"/);
  assert.match(html, /id="sc-props"/);
  assert.match(html, /id="sc-leads"/);
  assert.match(html, /id="sc-deals"/);
  assert.match(html, /id="sc-pipeline"/);
  assert.match(html, /Lead Distribution/);
  assert.match(html, /function renderLeadDistribution\(allLeads\)/);
  assert.match(html, /renderLeadDistribution\(allLeads\)/);
  assert.doesNotMatch(html, /1,520|\$386k|344/);
  assert.doesNotMatch(html, /Top Micro-Markets[\s\S]{0,300}Illustrative/);
});

test('all inline JavaScript in the admin page parses successfully', () => {
  const scripts = [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)]
    .map(match => match[1].trim())
    .filter(Boolean);
  assert.ok(scripts.length >= 2, 'expected the theme bootstrap and admin application scripts');
  scripts.forEach((source, index) => {
    assert.doesNotThrow(() => new vm.Script(source, { filename: 'admin-inline-' + index + '.js' }));
  });
});

test('Listings manager renders a responsive server-backed card grid with search and filters', () => {
  assert.match(html, /id="managed-properties-body" class="omni-listings-grid"/);
  assert.match(html, /id="managedPropertySearch"/);
  assert.match(html, /id="managedPropertyIntent"/);
  assert.match(html, /id="managedPropertyStatusFilter"/);
  assert.match(html, /function filterManagedProperties\(\)/);
  assert.match(html, /function renderManagedPropertyCards\(properties\)/);
  assert.match(html, /action: 'list', includeDeleted: true/);
  assert.match(html, /data-property-id=/);
  assert.match(css, /\.omni-listings-grid \{ display:grid/);
  assert.match(css, /@media\(max-width:620px\)/);
  assert.doesNotMatch(html, /managed-properties-body[\s\S]{0,250}<table/);
});
