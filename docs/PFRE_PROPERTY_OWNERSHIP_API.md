# PFRE property/contact ownership API

**Status:** Implemented on the consolidation branch; database schema installed on disposable Neon Preview only.

## Tenant and authorization boundary

All endpoints are under \`/api/website/v1\` and use the signed PFRE website session plus canonical organization membership through \`website.tenant\`. They do not use the imported Laravel users table or Sanctum. The organization ID is derived exclusively from the trusted tenant context; clients cannot submit or override it.

Ownership reads require both \`sales.view\` and \`contacts.view\`. Create, update and archive require both \`sales.manage\` and \`contacts.manage\`. Requests remain throttled by the existing API limiter.

## Endpoints

| Method | Path | Purpose |
|---|---|---|
| GET | \`/properties/{propertyId}/contacts\` | Active contact/owner links for a property |
| GET | \`/contacts/{contactId}/properties\` | Active property links for a contact |
| POST | \`/properties/{propertyId}/contacts\` | Create a property/contact relationship |
| PATCH | \`/property-contact-links/{linkId}\` | Update relationship metadata |
| DELETE | \`/property-contact-links/{linkId}\` | Soft-delete (archive) a relationship |

List endpoints accept optional \`limit\` from 1 to 200 (default 100).

## Create payload

\`\`\`json
{
  "contact_id": "existing-contact-id",
  "relationship_type": "owner",
  "ownership_percentage": 50,
  "is_primary": true,
  "valid_from": "2026-01-01",
  "valid_to": null,
  "verification_status": "unverified",
  "source_reference": "registered sale deed",
  "notes": "Optional internal note"
}
\`\`\`

\`relationship_type\` is required (1–64 characters). \`ownership_percentage\` is optional and must be between 0 and 100. Supported verification statuses are \`unverified\`, \`pending\`, \`verified\`, and \`rejected\`.

Update accepts the mutable fields above except \`contact_id\` and \`property_id\`; changing either endpoint requires creating a new relationship and archiving the old one. Delete sets \`deleted_at\` and preserves the historical row.

## Integrity and data handling

- The repository scopes every query and mutation to the authenticated organization.
- Both referenced records must belong to that same organization; deleted properties cannot be linked.
- Database composite foreign keys independently enforce organization consistency.
- Active list queries exclude soft-deleted links.
- Cross-tenant or unavailable references return a non-disclosing 404 response.
- No ownership links or project/property references were auto-created during migration.
- Existing Preview data remained unchanged: 2 properties, 5 contacts, 0 ownership links immediately after migration.

## Verification boundary

The SQL migration has been applied and its constraints/indexes verified on Neon Preview branch \`pfre-unified-preview-2026-11-19\` (\`br-jolly-morning-bev7eorj\`) only. The new Laravel route/controller code is in the consolidation PR and requires CI validation before use. Do not merge or deploy this API to production until CI passes and the deployment/runtime uses the migrated schema. Production database and production routes remain untouched.


## Project and unit structure linkage (2026-11-22)

The Property Owners page also consumes the tenant-scoped Project Structure read API and saves property links through `PATCH /api/website/v1/properties/{propertyId}/structure`. The update validates that the selected project, building, floor and unit configuration form one organization-owned parent chain. Changing a parent clears dependent child references; invalid or cross-tenant combinations are rejected.

The selector now filters unit configurations by the selected building and floor before offering them to the user. Configurations with no building/floor assignment remain available as project-level options. Stale responses from previous project/building selections are ignored.

### Disposable Neon Preview data check

Read-only inspection of `pfre-unified-preview-2026-11-19` (`br-jolly-morning-bev7eorj`) on 2026-11-22 found:

- 6 projects, 2 project buildings, 0 project floors and 4 unit configurations.
- The populated hierarchy rows belong to **ORCA HEIGHTS**: A Wing and B Wing.
- A Wing configurations: `1BHK 400 sq. ft.`, `2BHK 597 sq. ft.`.
- B Wing configurations: `1BHK 334 sq. ft.`, `1BHK 362 sq. ft.`.
- 2 properties remain unlinked to a project/building/floor/configuration; 0 property/contact ownership links exist.
- Nine parent-integrity checks covering building/project, floor/building, configuration/project/building/floor and property/project/building/floor/configuration all returned zero failures.

No floor records are present, so the current sample supports Project → Building/Wing → exact Unit Configuration, but not floor selection. The two properties were deliberately left unlinked: no source record established which property belongs to ORCA HEIGHTS or either wing, so no mapping was inferred or backfilled.

### Added regression coverage

`PropertyStructureControllerTest.php` covers consistent hierarchy saves, rejection of a configuration from a different building, clearing dependent references when changing projects, and cross-organization property isolation. GitHub Actions and Vercel validation for the current commit are still pending; this documentation and the code changes are not a claim of a passing build or deployment.
