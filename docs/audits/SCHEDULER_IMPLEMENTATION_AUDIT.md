# Scheduler Inventory and Implementation Audit

**Repository branch:** `consolidate-pfre-omni`  
**Source reviewed:** `backend/laravel/app/Console/Kernel.php`  
**Audit type:** Static source inspection; not a runtime scheduler execution.

## Executive findings

- The scheduler source contains **109 schedule registrations**.
- They reference **106 distinct command names** (100 distinct `pfre:` command names).
- The Kernel docblock says **141 scheduled jobs across 26 clusters**, but the source currently contains **109 registrations across 20 labelled clusters**. The docblock is stale and should not be treated as an accurate count.
- The prior source-tree inspection found one application command implementation (`security:check`) and no matching implementations for the custom `pfre:` commands. Laravel/package-provided commands are separate and must be checked against installed packages/configuration.
- A scheduled command string is not proof that its implementation or external integration exists. No command was executed as part of this audit.

## Implementation priority guidance

1. **High-risk / protect data and compliance:** finance, payments, accounts, GST, RERA, payroll, audit, backup, data cleanup.
2. **Core brokerage operations:** lead follow-ups, site-visit reminders, property availability, booking/agreement deadlines, document expiry.
3. **Optional / integration-dependent:** WhatsApp/SMS/email delivery, Razorpay sync, geocoding, CIBIL, eSign, OTA sync, external portal sync.
4. **Enterprise modules requiring product/schema confirmation:** HRMS, leave, payroll, procurement, inventory, facilities, possession, NPS/CX.

Do not implement placeholder commands or enable external side effects until the underlying tables, tenant boundaries, permissions, idempotency rules, provider credentials, and expected business behavior are verified.

## Schedule registrations by cluster

### CRM & LEAD MANAGEMENT

| Command | Cadence | Source comment |
|---|---|---|
| `pfre:leads:score-all` | hourly() | Score and rank all active leads |
| `pfre:leads:auto-assign` | everyFifteenMinutes() | Auto-assign unassigned leads to available agents (round-robin) |
| `pfre:leads:followup-reminders` | dailyAt(config('pfre.cron.lead_followup_hour') . ':00') | Follow-up reminder notifications (WhatsApp + SMS) |
| `pfre:leads:mark-stale` | dailyAt('01:00') | Mark leads as cold/stale after inactivity |
| `pfre:leads:detect-duplicates` | dailyAt('02:00') | Duplicate lead detection & merge suggestions |
| `pfre:leads:site-visit-reminders` | hourly() | Site visit reminder 24 hours before scheduled visit |
| `pfre:leads:site-visit-reminders --window=2h` | everyThirtyMinutes() | Site visit reminder 2 hours before scheduled visit |
| `pfre:leads:source-roi-report` | weeklyOn(1, '07:00') | Lead source ROI report generation |

### PROPERTY & PROJECT MANAGEMENT

| Command | Cadence | Source comment |
|---|---|---|
| `pfre:property:sync-availability` | everyFifteenMinutes() | Sync property availability status across all units |
| `pfre:property:update-price-index` | dailyAt('06:00') | Update property price indices (market rate adjustments) |
| `pfre:project:milestone-alerts` | dailyAt('08:00') | Construction milestone progress update & alerts |
| `pfre:project:update-completion` | dailyAt('07:00') | Auto-update project completion percentages |
| `pfre:project:delay-risk-check` | weeklyOn(1, '08:30') | Project delay risk assessment |

### SALES & BOOKINGS

| Command | Cadence | Source comment |
|---|---|---|
| `pfre:bookings:expire-unpaid` | hourly() | Booking expiry checks — cancel unpaid bookings past deadline |
| `pfre:bookings:generate-schedules` | everyThirtyMinutes() | Payment schedule generation for new bookings |
| `pfre:agreements:generate-pending` | hourly() | Agreement generation for confirmed bookings |
| `pfre:agreements:registration-alerts` | dailyAt('09:00') | Registration deadline alerts (30, 7, 1 day before) |
| `pfre:sales:daily-snapshot` | dailyAt('23:30') | Sales target vs achievement daily snapshot |

