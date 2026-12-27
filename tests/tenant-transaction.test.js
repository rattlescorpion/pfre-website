import test from 'node:test';
import assert from 'node:assert/strict';
import { withTenantTransaction, withTenantQuery, setTenantContextInTransaction, assertTenantContextInTransaction } from '../lib/db/tenant-transaction.js';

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


test('tenant context assertion accepts matching transaction-local organization and membership', async () => {
  const previous = process.env.TENANT_RLS_CONTEXT_ENABLED;
  process.env.TENANT_RLS_CONTEXT_ENABLED = 'true';
  const calls = [];
  const client = {
    async query(sql) {
      calls.push(String(sql).trim());
      return { rows: [{ organization_id: tenant.organizationId, membership_id: tenant.membershipId }] };
    }
  };

  try {
    assert.equal(await assertTenantContextInTransaction(client, tenant, tenant.organizationId), true);
    assert.equal(calls.length, 1);
    assert.match(calls[0], /current_setting\('app.current_organization_id'/);
    assert.match(calls[0], /current_setting\('app.current_membership_id'/);
  } finally {
    if (previous === undefined) delete process.env.TENANT_RLS_CONTEXT_ENABLED;
    else process.env.TENANT_RLS_CONTEXT_ENABLED = previous;
  }
});

test('tenant context assertion rejects missing, mismatched, or wrong-organization context', async () => {
  const previous = process.env.TENANT_RLS_CONTEXT_ENABLED;
  process.env.TENANT_RLS_CONTEXT_ENABLED = 'true';
  const client = {
    async query() {
      return { rows: [{ organization_id: tenant.organizationId, membership_id: '44444444-4444-4444-8444-444444444444' }] };
    }
  };

  try {
    await assert.rejects(
      assertTenantContextInTransaction(client, null, tenant.organizationId),
      { message: 'TENANT_DATABASE_CONTEXT_REQUIRED' }
    );
    await assert.rejects(
      assertTenantContextInTransaction(client, tenant, tenant.organizationId),
      (error) => error.message === 'TENANT_DATABASE_CONTEXT_MISMATCH' && error.statusCode === 403
    );
    await assert.rejects(
      assertTenantContextInTransaction(client, tenant, '55555555-5555-4555-8555-555555555555'),
      (error) => error.message === 'TENANT_DATABASE_CONTEXT_MISMATCH' && error.statusCode === 403
    );
  } finally {
    if (previous === undefined) delete process.env.TENANT_RLS_CONTEXT_ENABLED;
    else process.env.TENANT_RLS_CONTEXT_ENABLED = previous;
  }
});
