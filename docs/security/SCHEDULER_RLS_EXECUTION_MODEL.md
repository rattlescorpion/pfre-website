# Scheduler execution model for PostgreSQL RLS

**Status:** design proposal only. No scheduler role, credential, policy, application connection, or Production resource has been created or changed. A 2026-12-27 deployment audit also found no configured scheduler runner in the current Preview Blueprint or GitHub Actions workflows.

## Why the current scheduled CRM commands are not RLS-ready

The current `DispatchDueCrmFollowUps` and `DispatchLeaveLicenseExpiryReminders` commands are system-initiated multi-tenant workflows. They do not have an HTTP signed session, so they cannot safely call the ordinary `getTenantContext()` resolver. Their service currently discovers eligible work across organizations and then writes tenant-owned notification rows without transaction-local tenant settings.

The schema has `organizations`, `app_users`, and `organization_memberships`, but no dedicated non-human scheduler identity. An ordinary active user membership must not be silently repurposed as a system actor: that would attribute automated writes to a human and may grant the scheduler more access than necessary.

## Recommended trust boundary: separate database login for scheduled work

Use a dedicated PostgreSQL login role and a separate Laravel database connection for scheduler commands:

- Role name proposal: `omni_scheduler_runtime`.
- Role attributes: `LOGIN NOBYPASSRLS NOSUPERUSER NOCREATEDB NOCREATEROLE`.
- It must not own tenant tables, inherit the web runtime role, or be granted membership in the owner/migration role.
- Render receives a separate secret connection URL (for example `SCHEDULER_DATABASE_URL`). The ordinary web runtime continues using its existing connection. Do not read, print, or copy existing DB credentials into logs or source control.
- Scheduler commands use only the named scheduler connection. HTTP controllers and ordinary user requests must never use it.
- The scheduler role receives only the table/column privileges needed for these two commands; it receives no general write permission to contacts, properties, projects, companies, identity documents, or account/security tables.

A database role is the scheduler's authenticated principal. Do not emulate a human by creating an active `app_users` row or choosing an owner membership as the scheduler identity.

## Transaction and policy model

For each active organization discovered from the global `organizations` control-plane table:

1. Start a fresh transaction on the scheduler connection.
2. Set the organization with a transaction-local setting, e.g. `set_config('app.current_organization_id', :organization_id, true)`.
3. Run that organization's due-work discovery, recipient-membership resolution, notification inserts, and lead reminder-marker updates on the same transaction-bound connection.
4. Commit that organization's work. On failure, roll back only that organization, record a non-PII failure metric, and continue with the next organization.
5. Never retain a tenant setting after commit or rollback; do not use session-level `SET`.

For tenant tables touched by these jobs, add separate role-targeted RLS policies for `omni_scheduler_runtime`. The scheduler policy must require the row's `organization_id` to equal the transaction-local organization setting. The normal application-role policy remains based on the verified organization plus active membership context. Do not use one permissive policy that accidentally lets the scheduler role or ordinary users cross organization boundaries.

The global organization discovery query is a deliberate control-plane exception. Grant the scheduler role only the minimum columns needed (normally `organizations.id` and active status), and classify that access explicitly. If `organizations` itself is later placed behind RLS, add a narrow scheduler-only policy for active organization identifiers rather than granting a general bypass.

## Minimum grants by current command behavior

The exact grants must be generated from the final SQL/query plan and verified on a disposable Preview branch. The expected minimum access surface is:

| Table | Scheduler operation | Restriction |
|---|---|---|
| `organizations` | Read active organization IDs | Control-plane discovery only |
| `pfre_crm_leads` | Read due follow-up rows; update notification cursor columns | SELECT required columns; UPDATE only `follow_up_notified_at`, `follow_up_notified_for`, `follow_up_notified_membership_id` |
| `pfre_team_member_accounts` | Read assignee-to-membership mappings | SELECT only |
| `pfre_team_members` | Verify active team member | SELECT only |
| `organization_memberships` | Verify active recipient membership | SELECT only |
| `leave_license_agreements` | Read due agreement and assigned/creator user IDs | SELECT only |
| `properties` | Read property title for reminder copy | SELECT only `organization_id`, `id`, `title` |
| `pfre_crm_notifications` | Insert in-app reminders | INSERT only required columns; rely on tenant policy and unique idempotency constraint |

