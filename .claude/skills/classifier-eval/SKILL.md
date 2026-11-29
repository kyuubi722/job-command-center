---
name: classifier-eval
description: Measure the email classifier against the labeled fixtures. Use after changing the classifier's prompt, output schema, model, or the sanitizer, or when asked how accurate classification is.
---

# Classifier eval

Runs every fixture in `fixtures/emails/` through the real pipeline (sanitizer, then classifier) and compares the result with the user-confirmed label. Each run calls the paid Claude API once per fixture.

## Steps

1. **Check the pieces exist:** an `eval:classifier` script in `package.json`, and at least one fixture in `fixtures/emails/` (format: `fixtures/emails/README.md`). If the script is missing, the classifier phase hasn't built it yet: say so and stop. If there are no fixtures, point the user to `/email-fixtures` and stop.
2. **Run** `npm run eval:classifier`. It writes `eval-results/latest.json` and keeps the previous run as `eval-results/previous.json`.
3. **Score** with these rules:
   - A fixture **passes** when `isJobRelated` and `status` both match exactly.
   - `company` and `role` are scored separately: a match ignores case, punctuation and suffixes like "Inc" or "Ltd". A mismatch is reported but doesn't fail the fixture.
4. **Report:**
   - pass rate overall and per expected status;
   - a confusion table (expected status by predicted status);
   - **every** failing fixture: id, expected, got, and a one-line hypothesis drawn from the email text (for example "rejection phrased politely as 'we'll keep your CV on file'");
   - company/role mismatches, listed separately;
   - against `previous.json` when it exists: fixtures that newly fail (regressions) and newly pass.
   Done when every failing fixture has its hypothesis and every regression is named.
5. **Recommend** at most three changes, each tied to the failures it should fix. A fixture whose label looks wrong goes to the user as a question; the user owns the labels.
