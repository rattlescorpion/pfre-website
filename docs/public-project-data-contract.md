# PFRE Public Project Data Contract

PFRECRM is intended to be the operational source of truth. The public project catalogue is a deliberately limited projection; it must never expose private CRM records or imply that PFRE has independently verified facts that have not been checked.

## Existing catalogue fields

The current `/data/projects.json` entries use fields such as `id`, `title`, `slug`, `developer`, `location`, `category`, `type`, `description`, `config`, `priceRange`, `carpetArea`, `reraId`, `possession`, `status`, `images` and `amenities`.

## Optional expanded disclosure fields

```json
{
  "reraStatus": "Registered",
  "reraSourceUrl": "https://maharera.maharashtra.gov.in/",
  "reraLastVerifiedAt": "YYYY-MM-DD",
  "landDetails": {
    "landAreaSqm": null,
    "surveyNumbers": null,
    "hissaNumbers": null,
    "ctsNumbers": null,
    "titleStatus": null,
    "encumbranceSummary": null,
    "boundaries": null
  },
  "phases": [
    {
      "phaseName": "Phase 1",
      "reraId": null,
      "status": null,
      "completionDate": null
    }
  ],
  "approvals": [
    {
      "type": "Commencement Certificate",
      "authority": null,
      "referenceNumber": null,
      "status": null
    }
  ],
  "progressUpdates": [
    {
      "period": null,
      "completionPercentage": null,
      "summary": null
    }
  ],
  "professionals": [
    {
      "role": "Architect",
      "name": null,
      "companyName": null
    }
  ],
  "publicDocuments": [
    {
      "title": null,
      "type": null,
      "isPublic": true,
      "publicUrl": "https://approved-public-document.example/"
    }
  ]
}
```

The example is a schema illustration only; do not use its placeholder values as project facts.

## Public display rules

- Missing information must display as “Not provided” or be omitted, not replaced with assumptions such as “Verified”, “Ready OC”, “MahaRERA Registered”, or invented configuration values.
- A RERA registration number is not proof that the current registration is valid. Display status, last-checked date and official portal link only when available.
- The detail page must not select the first catalogue project when an unknown project ID/slug is requested.
- Only `publicDocuments` with `isPublic === true` and an approved HTTPS `publicUrl` may be rendered.
- Do not expose private file paths, contact numbers, email addresses, internal notes, title deeds, identity documents, bank information or non-public litigation records.
- Professional display should be limited to role and approved display name/company name; no direct personal contact details.
- A public disclaimer should ask customers to verify current project registration, promoter identity, title, approvals, tax dues, litigation, allotment/agreement and MahaRERA carpet area independently.

## Source alignment

The MahaRERA Real Estate Agent Handbook 2025 (Chapters 6 and 8) describes promoter/project registration disclosures, sanctioned plans, layout plans, approvals and commencement certificates, development facilities, boundaries and coordinates, unit types and carpet areas, garages, agents and professionals, quarterly bookings/approvals/progress updates, title, taxes, litigation, allotment/agreement and carpet area. The public schema is designed to present selected information from these topics without pretending that the website is a MahaRERA verification service.
