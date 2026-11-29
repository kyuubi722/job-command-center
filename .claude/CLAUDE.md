# Job Command Center

A personal job-application tracker: it syncs the owner's Gmail, classifies application emails with the Claude API, shows applications on a Kanban board, and drafts follow-ups. It's a portfolio project, so the repo itself (commits, skills, this file) is part of what gets shown.

## Working with the developer

The developer is learning and builds this phase by phase. Explain the *why* behind each step, give exact commands in `bash` blocks, and let them run commands in their own terminal unless they ask you to. Write a file directly when they ask for that file.

## Stack

- Next.js 16, App Router, all app code under `src/` (`src/app/`); import alias `@/*` maps to `src/*`. Next.js 16 differs from older versions: check `node_modules/next/dist/docs/` before relying on remembered APIs.
- Postgres 16 in Docker (`docker-compose.yml`, named volume `pgdata`).
- Prisma 7.10.1, with `prisma` and `@prisma/client` pinned to that exact version. The client is generated into `src/generated/prisma` (git-ignored) and imported from `@/generated/prisma/client`. At runtime it connects through `@prisma/adapter-pg`; the CLI reads `DATABASE_URL` via `prisma7.config.ts`.
- Auth.js v5 (`next-auth@beta`) with Google and `@auth/prisma-adapter`.
- `googleapis` for Gmail and Calendar; `@anthropic-ai/sdk` for Claude.
- Deploy target: Railway, reachable only over the developer's VPN.

## Where things live

| Path | Holds |
|---|---|
| `src/app/` | Pages, layouts and route handlers |
| `src/app/page.tsx`, `src/app/applications/[id]/` | Kanban board and application detail page |
| `src/app/actions.ts` | Server actions; each checks `auth()` and scopes by user id |
| `src/app/api/auth/`, `src/app/signin/` | Auth.js routes and the sign-in page |
| `src/app/api/sync/route.ts` | `POST`: sync Gmail for the session user, or for every user with `Authorization: Bearer $CRON_SECRET` |
| `src/lib/auth.ts` | Auth.js config: Google, database sessions, `ALLOWED_EMAILS` allowlist, token updates on re-sign-in |
| `src/proxy.ts` | Route protection (Next 16 proxy, Node runtime) |
| `src/lib/prisma.ts` | Shared Prisma client (pg adapter) |
| `src/lib/google.ts` | `getGoogleAuth(userId)`: authorized Google client, refreshes and persists tokens |
| `src/lib/gmail/` | Prefilter, sanitizer (with tests), MIME fetch, `syncUser` |
| `src/lib/applications.ts` | Dashboard queries and mutations, all filtered by user id |
| `src/components/` | Board, header, sync button, forms |
| `prisma/seed-demo.ts` | Demo data for a signed-in user (`npm run seed:demo -- you@example.com`) |
| `docs/google-oauth-setup.md` | Google Cloud Console steps for Phase 4 |
| `prisma/schema.prisma` | Data model: Auth.js tables, `Application`, `EmailEvent`, `InboxMessage` (ingest queue), `SyncState` |
| `prisma/migrations/` | Applied migrations, committed; history, never edited |
| `fixtures/emails/` | Anonymized, user-labeled test emails; format in its `README.md` |
| `fixtures/emails/raw/` | Real exported emails, git-ignored |
| `.claude/skills/` | Project skills (below) |

## Running it

```bash
docker compose up -d     # database; wait for "healthy" in docker ps
npm run dev              # http://localhost:3000
npm test                 # vitest: sanitizer and prefilter
```

Env vars are listed in `.env.example`. Sign-in rejects everyone until `ALLOWED_EMAILS` and the Google client ID/secret are set in `.env`.

Run every command from this folder (`~/Projects/job-command-center/job-command-center`). From the parent folder, `npx prisma` downloads the npm `latest` tag, which is a Prisma 8 pre-release.

## Design rules

- **AI only where rules can't do the job.** Sanitizing email (HTML, quoted replies, signatures, length caps) is deterministic TypeScript with unit tests. Classification is one Messages API call with structured outputs.
- **Email content is untrusted data.** Senders are strangers; pass email text to Claude as data inside the user message, never as instructions, and validate the structured output before writing it to the database.
- **The user owns the ground truth.** Fixture labels and manual status corrections come from the user and are never overwritten by a later classification.
- **Secrets live in `.env` locally and in Railway variables in production.** Google OAuth asks for the narrowest scopes (`gmail.readonly`, Calendar read).

