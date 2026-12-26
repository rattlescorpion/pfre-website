import test from 'node:test';
import assert from 'node:assert/strict';
import { withTenantTransaction, withTenantQuery, setTenantContextInTransaction } from '../lib/db/tenant-transaction.js';

function fakePool({ failOnWork = false } = {}) {
  const calls = [];
  const client = {
    async query(sql, values) {
      calls.push({ sql: String(sql).trim(), values });
      if (failOnWork && String(sql).includes('SELECT tenant_data')) {
        throw new Error('query failed');
      }
      return { rows: [{ ok: true }], rowCount: 1 };
    },
    release() {
      calls.push({ sql: 'RELEASE' });
    }
  };

  return {
    calls,
    async connect() {
      calls.push({ sql: 'CONNECT' });
      return client;
    }
  };
}

const tenant = {
  organizationId: '22222222-2222-4222-8222-222222222222',
  membershipId: '33333333-3333-4333-8333-333333333333'
};

test('tenant transaction helper does not change query transaction behavior while disabled', async () => {
  const previous = process.env.TENANT_RLS_CONTEXT_ENABLED;
  delete process.env.TENANT_RLS_CONTEXT_ENABLED;
  const pool = fakePool();

  try {
    const result = await withTenantTransaction(pool, tenant, (client) => client.query('SELECT tenant_data'));
    assert.equal(result.rowCount, 1);
    assert.deepEqual(pool.calls.map((call) => call.sql), ['CONNECT', 'SELECT tenant_data', 'RELEASE']);
  } finally {
    if (previous === undefined) delete process.env.TENANT_RLS_CONTEXT_ENABLED;
    else process.env.TENANT_RLS_CONTEXT_ENABLED = previous;
  }
});

test('tenant transaction helper sets organization and membership context inside the transaction', async () => {
  const previous = process.env.TENANT_RLS_CONTEXT_ENABLED;
  process.env.TENANT_RLS_CONTEXT_ENABLED = 'true';
  const pool = fakePool();

  try {
    const result = await withTenantTransaction(pool, tenant, (client) => client.query('SELECT tenant_data'));
    assert.equal(result.rowCount, 1);
    assert.deepEqual(pool.calls.map((call) => call.sql), [
      'CONNECT',
      'BEGIN',
      "SELECT set_config('app.current_organization_id', $1, true), set_config('app.current_membership_id', $2, true)",
      'SELECT tenant_data',
      'COMMIT',
      'RELEASE'
    ]);
    assert.deepEqual(pool.calls[2].values, [tenant.organizationId, tenant.membershipId]);
  } finally {
    if (previous === undefined) delete process.env.TENANT_RLS_CONTEXT_ENABLED;
    else process.env.TENANT_RLS_CONTEXT_ENABLED = previous;
  }
});

test('tenant transaction helper rejects incomplete tenant context before connecting', async () => {
  const previous = process.env.TENANT_RLS_CONTEXT_ENABLED;
  process.env.TENANT_RLS_CONTEXT_ENABLED = 'true';
  const pool = fakePool();

  try {
    await assert.rejects(
      withTenantTransaction(pool, { organizationId: tenant.organizationId }, async () => null),
      { message: 'TENANT_DATABASE_CONTEXT_REQUIRED' }
    );
    assert.deepEqual(pool.calls, []);
  } finally {
    if (previous === undefined) delete process.env.TENANT_RLS_CONTEXT_ENABLED;
    else process.env.TENANT_RLS_CONTEXT_ENABLED = previous;
  }
});

test('tenant transaction helper rolls back and releases the client after a query failure', async () => {
  const previous = process.env.TENANT_RLS_CONTEXT_ENABLED;
  process.env.TENANT_RLS_CONTEXT_ENABLED = 'true';
  const pool = fakePool({ failOnWork: true });

  try {
    await assert.rejects(
      withTenantTransaction(pool, tenant, (client) => client.query('SELECT tenant_data')),
      { message: 'query failed' }
    );
    assert.deepEqual(pool.calls.map((call) => call.sql), [
      'CONNECT',
      'BEGIN',
      "SELECT set_config('app.current_organization_id', $1, true), set_config('app.current_membership_id', $2, true)",
      'SELECT tenant_data',
      'ROLLBACK',
      'RELEASE'
    ]);
  } finally {
    if (previous === undefined) delete process.env.TENANT_RLS_CONTEXT_ENABLED;
    else process.env.TENANT_RLS_CONTEXT_ENABLED = previous;
  }
});


test('withTenantQuery sets transaction-local context on an existing client', async () => {
  const previous = process.env.TENANT_RLS_CONTEXT_ENABLED;
  process.env.TENANT_RLS_CONTEXT_ENABLED = 'true';
  const pool = fakePool();
  const client = await pool.connect();

  try {
    const result = await withTenantQuery(client, tenant, (tx) => tx.query('SELECT tenant_data'));
    assert.equal(result.rowCount, 1);
    assert.deepEqual(pool.calls.map((call) => call.sql), [
      'CONNECT',
      'BEGIN',
      "SELECT set_config('app.current_organization_id', $1, true), set_config('app.current_membership_id', $2, true)",
      'SELECT tenant_data',
      'COMMIT'
    ]);
  } finally {
    client.release();
    if (previous === undefined) delete process.env.TENANT_RLS_CONTEXT_ENABLED;
    else process.env.TENANT_RLS_CONTEXT_ENABLED = previous;
  }
});

test('setTenantContextInTransaction only sets context inside an existing transaction', async () => {
  const previous = process.env.TENANT_RLS_CONTEXT_ENABLED;
  process.env.TENANT_RLS_CONTEXT_ENABLED = 'true';
  const pool = fakePool();
  const client = await pool.connect();

  try {
    await setTenantContextInTransaction(client, tenant);
    assert.deepEqual(pool.calls.map((call) => call.sql), [
      'CONNECT',
      "SELECT set_config('app.current_organization_id', $1, true), set_config('app.current_membership_id', $2, true)"
    ]);
  } finally {
    client.release();
    if (previous === undefined) delete process.env.TENANT_RLS_CONTEXT_ENABLED;
    else process.env.TENANT_RLS_CONTEXT_ENABLED = previous;
  }
});
