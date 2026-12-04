# Development

How to work on Grab Bag: setup, the test suites and what each one is for, conventions, and
recipes for the changes that come up most.

- [Setup](#setup)
- [Testing](#testing)
- [Conventions](#conventions)
- [Recipes](#recipes)
- [Troubleshooting](#troubleshooting)

## Setup

Requirements: Node 24 (`.nvmrc`), pnpm (the version in `package.json` is fetched automatically),
and Docker for the local database.

```bash
pnpm install      # also generates the Prisma client
pnpm db:up        # Postgres 17 on 127.0.0.1:5547, data kept in a Docker volume
pnpm db:migrate
pnpm dev
```

No env file is required ([why](CONFIGURATION.md#database_url)). `pnpm db:seed` creates a demo
exchange with nine people; `pnpm db:seed --drawn` adds a draw, a few sent links and two opened
slips, which is the quickest way to see every state of the organizer page.

pnpm blocks dependency install scripts unless they are listed in `pnpm-workspace.yaml`, and
refuses packages published in the last 24 hours. Both are deliberate supply-chain guards; if an
install fails on a just-released version, wait a day or pick the previous one.

## Testing

Three suites, each with a different job. `pnpm check` runs the first two plus formatting, lint and
types; CI runs all three.

| Suite       | Command                 | Runs against                         | Proves                                                        |
| ----------- | ----------------------- | ------------------------------------ | ------------------------------------------------------------- |
| Unit        | `pnpm test`             | Nothing external                     | The pure logic is right                                       |
| Integration | `pnpm test:integration` | Real Postgres                        | The services keep their promises, including under concurrency |
| End-to-end  | `pnpm test:e2e`         | A production build in a real browser | The whole thing works for a person, and is accessible         |

### Unit (`src/**/*.test.ts`)

Colocated with the code. Fast enough to run on every save (`pnpm test:watch`).

The draw algorithm is tested with [fast-check](https://fast-check.dev): instead of a handful of
examples, it generates hundreds of random groups and exclusion sets and checks each result against
a brute-force enumeration of every valid assignment. Randomness is injected, so a failure prints a
seed that reproduces it.

### Integration (`tests/integration`)

These call the service functions directly against a real database: no mocks of Prisma, because the
things worth testing here (unique constraints, row locks, cascades, raw SQL) only exist in
Postgres.

- `global-setup.ts` drops and recreates a `grab_bag_test` database and migrates it once per run.
- Every test starts from empty tables.
- Google is the only thing faked. `gmail.test.ts` replaces `fetch` with a scripted stand-in and
  asserts on the exact requests the app would have sent.

Three files deserve a mention:

- **`blindness.test.ts`** fails if the organizer's data could depend on a match. Its strongest
  case rewrites who drew whom, four different ways, and requires the organizer's data to come
  out byte for byte the same each time. If you add a field to `OrganizerEvent`, this is the test
  that decides whether it was safe.
- **`actions.test.ts`** calls the Server Actions the way a stranger could: malformed tokens,
  arguments of the wrong type, ids from somebody else's exchange.
- **`migrations.test.ts`** rebuilds a version 1 database (the original migration, the untracked
  changes, and data shaped like production's), upgrades it with the real migrations, and checks
  the result. It also checks that a migration that fails changes nothing, and that data the
  upgrade must refuse is refused, with the preflight script naming it.
- **`draw.test.ts`**, **`reveal.test.ts`** and **`gmail.test.ts`** include races: two draws at once, a
  redraw against a participant opening their slip, and a reset landing in the middle of a batch
  of emails.

### End-to-end (`tests/e2e`)

Playwright builds the app, creates a fresh `grab_bag_e2e` database, starts the production server
on port 3311, and drives Chromium at desktop and phone sizes.

```bash
pnpm exec playwright install chromium   # once
pnpm test:e2e

PW_CHANNEL=chrome pnpm test:e2e         # or use the Chrome already on this machine
```

- `journey.spec.ts` is one long test of an exchange from the home page to deleted, written as
  steps that depend on each other.
- `privacy.spec.ts` checks what leaves the server: a participant's page fetched without JavaScript
  contains no other names, and no response to the organizer page mentions a recipient.
- `accessibility.spec.ts` runs axe-core (WCAG 2.2 A and AA) on every screen and state in both
  color schemes, plus a keyboard-only pass. Automated checks are a floor: they catch contrast,
  names, roles and structure, not whether the page makes sense.
- `security.spec.ts` asserts the response headers.
- `gmail.spec.ts` covers the two ends of connecting Gmail that happen in the browser: leaving for
  the consent screen with a flow cookie, and coming back cancelled or forged. The suite runs with
  placeholder Google credentials and intercepts the consent screen, so Google is never contacted.

Each test presents its own `X-Forwarded-For` address. The app rate-limits exchange creation per
address, and rather than switching that off for tests, the suite behaves like many visitors.

## Conventions

**Language.** TypeScript in strict mode with `noUncheckedIndexedAccess`. No `any`, and no `!`
assertions: narrow instead. ESLint runs typescript-eslint's `strictTypeChecked` set.

**Layers.** See [Architecture](ARCHITECTURE.md#layers). The short version: logic that needs no
I/O goes in `src/domain` and is pure; anything touching the database or the network goes in
`src/server`; `src/app` only wires requests to services.

**Validation happens once, at the edge.** Every Server Action parses its input with a schema from
`src/domain/schemas.ts`, which also normalizes it (trimmed, blank to `null`, emails lower-cased).
Services receive typed, clean values and do not re-validate.

**Errors.** Throw `AppError` for anything a person can cause and should be told about, with a
message written for them. Let everything else propagate; the action wrapper logs it.

**Writing for the interface.** Sentence case. Buttons say what they do ("Draw names", not "Submit")
and the confirmation uses the same words ("Names drawn"). Errors say what happened and what to do,
and do not apologize. See [Design](DESIGN.md#voice).

**Comments** explain why, not what. If a block needs a comment to say what it does, rename things
until it does not.

**Commits** follow [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`,
`test:`, `docs:`, `chore:`, `refactor:`).

**Spelling** is American throughout, in code and in the interface.

## Recipes

### Change the database schema

1. Edit `prisma/schema.prisma`.
2. `pnpm db:migrate:dev --name describe-the-change` creates a migration and applies it locally.
3. Read the generated SQL, then wrap all of it in a single block:

   ```sql
   DO $migration$
   BEGIN
       -- the generated statements
   END
   $migration$;
   ```

   Prisma runs a plain file one statement at a time and commits each, so a migration that fails
   half-way would stay half-applied. One `DO` block is one statement, which Postgres runs all or
   nothing. (An explicit `BEGIN`/`COMMIT` is also atomic but reports any failure as "current
   transaction is aborted", losing the reason.) `migrations.test.ts` fails if a migration is not
   shaped this way. Inside the block a bare `SELECT` must be written `PERFORM`, and nothing that
   cannot run in a transaction, such as `CREATE INDEX CONCURRENTLY`, may appear.

4. If the migration transforms existing data, write the transformation by hand and add a case to
   `tests/integration/migrations.test.ts`.
5. `CHECK` constraints are not modeled by Prisma. Add them in the migration SQL and note them in a
   comment beside the field in `schema.prisma`.

### Add something the organizer can do

1. Write the service function in `src/server`. If it changes an exchange, run it inside
   `withEventLock`.
2. Add an integration test for it, including the cases it must refuse.
3. Add a Server Action in `src/app/admin/[adminToken]/actions.ts`. It should parse its arguments,
   call the service, and call `refresh()`.
4. Call it from a component with `useAction` (event handlers) or `useFormAction` (forms).
5. If it returns anything about participants to the organizer, run `blindness.test.ts`.

### Add an environment variable

Add it to the schema in `src/server/env.ts`, document it in [Configuration](CONFIGURATION.md), and
add a case to `src/server/env.test.ts`. Do not read `process.env` anywhere else.

### Regenerate the link-preview image or app icon

Edit `scripts/brand/social-card.html` or `src/app/icon.svg`, then:

```bash
PW_CHANNEL=chrome pnpm exec tsx scripts/render-brand-assets.ts
```

## Troubleshooting

**"Could not reach the test database server."** The database container is not running:
`pnpm db:up`.

**Port 5547 is taken.** Something else is using it. Change the host port in `compose.yaml` and set
`DATABASE_URL` and `TEST_DATABASE_SERVER_URL` to match.

**Type errors about `PageProps` or routes after adding a page.** Route types are generated:
`pnpm typecheck` runs `next typegen` first, as does `pnpm dev`.

**An integration test hangs on a transaction.** A test that fails while holding the event lock can
leave a connection open. Re-running resets the test database.

**The e2e server will not start.** Port 3311 may still be held by a previous run:
`lsof -ti tcp:3311 | xargs kill`.