### FINANCE & PAYMENTS (DEMAND NOTES / EMI)

| Command | Cadence | Source comment |
|---|---|---|
| `pfre:finance:generate-demand-notes` | monthlyOn(1, '08:00') | Generate monthly demand notes / installment notices |
| `pfre:finance:payment-reminders --days=7` | dailyAt('09:00') | Payment due reminders (7 days before due) |
| `pfre:finance:payment-reminders --days=3` | dailyAt('09:00') | Payment due reminders (3 days before due) |
| `pfre:finance:payment-reminders --days=0` | dailyAt('09:00') | Payment due reminders (day-of) |
| `pfre:finance:overdue-escalations` | dailyAt('10:00') | Overdue payment escalations |
| `pfre:finance:calculate-penalties` | dailyAt('00:30') | Interest / penalty calculation on overdue amounts |
| `pfre:finance:reconcile-emi` | dailyAt('23:00') | EMI collection reconciliation |
| `pfre:payments:razorpay-sync` | everyFifteenMinutes() | Razorpay payment status sync (check pending orders) |

### ACCOUNTS & LEDGER

| Command | Cadence | Source comment |
|---|---|---|
| `pfre:accounts:daily-closing` | dailyAt('23:45') | Daily accounts closing entries |
| `pfre:accounts:bank-reconciliation` | dailyAt('07:00') | Bank reconciliation statement |
| `pfre:accounts:aging-report` | weeklyOn(1, '07:30') | Outstanding receivables aging report |
| `pfre:accounts:trial-balance` | monthlyOn(1, '06:00') | Trial balance generation |

### GST COMPLIANCE

| Command | Cadence | Source comment |
|---|---|---|
| `pfre:gst:sync-portal-data` | dailyAt('03:00') | Sync GST data from GSTN portal |
| `pfre:gst:prepare-gstr1` | monthlyOn(1, '05:00') | Prepare GSTR-1 data (outward supplies) |
| `pfre:gst:prepare-gstr3b` | monthlyOn(1, '05:30') | Prepare GSTR-3B summary |
| `pfre:gst:filing-deadline-alerts` | dailyAt('09:00') | GST filing deadline alerts (18th / 20th of month) |
| `pfre:gst:itc-reconciliation` | monthlyOn(15, '04:00') | ITC (Input Tax Credit) reconciliation — GSTR-2A vs books |
| `pfre:gst:einvoice-pending-check` | everyThirtyMinutes() | e-Invoice status check (pending IRN generation) |

### RERA COMPLIANCE

| Command | Cadence | Source comment |
|---|---|---|
| `pfre:rera:quarterly-report` | quarterlyOn(1, '05:00') | RERA project quarterly report preparation |
| `pfre:rera:renewal-alerts` | dailyAt('09:00') | RERA registration renewal alerts |
| `pfre:rera:agent-licence-alerts` | weeklyOn(1, '09:00') | RERA agent licence expiry alerts |
| `pfre:rera:sync-complaints` | dailyAt('04:00') | Sync RERA complaint status from MahaRERA portal |
| `pfre:rera:escrow-reconciliation` | monthlyOn(5, '06:00') | RERA escrow account reconciliation |

### HRMS & ATTENDANCE

| Command | Cadence | Source comment |
|---|---|---|
| `pfre:attendance:sync` | everyFifteenMinutes() | Sync attendance from biometric / mobile app |
| `pfre:attendance:mark-absent` | dailyAt('10:30') | Mark absent for employees with no punch-in by 10:30 AM |
| `pfre:attendance:mark-halfday` | dailyAt('23:50') | Half-day auto-marking (less than 4h attendance) |
| `pfre:attendance:monthly-summary` | monthlyOn(1, '01:00') | Monthly attendance summary compilation |
| `pfre:hr:occasion-notifications` | dailyAt('08:00') | Birthday & work anniversary notifications |
| `pfre:hr:document-expiry-alerts` | weeklyOn(1, '09:00') | Employee document expiry alerts (ID, driving licence, etc.) |
| `pfre:hr:probation-alerts` | weeklyOn(1, '09:30') | Probation period tracking & confirmation alerts |

