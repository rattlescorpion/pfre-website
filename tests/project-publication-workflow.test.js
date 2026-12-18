import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import vm from 'node:vm';

const publicationApi = readFileSync(new URL('../lib/project-publications.js', import.meta.url), 'utf8');
const legacyApi = readFileSync(new URL('../api/post-project.js', import.meta.url), 'utf8');
const migration = readFileSync(new URL('../migrations/20261217_add_project_publication_workflow.sql', import.meta.url), 'utf8');
const clientApi = readFileSync(new URL('../js/api.js', import.meta.url), 'utf8');
const clientConfig = readFileSync(new URL('../js/config.js', import.meta.url), 'utf8');

const adminHtml = readFileSync(new URL('../admin.html', import.meta.url), 'utf8');
const projectDetailHtml = readFileSync(new URL('../project-detail.html', import.meta.url), 'utf8');
const homepageHtml = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const homepageLoader = readFileSync(new URL('../js/load-home-projects.js', import.meta.url), 'utf8');
const projectCatalogLoader = readFileSync(new URL('../js/load-projects.js', import.meta.url), 'utf8');

test('public project catalogue exposes only explicitly published public_data', () => {
  assert.match(publicationApi, /WHERE publication_status = 'published'/);
  assert.match(publicationApi, /SELECT public_data/);
  assert.match(publicationApi, /row\.public_data/);
  assert.doesNotMatch(publicationApi, /SELECT \* FROM project_publications/);
});

test('publication writes require shared tenant context and explicit permissions', () => {
  assert.match(publicationApi, /getTenantContext\(req\)/);
  assert.match(publicationApi, /real_estate_projects\.create/);
  assert.match(publicationApi, /real_estate_projects\.update/);
  assert.match(publicationApi, /real_estate_projects\.manage/);
  assert.match(publicationApi, /organization_id = \$2/);
  assert.match(publicationApi, /context\.organizationId/);
  assert.match(publicationApi, /context\.userId/);
});

