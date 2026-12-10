import test from 'node:test';
import assert from 'node:assert/strict';
import { createContactMergePreviewHandler } from '../lib/contact-merge-preview-handler.js';

function response() {
  return {
    headers: {}, statusCode: 200, body: undefined, ended: false,
    setHeader(name, value) { this.headers[name] = value; return this; },
    status(code) { this.statusCode = code; return this; },
    json(value) { this.body = value; return this; },
    end() { this.ended = true; return this; }
  };
}

function fixturePool() {
  const queries = [];
  let released = false;
  const client = {
    async query(sql, params = []) {
      queries.push({ sql: String(sql), params });
      if (String(sql).includes('FROM contacts c')) {
        return { rowCount: 2, rows: [
          { id: 'source-1', display_name: 'Synthetic Source', deleted_at: null },
          { id: 'target-1', display_name: 'Synthetic Target', deleted_at: null }
        ] };
      }
      if (String(sql).includes('FROM pg_constraint')) return { rowCount: 0, rows: [] };
      if (String(sql).includes('FROM contact_address_links')) return { rowCount: 1, rows: [{ count: 0 }] };
      if (String(sql).includes('FROM omni_source_identities')) return { rowCount: 1, rows: [{ count: 0 }] };
      return { rowCount: 0, rows: [] };
    },
    release() { released = true; }
  };
  return {
    queries,
    get released() { return released; },
    async connect() { return client; }
  };
}

const allowedContext = {
  userId: 'synthetic-user',
  organizationId: 'synthetic-org',
  roleKey: 'owner',
  permissions: ['contacts.merge.preview']
};
const request = (overrides = {}) => ({
  method: 'POST',
  headers: {},
  body: { sourceContactId: 'source-1', targetContactId: 'target-1' },
  ...overrides
});

test('preview endpoint enforces signed-session context permission before opening a DB client', async () => {
  for (const [context, expectedStatus] of [
    [null, 401],
    [{ ...allowedContext, permissions: ['contacts.update'] }, 403]
  ]) {
    const pool = fixturePool();
    const handler = createContactMergePreviewHandler({
      pool,
      getTenantContext: async () => {
        if (!context) { const error = new Error('AUTHENTICATION_REQUIRED'); error.statusCode = 401; throw error; }
        return context;
      },
      environment: { VERCEL_ENV: 'preview' }
    });
    const res = response();
    await handler(request(), res);
    assert.equal(res.statusCode, expectedStatus);
    assert.equal(pool.queries.length, 0);
  }
});

test('preview runs read-only, tenant-scoped queries and never authorises a merge', async () => {
  const pool = fixturePool();
  const handler = createContactMergePreviewHandler({
    pool,
    getTenantContext: async () => allowedContext,
    environment: { VERCEL_ENV: 'preview' }
  });
  const res = response();
  await handler(request(), res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.success, true);
  assert.equal(res.body.mergeAllowed, false);
  assert.equal(res.body.candidateForReview, false);
  assert.match(res.body.previewId, /^[a-f0-9]{64}$/);
  assert.deepEqual(res.body.source, { id: 'source-1', displayName: 'Synthetic Source' });
  assert.ok(pool.queries.some(q => q.sql === 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY'));
  const contactQuery = pool.queries.find(q => q.sql.includes('FROM contacts c'));
  assert.match(contactQuery.sql, /c\.organization_id=\$1/);
  assert.equal(contactQuery.params[0], 'synthetic-org');
  assert.ok(pool.queries.some(q => q.sql === 'COMMIT'));
  assert.ok(pool.queries.every(q => !/^\s*(INSERT|UPDATE|DELETE|TRUNCATE|ALTER|DROP)\b/i.test(q.sql)));
  assert.equal(pool.released, true);
  const serialized = JSON.stringify(res.body);
  for (const forbidden of ['phone', 'email', 'raw_json', 'aadhaar', 'passport', 'messageBody']) {
    assert.equal(serialized.toLowerCase().includes(forbidden.toLowerCase()), false);
  }
});

test('production is fail-closed before database access', async () => {
  const pool = fixturePool();
  const handler = createContactMergePreviewHandler({
    pool,
    getTenantContext: async () => allowedContext,
    environment: { VERCEL_ENV: 'production' }
  });
  const res = response();
  await handler(request(), res);
  assert.equal(res.statusCode, 503);
  assert.equal(res.body.code, 'CONTACT_MERGE_PREVIEW_NOT_ENABLED');
  assert.equal(pool.queries.length, 0);
});

test('invalid and identical contact IDs are rejected without opening a transaction', async () => {
  for (const body of [
    { sourceContactId: 'source-1', targetContactId: 'source-1' },
    { sourceContactId: '../bad', targetContactId: 'target-1' },
    null
  ]) {
    const pool = fixturePool();
    const handler = createContactMergePreviewHandler({
      pool,
      getTenantContext: async () => allowedContext,
      environment: { VERCEL_ENV: 'preview' }
    });
    const res = response();
    await handler(request({ body }), res);
    assert.equal(res.statusCode, 400);
    assert.equal(pool.queries.length, 0);
  }
});
