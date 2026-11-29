# Job Command Center

A personal job-application tracker. It reads my Gmail, picks out emails about job applications, and keeps every application on a Kanban board, from "applied" to "offer" or "rejected", so nothing slips through during a job search.

I built it because tracking dozens of applications across email threads and a spreadsheet meant missed follow-ups. It runs for one person (me) on Railway, reachable only over my VPN.

## How it works

1. **Sign in with Google.** Auth.js asks for read-only Gmail and Calendar access and stores the OAuth refresh token server-side, so syncing keeps working without signing in again. Only addresses in `ALLOWED_EMAILS` can sign in.
2. **Sync Gmail.** `POST /api/sync` (a button on the dashboard, or a scheduled call with `CRON_SECRET`) fetches new messages, keeps likely application emails (recruiting-platform senders and typical subject lines), and cleans each one before storing it.
3. **Classify** *(in progress)*. Each stored email goes to Claude in one Messages API call with structured outputs, which returns the company, role and status.
4. **Track.** The dashboard shows applications by status. Drag a card to correct it; a status set by hand is never overwritten by the classifier.

## Design choices

- **AI only where rules can't do the job.** Cleaning email (HTML to text, removing quoted replies, signatures and hidden text, capping length) is ordinary TypeScript with unit tests. Claude is used for the one step that needs judgment: reading an email and deciding what it means for the application.
- **Email content is untrusted.** Anyone can send me an email, so text hidden with CSS is removed before it reaches the model, email text is passed to Claude as data rather than instructions, and the model's output is validated before it's saved.
- **Ingest, then classify.** Sync only fetches and stores (`InboxMessage`); classification runs separately, so it can be re-run or measured against labeled test emails without touching Gmail.
- **Built with Claude Code skills.** `.claude/skills/` holds the project's repeatable workflows (schema migrations, anonymizing test emails, evaluating the classifier, end-of-phase checks), and `.claude/CLAUDE.md` is the project brief every session starts from.

## Stack

Next.js 16 (App Router) · TypeScript · Tailwind CSS 4 · Postgres 16 · Prisma 7 · Auth.js v5 · Gmail API · Claude API · Vitest · Docker Compose · Railway

## Run it locally

Requires Node 22.6+ (the seed script uses built-in TypeScript support), Docker, and a Google Cloud OAuth client ([setup guide](docs/google-oauth-setup.md)).

```bash
cp .env.example .env            # then fill in the values
docker compose up -d            # Postgres
npm install
npx prisma migrate dev
npx prisma generate
npm run dev                     # http://localhost:3000
```

Other commands:

```bash
npm test                                  # sanitizer and prefilter unit tests
npm run seed:demo -- you@example.com      # demo applications for a signed-in user
```

## Status

Done: Google sign-in and token refresh, Gmail sync, email cleaning, dashboard. Next: Claude classification with an accuracy eval, AI-drafted follow-up emails, Railway deployment.
