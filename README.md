# Job Command Center

A personal job-application tracker. It reads my Gmail, picks out emails about job applications, and keeps every application on a Kanban board, from "applied" to "offer" or "rejected", so nothing slips through during a job search.

I built it because tracking dozens of applications across email threads and a spreadsheet meant missed follow-ups. It runs for one person (me) on Railway, reachable only over my VPN.

## How it works

1. **Sign in with Google.** Auth.js asks for read-only Gmail and Calendar access and stores the OAuth refresh token server-side, so syncing keeps working without signing in again. Only addresses in `ALLOWED_EMAILS` can sign in.
2. **Sync Gmail.** `POST /api/sync` (a button on the dashboard, or a scheduled call with `CRON_SECRET`) fetches new messages, keeps likely application emails (recruiting-platform senders and typical subject lines), and cleans each one before storing it.
3. **Classify.** `POST /api/classify` (run right after each sync) sends every new email to an LLM in one structured-output call, which returns the company, role and status. Each receipt becomes its own card; later emails attach to it by Gmail thread, then by company and role.
4. **Track.** The dashboard shows applications by status. Drag a card to correct it, or open it to see its email timeline and notes; a status set by hand is never overwritten by the classifier. Cards quiet for 14 days get a "Follow up" cue.

## How emails are filtered

An inbox holds thousands of emails and only a few dozen are about applications. Each stage below is cheaper than the next, so the expensive one only sees what the cheap ones couldn't rule out.

**1. Gmail search (on Google's side, nearly free).** Sync asks Gmail only for emails from the last 90 days, outside chats, spam and trash, that match at least one of:
- a sender on a recruiting platform's domain (Greenhouse, Lever, Workday, Ashby, SmartRecruiters, Workable, iCIMS, Jobvite, Teamtailor, Recruitee, BambooHR, Personio);
- Romanian job boards (eJobs, BestJobs, Hipo), only for application-related subjects;
- `jobs-noreply@linkedin.com`, which sends LinkedIn's application confirmations (the rest of LinkedIn's mail is alerts and social noise);
- a job phrase in the subject, such as "thank you for applying", "your application", "interview", "assessment", "offer", "unfortunately" or "not moving forward", skipping the Promotions and Social tabs so marketing mail with "offer" in it doesn't match. Romanian phrases ("aplicarea ta", "interviu", "din păcate", "ofertă de angajare"…) are covered too, matched with and without diacritics.

**2. Rules on each email (on our server, free).** In order, first match wins:
1. Drop senders on your **Ignore** list (account menu, Sources; addresses or `@domain`, subdomains included; also excluded from the Gmail search), then alert and newsletter senders (`jobalerts-noreply`, `newsletter`, `digest`…).
2. Drop digest-style subjects ("12 new jobs for you", "recommended jobs", "who viewed your profile"…).
3. Keep anything from a sender on your **Look out for** list, with no job phrase needed (the classifier still reads it, and the Gmail search fetches these senders explicitly).
4. Keep anything from a recruiting-platform domain.
5. From LinkedIn, keep only subjects about an application ("your application", "application sent", "applied"); drop the rest.
6. Keep if a job phrase appears in the subject or the preview text.
7. Otherwise drop.

Kept emails are cleaned (see below) and stored in `InboxMessage` with a `matchReason` such as `ats-domain:greenhouse.io` or `phrase:interview`, so every decision can be traced.

Both lists live in the database and hold at most 30 entries each; any change resets the sync marker so the next sync is a full 90-day rescan (stored messages are skipped, and ignoring a sender never deletes existing data). The old `IGNORE_SENDERS` env var is deprecated: if it is set and you have no Ignore entries yet, the next sync imports it once; then remove it from `.env`.

**3. An LLM (paid per email).** The rules are deliberately a loose net: "offer" or "next steps" also appear in shop and delivery emails, and they can't tell those apart. The model reads each stored email and either marks it as unrelated to a job application, or returns the company, role and status.

How it reads emails is written down in one file, [`src/lib/classify/CLASSIFIER.md`](src/lib/classify/CLASSIFIER.md): the status definitions, what doesn't count as job-related, and tricky cases taken from real emails (a rejection under a "Thank you for applying" subject, a "Next steps" subject over a plain receipt). Every provider gets that file as its instructions, and the answer's shape is enforced with a JSON schema rather than asked for in prose.

Providers are tried in order until one gives a valid answer: **Claude** (Haiku), then **Gemini**, then **Groq**. A provider is skipped when its key isn't set, and the chain moves on after an error, rate limit, 30-second timeout, refusal, or an answer that fails validation. The order is set with `CLASSIFIER_CHAIN`, and each email records which provider and model classified it. With no key configured at all, the dashboard says how many synced emails are waiting.

Sync stays within Gmail's per-user rate limit: it fetches three messages at a time at a paced rate, retries with growing waits when Gmail asks it to slow down, and saves every 50 messages, so an interrupted sync resumes where it stopped.

Known gaps: a recruiter writing from their company address with a subject like "Re: Backend Engineer role" matches neither a platform domain nor a phrase, so it's missed; adding senders and phrases from real misses is how the rules improve.

## Design choices

- **AI only where rules can't do the job.** Cleaning email (HTML to text, removing quoted replies, signatures and hidden text, capping length) is ordinary TypeScript with unit tests. Claude is used for the one step that needs judgment: reading an email and deciding what it means for the application.
- **Email content is untrusted.** Anyone can send me an email, so text hidden with CSS is removed before it reaches the model, email text is passed to Claude as data rather than instructions, and the model's output is validated before it's saved.
- **Ingest, then classify.** Sync only fetches and stores (`InboxMessage`); classification runs separately, so it can be re-run or measured against labeled test emails without touching Gmail.
- **No single point of failure for classification.** The providers sit behind one small interface (`src/lib/classify/providers/`): Claude through the Anthropic SDK, Gemini and Groq through one OpenAI-compatible adapter. All three share the same instructions and the same validator, so adding or reordering a provider doesn't change what the board receives.
- **Built with Claude Code skills.** `.claude/skills/` holds the project's repeatable workflows (schema migrations, anonymizing test emails, evaluating the classifier, end-of-phase checks), and `.claude/CLAUDE.md` is the project brief every session starts from.

## Stack

Next.js 16 (App Router) · TypeScript · Tailwind CSS 4 · Postgres 16 · Prisma 7 · Auth.js v5 · Gmail API · Claude API (with Gemini and Groq fallbacks) · Vitest · Docker Compose · Railway

## Run it locally

Requires Node 22.6+ (the seed script uses built-in TypeScript support), Docker, a Google Cloud OAuth client ([setup guide](docs/google-oauth-setup.md)), and an API key for at least one of Anthropic, Gemini or Groq (Groq has a free tier).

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
npm test                                  # unit tests (sanitizer, prefilter, classifier chain)
npm run seed:demo -- you@example.com      # demo applications for a signed-in user
npm run eval:classifier                   # score the chain against fixtures/emails/ (paid API calls)
npm run eval:classifier -- --provider groq   # score one provider
```

## Status

Done: Google sign-in and token refresh, Gmail sync, email cleaning, classification with a Claude → Gemini → Groq fallback chain, the redesigned dashboard. Next: a labeled test set for the accuracy eval, AI-drafted follow-up emails, Railway deployment.
