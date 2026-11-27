# 7. Local development needs no env file

## Context

The usual pattern is a committed `.env.example` that each developer copies to `.env.local` and
fills in. The step is easy to forget, the example drifts from what the code actually reads
(version 1's did), and env files lying around are how a development machine ends up pointed at a
production database.

## Decision

Outside production, when `DATABASE_URL` is not set, the app and the Prisma CLI both use the local
database defined in `compose.yaml`. In production there is no default and the server will not
start without the variable.

Every variable is documented in one place, [Configuration](../CONFIGURATION.md), next to the code
that validates it (`src/server/env.ts`).

There is one database variable. The Prisma CLI takes it from the real environment only and
ignores env files, so that a connection string left in `.env.local` (by `vercel env pull`, for
instance) cannot be migrated by a bare `pnpm db:migrate`.

## Consequences

- A fresh clone runs with `pnpm install`, `pnpm db:up`, `pnpm db:migrate`, `pnpm dev`.
- Migrating a real database takes an explicit `DATABASE_URL=… pnpm db:migrate` on the command
  line, where it is visible. Nothing in a file can cause it.
- The app and the CLI can disagree: a `DATABASE_URL` in `.env.local` moves the running app and not
  the migrations. That asymmetry is the price of the guarantee above, and it is documented where
  the variable is.
- The connection string of the local database appears in three places (`compose.yaml`,
  `src/server/env.ts`, `prisma.config.ts`). They must be changed together.
- Optional features (Gmail) still need variables, set in `.env.local` when wanted.