### LEAVE MANAGEMENT

| Command | Cadence | Source comment |
|---|---|---|
| `pfre:leave:credit-annual` | yearlyOn(1, 1, '00:01') | Annual leave balance credit (1st January) |
| `pfre:leave:credit-monthly` | monthlyOn(1, '00:15') | Monthly leave balance credit (CL / SL) |
| `pfre:leave:process-lapse` | yearlyOn(12, 31, '23:00') | Leave expiry / lapse processing (year end) |
| `pfre:leave:encashment-calc` | yearlyOn(3, 31, '06:00') | Leave encashment calculations (annual) |
| `pfre:leave:pending-approval-reminders` | dailyAt('10:00') | Pending leave approval reminders to managers |

### PAYROLL

| Command | Cadence | Source comment |
|---|---|---|
| `pfre:payroll:lock-attendance` | monthlyOn(config('pfre.cron.payroll_run_day') - 2, '18:00') | Lock attendance for payroll processing (25th of month) |
| `pfre:payroll:calculate` | monthlyOn(config('pfre.cron.payroll_run_day'), '22:00') | Auto-run payroll calculation |
| `pfre:payroll:generate-ecr` | monthlyOn(config('pfre.cron.payroll_run_day') + 1, '06:00') | PF ECR file generation |
| `pfre:payroll:esic-return` | monthlyOn(11, '06:00') | ESIC return data preparation |
| `pfre:payroll:pt-challan` | monthlyOn(config('pfre.cron.payroll_run_day'), '06:30') | Professional Tax challan generation (Maharashtra) |
| `pfre:payroll:tds-24q` | quarterlyOn(15, '05:00') | TDS calculation & Form 24Q preparation (quarterly) |
| `pfre:payroll:distribute-payslips` | monthlyOn(config('pfre.cron.payroll_run_day') + 2, '09:00') | Payslip distribution via WhatsApp & email |

### PROCUREMENT & INVENTORY

| Command | Cadence | Source comment |
|---|---|---|
| `pfre:inventory:low-stock-alerts` | dailyAt('08:00') | Low stock alerts for construction materials |
| `pfre:procurement:po-followup` | dailyAt('09:00') | Pending purchase order follow-ups |
| `pfre:procurement:vendor-payment-reminders` | dailyAt('09:30') | Vendor payment due reminders |
| `pfre:inventory:valuation-report` | monthlyOn(1, '05:00') | Inventory valuation report (monthly) |

### FACILITIES & MAINTENANCE

| Command | Cadence | Source comment |
|---|---|---|
| `pfre:facilities:preventive-maintenance` | dailyAt('08:00') | Preventive maintenance schedule trigger |
| `pfre:facilities:sla-breach-alerts` | everyThirtyMinutes() | Maintenance complaint SLA breach alerts |
| `pfre:facilities:utility-bill-reminders` | dailyAt('09:00') | Utility bill due date reminders (electricity, water) |
| `pfre:facilities:amc-renewal-alerts` | weeklyOn(1, '09:00') | AMC (Annual Maintenance Contract) renewal alerts |

### DOCUMENT MANAGEMENT

| Command | Cadence | Source comment |
|---|---|---|
| `pfre:documents:cleanup-temp` | dailyAt('03:00') | Clean up expired temporary files |
| `pfre:documents:expiry-alerts` | dailyAt('09:00') | Document expiry alerts (KYC docs, licences, etc.) |
| `pfre:documents:cloud-backup` | dailyAt('02:00') | Backup documents to cloud storage |

### NOTIFICATIONS & COMMUNICATIONS

| Command | Cadence | Source comment |
|---|---|---|
| `pfre:whatsapp:process-queue` | everyFiveMinutes() | Process queued WhatsApp notifications |
| `pfre:whatsapp:retry-failed` | everyThirtyMinutes() | Retry failed WhatsApp messages |
| `pfre:sms:sync-delivery-status` | everyFifteenMinutes() | SMS delivery status sync |
| `pfre:email:process-bounces` | hourly() | Email bounce processing |
| `pfre:campaigns:dispatch-scheduled` | everyFifteenMinutes() | Scheduled campaign dispatch |
| `pfre:campaigns:performance-report` | weeklyOn(1, '08:00') | Campaign performance report |

