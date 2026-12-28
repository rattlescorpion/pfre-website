function tenantRlsContextEnabled() {
  return process.env.TENANT_RLS_CONTEXT_ENABLED === 'true';
}

function requireTenantIdentity(tenant) {
  const organizationId = typeof tenant?.organizationId === 'string'
    ? tenant.organizationId.trim()
    : '';
  const membershipId = typeof tenant?.membershipId === 'string'
    ? tenant.membershipId.trim()
    : '';

  if (!organizationId || !membershipId) {
    const error = new Error('TENANT_DATABASE_CONTEXT_REQUIRED');
    error.statusCode = 403;
    throw error;
  }

  return { organizationId, membershipId };
}

export async function setTenantContextInTransaction(client, tenant) {
  if (!tenantRlsContextEnabled()) return false;

  const { organizationId, membershipId } = requireTenantIdentity(tenant);
  await client.query(
    "SELECT set_config('app.current_organization_id', $1, true), set_config('app.current_membership_id', $2, true)",
    [organizationId, membershipId]
  );

  return true;
}

export async function assertTenantContextInTransaction(client, tenant, expectedOrganizationId) {
  if (!tenantRlsContextEnabled()) return false;

  const { organizationId, membershipId } = requireTenantIdentity(tenant);
  if (expectedOrganizationId && organizationId !== expectedOrganizationId) {
    const error = new Error('TENANT_DATABASE_CONTEXT_MISMATCH');
    error.statusCode = 403;
    throw error;
  }

  const result = await client.query(
    "SELECT current_setting('app.current_organization_id', true) AS organization_id, current_setting('app.current_membership_id', true) AS membership_id"
  );
  const row = result.rows?.[0] || {};
  if (String(row.organization_id ?? '') !== organizationId ||
      String(row.membership_id ?? '') !== membershipId) {
    const error = new Error('TENANT_DATABASE_CONTEXT_MISMATCH');
    error.statusCode = 403;
    throw error;
  }

  return true;
}

export async function withTenantQuery(client, tenant, work) {
  if (!tenantRlsContextEnabled()) {
    return work(client);
  }

  await client.query('BEGIN');
  try {
    await setTenantContextInTransaction(client, tenant);
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // Preserve the original query/commit failure.
    }
    throw error;
  }
}

export async function withTenantTransaction(pool, tenant, work) {
  if (tenantRlsContextEnabled()) {
    requireTenantIdentity(tenant);
  }

  const client = await pool.connect();
  let transactionStarted = false;

  try {
    if (tenantRlsContextEnabled()) {
      await client.query('BEGIN');
      transactionStarted = true;
      await setTenantContextInTransaction(client, tenant);
    }

    const result = await work(client);

    if (transactionStarted) {
      await client.query('COMMIT');
      transactionStarted = false;
    }

    return result;
  } catch (error) {
    if (transactionStarted) {
      try {
        await client.query('ROLLBACK');
      } catch {
        // Preserve the original query/commit failure.
      }
    }
    throw error;
  } finally {
    client.release();
  }
}
