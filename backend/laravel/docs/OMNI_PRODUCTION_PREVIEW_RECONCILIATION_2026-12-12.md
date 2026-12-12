# Production / Preview Schema Reconciliation — 2026-12-12

## Scope

Read-only inventory of the Neon projects and the Render preview service. No database rows, schemas, credentials, or deployments were changed during this audit.

## Confirmed Neon project identities

| Environment | Neon project | Default branch | Public application tables observed |
|---|---|---|---|
| Production | `pfre-production` (`spring-surf-95212426`) | `production` (`br-rough-shape-b5wlkrbs`) | `contacts`, `properties` |
| Preview | `pfre-preview` (`nameless-morning-40071811`) | `production` (`br-solitary-butterfly-becwuzor`) | Omni schema described below |
| Preview working branch | same Preview project | `pfre-unified-preview-2026-11-19` (`br-jolly-morning-bev7eorj`) | Omni schema described below |

The Production project's current default branch inventory contains only two tables in the `public` schema. In particular, `leave_license_payments` and the Omni CRM/organization tables are absent. Therefore, payment-record audits and migration readiness checks for those tables cannot be performed against this Production schema until the intended Production database architecture is provisioned and verified.

The Preview project's `production` default branch and `pfre-unified-preview-2026-11-19` branch are distinct from the actual Production Neon project. Their similarly named branches must not be treated as evidence that the Production project contains the Preview schema.

## Preview schema inventory

The Preview default branch contains the Omni organization, membership, permissions, contact normalization, CRM leads, team members, projects, project structures, properties, address and redevelopment tables, plus Neon Auth tables. The working Preview branch was previously used for Omni implementation and validation.

This inventory is not a migration authorization and does not imply that all Preview tables are ready for Production.

## Render preview service alignment

The Render service `pfre-laravel-preview` is configured to build from branch `consolidate-pfre-omni` with automatic deploy on commit. Its latest observed live deployment was commit `b4b6afcf380da35eea4254ce5bd31e55842a6606` (2026-12-10), while the Omni schema-contract PR branch `omni-schema-contract-2026-12-11` had advanced to `ce8a1324e2c5b6aaae2fc5531fb031a236e43af2` (2026-12-12).

Thus, the successful GitHub CI run for the PR head does not mean the Render preview service is running that PR head. Do not change the Render service branch or trigger a deployment until the intended preview release target and database connection are confirmed.

## Required release gates

1. Confirm whether Production is intentionally still the two-table legacy database or whether a different Production Neon project/branch is intended.
2. Approve and rehearse a complete schema migration path from the actual Production baseline; do not copy Preview data or infer a baseline from Preview.
3. Establish a migration ledger/baseline and reconcile existing Production contacts/properties before any migration.
4. Audit real Production payment rows only after the canonical Leave & License tables exist; then validate paid rows missing `paid_at`.
5. Confirm Render preview should deploy the PR branch or retain `consolidate-pfre-omni`; verify its database target before changing branch/deploy settings.
6. Configure durable private object storage and verify the encryption key/rotation process before enabling sensitive import or document workflows.
7. Keep Production schema/data mutations and Production deployment blocked until the above gates are reviewed and explicitly approved.

## Audit conclusion

The previous Production payment audit was blocked because the queried table does not exist in the actual Production project. The discrepancy is now traced to a project-level separation between the two-table Production project and the richer Preview project. The next work must be Production architecture/baseline reconciliation, not a blind payment-table migration.
