import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../lib/property-360-handler.js', import.meta.url), 'utf8');

test('Property 360 tenant reads use transaction-local context wrappers', () => {
  const wrappedReads = source.match(/withTenantQuery\(client,ctx/g) || [];
  assert.equal(wrappedReads.length, 3, 'list, detail, and history reads must each use withTenantQuery');
});

test('Property 360 history writes set tenant context after BEGIN', () => {
  const begin = source.indexOf("await client.query('BEGIN')");
  const context = source.indexOf('await setTenantContextInTransaction(client,ctx)');
  const commit = source.indexOf("await client.query('COMMIT')");
  assert.ok(begin >= 0 && context > begin && commit > context, 'tenant context must be set inside the write transaction');
});

test('Property 360 schema capability probe remains metadata-only', () => {
  assert.match(source, /to_regclass\('public\.property_area_measurements'\)/);
});
