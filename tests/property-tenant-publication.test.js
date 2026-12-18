import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const addApi = readFileSync(new URL('../api/add-property.js', import.meta.url), 'utf8');
const manageApi = readFileSync(new URL('../api/manage-property.js', import.meta.url), 'utf8');
const publicApi = readFileSync(new URL('../api/properties.js', import.meta.url), 'utf8');
const permissionMigration = readFileSync(new URL('../migrations/20261217_add_real_estate_property_permissions.sql', import.meta.url), 'utf8');
const adminPage = readFileSync(new URL('../admin.html', import.meta.url), 'utf8');

test('property creation uses shared tenant authentication and create permission', () => {
  assert.match(addApi, /getTenantContext\(req\)/);
  assert.match(addApi, /real_estate_properties\.create/);
  assert.match(addApi, /context\.organizationId/);
  assert.match(addApi, /INSERT INTO properties/);
  assert.match(addApi, /organization_id/);
  assert.match(addApi, /publication_status/);
  assert.doesNotMatch(addApi, /createHmac|verifySession|GITHUB_TOKEN|saveToGitHub|CREATE TABLE|ALTER TABLE/);
});

test('property creation validates same-tenant project, building, floor and unit references', () => {
  assert.match(addApi, /SELECT id FROM projects WHERE id = \$1 AND organization_id = \$2/);
  assert.match(addApi, /project_buildings WHERE id = \$1 AND project_id = \$2 AND organization_id = \$3/);
  assert.match(addApi, /project_floors WHERE id = \$1 AND building_id = \$2 AND organization_id = \$3/);
  assert.match(addApi, /project_unit_configurations WHERE id = \$1 AND project_id = \$2 AND organization_id = \$3/);
});

test('property management scopes every operation to the authenticated organization', () => {
  assert.match(manageApi, /getTenantContext\(req\)/);
  assert.match(manageApi, /real_estate_properties\.view/);
  assert.match(manageApi, /real_estate_properties\.update/);
  assert.match(manageApi, /real_estate_properties\.delete/);
  assert.match(manageApi, /real_estate_properties\.restore/);
  assert.match(manageApi, /real_estate_properties\.publish/);
  assert.match(manageApi, /WHERE organization_id = \$1/);
  assert.match(manageApi, /WHERE id = \$1 AND organization_id = \$2/);
  assert.doesNotMatch(manageApi, /createHmac|function auth\(|GITHUB_TOKEN|syncGithubBackup|CREATE TABLE|ALTER TABLE/);
});

test('property publication uses explicit states and an audit event', () => {
  assert.match(manageApi, /publication_status = \$1/);
  assert.match(manageApi, /publication_status === 'published'/);
  assert.match(manageApi, /recordPublicationEvent/);
  assert.match(manageApi, /property_publication_events/);
  assert.match(manageApi, /Property restored as unpublished or draft/);
});

test('public property feed excludes drafts, unpublished and soft-deleted records', () => {
  assert.match(publicApi, /WHERE is_deleted = FALSE/);
  assert.match(publicApi, /AND publication_status = 'published'/);
  assert.doesNotMatch(publicApi, /ALTER TABLE/);
  assert.doesNotMatch(publicApi, /SELECT id FROM properties WHERE is_deleted = TRUE/);
});

test('property permission migration grants property permissions only to owner roles by default', () => {
  assert.match(permissionMigration, /real_estate_properties\.view/);
  assert.match(permissionMigration, /real_estate_properties\.create/);
  assert.match(permissionMigration, /real_estate_properties\.update/);
  assert.match(permissionMigration, /real_estate_properties\.delete/);
  assert.match(permissionMigration, /real_estate_properties\.restore/);
  assert.match(permissionMigration, /real_estate_properties\.publish/);
  assert.match(permissionMigration, /WHERE r\.role_key = 'owner'/);
  assert.match(permissionMigration, /ON CONFLICT \(role_id, permission_id\) DO NOTHING/);
});

test('admin property inventory uses tenant management API and labels new records as drafts', () => {
  assert.match(adminPage, /body: JSON\.stringify\(\{ action: 'list' \}\)/);
  assert.match(adminPage, /Save Listing Draft/);
  assert.match(adminPage, /Listing saved as a draft/);
  assert.match(adminPage, /action: 'publish'/);
  assert.match(adminPage, /action: 'unpublish'/);
  assert.doesNotMatch(adminPage, /PROPERTIES_ENDPOINT/);
});

test('public property feed can read the public GitHub repository without a token', () => {
  assert.match(publicApi, /process\.env\.REPO_OWNER \|\| 'rattlescorpion'/);
  assert.match(publicApi, /process\.env\.REPO_NAME \|\| 'pfre-website'/);
  assert.match(publicApi, /if \(token\) headers\.Authorization/);
  assert.match(publicApi, /VERCEL_GIT_COMMIT_REF \|\| process\.env\.GITHUB_BRANCH/);
});

test('public property feed retries anonymously if the configured GitHub token fails', () => {
  assert.match(publicApi, /if \(!response\.ok && token\)/);
  assert.match(publicApi, /delete publicHeaders\.Authorization/);
  assert.match(publicApi, /retry anonymously/);
});

test('public property feed tolerates one unavailable source and serves the other', () => {
  assert.match(publicApi, /Promise\.allSettled/);
  assert.match(publicApi, /githubResult\.status === 'fulfilled'/);
  assert.match(publicApi, /databaseResult\.status === 'fulfilled'/);
  assert.match(publicApi, /Both public property sources are unavailable/);
});
