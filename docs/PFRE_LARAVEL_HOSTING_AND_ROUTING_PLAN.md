# PFRE Laravel Hosting and Same-Origin API Routing Plan

**Status:** Render Free preview preparation is committed to the consolidation branch. No Render account, service, domain, production routing, or deployment has been created or changed.

## 1. Recommended deployment shape

Keep one Git repository: `rattlescorpion/pfre-website`.

Deploy the two applications independently from that monorepo:

- **Website:** existing static website and current Vercel deployment, unchanged.
- **Laravel API:** `backend/laravel`, PHP 8.4 runtime, deployed as a separate Laravel application.
- **Database:** existing Neon PostgreSQL project, with the current shared `public` schema and organization-scoped tables. Do not create a parallel set of CRM business tables.
- **Private files:** private object storage (for example, S3-compatible storage) when the document workflow is implemented.
- **Background work:** managed queue worker and scheduler; do not depend on an HTTP request to run long jobs.

**Selected preview target: Render Free.** The repository now includes a dedicated Apache/PHP 8.4 Docker image and a `render.yaml` Blueprint for a separate preview web service built from `backend/laravel`. It uses the existing Neon PostgreSQL database through environment variables, targets the verified `public` schema, and exposes a lightweight `/healthz` check. The Render service is configured with `autoDeploy: false`; secrets are not stored in Git. Render Free may sleep after inactivity and restart, so this is for development and integration testing only—not a dependable production service. The existing PHP-FPM Dockerfile used for local development is left unchanged. No Render account or service has been provisioned. Pricing and runtime details: https://laravel.com/cloud/pricing and https://laravel.com/cloud/deploy-a-laravel-app.

## 2. Same-origin API path

The browser must continue calling the website's own origin:

`https://www.propertyfinderrealestate.com/api/website/v1/...`

After a backend origin is provisioned, add a narrowly scoped Vercel external rewrite for only:

`/api/website/v1/:path*`

to:

`https://<private-or-protected-laravel-origin>/api/website/v1/:path*`

This uses Vercel as a reverse proxy without creating another Vercel Serverless Function. It does not consume one of the existing 12 Hobby-plan function slots. Do not rewrite the existing root website API routes.

**Cookie requirement:** the current signed session cookie is `__Host-pfre_session`. The browser must send it to the existing website host. Do not make the browser call the Laravel subdomain directly: a host-only `__Host-` cookie is not sent to a sibling API subdomain. With a same-origin rewrite, verify in a non-production environment that the proxy forwards the incoming Cookie header and that Laravel validates the exact signed cookie. Do not create a second login/session system.

Before enabling the rewrite, verify:
- the backend origin is TLS-protected and not publicly writable;
- only the expected API prefix is proxied;
- incoming `Cookie`, `Origin`, `Host` / forwarded-host and client-IP headers are handled deliberately;
- Laravel trusted-proxy settings are configured for the actual hosting path;
- API responses use `Cache-Control: private, no-store`; do not enable Vercel rewrite caching for authenticated API responses;
- rate limits and authorization are enforced in Laravel, not only in the frontend;
- browser tests cover missing, expired, tampered and valid session cookies.

## 3. PostgreSQL runtime compatibility

The Laravel database configuration already includes a PostgreSQL connection. The PHP Docker image previously installed only `pdo_mysql`, which would prevent the container from connecting to Neon. The Dockerfile has now been updated to install `libpq-dev`, `pdo_pgsql` and `pgsql`, while retaining MySQL support for the existing local Docker Compose development environment.

For the existing Neon schema, the application must be configured against the verified shared schema (currently `public`), not an assumed parallel schema. Review `DB_SCHEMA` and the exact connection environment before any connection test. Never run the imported Laravel migration set against the shared Neon database: its legacy bigint table assumptions conflict with the existing UUID/varchar schema.

## 4. Deployment safety gates

The imported Laravel deployment workflow contains placeholder deployment steps and is not a production deployment mechanism. Before any real deployment:
1. Confirm the hosting provider, region, runtime, build root and backend origin.
2. Configure secrets in the hosting provider, not in Git.
3. Disable automatic schema migrations for this application until the additive Neon schema plan is reviewed and approved.
4. Deploy to a disposable Preview environment and test health, auth, permissions, tenant isolation and API responses.
5. Add the Vercel rewrite only to a Preview deployment first.
6. Confirm the browser still uses the website origin and that the signed cookie reaches Laravel.
7. Connect one UI read-only workflow behind a feature flag; preserve the existing UI/data source as rollback.
8. Obtain separate approval before production routing, production data changes, PR merge or production deployment.

## 5. Current release boundary

- GitHub Actions run #228 passed both jobs on current commit `2df7683523b2a78f18f350f569ae0feee72a4f75`: PHP syntax, Laravel feature tests, Vite production build, isolated PostgreSQL migrations, ownership SQL fixture validation and route listing. Earlier run #221 failed on a SQLite-only decimal string assertion; the assertion was normalized in a later commit and subsequent runs #224, #225, #227 and #228 passed.
- The Neon ownership migration has been applied only to the disposable Preview branch and verified there.
- The ownership API is implemented but is not yet exposed through the live website.
- The Vercel team is confirmed as Hobby. The root deployment remains at its existing 12-function limit; do not add another function. A READY Preview deployment exists for current head `2df7683523b2a78f18f350f569ae0feee72a4f75`: https://pfre-website-kgnkkrcki-rattlescorpion.vercel.app/.
- No hosting provider, API origin, domain rewrite, production migration, PR merge or production deployment is authorized by this plan.


## Render Free preview preparation (2026-11-20)
- Added `backend/laravel/.docker/Dockerfile.render`, a separate PHP 8.4 Apache image that serves Laravel from the `public/` document root and installs PostgreSQL PDO support. The existing PHP-FPM Dockerfile remains unchanged for local development.
- Added a Render entrypoint and Apache templates that bind to Render's injected `PORT` (default 10000). Container startup deliberately does not run migrations or seeders.
- Added `/healthz` as a lightweight health endpoint that does not require a database query.
- Added root `render.yaml` for a Free web service using the monorepo subdirectory. It targets the existing Neon PostgreSQL connection in Render's Singapore region, sets `DB_SCHEMA=public`, uses file cache/session and synchronous queue defaults, and marks credentials as dashboard-only secrets (`sync: false`). Automatic deploys are disabled.
- Extended GitHub Actions to build the Render Docker image without pushing it or deploying it.
- Before creating the service, verify the Docker build CI result. During Render setup, supply a newly generated Laravel `APP_KEY` and the Neon Preview branch credentials only. Do not use the production Neon branch. Do not run Laravel migrations or seeders.
- After service creation, test `/healthz`, confirm Apache logs and PostgreSQL connectivity with a read-only check, then test the signed website-session cookie and tenant permissions. Only after those pass should a Vercel Preview rewrite be considered. No Vercel rewrite is included in this change.
- Render service creation and the first deployment still require the user to sign in to Render and explicitly create the Blueprint/service. No account, service, domain, database change, or deployment has been performed by this repository preparation.
