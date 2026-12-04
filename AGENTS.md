# Grab Bag

A Secret Santa organizer: Next.js 16 (App Router, Server Actions), React 19, Prisma 7 on Postgres,
Tailwind 4, pnpm. Blind draw with exclusions, private links instead of accounts, wishlists.

Read first: `README.md`, then `docs/ARCHITECTURE.md`. For why something is the way it is:
`docs/decisions/`.

## Commands

```bash
pnpm install            # also runs prisma generate
pnpm db:up              # local Postgres (Docker) on 127.0.0.1:5547
pnpm db:migrate         # apply migrations to the configured database
pnpm dev                # http://localhost:3000, no env file needed
pnpm db:seed [--drawn]  # demo exchange; prints its links (local databases only)

pnpm check              # format:check + lint + typecheck + unit + integration. Run before "done".
pnpm test               # unit; one file: pnpm vitest run --project unit src/domain/assignment.test.ts
pnpm test:integration   # needs pnpm db:up
PW_CHANNEL=chrome pnpm test:e2e   # browser tests on a production build, using installed Chrome
pnpm format             # Prettier
```

## Layout

- `src/domain/` pure logic (draw algorithm, dates, parsing, Zod schemas). No I/O, no Node, no
  React, no Next: ESLint enforces it.
- `src/server/` services, Prisma client, sealing, Gmail, rate limiting. Every file begins with
  `import "server-only"`.
- `src/app/` pages, Server Actions (`actions.ts` beside each page), and two route handlers.
- `src/components/` UI by screen (`landing`, `organizer`, `reveal`) plus `ui` primitives.
- `prisma/` schema and hand-reviewed SQL migrations. `tests/integration`, `tests/e2e`.

## Rules

- **The organizer must never receive a match.** `getOrganizerEvent` does not even select
  `recipientId`; keep it that way, and return no wishlist text. `tests/integration/blindness.test.ts`
  guards this; run it after touching `src/server/events.ts`.
- **A match leaves the server only through `openMatch`**, called by a Server Action on a tap. Never
  from a page render or any `GET`.
- **Never log or expose tokens** (`adminToken`, `accessToken`). Log ids.
- Anything that changes the roster, the exclusions, the draw, or who has been sent or has opened
  a link runs inside `withEventLock` (`src/server/event-lock.ts`).
- Validate at the edge with a schema from `src/domain/schemas.ts`; services take clean, typed input.
- Expected failures throw `AppError` with a message written for the person; let the rest propagate.
- Read `process.env` only in `src/server/env.ts` (`src/proxy.ts` reads `NODE_ENV`, nothing
  else). New variables are documented in `docs/CONFIGURATION.md`.
- Colors and fonts come from the tokens in `src/app/globals.css`. Tailwind's stock palette is
  removed on purpose. The handwriting font is for names on slips only.
- No `any`, no `!` assertions, American spelling, sentence case in the interface.
- Conventional Commits.

## Traps

- `pnpm db:migrate` reads `DATABASE_URL` from the real environment only (`prisma.config.ts` ignores
  env files on purpose) and otherwise targets the local database. To migrate anything else, give
  the URL on the command line. Never point it at production casually.
- Prisma commits a plain migration file statement by statement, so a failure half-way stays
  half-applied. Wrap every migration in one `DO $migration$ BEGIN … END $migration$;` block
  (a test enforces it). Not `BEGIN`/`COMMIT`: a failure inside them hides its real error.
- `CHECK` constraints live only in migration SQL (Prisma does not model them); they are noted in
  comments in `schema.prisma`.
- Every page renders per request because the CSP nonce is per request. Do not add `loading.tsx`
  above a page that can call `notFound()`: the response would be committed as `200` before the 404.
- Nothing may inject `<style>` or `<script>` at runtime without the nonce; check before adding a UI
  library (`docs/decisions/0006-platform-primitives-and-strict-csp.md`).
- Dates: `eventDate` is a calendar date (`PlainDate`), not an instant. Do not pass it through
  `new Date()` and local-time formatting.
- Tests that run server modules under Vitest rely on the `server-only` alias in `vitest.config.ts`;
  scripts run with `tsx --conditions=react-server` for the same reason.
- Integration and e2e suites drop and recreate their own databases (`grab_bag_test`,
  `grab_bag_e2e`) on the local server. They never touch `grab_bag`.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
