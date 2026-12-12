# Omni 360° — Leave & License private storage setup

## Purpose and current application behavior

Leave & License agreement files are stored through the dedicated Laravel disk `leave_license_private`, not the public disk. The controller scopes upload, download, and archive operations by the authenticated tenant and agreement. Uploads accept PDF/JPEG/PNG up to 15 MiB, use UUID-based object keys under an organisation/agreement prefix, record MIME type, byte size and SHA-256 checksum, and create an audit event. Downloads set private/no-store cache headers and `X-Content-Type-Options: nosniff`. Identity-supporting documents are excluded from the general agreement document workflow.

The production controller fails closed with HTTP 503 unless the private disk driver is `s3` and both bucket and region are configured. Local storage is permitted only outside production. This guard is not proof that the provider credentials work; a real upload/download test is still required.

## Provision a durable private bucket

**Selected provider: Amazon S3, Mumbai (`ap-south-1`).** This is the recommended target for Omni 360° Leave & License documents because AWS lists Mumbai as an S3 Region and documents that objects remain in the selected Region unless explicitly transferred or replicated. Cloudflare R2 is not selected: its published jurisdiction restrictions currently list EU, US and FedRAMP, not India; its location hints are best-effort rather than a residency guarantee. See the AWS S3 Regions documentation and Cloudflare R2 data-location documentation. Do not use a public website bucket.

Required controls:

- Block all public access and disable public ACLs.
- Keep object visibility private; do not enable public object URLs.
- Enable provider-side encryption at rest (prefer KMS-managed keys where available).
- Enable versioning or an equivalent recoverable-object mechanism.
- Configure lifecycle/retention only after the PFRE legal retention policy is approved; do not auto-delete active agreement records.
- Create a dedicated least-privilege application identity limited to this bucket and required object operations (list/get/put/delete as required by the tested archive/retention design).
- Keep audit logging enabled where supported.
- Record bucket name, region, endpoint, versioning/encryption status and recovery owner in the internal operations register.

Use a dedicated bucket, not the general public website asset bucket. S3-compatible providers may require a custom endpoint and path-style addressing.

## Configure the Render Preview service

Use the AWS S3 regional endpoint `https://s3.ap-south-1.amazonaws.com` (or the standard SDK region resolution for `ap-south-1`). Keep bucket and application in the Mumbai Region. Do not enable cross-region replication until a separately reviewed data-residency and disaster-recovery policy authorizes it.

In the Render dashboard for the PFRE Laravel Preview service, add these environment variables using the provider's secret/environment-variable interface:

| Variable | Value |
|---|---|
| `LEAVE_LICENSE_STORAGE_DRIVER` | `s3` |
| `AWS_DEFAULT_REGION` | Bucket region |
| `AWS_BUCKET` | Private bucket name |
| `AWS_ACCESS_KEY_ID` | Dedicated application access key, if using static credentials |
| `AWS_SECRET_ACCESS_KEY` | Matching secret, if using static credentials |
| `AWS_ENDPOINT` | S3-compatible endpoint; omit for standard AWS S3 |
| `AWS_USE_PATH_STYLE_ENDPOINT` | `true` only if required by the provider |
| `AWS_URL` | Leave unset; do not configure a public object URL |

If the runtime uses an approved workload/IAM role instead of static keys, omit static credentials and verify the SDK can obtain the role credentials. Never paste secret values into ChatGPT, GitHub, source code, issue comments, logs or screenshots.

Keep `FILESYSTEM_DISK` as `local` if other application features still require it. Leave & License uses the dedicated `leave_license_private` disk and its explicit S3 driver setting.

After configuring Preview variables, restart/redeploy only the Preview service. Do not configure Production or deploy Production as part of this rehearsal.

## Required Preview end-to-end verification

Use synthetic documents and two separate test organisations/accounts. Do not upload real agreements, PAN/Aadhaar, customer identity files or production records during initial testing.

1. Verify missing bucket/region or local driver returns HTTP 503 in a production-mode test configuration.
2. Upload a synthetic PDF and verify HTTP 201, private object existence, metadata row, SHA-256, tenant prefix and audit event.
3. Download as the owning tenant; compare exact bytes and content type.
4. Attempt download from a different tenant; expect 404 and no object bytes.
5. Attempt upload against another tenant's agreement; expect 404/422 and no object.
6. Reject invalid MIME, disguised file extension, zero-byte file and files larger than 15 MiB.
7. Verify stored object has no public ACL/public URL and cannot be fetched anonymously.
8. Archive a document; verify it disappears from normal listings/downloads while the object remains recoverable according to retention policy.
9. Simulate a database insert failure after object upload; verify the controller removes the orphaned object.
10. Verify no signed URL, storage key, secret, or document bytes appear in application logs or ordinary API responses.
11. Repeat the core test with a second agreement and organisation to verify prefix isolation.
12. Record test IDs, timestamps, object checksums, provider settings (not secrets), and results in the release evidence.

Do not mark the release gate complete until these tests pass against the actual configured Preview bucket.

## Identity encryption key is separate

`PFRE_IDENTITY_ENCRYPTION_KEY` is a separate base64-encoded, cryptographically random 32-byte key used by the AES-256-GCM identity encryption helper. Do not reuse `OMNI_IMPORT_ENCRYPTION_KEY` or storage-provider credentials.

Generate it locally with a trusted password manager or a secure terminal command such as:

```bash
openssl rand -base64 32
```

Store it only in the hosting provider's secret manager and a protected organisational vault backup. Do not paste the key into this chat or commit it. Provision it to Preview first, then run identity encryption/decryption, wrong-key, tamper, masked-read and authorised-reveal tests. Production key provisioning requires a separate reviewed change and explicit approval.

## Current release status

- Application code has a production fail-closed check for S3 driver, bucket and region.
- The private disk is configured separately from the public disk.
- Route middleware tests and identity crypto unit tests exist.
- Actual provider credentials/bucket are not provisioned or verified.
- Real S3-compatible upload/download/archive E2E tests remain blocked.
- Identity key provisioning and end-to-end authorised reveal tests remain blocked.


### Provider decision — 2026-12-12

- Selected: Amazon S3, `ap-south-1` (Mumbai).
- Not selected: Cloudflare R2. Its published jurisdiction guarantees currently cover EU, US and FedRAMP, while its location hints are best-effort and do not provide an India-specific residency guarantee.
- Decision rationale: explicit AWS Region selection and simpler evidence for data-location controls outweigh R2's potential egress-cost advantage for these private tenancy/legal documents. Reassess total cost after expected storage, request and download volumes are measured.
- This is an architecture decision only. No AWS account, bucket, IAM user/role, key, billing arrangement, or Render secret has been created or changed by this commit.
