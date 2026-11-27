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

There is one database variable. `prisma migrate` targets exactly what the app targets.

## Consequences

- A fresh clone runs with `pnpm install`, `pnpm db:up`, `pnpm db:migrate`, `pnpm dev`.
- A machine with nothing configured can only reach the throwaway local database. Migrating a real
  database takes an explicit `DATABASE_URL=… pnpm db:migrate` on the command line, where it is
  visible.
- The connection string of the local database appears in three places (`compose.yaml`,
  `src/server/env.ts`, `prisma.config.ts`). They must be changed together.
- Optional features (Gmail) still need variables, set in `.env.local` when wanted.
