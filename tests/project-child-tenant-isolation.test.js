import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL('../' + path, import.meta.url), 'utf8');

const childRoutes = [
  'api/project-configurations.js',
  'api/project-land-references.js',
  'api/project-nearby-places.js'
];

for (const route of childRoutes) {
  test(`${route} uses shared tenant authentication and project permissions`, async () => {
    const source = await read(route);
    assert.match(source, /getTenantContext\(req\)/);
    assert.match(source, /requirePermission\(context, permission\)/);
    assert.match(source, /real_estate_projects\.view/);
    assert.match(source, /real_estate_projects\.create/);
    assert.match(source, /real_estate_projects\.update/);
    assert.doesNotMatch(source, /function verifySession\(/);
    assert.match(source, /FOR KEY SHARE/);
    assert.match(source, /organization_id = \$2/);
    assert.match(source, /AND organization_id = \$\{values\.length - 1\}|organization_id, project_id/);
    assert.match(source, /BEGIN/);
    assert.match(source, /COMMIT/);
    assert.match(source, /ROLLBACK/);
  });
}

test('unit configuration API targets normalized tenant-owned table and preserves legacy fields', async () => {
  const source = await read('api/project-configurations.js');
  assert.match(source, /public\.project_unit_configurations/);
  assert.match(source, /bedroom_count/);
  assert.match(source, /carpet_area_min/);
  assert.match(source, /carpet_area_max/);
  assert.match(source, /built_up_area/);
  assert.match(source, /super_built_up_area/);
  assert.match(source, /rera_carpet_area/);
  assert.match(source, /mofa_carpet_area/);
  assert.match(source, /usable_carpet_area/);
  assert.match(source, /bathrooms/);
  assert.match(source, /balconies/);
  assert.match(source, /is_active/);
  assert.match(source, /(?:prj\|proj)/);
  assert.doesNotMatch(source, /FROM project_configurations\b|INSERT INTO project_configurations\b|UPDATE project_configurations\b/);
});

test('nearby places remain distinct from on-site project amenities', async () => {
  const source = await read('api/project-nearby-places.js');
  assert.match(source, /public\.project_nearby_places/);
  assert.doesNotMatch(source, /public\.project_amenities/);
});

test('project child schema migration is additive and tenant constrained', async () => {
  const migration = await read('database/migrations/2026-12-17-project-child-api-tenant-alignment.sql');
  assert.match(migration, /ADD COLUMN IF NOT EXISTS property_type/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS public\.project_land_references/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS public\.project_nearby_places/);
  assert.match(migration, /FOREIGN KEY \(organization_id, project_id\)/);
  assert.match(migration, /UPDATE public\.project_land_references lr[\s\S]*FROM public\.projects p/);
  assert.match(migration, /UPDATE public\.project_nearby_places np[\s\S]*FROM public\.projects p/);
  assert.match(migration, /RAISE EXCEPTION 'Cannot infer organization/);
  assert.doesNotMatch(migration, /\bDROP\s+(TABLE|COLUMN)\b|\bDELETE\s+FROM\b/i);
});
