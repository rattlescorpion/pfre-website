# Omni Task 360° — canonical design proposal

Status: design only. No task tables, migrations, data imports, or routes are created by this document.

## Why the legacy task module is blocked

The Laravel task controller is not registered in the current web/API routes. Its request and repository target the legacy `tasks`, `employees`, `leads`, `properties` and `users` assumptions, and the April 2026 migration disagrees with those same code paths. Canonical Neon Preview has no task table. The old implementation must remain isolated.

## Design goals

- Every task belongs to exactly one `organization_id`.
- A task may relate to one or more canonical Omni records without duplicating those records.
- A team member is the work assignee; a login account is an access/notification identity. These are not interchangeable.
- Assignment, reassignment, completion, cancellation and reminder delivery are auditable.
- Tasks and reminders must not leak across organizations.
- Soft archive preserves operational history.
- A reminder is an outbox job, not an external notification sent inside a database transaction.

## Proposed aggregate and supporting tables

Use new `omni_*` names to avoid colliding with the legacy `tasks` table.

### 1. `omni_tasks`

Suggested fields:
- `id uuid primary key`, `organization_id uuid not null`, unique `(organization_id, id)`.
- `title`, `description`, `task_type` (call, meeting, visit, follow_up, document, registration, payment, other).
- `status` (pending, in_progress, blocked, completed, cancelled).
- `priority` (low, medium, high, urgent).
- `starts_at timestamptz null`, `due_at timestamptz null`, `completed_at timestamptz null`, `cancelled_at timestamptz null`.
- `created_by_membership_id uuid null`, `updated_by_membership_id uuid null`.
- `created_at`, `updated_at`, `archived_at timestamptz null`, `archive_reason text null`.

Tenant composite FKs should bind membership references through `(organization_id, membership_id)`. Store timestamps in UTC; display using `organizations.timezone` (Preview currently defaults to `Asia/Kolkata`, but each tenant may configure its own timezone).

### 2. `omni_task_assignments`

Supports owner, co-assignee and follower roles without treating an account as the employee:
- `organization_id`, `task_id`, `team_member_id bigint`, optional `membership_id uuid`, `assignment_role`, `assigned_by_membership_id`, `assigned_at`, `accepted_at`, `completed_at`, `removed_at`.
- Unique active assignment per `(organization_id, task_id, team_member_id, assignment_role)`.
- Composite FKs to `omni_tasks(organization_id,id)`, `pfre_team_members(organization_id,id)`, and `organization_memberships(organization_id,id)`.
- If `membership_id` is supplied, verify that `pfre_team_member_accounts` maps that exact membership to that exact team member in the same organization.

### 3. `omni_task_entity_links`

Allows one task to relate to multiple business records:
- `organization_id`, `task_id`, `entity_type`, `entity_id`, `relationship_role`, `created_at`.
- Initial allowed entity types: `contact`, `lead`, `project`, `property`; extend only after the target module has a canonical repository.
- Because the targets have different ID types and schemas, the write service must validate each target exists under the same `organization_id` inside the transaction. Do not accept arbitrary table names or browser-supplied tenant IDs.
- Unique `(organization_id, task_id, entity_type, entity_id, relationship_role)`.
- If stronger database-level target integrity is required, introduce typed link tables or explicit composite unique constraints on target tables in a separately reviewed migration; do not claim a polymorphic FK exists.

### 4. `omni_task_events`

Append-only audit timeline:
- `organization_id`, `task_id`, `event_type`, `title`, `description`, `actor_membership_id`, `occurred_at`, `metadata jsonb` with a strict allowlist.
- Events for create, assignment, reassignment, status/priority/due-date changes, comments, completion, cancellation and archive.
- Never store secrets, PAN, identity document contents or full imported contact payloads in event metadata.

### 5. `omni_task_reminders` and transactional outbox

- `organization_id`, `task_id`, `recipient_team_member_id`, optional `recipient_membership_id`, `channel` (in_app, email, whatsapp), `scheduled_at`, `status` (pending, processing, sent, failed, cancelled), `attempt_count`, `sent_at`, `last_error_code`, unique `idempotency_key`.
- Insert reminder/outbox rows in the same transaction as task scheduling or due-date changes.
- A worker claims due rows safely, sends through approved connectors, and records outcomes. WhatsApp delivery requires an authorized connected provider and compliant opt-in/template handling; do not silently send from a personal number.
- Recalculate/cancel obsolete reminders when due date, assignee or task status changes.

## Authorization model

Register explicit permission keys in the existing `permissions` and `role_permissions` model, at minimum:
- `tasks.view`, `tasks.create`, `tasks.update`, `tasks.assign`, `tasks.complete`, `tasks.archive`.
- Add scoped policies for own tasks, assigned team, department and organization-wide administration. Do not assume `crm.view` implies task access.
- Every read/write derives organization scope from `TenantContext`. Reject any payload `organization_id` or mismatched assignment.
- A team member without a linked active organization membership can still be assigned work, but cannot authenticate or receive account notifications until linked.

## Lifecycle and validation rules

- Completed tasks require `completed_at`; reopening clears it and records an event.
- Cancelled tasks require a cancellation reason and retain prior assignments/events.
- Archived tasks are hidden from normal lists but retained for audit and restore policy.
- Due dates in the past may be allowed for imported/backfilled tasks under a separate permission; ordinary user-created tasks should validate according to UI policy.
- Recurrence, dependencies, external calendar sync and bulk task import are out of initial scope.
- Contact/lead/project/property links are validated in the same transaction and must not cross organizations.
- Reminder idempotency is based on task, recipient, channel, scheduled instant and reminder kind.

## Implementation sequence and release gates

1. Approve this model and permission semantics.
2. Confirm ID types, organization timezone source, team assignment policy and task visibility scope.
3. Write PostgreSQL DDL with composite tenant FKs, checks, indexes and reversible migrations.
4. Test migrations twice on a disposable Neon branch; do not use Production for schema validation.
5. Implement tenant-scoped repositories and command services; no direct controller SQL.
6. Add feature tests for cross-tenant reads/writes, assignments, task links, status transitions, soft archive, outbox idempotency and reminder retry.
7. Add UI/API routes only after permission middleware and tests pass.
8. Backfill legacy task data only after a source-to-target mapping and orphan report are reviewed. Never run the April 2026 `create_tasks_table` migration on canonical Neon.

## Explicit non-actions

This document does not create or rename any table, does not run a migration, does not enable old task routes, and does not deploy to Render/Vercel Production.
