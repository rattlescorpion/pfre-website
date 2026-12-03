# PFRE identity-document security rollout

Date: 2026-12-02
Branch: `consolidate-pfre-omni`
Environment: Preview and Production database schema migration completed on 2026-12-02. Application feature activation remains pending.

## Verified Preview schema

Preview and Production both contain `contact_identity_documents` with a `bytea` encrypted-number column, masked-number column, organization ID, contact ID, document type, status and attachment reference. Both now enforce a composite `(organization_id, contact_id)` foreign key to `contacts(organization_id,id)`. The dedicated access-event table also enforces tenant-scoped references to contacts, documents and memberships.

The canonical `website_audit_events` table records general tenant/user/membership request metadata. The new `contact_identity_document_access_events` table provides a separate sensitive-document audit trail and has database triggers that reject UPDATE, DELETE, and TRUNCATE.

## Migration files and applied database change

- `db/migrations/drafts/20261202_identity_document_tenant_audit.sql`
- `db/migrations/drafts/20261202_identity_document_tenant_audit.down.sql`

The forward migration:
1. Preflights existing document/contact organization consistency and aborts if any orphan or cross-organization reference exists.
2. Adds a composite unique key for identity-document IDs within an organization.
3. Replaces the single-column contact reference with a composite `(organization_id, contact_id)` foreign key.
4. Creates `contact_identity_document_access_events`, tenant-scoped to the contact, document, actor, and active membership.
5. Requires a stated purpose for reveal/export actions.
6. Explicitly excludes identity numbers, ciphertext, and raw request bodies from audit data.

The rollback restores the prior single-column cascading contact foreign key. Review retention and dependent application code before using it. The shared contacts composite unique index is intentionally retained by rollback because Preview already had it before this migration.

## Application controls required before activation

1. Use a dedicated identity-document API/service; do not place document numbers in the general Contacts API payload or `contacts.raw_json`.
2. Resolve the authenticated principal and active organization from the signed session/database membership. Never accept organization, user, or membership IDs from the request body as authority.
3. Scope every document lookup and mutation by both `organization_id` and document/contact ID.
4. Require dedicated permissions for masked view, reveal, create/update, delete, and export. Reveal/export must also require a purpose/reason and be rate-limited. Reveal is capped at five successful reveals per active membership in a rolling ten-minute window; the database transaction lock serializes concurrent attempts.
5. Decrypt only after authorization and tenant-scoped lookup. Return the plaintext only in a no-store response to an authorized caller; never log it.
6. Write an immutable access event for every successful create, masked-list view, and reveal. These audit writes are transactionally coupled to the corresponding operation. Permission-denied attempts are recorded when the referenced contact is valid and tenant-scoped; rate-limited reveal attempts are recorded as denied events. Export operations remain follow-up work.
7. Keep masked numbers as the default representation. Do not include encrypted bytes in API responses.
8. Fail closed with a service-unavailable response while `PFRE_IDENTITY_ENCRYPTION_KEY` is absent or invalid. Do not fall back to plaintext.
9. Plan key rotation with key-version metadata and a controlled re-encryption job before long-term production use.

## Current activation status

- Encryption primitive and unit tests: implemented.
- Plaintext identity-number guard on general contact writes: implemented and covered by tests.
- Existing identity-document schema: verified in Preview and Production.
- Tenant-safe identity-document FK, dedicated access-audit table, and immutable audit trigger: applied and verified in Preview and Production.
- Tenant-scoped identity-document API handler: implemented for masked listing, encrypted create, and audited reveal; routed through the existing Contacts serverless function to preserve the Vercel function limit.
- Reveal throttling: five successful reveals per membership per rolling ten minutes, serialized with a PostgreSQL transaction advisory lock; excess attempts return HTTP 429 and are audit logged.
- Denied-access audit: permission-denied attempts are recorded when the submitted contact belongs to the active tenant; no document number or ciphertext is stored in the event.
- Dedicated owner-only permissions: added in Preview and Production for masked view, reveal, manage, and export.
- Application-level reveal and create remain fail-closed until the encryption key is configured. Production API activation additionally requires explicit feature flags.
- `PFRE_IDENTITY_ENCRYPTION_KEY`: owner will configure later from a laptop/desktop. No key is requested or stored here.
- Production: schema migration applied after a manual Neon snapshot. Snapshot: `pfre-production-pre-identity-doc-migration-2026-12-02`.

The approved migration is already applied to Preview and Production. Do not reapply it. Use the rollback only after a separate explicit rollback decision and review of audit-retention implications.


## Applied migration verification

The migration was applied transactionally to both:
- Preview branch `pfre-unified-preview-2026-11-19` (`br-jolly-morning-bev7eorj`)
- Production default branch `production` (`br-solitary-butterfly-becwuzor`)

Before Production changes, a manual snapshot was created:
- `pfre-production-pre-identity-doc-migration-2026-12-02`

Read-only post-migration checks passed in both branches:
- `contact_identity_document_access_events` exists.
- Tenant-scoped unique indexes exist for contacts and identity documents.
- Composite tenant contact foreign key exists exactly once.
- Four foreign keys exist on the dedicated access audit table.
- Identity document row count: 0.
- Audit event row count: 0.
- Cross-tenant/orphan identity-document reference count: 0.

Production initially lacked the composite unique index on `contacts(organization_id,id)`. The first attempt was rolled back atomically. The migration was amended to create that index, a duplicate-key preflight returned zero, and the full transaction then succeeded.

This was a database migration only. The Production application branch was not deployed or switched over. Keep the general Contacts API plaintext guard active until the application changes are merged, the encryption key is configured, and the feature flags are deliberately enabled.

## Application integration progress

Code added on `consolidate-pfre-omni`:
- `lib/contact-identity-documents-handler.js`: tenant-scoped masked listing, encrypted document creation, purpose-required reveal, membership revalidation, and transactional access audit events.
- `api/contacts.js` and `vercel.json`: expose `/api/contact-identity-documents` through the existing Contacts serverless function; Production additionally requires `PFRE_SAAS_TENANT_AUTH_ENABLED=true` and `PFRE_IDENTITY_DOCUMENTS_ENABLED=true`.
- `tests/contact-identity-documents-handler.test.js`: payload validation tests.
- `db/migrations/drafts/20261202_contact_identity_document_permissions.sql` and rollback: dedicated permissions; currently granted only to the owner role.

The API never returns ciphertext. Masked listing does not require the encryption key. Create and reveal fail closed when `PFRE_IDENTITY_ENCRYPTION_KEY` is absent or invalid. Reveal requires a purpose and writes its audit event in the same transaction. No identity-document API has been enabled in Production because the application changes are still on the unmerged feature branch and the required Production feature flags/key are not configured.

The GitHub Actions workflow now includes the identity-document payload validation test. Do not merge PR #4 until the full CI run and branch-divergence review are complete.


The audit-event table's immutable triggers are present in both environments. They reject UPDATE, DELETE, and TRUNCATE operations at the database layer; privileged database owners can still alter schema or disable triggers, so production database access must remain restricted.
