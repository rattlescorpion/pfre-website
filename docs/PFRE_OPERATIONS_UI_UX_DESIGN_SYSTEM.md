# PFRE Operations UI/UX Design System

**Status:** Shared foundation added to the consolidation branch  
**Scope:** Authenticated operations pages; public marketing pages are intentionally excluded.

## Public-site brand token alignment (2026-11-22)

The shared public stylesheet now uses the PFRE brand family as its source of truth:
- Primary blue: `#1155CC`; hover: `#0D47A1`; soft surface: `#EAF1FF`.
- Montserrat is the default body and display font, loaded through the shared stylesheet. This removes the DM Sans / Playfair Display / Plus Jakarta Sans split on pages using the shared base CSS.
- Light-theme blue tokens use the PFRE primary; dark-theme interactive blue is adjusted to `#6EA0FF` for contrast while retaining the PFRE blue family.
- Shared form focus, call action and other common interaction accents now resolve through the PFRE blue token rather than independent hard-coded blue values.

This token-level pass intentionally does not replace the public-site navigation, page content, SEO metadata, or specialized property-card layouts. Those remain page-level review items; inline page styles and pages that do not load the shared base stylesheet still need separate audit.

## Design decisions

- Brand primary: `#1155CC`; hover: `#0D47A1`.
- Typography: Montserrat first, with system fallbacks. Pages should load Montserrat consistently as their font loading is standardized.
- Surfaces: shared light/dark theme tokens from `css/theme.css`.
- Shared primitives: navigation, active navigation state, page header, content width/spacing, buttons, inputs, tables, cards, modal backdrops, focus states and responsive breakpoints.
- Mobile navigation: sidebar becomes a horizontally scrollable navigation row; data tables remain readable through horizontal scrolling rather than compressing columns.
- Accessibility: visible keyboard focus, reduced-motion support and skip-link layering.

## Shared stylesheet

`css/pfre-design-system.css` is loaded after each operations page's existing shared and page-level styles so the common shell and primitives take precedence while module-specific markup and behavior remain intact.

Integrated pages:
- `quick-guide.html`
- `cms.html`
- `crm.html`
- `hrms.html`
- `finance.html`
- `analytics.html`
- `schedule.html`
- `inventory.html`
- `email-templates.html`
- `contacts.html`
- `project-management.html`
- `property-ownership.html`
- `admin.html` (legacy dashboard shell, brand tokens and typography)
- `team-directory.html` (operations form/table page)
- `login.html` (authentication typography and brand tokens)

## Recent project-structure cleanup

- Removed a duplicate Property Owners navigation entry from Project Structure.
- Removed duplicate modal backdrop/Escape-key event registration so each modal dismissal handler is attached once.
- Preserved the existing tenant-scoped API calls, project/building/floor/configuration relationships and permission checks.

## Laravel application shell alignment

The authenticated Laravel application now uses the same PFRE primary palette and Montserrat typography as the static operations pages:

- Tailwind `primary-500`: `#1155CC`; `primary-600`: `#0D47A1`.
- The remaining primary scale is derived from the PFRE blue family in both `tailwind.config.js` and `resources/css/design-tokens.css`.
- The shared sans-serif stack begins with Montserrat, then Inter and system fallbacks.
- The Laravel application layout loads Montserrat weights 400–800.

Keep the Tailwind palette and CSS custom properties synchronized when changing brand tokens. This aligns the backend application shell's brand foundation; it does not replace a page-by-page visual regression review of every Blade view.

## Implementation rules for future modules

1. Reuse the shared operations shell and existing CSS tokens; do not create another independent sidebar or button/form system.
2. Keep module-specific styles namespaced (for example, `.pm-*`) and avoid global element selectors in page-level styles.
3. Use shared page headers, card, form, table, status, empty/loading/error and modal patterns.
4. Preserve the existing API contracts, authorization checks, data behavior and feature flags when changing presentation.
5. Test light and dark themes, keyboard-only use, 360px mobile width, tablet width and desktop layouts.
6. Never hide data or actions solely through CSS; permissions must be enforced by the backend and navigation visibility must reflect the effective permission set.
7. Do not change public marketing-page typography or layout as part of operations UI work.

## Laravel shared component rollout (2026-11-22)

A reusable Blade page header and Tailwind component layer now provide a common baseline for Laravel screens:

- `<x-page-header>` standardizes eyebrow, title, description and right-aligned page actions.
- `pfre-page`, `pfre-card`, `pfre-card-header`, `pfre-section-title`, `pfre-btn-primary`, `pfre-btn-secondary`, `pfre-form-label`, `pfre-form-control`, `pfre-table`, `pfre-table-heading`, `pfre-table-cell`, `pfre-table-row` and `pfre-empty-state` are shared utility components in `resources/css/app.css`.
- Dashboard, Leads create, HRMS Employee Directory, Property Inventory and Add Property have been migrated to the shared page/header/card/table/form patterns.
- The Laravel theme preference is stored as `pfre-theme` and restored before the page stylesheet is applied, with a safe light-theme fallback when browser storage is unavailable.
- The Leads wizard now validates the visible step before advancing and shows a review summary on the confirmation step. Required-field constraints are scoped to the relevant step so hidden fields do not block final submission.