### REPORTS & ANALYTICS

| Command | Cadence | Source comment |
|---|---|---|
| `pfre:reports:daily-mis` | dailyAt(config('pfre.cron.report_generation_hour') . ':00') | Daily MIS report generation |
| `pfre:reports:weekly-sales` | weeklyOn(1, '07:00') | Weekly sales & CRM performance report |
| `pfre:reports:monthly-business` | monthlyOn(1, '06:30') | Monthly business performance report |
| `pfre:reports:collection-efficiency` | monthlyOn(1, '07:00') | Collection efficiency report |
| `pfre:reports:inventory-absorption` | weeklyOn(5, '07:00') | Inventory & absorption rate report |
| `pfre:analytics:refresh-dashboard-cache` | everyThirtyMinutes() | Dashboard cache refresh |
| `pfre:analytics:kpi-snapshot` | hourly() | KPI snapshot (for trend graphs) |

### INTEGRATIONS (External APIs)

| Command | Cadence | Source comment |
|---|---|---|
| `pfre:integrations:geocode-properties` | hourly() | Sync Google Maps geocoding for new properties |
| `pfre:integrations:ota-sync` | everyFifteenMinutes() | OTA channel manager availability sync |
| `pfre:integrations:cibil-refresh` | weeklyOn(3, '03:00') | CIBIL score refresh for active loan applicants |
| `pfre:integrations:gstn-sync` | dailyAt('04:00') | GSTN portal data sync |
| `pfre:integrations:esign-status-check` | everyThirtyMinutes() | Aadhaar eSign status check for pending documents |

### SYSTEM HEALTH & MAINTENANCE

| Command | Cadence | Source comment |
|---|---|---|
| `cache:prune-stale-tags` | hourly() | Clear expired cache entries |
| `pfre:system:clean-sessions` | dailyAt('03:30') | Clean up old session records |
| `telescope:prune --hours=72` | dailyAt('04:00') | Prune old telescope entries (dev/staging only) |
| `activitylog:clean --days=180` | monthlyOn(1, '04:30') | Prune old activity logs (keep 6 months) |
| `pfre:system:db-optimize` | weeklyOn(0, '03:00') | Database optimization (ANALYZE TABLES) |
| `pfre:system:queue-health-check` | everyFiveMinutes() | Check queue health and alert on stalled workers |
| `horizon:snapshot` | everyFiveMinutes();, dailyAt('01:00') | Laravel Horizon monitoring snapshot |
| `backup:run` | dailyAt('01:00') | Application backup (DB + storage) |
| `backup:clean` | dailyAt('01:30') | Cleanup old backups (keep 7 days) |
| `pfre:system:ssl-expiry-check` | weeklyOn(1, '08:00') | SSL certificate expiry check |

### POSSESSION & HANDOVER

| Command | Cadence | Source comment |
|---|---|---|
| `pfre:possession:checklist-status` | dailyAt('08:30') | Possession readiness checklist status update |
| `pfre:possession:oc-status-check` | weeklyOn(1, '09:00') | OC (Occupancy Certificate) status check |
| `pfre:possession:handover-reminders` | dailyAt('09:00') | Handover appointment reminders |

### CUSTOMER EXPERIENCE

| Command | Cadence | Source comment |
|---|---|---|
| `pfre:cx:post-possession-survey` | dailyAt('11:00') | Post-possession satisfaction survey dispatch |
| `pfre:cx:nps-survey` | monthlyOn(15, '10:00') | Net Promoter Score (NPS) monthly survey |
| `pfre:cx:escalation-followup` | everyThirtyMinutes() | Escalated complaint follow-up |

### AUDIT & COMPLIANCE LOGS