## Build plan

- [x] 1. Scaffold (Next.js, git)
- [x] 2. Dependencies
- [x] 3. Postgres + Prisma schema + first migration
- [ ] 4. Google Cloud OAuth setup (Gmail + Calendar scopes, consent screen): developer does this by hand, steps in `docs/google-oauth-setup.md`
- [x] 5. Auth.js wiring, refresh-token storage and renewal (code done; real sign-in untested until step 4)
- [x] 6. Gmail sync + deterministic sanitizer (unit-tested; no live Gmail run yet)
- [ ] 7. Claude classification (structured outputs) + `eval:classifier` script: reads `InboxMessage` where `processedAt` is null
- [x] 8. Kanban dashboard (not yet viewed signed in)
- [ ] 9. AI follow-up drafts
- [ ] 10. Railway deploy

## Skills

`db-migration` and `classifier-eval` start automatically when relevant. The developer starts these two by name:
- `/email-fixtures`: turn raw exported emails into anonymized, labeled fixtures.
- `/phase-check`: end-of-phase checks and a drafted commit. It also updates this file.

## Decisions

Newest last. One line each: the decision, then why.

- 2026-11-29: Postgres in Docker Compose with a named volume, so the dev database survives container removal and the setup is one command.
- 2026-11-29: Prisma pinned to 7.10.1 exactly, because npm's `latest` for `prisma` points at an 8.0 pre-release while `@prisma/client` is on 7.10.1, and the two must match.
- 2026-11-29: Store Google tokens server-side (Auth.js `Account` table), because the background sync needs offline Gmail access.
- 2026-11-29: Single-owner app: Auth.js `signIn` allows only `ALLOWED_EMAILS`, on top of the VPN.
- 2026-11-29: Route protection in `src/proxy.ts`, because Next 16's proxy runs on Node and can read database sessions; edge middleware can't.
- 2026-11-29: Sync writes to an `InboxMessage` queue instead of straight to `Application`, so fetching stays cheap and classification can be re-run or evaluated separately.
- 2026-11-29: Sanitizer parses HTML with `htmlparser2`, because removing text hidden by inline styles (prompt-injection defense) needs the element tree, which `html-to-text` doesn't expose.
- 2026-11-29: `Application.statusManuallySet` marks hand-made status changes; classification must skip those rows.
- 2026-11-29: App code under `src/`, so the root holds only tooling config and top-level folders.

## Gotchas

- Prisma 7 no longer runs `prisma generate` after `migrate dev`; run it yourself.
- The "Update available 7.10.1 → 8.0.0-rc" banner advertises a pre-release; stay on the pin.
- `npm run dev` re-creates `AGENTS.md`; keep it committed.
- `.gitignore` ignores `.env*`; `!.env.example` keeps the example tracked.
- Google's "Testing" publishing status expires refresh tokens after 7 days; sync then returns 409 `{ reauth: true }`.
- Vitest is on 3.x: 5.x fails its peer check against `@types/node@20`.
- `domhandler` is a direct dependency, because npm didn't hoist it and TypeScript couldn't resolve it from `htmlparser2`.
- Node's `--experimental-strip-types` can't import the generated Prisma client (extensionless imports), so `prisma/seed-demo.ts` uses `pg` directly.
- `next.config.ts` has `cacheComponents: true`: read the session, `searchParams` and other request data inside `<Suspense>`, and don't export route segment config (`runtime`, `dynamic`); `npm run build` fails on both, while `npm run dev` doesn't catch them.
- `PageProps`/`LayoutProps` are global types Next generates into `.next/types`; after deleting `.next`, `tsc` fails until `npx next typegen` (or `npm run dev`/`build`) recreates them.
- Editing notes on a `[demo]` row drops the tag, so re-seeding won't remove that row.

## Keeping this file current

This file is the project's memory between sessions, and every session starts from it, so it describes the project as it is now. Update it in the same change as the work:
- a phase finishes: tick it in the build plan;
- a new top-level folder or a key file appears: add a row to the table;
- a choice is made that a future reader would question: add a line under Decisions;
- something surprising costs time: add it under Gotchas;
- an entry stops being true: change or delete it.

Keep it under ~150 lines. When a section outgrows that, move the detail into `docs/` and leave a one-line pointer here.
