export async function withTenantTransaction(pool, tenant, work) {
  const enabled = process.env.TENANT_RLS_CONTEXT_ENABLED === 'true';
  const organizationId = typeof tenant?.organizationId === 'string'
    ? tenant.organizationId.trim()
    : '';
  const membershipId = typeof tenant?.membershipId === 'string'
    ? tenant.membershipId.trim()
    : '';

  if (enabled && (!organizationId || !membershipId)) {
    const error = new Error('TENANT_DATABASE_CONTEXT_REQUIRED');
    error.statusCode = 403;
    throw error;
  }

  const client = await pool.connect();
  let transactionStarted = false;

  try {
    if (enabled) {
      await client.query('BEGIN');
      transactionStarted = true;
      await client.query(
        "SELECT set_config('app.current_organization_id', $1, true), set_config('app.current_membership_id', $2, true)",
        [organizationId, membershipId]
      );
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
