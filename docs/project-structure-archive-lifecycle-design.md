# Project Structure Archive Lifecycle — schema review

## Decision requested

Review the additive schema proposal before any Preview migration is applied. This PR contains no controller, route, UI, data, or runtime behavior changes. Render does not run migrations automatically; merging this PR must not be treated as applying the schema.

## Preview schema inspection (23 Dec 2026)

Read-only inspection of Neon Preview project `nameless-morning-40071811`, branch `br-jolly-morning-bev7eorj`, database `neondb`, schema `public` confirmed:

- `project_buildings`: organization + project ownership; self-referencing parent building; project foreign key.
- `project_floors`: organization + building ownership; floor belongs to a building.
- `project_unit_configurations`: organization + project ownership; optional building and floor references.
- `properties`: organization + project/building/floor/unit-configuration references. Existing composite foreign keys protect same-tenant and same-project relationships.
- `website_audit_events`: existing organization-scoped actor/membership audit ledger.

No archive lifecycle columns currently exist on the three structure tables.

## Proposed additive columns

Add the following nullable fields to each of `project_buildings`, `project_floors`, and `project_unit_configurations`:

| Column | Purpose |
|---|---|
| `archived_at timestamptz` | Null means active; non-null means archived. |
| `archived_by_user_id uuid` | Actor who performed the current archive operation; FK to `app_users(id)`, RESTRICT on delete. |
| `archive_reason text` | Optional reason for the current archive state. |

Add an index on `(organization_id, archived_at)` for each table. The migration is additive. Its rollback refuses to remove lifecycle columns while any archived records exist; restore those records first. The migration file is included for CI validation/review only and has not been run against Neon Preview.

## Lifecycle semantics

### Archive order: children first

1. Unit configuration: block archive while any non-deleted property references it.
2. Floor: block archive while any non-deleted property references it or any active unit configuration references it.
3. Building: block archive while any non-deleted property references it, any active floor/configuration references it, or any active child building references it.
4. An archived child must not remain under an active parent? No: active parent with archived child is permitted. An archived parent must have no active children.

Existing property records remain linked and are never deleted or detached. A property already soft-archived via `is_deleted = true` does not block structure archival. A property still active blocks it.

### Restore order: parent first

- Restore a building only if its parent building (if any) is active.
- Restore a floor only if its building is active.
- Restore a unit configuration only if its project/building/floor parents are active and the existing same-tenant/same-project constraints still hold.
- Restoring clears `archived_at`, `archived_by_user_id`, and `archive_reason`. The audit ledger retains the historical archive and restore events, actors, timestamps and reasons.

### Tenant and visibility boundaries

- Derive organization and actor exclusively from authenticated `TenantContext` / resolved website tenant; never trust organization or actor IDs in request payloads.
- Scope every read and mutation by organization and the full parent chain.
- Active selectors and create/edit pickers exclude archived structures.
- Authorized detail/history views may display archived structures with a clear state.
- Cross-tenant and cross-project identifiers return 404 without disclosing whether a foreign record exists.
- Archive/restore endpoints require the existing sales-manage permission and CSRF protection.

## Relationship protection

Do not alter any existing foreign key, detach a property, cascade an archive silently, cascade-delete, or reuse `construction_status`, `availability_status`, or `project_status` as an archive flag. The current property FK constraints remain authoritative.

## Implementation plan after schema review

1. Approve and apply this additive migration to the isolated Preview branch only, after a fresh branch identity/backup check.
2. Add tenant-scoped archive/restore controller methods and explicit route permission gates.
3. Add bottom-up blocker checks using the live relationship graph, transaction/row locking to prevent races, and idempotent responses.
4. Filter archived records out of active selectors and prevent new property assignments to archived structures.
5. Add mobile-first confirmation and blocked-state UI.
6. Add integration tests for same-tenant success, cross-tenant 404, parent/child ordering, linked active properties, restore, idempotency, audit events, and relationship preservation.
7. Verify deployed Preview runtime and data; Production remains untouched.

## Safety / non-goals

- No Neon DDL or DML was executed by this PR.
- No Render deployment, Production operation, hard delete, data reset, or automatic migration.
- No changes to owner login, tenant membership, permissions, encryption keys, or backups.