| Command | Cadence | Source comment |
|---|---|---|
| `pfre:audit:export-daily-log` | dailyAt('00:05') | Export daily audit log to secure archive |
| `pfre:audit:compliance-checklist` | monthlyOn(1, '09:00') | Compliance checklist reminder (monthly) |
| `pfre:audit:tds-return-alerts` | monthlyOn(10, '09:00') | TDS return deadline alerts (quarterly: 15th of month after quarter) |
| `pfre:audit:form-26as-reconcile` | quarterlyOn(1, '05:00') | Form 26AS reconciliation |

## Next engineering sequence

- [ ] Confirm the product scope and actual database schema for each module.
- [ ] Implement tenant-scoped, idempotent commands only where required.
- [ ] Add feature tests for tenant isolation, duplicate execution, date windows, and no-op behavior when provider credentials are absent.
- [ ] Add command registration/availability tests so every enabled schedule resolves to a registered command.
- [ ] Add a scheduler smoke test in CI (`schedule:list` / Artisan command discovery) without connecting to Production.
- [ ] Remove or disable only schedules proven obsolete after product review.
- [ ] Correct the Kernel docblock after the final schedule inventory is agreed.

## Limitations

This document is an inventory, not a declaration that every listed business function is approved, implemented, or operational. Cadence text is copied from the schedule chain; comments describe intended behavior but are not verified implementation behavior.


## Follow-up notification and reminder workflow inspection — 2026-11-26

A source-level inspection was performed after the HTTP tenant-isolation tests passed. This is a static code review; no scheduler command was executed and no database was changed.

### Canonical lead reminder source

- The website-facing Laravel controller writes to `pfre_crm_leads` with `organization_id`, a string UUID `id`, `follow_up_at`, `deleted_at`, and writes lead activity with the same organization ID.
- Its create/update validation accepts `follow_up_at`; this is the only verified tenant-scoped lead reminder timestamp in the inspected website-facing flow.
- Reminder queries must scope by both `organization_id` and active lead state (`deleted_at IS NULL`). A reminder must not rely on the imported legacy `followups` table or the old unscoped `leads` table.

### Existing notification implementation is not safe to reuse

- The imported `followups` migration defines bigint `lead_id` referencing the legacy `leads` table and has no `organization_id`; it cannot safely drive cross-tenant reminders.
- The imported `notifications` migration defines Laravel's polymorphic notification shape: UUID `id`, `type`, `notifiable_type`, `notifiable_id`, JSON `data`, `priority`, `category`, `read_at`, and timestamps.
- The current `App\\Services\\Shared\\NotificationService::send()` instead inserts `uuid`, integer `user_id`, `type`, `title`, `body`, `icon`, `color`, `is_read`, and `created_at`. These columns do not match the migration. The service also assumes an integer user ID, while the canonical shared identity uses UUID user IDs.
- Therefore this service cannot be used as-is for the canonical website tenant workflow. Do not wire a scheduled reminder to it or add outbound WhatsApp/email sends until the notification storage contract and recipient identity mapping are reconciled.

### Safe next implementation boundary

1. Confirm the exact Preview schema for `pfre_crm_leads`, `pfre_crm_lead_activity`, canonical user/membership tables, and any notification/outbox tables using read-only catalog inspection.
2. Decide whether in-app notifications belong in the website's existing notification store or in a new additive, organization-scoped outbox. Do not assume the imported Laravel `notifications` migration is compatible with the existing `public` schema.
3. Define recipient mapping from CRM assignee/user identifiers to canonical `app_users` and active organization membership. Reject unresolved or cross-organization recipients.
4. Add an idempotency key/unique constraint and a transactional claim/dispatch design before enabling recurring scans.
5. Add tests for due-window/time-zone semantics, duplicate scheduler execution, deleted leads, reassigned leads, inactive memberships, and organization A/B isolation.
6. Start with in-app preview-only notifications. External provider delivery remains disabled until provider credentials, consent/opt-out policy, retry/dead-letter behavior, and audit requirements are confirmed.

**Decision:** No reminder scheduler or notification sender is enabled by this inspection. The existing data and notification contracts are incompatible or incomplete for a safe tenant-scoped implementation.


### Read-only Neon Preview catalog confirmation — 2026-11-26

