# PostgreSQL Row-Level Security rollout design — Omni 360°

**Status:** Design and inventory only. RLS is not enabled by this document.

## Verified Preview findings (2026-12-25)

- Neon Preview project: `nameless-morning-40071811`; branch: `br-jolly-morning-bev7eorj`; database: `neondb`.
- Public schema contains 100 ordinary tables; 0 currently have RLS enabled.
- 84 tables contain an `organization_id` column. These are candidates for tenant policy review, not an instruction to enable RLS indiscriminately.
- The SQL connection currently authenticates as `neondb_owner`; catalog metadata reports `BYPASSRLS=true`, `CREATEROLE=true`, and `CREATEDB=true`. This identity is unsuitable for runtime RLS enforcement.
- Laravel's `ResolveWebsiteTenant` middleware verifies the signed `__Host-pfre_session` cookie, resolves one active organization membership, then stores organization and membership IDs in request attributes. `TenantContext` reads the organization ID from those attributes. No transaction-scoped PostgreSQL tenant setting is currently established.
- The Laravel PostgreSQL connection uses Neon's pooled endpoint for normal web traffic. Neon transaction pooling does not support session-scoped tenant state; any tenant setting must be transaction-local and all protected queries must run inside that same transaction.
- The five tenant-leading list indexes were separately applied and verified on Preview; this design does not change them.

## Target architecture

### 1. Separate runtime identity from schema ownership

Create a dedicated login role for the Preview application with:
- `LOGIN`, `NOSUPERUSER`, `NOCREATEDB`, `NOCREATEROLE`, `NOBYPASSRLS`.
- No ownership of tenant tables or schemas.
- Only required schema usage, table DML, sequence usage, and explicitly required function execution.
- No permission to alter tables, policies, roles, or schemas.

Keep a separate migration/administration identity for controlled schema changes. Do not put the owner/admin credential in the normal application runtime environment. Store the new runtime password directly in Neon/Render secret settings; never commit it or send it in chat. Grant default privileges for future application tables and sequences to the runtime role after classifying each new table.

### 2. Establish transaction-local tenant context

After `ResolveWebsiteTenant` has verified the session and resolved the active membership, wrap the complete non-streaming request execution in one Laravel database transaction. At the beginning of that transaction, set the tenant context with a bound parameter, for example:

```sql
SELECT set_config('app.current_organization_id', ?, true);
SELECT set_config('app.current_membership_id', ?, true);
```

The third argument `true` makes each setting local to the current transaction. Do not use session-level `SET`, `SET ROLE`, or persistent connection state. Keep the transaction open until downstream middleware, controller, response construction, and database work finish. Audit streaming responses, long-running requests, nested transactions, exception handling, and transaction retries before rollout. Background jobs and scheduled commands need their own explicit tenant context and transaction wrapper.

### 3. Tenant policy pattern

For a tenant-owned table with a UUID `organization_id`, the intended baseline policy is conceptually:

```sql
USING (
  organization_id = NULLIF(current_setting('app.current_organization_id', true), '')::uuid
)
WITH CHECK (
  organization_id = NULLIF(current_setting('app.current_organization_id', true), '')::uuid
)
```

Use a fail-closed expression: missing or invalid context must not expose rows. The policy must apply to SELECT, INSERT, UPDATE and DELETE as appropriate. Review ownership joins, foreign keys, child rows without their own organization ID, soft-deleted rows, administrative exports, and global lookup/catalogue tables individually. Do not copy this policy to all 84 candidate tables without classification.

### 4. Table inventory and classification

- Inventory all 100 public tables, columns, primary/foreign keys, views, materialized views, functions, triggers and sequences.
- Classify each table as tenant-owned, global reference data, platform identity/control-plane, public catalogue, or derived/child data.
- For child tables without `organization_id`, either add a safe tenant key or enforce isolation through a carefully tested parent relationship; avoid policy subqueries that introduce recursion.
- Identify every raw SQL query, export, import, report, search index, scheduled command and queue job that touches tenant-owned data.
- Add RLS only after every table has a reviewed policy and every application path has a context source.

## Rollout gates

1. Build a Preview-only non-owner runtime role and verify its grants without changing Render's active DB user.
2. Add middleware transaction-context handling behind a disabled feature flag; test normal, nested, error, streaming, and pooled-connection reuse behavior.
3. Add policy tests for two organizations, no-context access, cross-tenant reads, cross-tenant writes, inserts with forged organization IDs, soft deletes, exports, jobs and admin workflows.
4. Run the full Laravel integration suite against a dedicated Preview clone or disposable branch. Do not use the production database for RLS experiments.
5. Enable RLS table-by-table only after passing tests with the non-owner runtime role. Consider `FORCE ROW LEVEL SECURITY` only after ownership and migration workflows are proven.
6. Switch the Preview Render service to the non-owner runtime login only after grants and rollback credentials are verified. Keep a separate owner connection exclusively for migrations and controlled operations.
7. Monitor denied statements, application errors, tenant isolation tests, and p95 latency before proceeding to additional tables.

## Explicitly out of scope until gates pass

- Do not enable RLS on any table yet.
- Do not alter the active Render `DB_USERNAME` or password.
- Do not grant the current `neondb_owner` role to the runtime application.
- Do not set tenant context at session scope.
- Do not apply any change to Production.

## Next implementation tasks

1. Produce a machine-readable inventory of the 84 organization-keyed tables and their foreign-key relationships.
2. Implement and test transaction-local tenant context in Preview behind a feature flag, without enabling policies.
3. Provision the least-privilege Preview runtime role and verify grants.
4. Add policy migrations and cross-tenant tests in small, reversible batches.
