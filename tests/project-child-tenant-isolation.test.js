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
    assert.ok(source.includes('getTenantContext(req)'));
    assert.ok(source.includes('requirePermission(context, permission)'));
    assert.ok(source.includes('real_estate_projects.view'));
    assert.ok(source.includes('real_estate_projects.create'));
    assert.ok(source.includes('real_estate_projects.update'));
    assert.ok(!source.includes('function verifySession('));
    assert.ok(source.includes('FOR KEY SHARE'));
    assert.ok(source.includes('organization_id = $2'));
    assert.ok(source.includes('AND organization_id = $' + '$' + '{values.length - 1}') || source.includes('organization_id, project_id'));
    assert.ok(source.includes('BEGIN'));
    assert.ok(source.includes('COMMIT'));
    assert.ok(source.includes('ROLLBACK'));
  });
}

test('unit configuration API maps legacy fields to the normalized tenant-owned table', async () => {
  const source = await read('api/project-configurations.js');
  for (const field of [
    'public.project_unit_configurations', 'bedroom_count', 'carpet_area_min',
    'carpet_area_max', 'built_up_area', 'super_built_up_area',
    'rera_carpet_area', 'mofa_carpet_area', 'usable_carpet_area',
    'bathrooms', 'balconies', 'is_active'
  ]) assert.ok(source.includes(field), `Missing mapping: ${field}`);
  assert.ok(source.includes('(?:prj|proj)'));
  assert.ok(!source.includes('FROM project_configurations '));
  assert.ok(!source.includes('INSERT INTO project_configurations'));
  assert.ok(!source.includes('UPDATE project_configurations'));
});

test('nearby places remain distinct from on-site project amenities', async () => {
  const source = await read('api/project-nearby-places.js');
  assert.ok(source.includes('public.project_nearby_places'));
  assert.ok(!source.includes('public.project_amenities'));
});

test('project child schema migration is additive and tenant constrained', async () => {
  const migration = await read('database/migrations/2026-12-17-project-child-api-tenant-alignment.sql');
  for (const fragment of [
    'ADD COLUMN IF NOT EXISTS property_type',
    'project_unit_configurations_legacy_areas_nonnegative_ck',
    'CREATE TABLE IF NOT EXISTS public.project_land_references',
    'CREATE TABLE IF NOT EXISTS public.project_nearby_places',
    'FOREIGN KEY (organization_id, project_id)',
    'UPDATE public.project_land_references lr',
    'UPDATE public.project_nearby_places np',
    'RAISE EXCEPTION',
    'ON DELETE RESTRICT'
  ]) assert.ok(migration.includes(fragment), `Missing migration safeguard: ${fragment}`);
  const upperMigration = migration.toUpperCase();
  assert.ok(!upperMigration.includes('DROP TABLE'));
  assert.ok(!upperMigration.includes('DROP COLUMN'));
  assert.ok(!upperMigration.includes('DELETE FROM'));
});