Target inspected: disposable Preview branch `br-jolly-morning-bev7eorj`, project `nameless-morning-40071811`, database `neondb`. Only `information_schema` catalog SELECTs were run; no row data, schema, or production branch was changed.

- `public.pfre_crm_leads.follow_up_at` is PostgreSQL `date`, not `timestamp` or `timestamptz`. The current controller accepts a generic date value, but the canonical schema stores only a calendar date. Exact appointment/reminder time and timezone cannot be represented in this column. Before implementing timed reminders, product data contract must decide whether follow-up is date-only or an additive time-zone-aware timestamp (and how existing dates are interpreted).
- `public.pfre_crm_leads.id` is varchar; `organization_id` is UUID and NOT NULL; `deleted_at` is nullable timestamp. The lead activity table also has varchar `lead_id` and UUID `organization_id`.
- `public.pfre_crm_lead_activity` has an FK to `pfre_crm_leads(id)` and a separate FK from `organization_id` to `organizations(id)`; the catalog result did not show a composite FK enforcing that the lead and activity organization IDs match. Application writes/reads must continue to scope both fields, and a future composite constraint requires a duplicate/mismatch audit first.
- The inspected `public` and `pfre_omni` schemas returned no `notifications` or `notification_outbox` table. The legacy Laravel migration is therefore not evidence of a notification table in the target Preview schema.
- Canonical `app_users.id` and `organization_memberships.user_id` are UUIDs; the imported `NotificationService` integer recipient assumption is incompatible.

**Updated implementation decision:** the next safe engineering step is a product/schema decision for date-only versus timed follow-up, followed by a reviewed additive Preview-only design for notification persistence and recipient mapping. No scheduled notification sender should be enabled until those decisions and idempotency/tenant-isolation tests are complete.


## CRM follow-up date/time decision and Preview implementation — 2026-11-26

**Product decision confirmed:** PFRE CRM follow-ups require both date and time.

- Added `public.pfre_crm_leads.follow_up_at_time timestamptz NULL` to the disposable Neon Preview branch only. The migration is additive; existing `follow_up_at date` values are retained unchanged, with no invented time assigned to historical records.
- Added source migration `database/neon/preview-only/003_crm_lead_follow_up_datetime.sql`.
- Updated the website-facing Laravel lead API to accept an ISO-8601 follow-up instant with offset, store the instant in UTC, and maintain the legacy calendar date in Asia/Kolkata.
- Updated the CRM lead repository to return the new timestamp.
- Updated the CRM lead-entry form to capture date and time; lead table and CSV export display the time in Asia/Kolkata (IST).
- Added feature coverage for UTC instant conversion, Indian calendar date preservation and clearing a follow-up.
- Added the new column to the HTTP and repository test fixtures.

**Preview schema verification:** catalog query confirms `follow_up_at` remains nullable `date` and `follow_up_at_time` is nullable `timestamp with time zone`. No production database was touched.

**Validation status:** PHP syntax validation passed on commit `11d9b5ff54776fb92df740a77f0ad1160844aced`, but its Laravel test workflow failed because the HTTP test fixture did not yet include the new timestamp column. The fixture was corrected in commit `cfdb7cd14167b9310ac7838c3a8c32b16127bc55`; its separate Laravel backend test workflow passed. A further repository test fixture was aligned in commit `f5d3f64cdc07d184e2e8b9f54876d60a499976a6`. The full CI workflow for the latest head is still running; do not treat the feature as fully validated until it completes.

**Remaining reminder work:** implement an organization-scoped, idempotent in-app notification/outbox contract and scheduler. The legacy Laravel notification service still expects integer user IDs and incompatible columns; the canonical identity uses UUIDs. Do not enable WhatsApp/email delivery until recipient mapping, consent, provider credentials, retry and audit controls are implemented.


### Recipient mapping remains a release gate

A read-only Preview catalog inspection confirmed that `pfre_team_members` has a tenant-scoped bigint ID and email, while canonical `app_users` and `organization_memberships` use UUIDs. The team-member table has no canonical `app_user_id` / membership foreign key. Do not treat matching email addresses as an authorization link or automatically deliver a private lead reminder to an account based on email equality. A deliberate, auditable team-member-to-account mapping is required before per-user notifications can be dispatched. An organization-level inbox is a possible interim design, subject to permissions and product review.


