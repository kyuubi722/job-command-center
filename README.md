# Job Command Center

A personal job-application tracker. It reads your Gmail, picks out the emails about your job applications, and keeps every application on a Kanban board, from "applied" to "offer" or "rejected", so nothing slips through during a job search.

It understands English and Romanian emails, classifies them with an LLM through a fallback chain of providers, and runs comfortably on Groq's free tier.

## Using it

1. **Sign in with Google.** The app asks for read-only Gmail access and keeps the refresh token server-side, so syncing works without signing in again. Only addresses listed in `ALLOWED_EMAILS` can sign in.
2. **Press sync.** The app scans the last 90 days of Gmail for application emails (see [How emails are found](#how-emails-are-found)), stores them, and classifies them in small batches. Cards appear on the board as each batch finishes, and the sync pill shows "Classifying N of M…". Later syncs only look at new mail.
3. **Work the board.** Applications sit in columns by status: Applied, Screening, Interview, Offer, Rejected, Ghosted and Talent networks.
   - Drag a card to another column to correct it. A status you set by hand is never overwritten by the classifier.
   - Click a card to open its detail panel: status, dates, notes, and the timeline of every email about that application.
   - Cards in Applied or Screening with no news for 14 days get a **Follow up** cue.
   - Every column can be collapsed; Rejected, Ghosted and Talent networks start collapsed.
   - The summary line counts active applications, interviews and your response rate (talent networks are left out).
4. **Tune your sources.** Account menu → **Sources** holds two lists of senders (an address like `careers@acme.com` or a whole domain like `@acme.com`, up to 30 each):
   - **Look out for:** mail from these senders is always fetched and classified, even without job-related words.
   - **Ignore:** mail from these senders is never fetched, whatever it says. Use it for your current employer, newsletters, or anything else that keeps showing up as noise.
   - A change to either list makes the next sync rescan the full 90 days.

### How emails become cards

- Every application receipt ("Thank you for applying…") becomes its own card, even when you applied to the same company twice.
- Later emails attach to the right card: first by Gmail thread, then by company and role, then to that company's most recent open application. A rejection that names the role also fills it in on a card that didn't have one, and a receipt that arrives after its own rejection joins the same card.
- Talent-network sign-ups, welcome mails and "let's connect" messages go to the **Talent networks** column, one card per company's network, and never count as applications.
- Emails that turn out not to be about your applications are kept but get no card.
- When no LLM key is configured, the board says how many synced emails are waiting to be classified.

## Classification and the fallback chain

Each stored email goes to an LLM in one call that returns whether it's about your application, the status, the company and the role. The answer's shape is enforced with a JSON schema and validated again before anything is saved.

The instructions every provider gets are written down in one file, [`src/lib/classify/CLASSIFIER.md`](src/lib/classify/CLASSIFIER.md): the status definitions, what doesn't count as job-related, and tricky cases taken from real emails, such as a rejection under a "Thank you for applying" subject or a "Next steps" subject over a plain receipt.

Providers are tried in order until one gives a valid answer:

**Claude (Haiku) → Gemini → Groq**

- A provider without an API key is skipped.
- The chain moves to the next provider after an error, a 30-second timeout, a refusal, or an answer that fails validation.
- When a provider says "too many requests", the app waits as long as it asks (up to 60 seconds, 3 times) before moving on. If every provider stays rate-limited, the batch stops and the next sync carries on.
- The order can be changed with `CLASSIFIER_CHAIN`, and each email records which provider and model classified it.

**It works well with the free Groq API alone.** With only `GROQ_API_KEY` set, the chain uses `openai/gpt-oss-20b`. In testing on a real inbox it got every status right, including Romanian emails and the tricky cases above. The free tier's per-minute token limit is the only catch: a first sync of around 30 emails takes 3–5 minutes because of the waits. Groq caches the repeated instructions automatically, and cached tokens don't count toward that limit. Adding an Anthropic or Gemini key later makes it faster without any code change.

## How emails are found

An inbox holds thousands of emails and only a few dozen are about applications, so cheap checks run first and the LLM only sees what they couldn't rule out.

**1. Gmail search (on Google's side).** Sync asks Gmail for emails from the last 90 days, outside chats, spam and trash, that match at least one of:
- a sender on your **Look out for** list;
- a recruiting platform's domain (Greenhouse, Lever, Workday, Ashby, SmartRecruiters, Workable, iCIMS, Jobvite, Teamtailor, Recruitee, BambooHR, Personio);
- Romanian job boards (eJobs, BestJobs, Hipo) and LinkedIn's application confirmations, only for application-related mail;
- a job phrase in the subject, in English or Romanian ("thank you for applying", "your application", "interview", "unfortunately", "aplicarea ta", "candidatura", "interviu", "din păcate", "ofertă de angajare"…), with inflected Romanian forms included because Gmail matches whole words. Strong application phrases are searched in every inbox tab; generic words like "offer" skip Promotions and Social;
- rejection wording that often appears only in the body ("decided not to proceed").

Senders on your **Ignore** list are excluded from the search.

**2. Rules on each email (on the server).** In order, first match wins:
1. Drop senders on your Ignore list, then alert and newsletter senders.
2. Drop digest-style subjects ("12 new jobs for you", "joburi noi", "who viewed your profile"…).
3. Keep anything from a sender on your Look out for list.
4. Keep anything from a recruiting-platform domain.
5. From LinkedIn and job boards, keep only application-related mail.
6. Keep if a job phrase appears in the subject or preview. Text is compared without case or diacritics, so "aplicarea dumneavoastra" matches "aplicarea dumneavoastră".
7. Otherwise drop.

Kept emails are cleaned (HTML to text, quoted replies, signatures and hidden text removed, length capped) and stored with a `matchReason` such as `ats-domain:greenhouse.io` or `phrase:interviu`, so every decision can be traced.

**3. The LLM** reads what's left and decides what each email means (see above).

Sync stays within Gmail's per-user rate limit: it fetches three messages at a time, backs off when Gmail asks it to, and saves every 50 messages, so an interrupted sync resumes where it stopped.

**Known gap:** a recruiter writing from their company address with a subject like "Re: Backend Engineer role" matches neither a platform domain nor a phrase. Add that sender to **Look out for**.

## Design choices

- **AI only where rules can't do the job.** Cleaning and filtering email is ordinary TypeScript with unit tests. The LLM is used for the one step that needs judgment: reading an email and deciding what it means for the application.
- **Email content is untrusted.** Anyone can send you an email, so text hidden with CSS is removed before it reaches the model, email text is passed as data rather than instructions, and the model's output is validated before it's saved.
- **Ingest, then classify.** Sync only fetches and stores emails; classification runs separately, so it can be re-run or measured against labeled test emails without touching Gmail.
- **No single point of failure for classification.** Providers sit behind one small interface (`src/lib/classify/providers/`): Claude through the Anthropic SDK, Gemini and Groq through one OpenAI-compatible adapter. They share the same instructions and validator, so adding or reordering a provider doesn't change what the board receives.
- **Built with Claude Code skills.** `.claude/skills/` holds the project's repeatable workflows (schema migrations, anonymizing test emails, evaluating the classifier, end-of-phase checks), and `.claude/CLAUDE.md` is the project brief every session starts from.

## Stack

Next.js 16 (App Router) · TypeScript · Tailwind CSS 4 · Postgres 16 · Prisma 7 · Auth.js v5 · Gmail API · Claude, Gemini and Groq APIs · Vitest · Docker Compose

## Run it locally

Requires Node 22.6+, Docker, a Google Cloud OAuth client (Web application type, Gmail API enabled, `gmail.readonly` scope) with its ID and secret in `AUTH_GOOGLE_ID` and `AUTH_GOOGLE_SECRET`, and an API key for at least one of Anthropic, Gemini or Groq. Groq's free key is enough.

```bash
cp .env.example .env            # then fill in the values
docker compose up -d            # Postgres
npm install
npx prisma migrate dev --config prisma7.config.ts
npx prisma generate --config prisma7.config.ts
npm run dev                     # http://localhost:3000
```

Run every command from the folder that holds `package.json`. The Google OAuth redirect URI must match the port the app runs on (`http://localhost:3000/api/auth/callback/google` by default).

Main settings in `.env` (all documented in `.env.example`):

| Variable | Purpose |
|---|---|
| `ALLOWED_EMAILS` | Google accounts allowed to sign in |
| `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`, `GROQ_API_KEY` | LLM providers; set at least one |
| `CLASSIFIER_CHAIN` | Provider order, default `anthropic,gemini,groq` |
| `CLASSIFIER_MODEL`, `GEMINI_MODEL`, `GROQ_MODEL` | Optional model overrides |
| `CRON_SECRET` | Bearer token for calling `/api/sync` and `/api/classify` from a scheduler |

Other commands:

```bash
npm test                                     # unit tests
npm run seed:demo -- you@example.com         # demo applications for a signed-in user
npm run eval:classifier                      # score the chain against fixtures/emails/ (makes API calls)
npm run eval:classifier -- --provider groq   # score one provider
```
