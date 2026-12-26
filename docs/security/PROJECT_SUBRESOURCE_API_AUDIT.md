# Project subresource API audit

**Environment:** Neon Preview `nameless-morning-40071811`, branch `br-jolly-morning-bev7eorj`, database `neondb`, schema `public`.  
**Audit date:** 2026-12-26.  
**Scope:** Project child API handlers and their backing relations. Read-only schema inspection; no database changes.

## Findings

| API handler | Relation referenced by code | Present in Preview schema? | Actual normalized relation(s) | Decision |
|---|---|---:|---|---|
| `api/project-configurations.js` | `project_configurations` | No | `project_unit_configurations`, `project_buildings`, `project_floors` | Do not migrate this handler as-is. Rewrite against the normalized project/building/floor/unit model and retain composite organization keys. |
| `api/project-land-references.js` | `project_land_references` | No | `project_land_parcels`, `address_land_parcels`, `project_address_links`, `address_records` | Do not migrate this handler as-is. Map survey/Gat/Hissa/CTS fields to land-parcel and address records after reviewing field semantics. |
| `api/project-nearby-places.js` | `project_nearby_places` | No | `address_nearby_places`, `nearby_place_types`, `project_address_links`, `address_records` | Do not migrate this handler as-is. Nearby places belong to an address record; resolve the project-to-address link under the same organization. |
| `lib/project-phases-handler.js` | `project_phases`, `project_phase_approvals`, `project_phase_professional_links` | Yes | Same names | Covered by this PR: transaction-local context on list, detail, shape, archive and existing write transaction paths. |

## Tenant relationship constraints

The Preview schema has explicit composite tenant relationships:
- `project_phases(organization_id, project_id)` → `projects(organization_id, id)`.
- `project_phase_approvals(organization_id, phase_id)` → `project_phases(organization_id, id)`.
- `project_phase_professional_links(organization_id, phase_id)` → `project_phases(organization_id, id)`.
- Professional contact/company links use `(organization_id, contact_id/company_id)` → the matching tenant-scoped parent key.
- `project_unit_configurations` links to projects, buildings and floors through composite organization-aware foreign keys.
- `project_land_parcels` and `project_address_links` have organization IDs; project/address resolution must remain within the same organization.
- `address_nearby_places` carries `organization_id` and references `address_records`; the project association is via `project_address_links`.

## Authorization and rollout

The three legacy API handlers above currently use a signed-cookie role allowlist but do not resolve an active organization membership or scope their queries to an organization. Their referenced relations are absent in Preview, so they must not be copied into the RLS migration by simply adding tenant settings. The rewrite should use `getTenantContext`, explicit membership/permission checks, parent-project validation, transaction-bound tenant context, and the actual normalized tables.

The phase handler already resolves tenant membership and checks `real_estate_projects.*` permissions. This PR ensures tenant GUCs are set transaction-locally on every data query and within its multi-statement write transaction when `TENANT_RLS_CONTEXT_ENABLED=true`.

**Additional Preview schema blocker:** `project_phase_approvals.id` and `project_phase_professional_links.id` are `bigint NOT NULL` columns with no identity/default and no backing sequence. The current handler inserts into these tables without supplying `id`, so approval/professional-link creation will fail until a forward-only migration restores generated IDs. The original Laravel migration declares `bigIncrements`, but the live Preview catalog does not reflect that default. This PR does not alter the database schema.

The feature flag remains disabled. No RLS policy, role, grant, credential, or Production resource was changed.
