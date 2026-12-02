# PFRE identity-document security rollout

Date: 2026-12-02
Branch: `consolidate-pfre-omni`
Environment: Preview-only planning; no schema changes applied by this document.

## Verified Preview schema

The Preview database contains `contact_identity_documents` with a `bytea` encrypted-number column, masked-number column, organization ID, contact ID, document type, status and attachment reference. The table currently has a single-column foreign key from `contact_id` to `contacts(id)`, plus a separate organization foreign key.

The `contacts` table has a unique key on `(organization_id, id)`. The identity-document table does not yet have a composite contact foreign key. This means the database constraints do not currently enforce that the referenced contact belongs to the same organization as the document row. Application-level tenant scoping remains essential; a database-level composite constraint should be added before enabling document operations.

The canonical `website_audit_events` table records tenant/user/membership and request metadata, but its general request audit is not a substitute for a dedicated sensitive-document access trail.

## New migration drafts

- `db/migrations/drafts/20261202_identity_document_tenant_audit.sql`
- `db/migrations/drafts/20261202_identity_document_tenant_audit.down.sql`

The forward draft:
1. Preflights existing document/contact organization consistency and aborts if any orphan or cross-organization reference exists.
2. Adds a composite unique key for identity-document IDs within an organization.
3. Replaces the single-column contact reference with a composite `(organization_id, contact_id)` foreign key.
4. Creates `contact_identity_document_access_events`, tenant-scoped to the contact, document, actor, and active membership.
5. Requires a stated purpose for reveal/export actions.
6. Explicitly excludes identity numbers, ciphertext, and raw request bodies from audit data.

The rollback restores the prior single-column cascading contact foreign key. Review retention and dependent application code before using it.

## Application controls required before activation

1. Use a dedicated identity-document API/service; do not place document numbers in the general Contacts API payload or `contacts.raw_json`.
2. Resolve the authenticated principal and active organization from the signed session/database membership. Never accept organization, user, or membership IDs from the request body as authority.
3. Scope every document lookup and mutation by both `organization_id` and document/contact ID.
4. Require dedicated permissions for masked view, reveal, create/update, delete, and export. Reveal/export must also require a purpose/reason and be rate-limited.
5. Decrypt only after authorization and tenant-scoped lookup. Return the plaintext only in a no-store response to an authorized caller; never log it.
6. Write an append-only access event for every successful reveal/export and denied attempt where the actor is authenticated. Audit writes must be transactionally coupled to successful mutations.
7. Keep masked numbers as the default representation. Do not include encrypted bytes in API responses.
8. Fail closed with a service-unavailable response while `PFRE_IDENTITY_ENCRYPTION_KEY` is absent or invalid. Do not fall back to plaintext.
9. Plan key rotation with key-version metadata and a controlled re-encryption job before long-term production use.

## Current activation status

- Encryption primitive and unit tests: implemented.
- Plaintext identity-number guard on general contact writes: implemented and covered by tests.
- Existing identity-document schema: verified in Preview, read-only.
- Tenant-safe identity-document FK and dedicated access-audit table: draft only.
- Identity-document application endpoints, authorization, decryption, and audit integration: not yet implemented.
- `PFRE_IDENTITY_ENCRYPTION_KEY`: owner will configure later from a laptop/desktop. No key is requested or stored here.
- Production: untouched.

Do not apply either SQL draft to Preview or Production until the owner approves the migration and the preflight has been run against a recoverable backup.
