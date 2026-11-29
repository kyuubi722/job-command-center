---
name: phase-check
description: End-of-phase check before committing: secrets scan, lint, types, schema, build, CLAUDE.md update, and a drafted commit.
disable-model-invocation: true
---

# Phase check

Run at the end of each build phase, before committing. The user commits; you check and draft.

## Steps

1. **List the changes:** `git status --short`, then read `git diff` and every untracked file that would be committed.
2. **Scan for secrets** in everything from step 1. Flag:
   - any `.env*` file, or anything under `src/generated/`, `node_modules/`, `.next/`, `fixtures/emails/raw/`, `eval-results/`;
   - values shaped like `sk-ant-…` (Anthropic key), `GOCSPX-…` (Google client secret), `ya29.…` (Google access token), `1//…` (Google refresh token), `-----BEGIN … PRIVATE KEY-----`, or a `postgresql://` URL with a password other than the local `devpassword`;
   - real names or addresses in `fixtures/emails/*.json`.
   A finding blocks the commit until the user resolves it.
3. **Run the checks**, each to completion:
   - `npm run lint`
   - `npx tsc --noEmit`
   - `npx prisma validate`
   - `npx prisma migrate status`, when `docker compose ps` shows the database healthy
   - `npm run build`
4. **Report** one line per check (pass or fail). For each failure: the error, its cause, and the fix you propose. Apply a fix once the user says so. Done when every check has a line.
5. **Update `.claude/CLAUDE.md`** by its "Keeping this file current" rules, against the changes from step 1: tick finished phases, add new folders or key files, record decisions and gotchas from this phase, and correct anything no longer true. Show the user the diff. Done when every change from step 1 is either reflected in the file or doesn't need to be.
6. **Draft the commit:** an explicit `git add <paths>` naming each file, including `.claude/CLAUDE.md` when it changed (no `git add .`), and a message with an imperative subject under 70 characters plus a body explaining *why*. The user runs both.
