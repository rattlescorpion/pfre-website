import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const read = (path) => readFile(new URL('../' + path, import.meta.url), 'utf8');

test('property creation uses shared tenant auth and stores a private organization-owned draft', async () => {
  const source = await read('api/add-property.js');
  assert.ok(source.includes('getTenantContext(req)'));
  assert.ok(source.includes("requirePermission(context, 'real_estate_properties.create')"));
  assert.ok(source.includes('organization_id'));
  assert.ok(source.includes('saveToDatabase(property, context.organizationId)'));
  assert.ok(source.includes('ON CONFLICT (id) DO NOTHING'));
  assert.ok(source.includes("publicationStatus: 'draft'"));
  assert.ok(!source.includes('verifySession'));
  assert.ok(!source.includes('saveToGitHub'));
  assert.ok(!source.includes('data/properties.json'));
});

test('property management is organization-scoped and supports controlled publishing', async () => {
  const source = await read('api/manage-property.js');
  assert.ok(source.includes('getTenantContext(req)'));
  assert.ok(source.includes('real_estate_properties.view'));
  assert.ok(source.includes('real_estate_properties.update'));
  assert.ok(source.includes('real_estate_properties.delete'));
  assert.ok(source.includes('real_estate_properties.publish'));
  assert.ok(source.includes('WHERE organization_id = $1'));
  assert.ok(source.includes('AND organization_id = $${values.length}'));
  assert.ok(source.includes("publication_status = 'published'"));
  assert.ok(source.includes("publication_status = 'unpublished'"));
  assert.ok(source.includes('published_by_user_id = $3'));
  assert.ok(!source.includes('function auth(req)'));
  assert.ok(!source.includes('syncGithubBackup'));
  assert.ok(!source.includes('data/properties.json'));
});

test('public property feed excludes database drafts and unpublished records', async () => {
  const source = await read('api/properties.js');
  assert.ok(source.includes("publication_status = 'published'"));
  assert.ok(source.includes('WHERE is_deleted = FALSE'));
  assert.ok(!source.includes('ALTER TABLE properties'));
});

test('Property 360 permission migration grants the new permissions to owner roles', async () => {
  const migration = await read('database/migrations/2026-12-17-property-360-permissions.sql');
  for (const permission of [
    'real_estate_properties.view',
    'real_estate_properties.create',
    'real_estate_properties.update',
    'real_estate_properties.delete',
    'real_estate_properties.publish'
  ]) assert.ok(migration.includes(permission));
  assert.ok(migration.includes("WHERE r.role_key = 'owner'"));
  assert.ok(migration.includes('ON CONFLICT (role_id, permission_id) DO NOTHING'));
});

test('admin property workflow exposes explicit draft, publish and unpublish controls', async () => {
  const html = await read('admin.html');
  assert.ok(html.includes('Save Draft'));
  assert.ok(html.includes('async function publishManagedProperty'));
  assert.ok(html.includes('async function unpublishManagedProperty'));
  assert.ok(html.includes("action: 'publish'"));
  assert.ok(html.includes("action: 'unpublish'"));
  const scripts = [...html.matchAll(/<script\\b([^>]*)>([\\s\\S]*?)<\\/script>/gi)];
  for (const [, attributes, code] of scripts) {
    if (/\\bsrc\\s*=/i.test(attributes) || /application\\/ld\\+json/i.test(attributes)) continue;
    new vm.Script(code, { filename: 'admin.html inline script' });
  }
});
