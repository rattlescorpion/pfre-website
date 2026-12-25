# Omni 360° encrypted backup runbook (Render Preview)

## Current safety state

- Scheduled backup, retention-cleanup and backup-monitor events are gated by `BACKUP_SCHEDULER_ENABLED`.
- The application default is `false`. Keep it false until the S3 destination has been configured and verified.
- The safe Artisan wrapper refuses to run unless the backup password, AWS access key, AWS secret, region and bucket are present, the backup destination is S3-only, the local disk is not a backup destination, and a direct (non-pooled) Neon endpoint is configured for `pg_dump`.
- The Render entrypoint intentionally does not run database migrations or seeders.
- This runbook applies to Render Preview only. Do not copy Preview database credentials into Production or run a restore against a live application.

## Required Render Preview environment variables

Set these in the Render Preview service's environment settings. Never commit values to Git or paste secret values into chat.

| Variable | Purpose |
| --- | --- |
| `AWS_ACCESS_KEY_ID` | IAM access key ID for the backup-only IAM principal |
| `AWS_SECRET_ACCESS_KEY` | Corresponding IAM secret access key |
| `AWS_DEFAULT_REGION` | Region in which the bucket was created |
| `AWS_BUCKET` | Exact S3 bucket name |
| `DB_DIRECT_HOST` | Direct Neon endpoint hostname used only for PostgreSQL dump/restore; do not add `-pooler` |
| `BACKUP_PASSWORD` | Existing encryption password; retain it and do not rotate casually |
| `BACKUP_SCHEDULER_ENABLED` | Keep `false` until all checks below pass; then set to `true` |

Do not set `AWS_URL` or `AWS_ENDPOINT` for ordinary AWS S3 unless a deliberately selected compatible endpoint requires them.

## S3 bucket security baseline

1. Keep Block Public Access enabled for all four settings.
2. Disable public ACLs and use Bucket owner enforced object ownership.
3. Do not enable static website hosting.
4. Use a dedicated IAM principal for backups; do not use root credentials or an administrator access key.
5. Restrict the principal to the one bucket and the backup prefix used by this application. The minimum actions normally needed by Spatie's S3 adapter include listing the bucket and object read/write/delete operations on that prefix. Confirm the exact prefix and SDK behavior before applying a restrictive policy.
6. Enable bucket versioning if available and desired for recovery from accidental object deletion. Consider lifecycle rules only after retention behavior is verified.
7. Never make backup objects public and never distribute presigned URLs broadly.

## Verification sequence (Preview only)

1. Confirm the Render service is the Preview service and its database configuration targets Neon Preview branch `br-jolly-morning-bev7eorj`, database `neondb`. Normal web requests use the pooled `DB_HOST`; backup dumps must use `DB_DIRECT_HOST`. Never print connection strings or secret values.
2. Add the AWS variables and retain the existing `BACKUP_PASSWORD`.
3. Redeploy the Preview service so Laravel config is refreshed.
4. Verify configuration by presence/absence only. Do not print values or lengths of credentials.
5. Verify S3 bucket access with a non-destructive list/read check scoped to the backup prefix.
6. Run `php artisan pfre:backup:safe run` manually in the Preview service's approved shell/console. Confirm a successful encrypted backup artifact exists in the private bucket and record only safe metadata (object key, timestamp, byte size and checksum).
7. Verify the backup archive excludes `.env`, application credentials, identity-encryption keys, session/auth material and other secrets. Confirm required private user uploads/documents are included according to the approved backup scope.
8. Run `php artisan pfre:backup:safe monitor` and confirm the configured health checks pass.
9. Only after the above checks pass, set `BACKUP_SCHEDULER_ENABLED=true` and deploy. Verify the scheduler runner is actually active before considering automation enabled.
10. Run retention cleanup only after at least one verified backup exists and retention settings have been reviewed.

## Scheduler deployment prerequisite

Laravel's schedule definitions do not execute by themselves. The current Render Docker entrypoint starts Apache and does not start a scheduler process. Before enabling `BACKUP_SCHEDULER_ENABLED`, provision and verify a scheduler runner appropriate to the Render plan (for example, a separately managed Render Cron Job if available/approved). Do not assume that an Artisan schedule definition or a running web service automatically executes scheduled events.

## Restore drill

- Do not restore over the active Preview database or Production.
- First obtain explicit approval for an isolated recovery target and a rollback plan.
- Use a separate isolated Neon branch and a disposable Preview service, with no Production credentials.
- Verify archive decryption and database restore there, then record the outcome without exposing data or secrets.
- Delete temporary recovery resources only after the owner approves the cleanup scope.

## Current pending items

- IAM principal and access keys have not yet been created.
- Render Preview AWS environment variables have not yet been added.
- S3 access, backup artifact, checksum, retention and restore have not yet been verified.
- No scheduler runner is currently active.
