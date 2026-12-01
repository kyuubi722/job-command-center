# Email fixtures

Anonymized, hand-labeled emails used to measure the classifier (`classifier-eval` skill) and to test the sanitizer. Each file is one case.

Raw exports go in `raw/`, which git ignores. Only anonymized fixtures in this folder get committed.

## Format

One JSON file per email, named `<label>-<nn>.json` (for example `interview-03.json`, `not-job-07.json`):

```json
{
  "id": "interview-03",
  "notes": "Interview invite that only mentions the role in the signature",
  "email": {
    "from": "Priya Nair <talent@northwind-labs.example>",
    "subject": "Next steps for your application",
    "receivedAt": "2026-11-02T09:14:00Z",
    "body": "Plain-text body, anonymized, with quoted replies and signature kept",
    "bodyHtml": "Optional: the HTML part, anonymized"
  },
  "expected": {
    "isJobRelated": true,
    "status": "INTERVIEW",
    "company": "Northwind Labs",
    "role": "Backend Engineer"
  }
}
```

- `expected.status` is one of the `ApplicationStatus` values in `prisma/schema.prisma`, or `null` when `isJobRelated` is `false`.
- `company` and `role` are `null` when the email does not state them.
- `notes` says why the case is in the set: the tricky part a classifier could get wrong.
- `synthetic` (optional, top level): `true` for a fictional email written to fill a coverage gap; omit it for anonymized real emails. The eval ignores it.
- Bodies keep their mess (quoted replies, signatures, footers, HTML), because the eval runs them through the sanitizer first.

## Anonymization

Fixtures use fictional data that keeps the classification signal:

- People, email addresses, phone numbers, street addresses: fictional replacements, consistent within one file.
- Company names: a fictional company, the same one everywhere it appears in that file. Use `.example` domains.
- ATS senders (`greenhouse.io`, `lever.co`, `myworkday.com`, `ashbyhq.com`, …): keep the ATS domain, replace the company part.
- Links: keep the domain, replace paths and query strings with `/redacted`.
- IDs, reference numbers, salary figures: replaced with made-up values of the same shape.
