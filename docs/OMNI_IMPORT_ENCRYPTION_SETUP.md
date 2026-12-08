# Omni 360° import encryption — Preview setup

This runbook is for the **Preview environment only**. It does not authorise or configure Production.

## Required environment variables

- `OMNI_IMPORT_ENCRYPTION_KEY`: a base64-encoded, cryptographically random 32-byte key.
- `OMNI_IMPORT_ENCRYPTION_KEY_VERSION`: optional version label; defaults to `v1`.

This key is dedicated to Omni import payloads. Do not reuse `PFRE_IDENTITY_ENCRYPTION_KEY`.

## Generate and store the key

Generate a key using a trusted local terminal or password manager that can generate 32 random bytes:

```bash
openssl rand -base64 32
```

Copy the single-line result directly into the hosting provider's secret manager. Do not paste it into ChatGPT, GitHub issues/PRs, source files, screenshots, browser console, or application logs.

Keep a protected backup in the organisation's password manager or other approved secrets vault. If the key is lost, encrypted staged imports cannot be decrypted.

## Configure Vercel Preview

1. Open the `pfre-website` project in Vercel.
2. Open **Settings → Environment Variables**.
3. Add `OMNI_IMPORT_ENCRYPTION_KEY` with the generated value.
4. Select **Preview** only. Do not select Production.
5. Optionally add `OMNI_IMPORT_ENCRYPTION_KEY_VERSION` with value `v1`, also for Preview only.
6. Save and redeploy the latest `consolidate-pfre-omni` Preview deployment so the function receives the new secret.

The import endpoint checks the key before parsing or persisting an export. If the key is missing or malformed, it returns HTTP 503 and saves no source content.

## Verify safely

1. Sign in to the Preview environment using an account with `contacts.create`, `contacts.view` and `contacts.update` permissions.
2. Select a small, non-sensitive test VCF containing synthetic data.
3. Use **Stage encrypted for review**.
4. Confirm the batch appears in the import review queue and exact phone/email candidates are shown only as review suggestions.
5. Approve or reject one synthetic item. Approval records a review decision only; it does not yet write to canonical Contacts.
6. Verify that no canonical contact was created or modified by staging or review.

Do not use real customer or personal exports until authenticated Preview tests, encryption configuration, retention and backup/recovery checks have passed.

## Key rotation

Do not replace the Preview key casually. Existing staged payloads are encrypted with the key version recorded on each item. Rotation requires a reviewed key-version lookup/decryption plan and a tested re-encryption migration. Never discard an old key while encrypted records still depend on it.
