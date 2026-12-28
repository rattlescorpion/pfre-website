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
5. Only after the runner and job requirements are known, provision `omni_scheduler_runtime` with least-privilege grants. Do not use the owner/migration role as the scheduler credential.
6. Keep RLS disabled until transaction-local tenant context and all scheduled/background command paths are covered by cross-tenant integration tests.

## Operational status

- RLS: disabled.
- Tenant-context feature flag: off.
- Backup scheduler: disabled.
- Durable scheduler runner: not configured.
- Production: unchanged.


## Validation correction

The first PR CI attempt exposed an escaped namespace typo in `app/Console/Kernel.php`. The namespace/imports have been corrected in the latest commit. The follow-up CI run must pass before merging. Backup schedule gating uses `BACKUP_SCHEDULER_ENABLED` and defaults to false.
