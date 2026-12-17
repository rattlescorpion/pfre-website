import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const handlers = {
  projects: readFileSync(new URL('../api/projects.js', import.meta.url), 'utf8'),
  configurations: readFileSync(new URL('../api/project-configurations.js', import.meta.url), 'utf8'),
  landReferences: readFileSync(new URL('../api/project-land-references.js', import.meta.url), 'utf8'),
  nearbyPlaces: readFileSync(new URL('../api/project-nearby-places.js', import.meta.url), 'utf8')
};

for (const [name, source] of Object.entries(handlers)) {
  test(`${name} API resolves authenticated tenant context and exact permissions`, () => {
    assert.match(source, /getTenantContext\(req\)/);
    assert.match(source, /requirePermission\(context, [A-Za-z]+\)/);
    assert.match(source, /real_estate_projects\.(view|create|update)/);
    assert.doesNotMatch(source, /function verifySession\s*\(/);
    assert.doesNotMatch(source, /SESSION_SECRET/);
  });
}

for (const name of ['configurations', 'landReferences', 'nearbyPlaces']) {
  test(`${name} API verifies parent project ownership before child access`, () => {
    const source = handlers[name];
    assert.match(source, /SELECT id FROM projects WHERE id = \$1 AND organization_id = \$2/);
    assert.match(source, /context\.organizationId/);
  });
}

test('configuration API uses normalized, tenant-scoped unit configuration records', () => {
  const source = handlers.configurations;
  assert.match(source, /project_unit_configurations/);
  assert.match(source, /organization_id = \$2/);
  assert.match(source, /room_layout/);
  assert.doesNotMatch(source, /FROM project_configurations/);
});

test('land-reference API uses normalized, tenant-scoped project land parcels', () => {
  const source = handlers.landReferences;
  assert.match(source, /project_land_parcels/);
  assert.match(source, /organization_id = \$2/);
  assert.match(source, /organization_id = \$3/);
  assert.doesNotMatch(source, /project_land_references/);
});

test('nearby-place API follows project-site address links and organization scope', () => {
  const source = handlers.nearbyPlaces;
  assert.match(source, /address_nearby_places/);
  assert.match(source, /project_address_links/);
  assert.match(source, /address_role = 'project_site'/);
  assert.match(source, /np\.organization_id = \$2/);
  assert.doesNotMatch(source, /project_nearby_places/);
});


test('land-reference API preserves survey and Gat identifiers as distinct fields', () => {
  const source = handlers.landReferences;
  const migration = readFileSync(new URL('../migrations/20261217_preserve_survey_and_gat_numbers.sql', import.meta.url), 'utf8');
  assert.match(source, /row\.survey_number/);
  assert.match(source, /row\.gat_number/);
  assert.match(source, /fields\.survey_number = referenceNumber/);
  assert.match(source, /fields\.gat_number = referenceNumber/);
  assert.match(source, /survey_number, gat_number, survey_gat_group_number/);
  assert.match(migration, /ADD COLUMN IF NOT EXISTS survey_number/);
  assert.match(migration, /ADD COLUMN IF NOT EXISTS gat_number/);
});
