---
name: db-migration
description: Prisma 7 schema-change procedure for this project. Use when editing prisma/schema.prisma (adding or changing a model, field, enum, relation or index) or when a migration fails.
---

# Database migration

The database is Postgres 16 from `docker-compose.yml`; Prisma is pinned to the exact same version for `prisma` and `@prisma/client` in `package.json`. Every schema change ships as a reviewed migration file committed under `prisma/migrations/`.

## Steps

1. **Confirm the project root.** Run `npx prisma --version`. It must print the pinned version with no "Need to install" prompt; a prompt means the shell is outside the project and npx would fetch the npm `latest` tag (a pre-release). Done when the pinned version prints.
2. **Confirm the database is up.** `docker compose ps` shows `db` as `healthy`; if not, `docker compose up -d` and wait for `healthy`.
3. **Edit the schema**, then run `npx prisma format` and `npx prisma validate`. Done when validate reports the schema is valid.
4. **Create the migration without applying it:** `npx prisma migrate dev --create-only --name <snake_case_summary>`.
5. **Review the generated `migration.sql`** against the destructive list below. Show the user every destructive statement with the rows it can affect, and apply only after they agree. Done when each statement is either safe or approved.
6. **Apply it:** `npx prisma migrate dev`, then `npx prisma generate` (Prisma 7 no longer generates after migrating).
7. **Check the code still compiles:** `npx tsc --noEmit`. Done when it exits cleanly, or every new type error is listed with the file that needs updating.

## Destructive statements

- `DROP TABLE`, `DROP COLUMN`: data is gone.
- `ALTER COLUMN ... SET NOT NULL`, or a new required column without `@default`: fails on a table that already has rows. Add a default, or add the column as optional, backfill, then make it required in a second migration.
- Removing or renaming an enum value: Postgres rejects it while rows still use that value; migrate those rows first.
- Changing a column's type: may fail or silently truncate.
- A renamed field shows up as drop + add. Rewrite the SQL as `ALTER TABLE ... RENAME COLUMN` to keep the data.

## Rules

- Applied migrations are history: change the schema with a new migration, leaving existing migration files as they are.
- `prisma migrate reset` deletes every row in the local database. Ask the user before running it.
- Production (Railway) applies migrations with `prisma migrate deploy` only.
- `Account`, `Session`, `User` and `VerificationToken` follow the shape `@auth/prisma-adapter` requires. Add fields to them freely; keep the existing field names.
- Upgrading Prisma means upgrading `prisma` and `@prisma/client` together, to the same exact version, as its own change. The "Update available" banner advertises a pre-release; stay on the pinned version.
