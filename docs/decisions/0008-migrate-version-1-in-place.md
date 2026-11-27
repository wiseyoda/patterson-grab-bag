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
- `0003` transforms the tables in place, in one explicit transaction, written by hand.
- Tokens and URL paths are unchanged, so existing links keep working.
- Sealed Gmail tokens are reassembled into a versioned format the new code can still open.
- A read-only preflight script reports any rows that would not convert, before anything is changed.

## Consequences

- No exchange, participant, match or link is lost in the upgrade.
- The migration is tested: an integration test rebuilds a version 1 database with data shaped like
  production's, upgrades it, and checks the result, and separately checks that a failing migration
  changes nothing.
- The code carries a small amount of history: the token format accepts UUIDs, and `Sealer` can
  still open version 1 envelopes.
- Hand-written SQL has to be kept in agreement with `schema.prisma`. `prisma migrate diff` shows
  none after the migrations run, and the migration test asserts that.
- Prisma does not make migrations transactional by itself, which the migration test discovered.
  Multi-statement migrations in this repository wrap themselves in `BEGIN` and `COMMIT`.
