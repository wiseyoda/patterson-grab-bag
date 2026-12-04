# Grab Bag

Draw names for a gift exchange. Add everyone, press one button, and send each person a private
link that shows who they drew. Nobody else can see a match, and that includes the organizer.

![The Grab Bag home page: names on slips of paper beside a form to start an exchange](docs/screenshots/home.png)

| Organize                                                    | Draw                                                    | Unfold                                                      |
| ----------------------------------------------------------- | ------------------------------------------------------- | ----------------------------------------------------------- |
| ![The organizer page](docs/screenshots/organizer-setup.png) | ![After the draw](docs/screenshots/organizer-drawn.png) | ![A participant's slip](docs/screenshots/slip-unfolded.png) |

## What it does

- **Blind draw.** As fair as names out of a hat: every valid arrangement is equally likely.
  ([One exception](docs/ARCHITECTURE.md#the-draw): a group of more than 18 split into two large
  camps that may only draw from each other still gets a valid draw, but not a perfectly even
  one.) Nobody draws themselves, and pairs you keep apart never draw each other.
- **No accounts.** The organizer gets one secret link; each participant gets their own.
- **A match is shown only when asked for.** A participant's page arrives without the name in it.
  They tap to unfold their slip, and it folds away again on the next visit.
- **Wishlists.** Each person can leave gift hints that only whoever drew them can read.
- **Send links your way.** Text, your mail app, the share sheet, copy and paste, or invitations and
  reminders sent from your own Gmail address.
- **Change your mind.** Redraw for everyone who has not looked yet, or reset and start over.

## Run it locally

You need Node 24, [pnpm](https://pnpm.io) and Docker.

```bash
pnpm install
pnpm db:up        # Postgres 17 in Docker, on 127.0.0.1:5547
pnpm db:migrate   # create the tables
pnpm dev          # http://localhost:3000
```

No env file is needed: outside production the app uses the database from `compose.yaml`.
`pnpm db:seed` (or `pnpm db:seed --drawn`) creates a demo exchange and prints its links.

## Commands

| Command                 | What it does                                                                              |
| ----------------------- | ----------------------------------------------------------------------------------------- |
| `pnpm dev`              | Development server                                                                        |
| `pnpm build`            | Production build                                                                          |
| `pnpm check`            | Everything CI's first job runs: format, lint, types, unit, integration                    |
| `pnpm test`             | Unit tests (no database)                                                                  |
| `pnpm test:integration` | Service tests against real Postgres, including the version 1 upgrade                      |
| `pnpm test:e2e`         | Browser tests against a production build (`PW_CHANNEL=chrome` to use the Chrome you have) |
| `pnpm db:migrate`       | Apply migrations to the configured database                                               |
| `pnpm db:migrate:dev`   | Create a migration after editing `prisma/schema.prisma`                                   |
| `pnpm format`           | Format with Prettier                                                                      |

## Where things are

```
src/domain/      Pure logic: the draw, dates, parsing, validation. No I/O, no framework.
src/server/      Database access, services, encryption, Gmail, rate limiting.
src/app/         Pages, Server Actions and the two API routes.
src/components/  The interface.
prisma/          Schema and migrations.
tests/           Integration tests (real Postgres) and browser tests (Playwright).
docs/            Everything below.
```

## Documentation

| Read this                              | To learn                                                           |
| -------------------------------------- | ------------------------------------------------------------------ |
| [Architecture](docs/ARCHITECTURE.md)   | How the code is layered, the data model, and how a draw works      |
| [Security](docs/SECURITY.md)           | What is protected, from whom, and the risks that are accepted      |
| [Configuration](docs/CONFIGURATION.md) | Every environment variable                                         |
| [Deployment](docs/DEPLOYMENT.md)       | Vercel, Postgres, Google OAuth, and upgrading a version 1 database |
| [Development](docs/DEVELOPMENT.md)     | Testing strategy, conventions, and how to make common changes      |
| [Design](docs/DESIGN.md)               | The visual system and the writing voice                            |
| [Decisions](docs/decisions/README.md)  | Why the significant choices were made                              |
| [Changelog](CHANGELOG.md)              | What changed between versions                                      |