test('publication records can only attach to a project owned by the active tenant', () => {
  assert.match(publicationApi, /SELECT id FROM projects WHERE id = \$1 AND organization_id = \$2/);
  assert.match(publicationApi, /INSERT INTO project_publications/);
  assert.match(publicationApi, /\(id, organization_id, project_id, public_slug/);
  assert.match(publicationApi, /WHERE id = \$2 AND organization_id = \$3/);
});

test('publishing and unpublishing are explicit owner-managed state transitions', () => {
  assert.match(publicationApi, /action === 'publish'/);
  assert.match(publicationApi, /action === 'unpublish'/);
  assert.match(publicationApi, /requirePermission\(context, 'real_estate_projects\.manage'\)/);
  assert.match(publicationApi, /publication_status IN \('draft', 'pending_review', 'unpublished'\)/);
  assert.match(publicationApi, /publication_status = 'unpublished'/);
});

test('public DTO uses a strict allowlist and validates URLs and markup', () => {
  assert.match(publicationApi, /const PUBLIC_FIELDS = new Set/);
  assert.match(publicationApi, /Unsupported public project field/);
  assert.match(publicationApi, /must not contain markup/);
  assert.match(publicationApi, /https:/);
  assert.match(publicationApi, /projectId/);
});

test('legacy endpoint is retired and cannot write shared GitHub or database stores', () => {
  assert.match(legacyApi, /status\(410\)/);
  assert.match(legacyApi, /LEGACY_PROJECT_API_RETIRED/);
  assert.doesNotMatch(legacyApi, /createHmac|GITHUB_TOKEN|projects\.json|INSERT INTO|UPDATE projects|DELETE FROM/);
});

test('publication migration enforces tenant-consistent project FK and explicit states', () => {
  assert.match(migration, /UNIQUE \(id, organization_id\)/);
  assert.match(migration, /FOREIGN KEY \(project_id, organization_id\)/);
  assert.match(migration, /REFERENCES public\.projects\(id, organization_id\)/);
  assert.match(migration, /'draft', 'pending_review', 'published', 'unpublished'/);
  assert.match(migration, /UNIQUE \(public_slug\)/);
  assert.match(migration, /WHERE publication_status = 'published'/);
});

test('client does not report local-cache-only project creation as a successful save', () => {
  const methodStart = clientApi.indexOf('async addProject(projectData)');
  const methodEnd = clientApi.indexOf('Contacts Directory', methodStart);
  const method = clientApi.slice(methodStart, methodEnd);
  assert.ok(method.includes('API_CONFIG.endpoints.postProject'));
  assert.match(clientConfig, /POST_PROJECT: '\/api\/project-publications'/);
  assert.match(method, /success: false/);
  assert.doesNotMatch(method, /localStorage\.setItem/);
  assert.doesNotMatch(method, /offline: true/);
});


test('publication endpoint is routed through the existing projects function to stay within Hobby limits', () => {
  const apiFiles = readdirSync(new URL('../api', import.meta.url), { withFileTypes: true });
  assert.ok(!apiFiles.some(entry => entry.isFile() && entry.name === 'project-publications.js'));
  const routing = readFileSync(new URL('../vercel.json', import.meta.url), 'utf8');
  assert.match(routing, /\/api\/project-publications/);
  assert.match(routing, /\/api\/projects\?action=publications/);
  const projectsHandler = readFileSync(new URL('../api/projects.js', import.meta.url), 'utf8');
  assert.match(projectsHandler, /req\.query\?\.action === 'publications'/);
});


test('Projects 360° admin panel uses tenant-owned master and publication APIs', () => {
  assert.match(adminHtml, /id="nav-projects-360"/);
  assert.match(adminHtml, /id="view-projects-360"/);
  assert.match(adminHtml, /\/api\/projects/);
  assert.match(adminHtml, /\/api\/project-publications\?scope=tenant/);
  assert.match(adminHtml, /action: 'publish'/);
  assert.match(adminHtml, /action: 'unpublish'/);
  const ids = [...adminHtml.matchAll(/id="(project360[^"]+)"/g)].map(match => match[1]);
  assert.equal(new Set(ids).size, ids.length, 'Projects 360° controls must have unique IDs');
});

test('all inline Admin Portal scripts parse as JavaScript', () => {
  const scripts = [...adminHtml.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map(match => match[1]).filter(source => source.trim());
  assert.ok(scripts.length > 0);
  for (const source of scripts) new vm.Script(source);
});

test('public project pages use the published feed and static fallback only through the client service', () => {
  assert.match(clientApi, /projects: '\/api\/project-publications'/);
  assert.match(clientApi, /response\.status === 503/);
  assert.match(clientApi, /\/data\/projects\.json/);
  assert.match(projectDetailHtml, /window\.pfreApi[\s\S]*?getProjects\(\)/);
  assert.match(homepageHtml, /id="home-featured-projects"/);
  assert.match(homepageHtml, /\/js\/load-home-projects\.js/);
  assert.match(homepageLoader, /window\.pfreApi\.getProjects\(\)/);
});


test('project catalogue loader parses and binds each filter control once', () => {
  assert.doesNotThrow(() => new vm.Script(projectCatalogLoader));
  const resetFiltersSource = projectCatalogLoader.slice(
    projectCatalogLoader.indexOf('function resetFilters()'),
    projectCatalogLoader.indexOf('function bindEvents()')
  );
  assert.doesNotMatch(resetFiltersSource, /addEventListener/);
  const bindEventsSource = projectCatalogLoader.slice(
    projectCatalogLoader.indexOf('function bindEvents()'),
    projectCatalogLoader.indexOf('async function init()')
  );
  assert.match(bindEventsSource, /developerFilterSelect/);
  assert.match(bindEventsSource, /resetProjectFilters/);
});

test('public project detail renders the publication DTO fields safely', () => {
  const scriptStart = projectDetailHtml.lastIndexOf('<script>') + '<script>'.length;
  const scriptEnd = projectDetailHtml.lastIndexOf('</script>');
  assert.ok(scriptStart >= '<script>'.length && scriptEnd > scriptStart);
  assert.doesNotThrow(() => new vm.Script(projectDetailHtml.slice(scriptStart, scriptEnd)));
  assert.ok(projectDetailHtml.includes('activeProject.images?.[0]'));
  assert.ok(projectDetailHtml.includes('activeProject.priceRange'));
  assert.ok(projectDetailHtml.includes('activeProject.description'));
  assert.ok(projectDetailHtml.includes('escapeHTML(amenity)'));
});


test('tenant publication queue is authenticated, permission-gated, and organization-scoped', () => {
  const tenantGet = publicationApi.slice(
    publicationApi.indexOf("req.method === 'GET' && req.query?.scope === 'tenant'"),
    publicationApi.indexOf("  if (req.method === 'GET') {")
  );
  assert.ok(tenantGet.length > 0, 'tenant queue route must run before the public feed route');
  assert.match(tenantGet, /getTenantContext\(req\)/);
  assert.match(tenantGet, /real_estate_projects\.view/);
  assert.match(tenantGet, /publication\.organization_id = \$1/);
  assert.match(tenantGet, /project\.organization_id = publication\.organization_id/);
  assert.match(tenantGet, /project\.name AS project_name/);
  assert.match(tenantGet, /publications: result\.rows/);
  assert.match(adminHtml, /project-publications\?scope=tenant/);
});
