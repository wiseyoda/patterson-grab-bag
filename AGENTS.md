# patterson-grab-bag

Status: archived; successor: none known. Monorepo of small experiments and prototypes, one project
per `projects/<name>/`. Only project so far: `projects/secret-santa`, a Next.js 16 gift-exchange app
with blind administration (admin can't see assignments).

Read first: README.md -> `projects/secret-santa/docs/SPECS.md`. Never infer status from this file.

## Commands

Run from the project folder, e.g. `cd projects/secret-santa`:

```bash
make setup     # npm install
make fmt       # Prettier
make lint      # ESLint
make test      # Jest; single file: npm run test -- path/to/test.ts
make run       # dev server
make build     # production build
make db-check / make db-migrate / make db-migrate-dev / make db-seed   # Prisma
```

## Layout

- `projects/<name>/` -- one project per subdirectory, own deps and tooling (`src/`, `tests/`,
  `docs/`, own `package.json`/`Makefile`); `shared/` is for cross-project utilities (empty so far)
- `projects/secret-santa/src/lib/` -- `db.ts` (Prisma client), `derangement.ts` (no-self-assignment
  algorithm), `gmail-auth.ts` + `gmail-send.ts` (Gmail OAuth email sending), `encryption.ts` (OAuth
  token encryption), `env.ts`, `logger.ts` (writes to `error.log`)
- `projects/secret-santa/src/app/api/` -- `events/` (create), `admin/[adminToken]/` (manage,
  randomize, notify, resend), `reveal/[accessToken]/` (participant reveal)
- Stack (secret-santa): Next.js 16 App Router, React 19, TypeScript, Prisma on Postgres (Vercel
  Postgres/Prisma Accelerate), Tailwind 4 + shadcn/ui, Gmail API via Google OAuth for email,
  Jest + ts-jest

## Rules

- New project: own `README.md` describing stack/purpose, `src/`, `tests/`, `docs/` as needed. Keep
  the repo root to docs and meta files only.
- kebab-case directories, PascalCase classes/components, camelCase functions/variables (snake_case
  for Python if a project uses it)
- GUID-based access (secret-santa): admin/participant links are UUID tokens, no auth; admin
  endpoints never expose assignment mappings; participant list locks after randomization
- Never commit secrets; `.env.local` + `.env.example` template. Real vars per `src/lib/env.ts`:
  `PRISMA_DATABASE_URL` (or `POSTGRES_PRISMA_URL`/`POSTGRES_URL`), `DIRECT_URL`, `GOOGLE_CLIENT_ID`,
  `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`, `OAUTH_TOKEN_ENCRYPTION_KEY`

## Traps

- Debugging secret-santa: check `projects/secret-santa/error.log` first (`tail -50 ...error.log`);
  server-side errors log there with timestamp, level, message, stack trace
- `projects/secret-santa/.env.example` is stale (still lists `RESEND_API_KEY`) -- email moved from
  Resend to Gmail via Google OAuth; trust `src/lib/env.ts` over the example file

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
