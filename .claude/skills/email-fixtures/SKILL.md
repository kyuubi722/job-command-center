---
name: email-fixtures
description: Turn raw emails from fixtures/emails/raw/ into anonymized, labeled test fixtures.
disable-model-invocation: true
---

# Email fixtures

Builds the labeled test set the classifier is measured against. The labels are ground truth, so the user decides every label; you propose. The format and the anonymization rules live in `fixtures/emails/README.md`: read it first.

## Steps

1. **Collect the input.** List the files in `fixtures/emails/raw/` (`.eml`, `.txt`, or pasted text the user gives you). If the folder is empty, tell the user to export emails there (in Gmail: open the email, ⋮ menu, "Download message") and stop.
2. **Anonymize each email** by the README rules. Done when the fixture contains no real person, address, phone number, company name, or tracking link from the original; re-read it once to check.
3. **Propose a label** for each email: `isJobRelated`, `status`, `company`, `role`, and a one-line `notes` naming the tricky part. Present them to the user as a table, and write each fixture after the user confirms or corrects its label. Done when every fixture's label is user-confirmed.
4. **Write the files** as `fixtures/emails/<label>-<nn>.json`, continuing the numbering already in the folder.
5. **Report coverage:** fixture count per status, plus not-job-related. Name the gaps against this target: at least 3 per status, and at least 5 not-job-related emails, including job-alert newsletters ("12 new jobs for you"), recruiter cold outreach, and application receipts that look like rejections.

The raw files stay in `raw/` (ignored by git); leave deleting them to the user.