## Tenant-safe CRM notification foundation — 2026-11-26

- Added preview-only SQL `database/neon/preview-only/004_crm_notification_identity_and_inbox.sql`.
- Added `pfre_team_member_accounts`: explicit organization-scoped mapping from a numeric team-directory member to an authenticated UUID membership. Composite foreign keys prevent cross-organization links; unique constraints prevent one account or directory member being linked twice in one organization.
- Added `pfre_crm_notifications`: in-app inbox rows scoped to an organization and recipient membership. A unique key on organization + recipient + idempotency key prevents duplicate reminders.
- Applied the additive schema to the disposable Neon Preview branch and verified both table definitions. Production was not changed.
- Added `App\\Services\\Crm\\CrmNotificationInbox` with guarded account linking, current-assignee validation, idempotent reminder creation, recipient-scoped listing and mark-read operations.
- Added feature tests for cross-tenant mapping rejection, duplicate suppression, recipient isolation and mark-read ownership.

**API foundation now added:** `GET /api/website/v1/crm/notifications` and `PATCH /api/website/v1/crm/notifications/{notificationId}/read` are protected by `crm.view` and derive the recipient membership from the authenticated tenant middleware. `POST /api/website/v1/crm/team-member-accounts` is protected by `employees.manage`; it accepts a team-member ID and membership ID but derives organization and linking actor from the authenticated tenant context. The CRM page now includes a notification inbox panel wired to these endpoints. The dispatcher now uses a zero-advance default: it creates an in-app reminder when the scheduled follow-up becomes due. The scheduler polls every minute; this is a due-time reminder, not an advance reminder. The service rechecks the current assignment and exact follow-up instant to avoid stale reminders.


**Deployment update — 2026-11-26:** the CRM notification API, route registrations and CRM-page inbox panel were deployed to the Render Preview service. Render deployment `dep-dc454h4r06ts73c40450` for commit `6a077c61a897d2249f083b8c0a89e00c57d299b9` reached `live`. Vercel deployment for the same commit also reported success. The Laravel backend test suite passed on the preceding service implementation commit `8c12a631c2b65073b99e37c97fc15a46324bf829`; a fresh full test run after the final controller/route/UI additions has not yet been confirmed.


## Due-time CRM follow-up dispatcher — 2026-11-26

- Added Artisan command `pfre:crm:dispatch-due-followups --limit=500`.
- Added a one-minute Laravel scheduler registration in `app/Console/Kernel.php`.
- Default behavior is zero advance offset: create the in-app inbox item when `follow_up_at_time` is due (the scheduler polls every minute). The follow-up timestamp is stored in UTC and the CRM UI displays IST.
- Only active, non-deleted leads outside the `closed` and `lost` stages are eligible.
- The dispatcher joins the explicit team-member/account mapping and active organization membership. It does not guess a recipient from email.
- It rechecks the exact follow-up instant and current assignment before insert. A unique idempotency key plus a not-exists check prevents duplicate inbox rows and prevents old reminders from monopolizing the 500-row batch.
- No external email, WhatsApp or SMS is sent.

**Operational gate:** Laravel's scheduler registration is code only. The current Render Preview web service has no verified `schedule:run` runner / cron trigger configured. Do not claim scheduled reminders are firing until a scheduler runner is configured and observed. The existing Render service's environment variables must not be copied into a new cron service by exposing secrets in chat. Configure a secure scheduler execution path in Render using the existing private environment configuration, then test with a disposable Preview lead and verify exactly one inbox row. Production remains untouched.


**Dispatcher test correction:** CI exposed a missing `stage` field in the SQLite test fixture and then a timestamp-format mismatch in a cross-database anti-join. The implementation was changed to track the exact notified follow-up instant and recipient membership on each lead. A new Preview-only migration adds those cursor fields. The updated dispatcher test is being rerun; do not treat the dispatcher as fully validated until the latest CI run passes.
