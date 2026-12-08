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
5. Open the **Import review** workspace at `/omni-import.html` and select the staged batch.
6. Approve or reject a synthetic item. Approval records a review decision only; it does not yet write to canonical Contacts.
7. For an approved item with no possible match, use **Create new Contact 360°** to create a new record.
8. For an item with candidates, select **Link to [contact]** only after confirming the correct existing record. Linking records the source association and does not merge or overwrite contact fields.
9. Verify that staging and approval alone did not create or modify a canonical contact.

Do not use real customer or personal exports until authenticated Preview tests, encryption configuration, retention and backup/recovery checks have passed.

## Key rotation

Do not replace the Preview key casually. Existing staged payloads are encrypted with the key version recorded on each item. Rotation requires a reviewed key-version lookup/decryption plan and a tested re-encryption migration. Never discard an old key while encrypted records still depend on it.


## Controlled duplicate resolution

- The review workspace is protected by the server-verified session guard and the `contacts.view` permission; the API separately enforces `contacts.create` or `contacts.update` for each action.
- Possible duplicate candidates are limited to records in the active organisation and are displayed for human review.
- `Link to existing` records the chosen canonical contact ID on the staged item and appends an audit event. It does not merge records, copy fields, or overwrite values.
- `Create new Contact 360°` is available only for approved VCF contact items with no candidate IDs.
- Reversible merge is not implemented yet. Do not treat linking as merging or use it to consolidate two existing contacts.
