# Scheduler command audit

**Audit date:** 2026-12-28  
**Scope:** Laravel Preview branch `omni-contacts-csv-import-2026-12-18`

## Finding

The previous `App\\Console\\Kernel` declared 141 scheduled entries across 26 clusters, but the registered command directory contains only these four command classes:

- `DispatchDueCrmFollowUps` — `pfre:crm:dispatch-due-followups`
- `DispatchLeaveLicenseExpiryReminders` — `pfre:crm:leave-license-expiry-reminders`
- `SafeBackupCommand` — `pfre:backup:safe {operation=run}`
- `SecurityCheck` — `security:check`

Laravel's built-in/package commands such as `cache:prune-stale-tags`, `telescope:prune`, `activitylog:clean`, and `horizon:snapshot` are not evidence that the corresponding Omni business workflows exist. The old schedule also referenced many `pfre:*` commands for CRM, property, project, finance, GST, RERA, HR, payroll, inventory, documents, messaging, analytics, integrations and compliance that are not implemented in the command directory.

## Safe schedule

The Preview schedule now contains only the two implemented CRM reminder commands:

| Command | Cadence | Time zone | Effect |
|---|---|---|---|
| `pfre:crm:dispatch-due-followups --limit=500` | Every minute | Asia/Kolkata | Tenant-scoped in-app reminders |
| `pfre:crm:leave-license-expiry-reminders --limit=500` | Daily 09:10 | Asia/Kolkata | Tenant-scoped in-app expiry reminders |

The three existing backup operations remain registered but guarded by `backup.scheduler_enabled`, which must remain false until S3 credentials, direct Neon DB access, backup/restore verification and a durable runner are ready. No backup command was executed by this audit.

## Work still required

1. Implement each business command with tenant scoping, idempotency, bounded batches, structured logs and tests before scheduling it.
2. Classify external side effects (SMS, WhatsApp, payment gateways, GSTN/MahaRERA and other portals) and require explicit integration configuration; never infer credentials or enable dispatch automatically.
3. Add tests that assert every scheduled command is registered and that all scheduled entries belong to an allow-list of implemented commands.
4. Establish a reliable runner that invokes `php artisan schedule:run` every minute. No Render Cron Job/worker or GitHub scheduled workflow was provisioned in this change.
5. The two reminder dispatchers enumerate active organization IDs from the global `organizations` registry, then run each tenant's reads and writes in a separate database transaction. PostgreSQL sets `app.current_organization_id` with transaction-local `set_config(..., true)` before tenant-owned queries; SQLite test connections use the same transaction boundary without PostgreSQL GUCs.
6. A Preview-only, non-login role named `omni_scheduler_runtime` has been created on Neon Preview with column-level SELECT/INSERT/UPDATE grants limited to the two reminder workflows. It is `NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS NOLOGIN`; it has no credential and cannot authenticate. Permission metadata checks confirmed that it cannot delete leads, update notifications, or read lead notes. Its grants are a dormant privilege template, not an operational scheduler credential.
6. Treat `organizations` as a narrowly readable scheduler bootstrap registry if RLS is introduced. Do not apply tenant RLS to that registry without replacing discovery with a controlled security-definer function or another explicitly reviewed mechanism. The scheduler role must not receive broad access to tenant business tables for discovery.
7. Add PostgreSQL integration tests proving the GUC is set and cleared on pooled connections, plus rollback/isolation tests under the actual scheduler role. Existing SQLite cross-organization tests do not prove PostgreSQL RLS enforcement.
8. Only after the runner and verified PostgreSQL query graph are known, provision `omni_scheduler_runtime` with least-privilege grants. Do not use the owner/migration role as the scheduler credential.
9. Keep RLS disabled until transaction-local tenant context and all scheduled/background command paths are covered by cross-tenant integration tests.

## Operational status

- RLS: disabled.
- HTTP tenant-context feature flag: off; scheduler dispatch uses the dedicated transaction-local context helper.
- Backup scheduler: disabled.
- Durable scheduler runner: not configured; Render Preview has no Cron Job/worker and no GitHub Actions scheduler credential is provisioned.
- `omni_scheduler_runtime`: created on Neon Preview as a non-login role with narrow column-level grants; no password, login principal or runner connection is configured.
- Production: unchanged.


## Validation correction

The first PR CI attempt exposed an escaped namespace typo in `app/Console/Kernel.php`. The namespace/imports have been corrected in the latest commit. The follow-up CI run must pass before merging. Backup schedule gating uses `BACKUP_SCHEDULER_ENABLED` and defaults to false.
