# Production / Preview Schema Reconciliation — 2026-12-12

## Scope

Read-only inventory of the Neon projects and the Render preview service. No database rows, schemas, credentials, or deployments were changed during this audit.

## Confirmed Neon project identities

| Environment | Neon project | Branch | Public application schema |
|---|---|---|---|
| Production | `pfre-production` (`spring-surf-95212426`) | `production` (`br-rough-shape-b5wlkrbs`) | Only `contacts`, `properties` |
| Preview | `pfre-preview` (`nameless-morning-40071811`) | `production` (`br-solitary-butterfly-becwuzor`) | Omni core tables; not the full working branch schema |
| Preview working branch | same Preview project | `pfre-unified-preview-2026-11-19` (`br-jolly-morning-bev7eorj`) | Extended Omni schema including Leave & License and import/provenance tables |

The Production project's current default branch inventory contains only two tables in the `public` schema. `leave_license_payments` and the Omni CRM/organization tables are absent. The Preview project's branches are distinct from the actual Production Neon project; their similarly named branches must not be treated as evidence that Production contains the Preview schema.

## Production legacy baseline

Read-only counts on the actual Production default branch:

| Table | Rows | Columns |
|---|---:|---:|
| `public.contacts` | 0 | 22 |
| `public.properties` | 4 | 39 |

A disposable rehearsal branch was created from the actual Production default branch: `omni-prod-migration-rehearsal-2026-12-12` (`br-old-king-b5kfx1w6`). A read-only check on that branch confirmed the same baseline counts (0 contacts, 4 properties) and no migration ledger. This branch is isolated from the Production default branch; no schema or row changes have been made on it yet. A first rehearsal must establish and validate a migration baseline there before any application migration is executed.\n\nThe Production database has no `public.migrations` table. The current legacy `contacts` table stores contact names, phone/email, address, notes and PAN in a flat row. The legacy `properties` table stores listing fields such as title, intent, locality, price, area, images and amenities. Neither table has a canonical Omni organization/tenant relationship in the inspected schema; the legacy properties table also has no Project foreign-key relationship.

This is a materially different starting point from the Preview schema. A migration must preserve the four existing property records, map legacy property fields deliberately, and decide how tenant/organization ownership is established. Do not assume zero Production contacts means the migration can simply discard or replace the legacy contact table.

## Preview schema inventory

The Preview working branch contains the Omni organization and membership model, normalized Contact 360 tables, CRM leads, team members/accounts, Companies, Projects, project buildings/floors/unit configurations, Properties and address links, Leave & License agreements/parties/documents/events/payments, import/provenance tables, and Neon Auth tables.

The Preview default branch and working branch differ. The Leave & License tables were confirmed on the working branch; they were not present in the actual Production project. This inventory is not migration authorization and does not imply every Preview table is production-ready.

## Render preview service alignment

The Render service `pfre-laravel-preview` is configured to build from branch `consolidate-pfre-omni` with automatic deploy on commit. Its latest observed live deployment was commit `b4b6afcf380da35eea4254ce5bd31e55842a6606` (2026-12-10), while the Omni schema-contract PR branch had advanced to `ce8a1324e2c5b6aaae2fc5531fb031a236e43af2` (2026-12-12) at the time of the audit.

The successful GitHub CI run for a PR head does not mean Render is running that PR head. Do not change the Render service branch or trigger a deployment until the intended preview release target and database connection are confirmed.

## Required release gates

1. Confirm whether Production is intentionally still the two-table legacy database or whether another Production Neon project/branch is intended.
2. Define the migration and ownership mapping for the four legacy property records and the flat contacts schema.
3. Establish a migration ledger/baseline on a disposable branch, then rehearse the complete migration from the actual Production baseline; do not copy Preview data or infer a baseline from Preview.
4. Audit Production payment rows only after canonical Leave & License tables exist; then validate paid rows missing `paid_at`.
5. Confirm whether Render preview should deploy the PR branch or retain `consolidate-pfre-omni`; verify its database target before changing branch/deploy settings.
6. Configure durable private object storage and verify the encryption key/rotation process before enabling sensitive import or document workflows.
7. Keep Production schema/data mutations and Production deployment blocked until the above gates are reviewed and explicitly approved.

## Audit conclusion

The Production payment audit was blocked because the payment table does not exist in the actual Production project. The discrepancy is traced to a project-level separation between the two-table legacy Production project and the richer Preview project. The next task is to design and rehearse a safe legacy-to-Omni Production baseline migration, not to apply the Preview migration set blindly.
