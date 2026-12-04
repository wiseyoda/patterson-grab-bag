# 8. Migrate the version 1 database in place

## Context

Version 2 changes most of the schema. The version 1 database holds real exchanges, and its
structure had drifted from its migration history: a column and two tables had been added with
`prisma db push`, so the one recorded migration no longer described the database.

Starting again with an empty database would have been simpler and would have thrown away those
exchanges and broken every link that had been sent.

## Decision

Keep the data and the links.

- `0002` is an idempotent migration that recreates the untracked objects only if they are missing.
  On the drifted database it does nothing; on a fresh one it builds them. Either way the history
  matches the schema afterwards, without anyone running `prisma migrate resolve` by hand.
- `0003` transforms the tables in place, all or nothing, written by hand. It refuses outright the
  one kind of data that would be wrong rather than merely old: a participant assigned to
  someone in a different exchange.
- Tokens and URL paths are unchanged, so existing links keep working.
- Sealed Gmail tokens are reassembled into a versioned format the new code can still open.
- A read-only preflight script reports any rows that would not convert, before anything is changed.

## Consequences

- No exchange, participant or link is lost in the upgrade, and no match from a completely drawn
  exchange. An exchange that version 1 had locked with somebody still unmatched is a state
  version 2 cannot represent: it returns to setup and its partial matches are cleared.
- The migration is tested: an integration test rebuilds a version 1 database with data shaped like
  production's, upgrades it, and checks the result, and separately checks that a failing migration
  changes nothing.
- The code carries a small amount of history: the token format accepts UUIDs, and `Sealer` can
  still open version 1 envelopes.
- Hand-written SQL has to be kept in agreement with `schema.prisma`. `prisma migrate diff` shows
  none after the migrations run, and the migration test asserts that.
- Atomicity had to be built, and it took three attempts to get right. Prisma commits a plain
  migration file one statement at a time, so the first version of `0003` could fail half-way and
  stay half-applied. Wrapping it in `BEGIN` and `COMMIT` fixed that and broke something else: a
  failure then surfaces as "current transaction is aborted" and the real cause is lost. Removing
  them appeared to work, but only because Prisma happens to send a file whole when it contains
  dollar-quoting, which an independent review caught. Each migration is now a single `DO` block:
  one statement, atomic in Postgres whatever sends it, with the real error intact. A test
  asserts the atomicity, the error message, and that every later migration keeps the shape.
