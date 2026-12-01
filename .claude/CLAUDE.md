# Job Command Center

Personal job-application tracker that syncs Gmail, classifies application emails (Claude, with Gemini and Groq fallbacks), displays status on a Kanban board, and drafts follow-ups. Portfolio repository: code quality, commit history, skills, and this file are part of the public showcase.

## Agent Behavior & Communication

- **No hand-holding or CLI walkthroughs.** Assume an experienced developer. Do not explain basic terminal commands, file navigation, or step-by-step setup tutorials unless explicitly asked.
- **Execute directly, report concisely.** Run commands, apply edits, and verify results directly rather than printing instructions for the user to copy-paste. Keep responses brief and focused on diffs, trade-offs, and blockers.
- **Always run tests after every implementation.** After writing or modifying code, automatically run the relevant test suite (and `npm run eval:classifier` if prompts/classification logic changed). Fix any failures before finishing—never leave broken tests or ask the user to run them manually.
- **Verify framework APIs locally.** Next.js 16 differs from earlier major versions; check `node_modules/next/dist/docs/` before relying on prior knowledge.

## Stack & Architecture

- **Framework:** Next.js 16 (App Router), TypeScript. App code lives under `src/` (`src/app/`, `src/components/`, `src/lib/`, `src/proxy.ts`; Auth.js config in `src/lib/auth.ts`). Path alias `@/*` maps to `src/*`.
- **Database & ORM:** Postgres 16 via Docker Compose (`docker-compose.yml`, named volume `pgdata`). Prisma pinned strictly to `7.10.1` (`prisma` and `@prisma/client`). Client generates to `src/generated/prisma` (git-ignored) and imports from `@/generated/prisma/client`. Runtime uses `@prisma/adapter-pg`; CLI reads `DATABASE_URL` via `prisma7.config.ts`.
- **Auth:** Auth.js v5 (`next-auth@beta`) with Google OAuth and `@auth/prisma-adapter`. Tokens persist server-side in `Account` for background sync.
- **Integrations:** `googleapis` (Gmail & Calendar read-only scopes), `@anthropic-ai/sdk` (Claude Messages API).
- **Classifier:** `src/lib/classify/` tries providers in `CLASSIFIER_CHAIN` order (Claude, Gemini, Groq; providers without a key are skipped). Prompt, schema and fallback rules are documented in `src/lib/classify/CLASSIFIER.md`; read it before changing them.
- **Sources:** per-user "Look out for" and "Ignore" sender lists (`SenderRule`, managed in the Sources panel) feed the Gmail query and prefilter in `src/lib/gmail/`.
- **Deployment:** Railway (private access over developer VPN).

## Commands

Run from the repository root (where `package.json` lives—running `npx prisma` from a parent directory pulls Prisma 8 pre-release). Every Prisma CLI call needs `--config prisma7.config.ts`:

```bash
docker compose up -d                 # Start Postgres; wait for "healthy"
npm run dev                          # Start dev server (http://localhost:3000)
npm test                             # Run unit/integration tests (required after every change)
npm run eval:classifier              # Score the classifier on labeled fixtures (after prompt/classification changes)
npm run build                        # Typecheck and verify production Next.js build
npx prisma migrate dev --config prisma7.config.ts && npx prisma generate --config prisma7.config.ts
```
