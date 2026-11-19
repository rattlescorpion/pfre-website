# PFRE Laravel Import — Validation Report

**Repository:** \`rattlescorpion/pfre-website\`  
**Branch:** \`consolidate-pfre-omni\`  
**Source:** \`rattlescorpion/pfre-omni\`  
**Validation commit:** \`f833fa149aefe0ae7d3571c0e58fa567d3c48803\`

## 1. Source transfer

- Source repository: 297 tracked files.
- Transferred source files: 291.
- Intentionally excluded: 6 files (three local Mailpit database/runtime files, the historical repository audit report, the third-party code-citation document with unclear licensing, and the binary favicon).
- Current \`backend/laravel/\` tree: 315 files, including consolidation-specific documentation and safety files.

## 2. Automated CI results

The isolated Laravel CI workflow completed successfully on the validation commit:

- Composer manifest validation: passed.
- Composer dependency installation: passed.
- PHP syntax lint across application, bootstrap, config, database, routes and tests: passed.
- Laravel test suite: passed (2 example tests only).
- Node dependency installation: passed.
- Vite frontend asset build: passed.

Workflow runs:
- Pull request: https://github.com/rattlescorpion/pfre-website/actions/runs/44477550658
- Push: https://github.com/rattlescorpion/pfre-website/actions/runs/44477540990

**Scope limitation:** These are baseline build and smoke checks, not comprehensive business-module, security, migration, integration or production-readiness tests.

## 3. Security correction

The imported \`DatabaseSeeder\` previously created a proprietor account using a hardcoded email and password. This was removed. The seeder now creates only idempotent baseline settings and roles; it does not create user accounts or credentials.

The dedicated \`AdminSeeder\` requires explicit administrator environment values and a password of at least 14 characters. Do not run it until the target environment and account owner have been verified.

## 4. Route and controller blockers

The imported route files refer to controller classes that are not present in the imported source tree.

### Web routes

- \`App\Http\Controllers\ProjectController\`
- \`App\Http\Controllers\Finance\FinanceController\`
- \`App\Http\Controllers\DocumentController\`
- \`App\Http\Controllers\Crm\ERegistrationController\`

### API routes

- \`App\Http\Controllers\Api\Auth\AuthApiController\`
- \`App\Http\Controllers\Api\Crm\LeadApiController\`
- \`App\Http\Controllers\Api\Inventory\PropertyApiController\`
- \`App\Http\Controllers\Api\Finance\InvoiceApiController\`
- \`App\Http\Controllers\Api\Finance\JournalApiController\`
- \`App\Http\Controllers\Api\Hrms\PayrollApiController\`
- \`App\Http\Controllers\Api\Hrms\AttendanceApiController\`

These routes are not considered operational merely because the route files pass PHP syntax checks. Implement the missing controllers and their validation, authorization, service, repository and test layers before exposing those endpoints.

### Blade navigation blockers

The imported dashboard layout/sidebar references route names that are not defined by the current route files, including profile/logout, follow-ups, site visits, bookings, allotments, payment plans, receipts, ledger, GST/e-invoice and some HRMS routes. The dashboard navigation needs a route-by-route reconciliation before the authenticated dashboard is considered usable.

The root URL was changed to render the public welcome page. The operational dashboard remains behind the existing authentication middleware rather than exposing lead and lease metrics publicly. A complete login/logout and profile flow still needs to be implemented and tested.

## 5. Database and hosting blockers

- The Laravel local environment template and Docker Compose setup currently default to MySQL.
- PFRE's existing primary database is Neon PostgreSQL. Laravel database configuration, migrations, SQL expressions, queue/cache drivers and integration tests must be reviewed for PostgreSQL compatibility.
- The unit-configuration migration is additive and has not been executed against Neon.
- Laravel's Docker stack is a local development setup, not a production deployment plan.
- The Laravel app remains isolated under \`backend/laravel/\`; the existing root Vercel deployment is unchanged.
- A PHP-compatible hosting and routing architecture is still required.

## 6. Release decision

**Not ready to merge or deploy.** Keep PR #4 in draft until the missing controllers and routes are reconciled, authentication is implemented, PostgreSQL compatibility is verified against a disposable test database, business-module tests are added, and a PHP hosting plan is approved.

Never use production Neon credentials for migration experiments. Do not change root Vercel routing or increase the serverless-function count without a separate review.
