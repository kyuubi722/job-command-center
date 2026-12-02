# syntax=docker/dockerfile:1

# ---- 1. deps: install every package (dev ones too: the build and Prisma CLI need them)
FROM node:24-slim AS deps
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
RUN npm ci

# ---- 2. build: generate the Prisma client and build Next.js in standalone mode
FROM deps AS build
COPY . .
# Prisma's config reads DATABASE_URL; generate and build never connect, so a placeholder is enough.
ENV DATABASE_URL="postgresql://build:build@localhost:5432/build" \
    NEXT_TELEMETRY_DISABLED=1
RUN npx prisma generate --config prisma7.config.ts && npm run build

# ---- 3. migrate: one-shot container that applies pending migrations, then exits
FROM build AS migrate
CMD ["npx", "prisma", "migrate", "deploy", "--config", "prisma7.config.ts"]

# ---- 4. runner: only what the server needs to run, no source or dev packages
FROM node:24-slim AS runner
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
USER node
EXPOSE 3000
CMD ["node", "server.js"]