Do not apply this table as a grant script without checking the exact deployed schema, existing grants, triggers, defaults, sequences, and all SQL generated by Laravel. If inserts require sequence/function privileges, grant only those explicitly.

## Code refactor requirements

- Configure a distinct Laravel connection from `SCHEDULER_DATABASE_URL`; fail closed if it is missing. Never fall back to the ordinary web DB connection for a scheduler command after the RLS cutover.
- Refactor `CrmNotificationInbox` so each public dispatch method enumerates active organizations through the scheduler connection and processes one organization per transaction.
- Pass the transaction-bound connection into internal helpers; do not let a helper silently use the default `DB::table()` connection while an outer scheduler transaction is active.
- Keep notification idempotency keys stable and scoped by organization/resource/recipient/due instant. Preserve the unique constraint and use insert-or-ignore/upsert semantics to make retries safe.
- A failed organization must roll back its notification inserts and cursor updates without stopping other organizations.
- Do not send external SMS, email, or WhatsApp messages from these in-app reminder commands.
- Add two-organization integration tests: tenant A cannot read or write tenant B; missing organization setting returns no tenant rows; a forged/invalid setting is rejected; one tenant's failure does not roll back another tenant's committed work; repeated runs do not duplicate notifications.
- Keep backup and migration operations on their own separate identities. The scheduler role is not a backup or schema-migration role.

## Preview deployment availability (verified 2026-12-27)

- `render.yaml` declares only one Laravel `web` service. It does not declare a Render Cron Job or background worker.
- The checked-in GitHub workflows (`laravel-tests.yml`, `omni-ui-validation.yml`, and `pfre-laravel-ci.yml`) have no `schedule` trigger and do not invoke `php artisan schedule:run` or `schedule:work`.
- Consequently, the two reminder commands are defined in Laravel's Kernel but no invocation mechanism is present in the checked-in Preview deployment. Do not report these reminders as running until a runner is configured and observed executing successfully.
- Render's current Free service configuration has no Cron Job runner. A GitHub Actions runner could be evaluated as a low-cost alternative, but it would require a protected scheduler-only secret and a controlled command/API entry point; do not expose the database URL in workflow logs or source.

## Rollout order

1. Select and configure a scheduler runner for Preview, then verify its invocation and overlap/timeout behavior.
2. Create the Preview-only scheduler login role after explicit authorization; verify `rolbypassrls=false`, ownership, membership, and grants.
3. Add the separate connection and refactor commands while the scheduler feature remains disabled.
4. Test against a disposable Neon Preview branch using the scheduler role and table-by-table policies.
5. Verify idempotency, per-tenant rollback, and least-privilege grants.
6. Only then enable the Preview scheduler connection/commands. Keep Production unchanged until separately approved.

## Explicit non-actions

- No `omni_scheduler_runtime` role has been created.
- No `SCHEDULER_DATABASE_URL` secret has been added.
- No scheduler code, job schedule, RLS policy, grant, or existing database credential has been changed.
- No RLS has been enabled and the tenant-context feature flag remains disabled.

## Preview role status correction (2026-12-29)

The earlier statement that no `omni_scheduler_runtime` role exists is superseded. A Preview role with this name has since been created as a **dormant NOLOGIN privilege template**. A read-only catalog check confirms `NOLOGIN`, `NOSUPERUSER`, `NOCREATEDB`, `NOCREATEROLE`, and `NOBYPASSRLS`. Its grants are limited to the scheduler table/column surface described in the companion RLS rollout document.

This does not change the execution status:
- No password or login principal exists for this role.
- No `SCHEDULER_DATABASE_URL` connection has been configured.
- No Render Cron Job/background worker or approved free scheduler runner is configured.
- No RLS policy is enabled, so the role's column grants do not provide row-level tenant isolation.
- The user has declined paid Render Cron infrastructure; do not create paid resources.

The role remains a privilege template only. It must not be used as an application or scheduler connection until a separate Preview login, connection, per-organization transaction runner, RLS policies and two-tenant PostgreSQL tests are deliberately completed.