This is a controlled migration, not a claim that every Laravel view is now visually identical. The login page now uses the same Montserrat, PFRE palette, card, form and button primitives. The authenticated top navigation and footer have been aligned to the shared shell. The e-Registration template has been reduced to a safe unavailable-state placeholder: its earlier draft rendered PAN/Aadhaar values directly, hard-coded a Verified status and referenced unregistered actions. Do not reconnect it until tenant-scoped authorization, masked KYC presentation, encrypted storage and valid routes/controllers are implemented. The welcome page and PDF export remain separate audit targets. The PDF export is a print document and should use its own print-specific layout while retaining PFRE typography and colors.

## Remaining UI consistency work

The shared foundation now covers the core operations modules, Property Owners, the legacy Admin dashboard, Team Directory and Login. Public marketing pages remain outside this authenticated-operations system. The standalone admin dashboard, login/registration screens, team directory, legal/e-registration, reminders, and any remaining module-specific pages still require an inventory and controlled migration. Page-specific CSS and inline styles may still override shared primitives; each page must be visually regression-checked before removing legacy rules.

## Shared Blade primitives and navigation refinement (2026-11-22)

The common Blade components now follow the same PFRE visual language as the migrated screens:

- Sidebar is a full-height flex layout with grouped navigation, a mobile close control, and a compact footer; selecting a navigation link closes the mobile drawer.
- Sidebar links expose the active destination using `aria-current="page"` and a visible active indicator. Dropdown controls expose their expanded state and use consistent focus/transition styling.
- Alerts use the shared PFRE status palette, semantic live-region roles and consistent spacing.
- Badges support a bounded set of semantic statuses and use the shared blue/green/amber/red/neutral palette.
- KPI cards use the shared card primitive, tabular values and an allowlisted trend-color map instead of constructing arbitrary Tailwind classes.
- Data tables use unique search IDs, responsive wrappers, the shared table styles and an explicit no-match state for client-side filtering.
- The Laravel root welcome route now renders a PFRE-branded operations entry page. Authenticated users go to Dashboard; guests go to Sign in. Framework demo links and public registration links are removed.

## Acceptance checklist

- [ ] Same navigation dimensions, active state and responsive behavior across operations pages.
- [ ] Same page title/header hierarchy and action placement.
- [ ] Same button, form control, table, card and modal styling.
- [ ] Consistent spacing, radii, typography and status colors.
- [ ] No horizontal page overflow at 360px; tables may scroll within their own wrapper.
- [ ] Light/dark theme parity and adequate contrast.
- [ ] Keyboard focus and reduced-motion behavior.
- [ ] No API, RBAC, tenant-scope or data contract regressions.


## Standalone Legal Center responsive brand alignment (2026-11-23)

The legacy noindex Legal Agreement Center remains a standalone workspace rather than being forced into the Laravel shell. Its visual identity and mobile behavior have nevertheless been aligned with PFRE:

- Replaced Inter with Montserrat while retaining JetBrains Mono for technical/reference text.
- Changed the primary interactive blue from the generic `#3B82F6` to PFRE `#1155CC` and normalized blue-tinted hover/selection surfaces.
- Corrected the navigation landmark to be scoped to the sidebar, preventing the page navigation element from inheriting generic global navigation geometry.
- Replaced the narrow icon-only mobile sidebar with an off-canvas drawer, backdrop, close-on-link, Escape dismissal and resize recovery.
- Added an explicit mobile navigation toggle with `aria-controls`, `aria-expanded` and changing accessible labels, plus visible keyboard focus states.
- Kept the Legal Center's dark specialist workspace, tabbed workflow and legal-document functionality intact; no data model, API or legal workflow was changed.

The Legal Center is still a legacy static tool and is not represented as a secure replacement for a role-protected legal module. Its existing noindex metadata is preserved.


## Public-site typography and control normalization (2026-11-23)

A final shared override layer now normalizes the public marketing pages that load the common CSS bundle:
- Montserrat is enforced as the shared text family, including page headings that previously declared Playfair Display or DM Sans locally.
- Shared button and form-control minimum sizing, border radii, weights and focus-visible outlines are consistent across those pages.
- Primary action buttons resolve to the PFRE blue token and its darker hover token.
- Authenticated static admin screens are excluded by the `.admin-body` scope, and the standalone Legal Center remains independently scoped.

This layer deliberately preserves each page's layout, hero media, SEO metadata, content hierarchy and page-specific responsive grid rules. A visual review at phone/tablet/desktop widths remains required before declaring the complete site visually verified.
