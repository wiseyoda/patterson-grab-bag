# Deployment

Grab Bag needs a Node 24 host and a Postgres database (it is developed and tested on Postgres 17).
These instructions use Vercel, which it was built for, but nothing in the code is Vercel-specific
beyond reading Vercel's environment variables to find its own URL.

- [First deployment](#first-deployment)
- [Google OAuth](#google-oauth) (optional)
- [Upgrading from version 1](#upgrading-from-version-1)
- [Routine operations](#routine-operations)

## First deployment

### 1. Database

Create a Postgres database with any provider and copy its connection string.

If the provider offers both a pooled and a direct connection string, use the **pooled** one for
the running app (serverless functions open many short-lived connections) and the **direct** one
when running migrations from your machine.

### 2. Create the tables

From a checkout of the repository:

```bash
pnpm install
DATABASE_URL="<direct connection string>" pnpm db:migrate
```

The command prints the database it is about to change before it changes it. On a new database it
applies all three migrations.

### 3. Vercel project

1. Import the repository into Vercel. The framework preset (Next.js), build command
   (`pnpm build`) and output are detected; leave them as they are.
2. Set **Node.js Version** to 24.x.
3. Add the environment variable `DATABASE_URL` (the pooled connection string) for the Production
   environment.
4. Deploy.

The organizer page declares `maxDuration = 120` seconds for its Server Actions. Nearly everything
finishes in milliseconds; the allowance exists for emailing a very large exchange, which goes out
one message at a time. A batch stops starting new emails 45 seconds in and tells the organizer
how many are left; sending again picks up where it stopped. If your plan caps function duration
below two minutes, lower `BATCH_TIME_BUDGET_MS` in `src/server/invitations.ts` to match: it
should sit 75 seconds under the cap, for the reason given beside it.

`pnpm build` runs `prisma generate` and then `next build`. It does not connect to the database and
does not run migrations: migrating is a deliberate step you take, not a side effect of a deploy.

### 4. Check it

- `https://<your-domain>/api/health` returns `{"status":"ok"}` when the app can reach the database,
  and `503` when it cannot.
- Create an exchange, add three people, draw, and open one participant's link.

Preview deployments work the same way. Give them their own database: a preview pointed at the
production database can change production data.

## Google OAuth

Skip this section to run without Gmail sending. Organizers can still text, email from their own
mail app, share and copy links.

### Create the OAuth client

1. In [Google Cloud Console](https://console.cloud.google.com/), create or pick a project.
2. Enable the **Gmail API** (APIs & Services, Library).
3. Configure the OAuth consent screen:
   - User type: **External**.
   - Scopes: `openid`, `.../auth/userinfo.email`, and `.../auth/gmail.send`.
4. Create credentials: **OAuth client ID**, type **Web application**.
5. Under **Authorized redirect URIs**, add exactly:

   ```
   https://<your-domain>/api/auth/gmail/callback
   ```

   For local development also add `http://localhost:3000/api/auth/gmail/callback`. The redirect
   URI must match the app's own idea of its address (see `APP_URL` in
   [Configuration](CONFIGURATION.md#app_url)) character for character.

### Configure the app

Set these three variables in Vercel and redeploy:

```
GOOGLE_CLIENT_ID=<from the credentials page>
GOOGLE_CLIENT_SECRET=<from the credentials page>
OAUTH_TOKEN_ENCRYPTION_KEY=<output of: openssl rand -base64 32>
```

### Testing mode versus published

`gmail.send` is a "sensitive" scope, and Google treats the client differently depending on its
publishing status:

|                     | Testing                                        | In production (verified) |
| ------------------- | ---------------------------------------------- | ------------------------ |
| Who can connect     | Only accounts listed as test users (up to 100) | Anyone                   |
| Consent screen      | Shows an "unverified app" warning              | Normal                   |
| Authorization lasts | **7 days**, then the organizer must reconnect  | Until revoked            |

For a family or an office, Testing mode is workable: add the organizers as test users, and connect
Gmail close to when the invitations go out. The app handles the seven-day expiry gracefully (the
organizer sees "Reconnect Gmail"). Opening it to the public requires Google's verification
process for sensitive scopes.

## Upgrading from version 1

Version 1 is the original deployment (Next.js 16.0, Prisma 5, API routes). Version 2 reshapes its
database in place and keeps every exchange, every participant, every Gmail connection, and the
matches of every exchange that was completely drawn. Existing organizer and participant links
keep working, because tokens and URL paths are unchanged.

One kind of exchange does not carry over as it was: one that version 1 had locked while somebody
still had no match. Version 2 has no such state, so that exchange returns to setup, and the
partial matches and the sent and viewed marks in it are cleared. The preflight below counts
them, so you know before you start.

How it has been checked:

- `tests/integration/migrations.test.ts`, part of `pnpm check` and of CI, rebuilds the version 1 schema (transcribed
  from the production database, including the changes that were never recorded as migrations),
  fills it with representative data, and upgrades it with the migrations exactly as they are in
  this repository.
- Before the guard against cross-exchange assignments was added to its first lines, `0003` was
  also run against a schema-only copy of the real production database, with no drift afterwards.
- The first version of the preflight below was run, read-only, against production and reported
  nothing blocking. It has gained checks since, so run it again before you upgrade.

### What the migrations do

| Migration                          | On a version 1 database                                                                                                                                                                                                                                                          |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `0001_init`                        | Already applied. Skipped.                                                                                                                                                                                                                                                        |
| `0002_reconcile_untracked_changes` | Does nothing. It exists because the phone column and the Gmail tables were once added with `prisma db push` and never recorded; it brings the history back in line.                                                                                                              |
| `0003_v2_data_model`               | The real change. Native `uuid` ids, a real `date` for the event date, time-zone-aware timestamps, `isLocked` replaced by `drawnAt`, the redundant status column removed, Gmail tokens reduced to one sealed refresh token, and the new `Exclusion` and `RateLimitBucket` tables. |

`0003` runs in a single transaction. If any row cannot be converted it rolls back and the database
is left exactly as it was.

### Steps

Work from a checkout of this version. Throughout, `$V1_URL` is the **direct** connection string of
the version 1 database (version 1 called it `DIRECT_URL`).

**1. Take a backup.** Everything after this is reversible only if you have one.

```bash
pg_dump "$V1_URL" --format=custom --no-owner --file=grab-bag-v1.dump
```

`pg_dump` must be the same major version as the server, or newer.

**2. Run the preflight.** It is read-only and takes a second.

```bash
psql "$V1_URL" --file scripts/v1-upgrade-preflight.sql
```

It prints three tables. Every row of the first must show `0` problems: those are the things the
migration refuses to convert. The second lists things worth knowing that do not stop the upgrade
(names that differ only by capital letters, values that are not email addresses, partial draws
that will be cleared). The third says how many exchanges carry over as drawn.

**3. Rehearse on a copy** (recommended). Restore the backup into the local database and migrate
that:

```bash
pnpm db:up
createdb --host 127.0.0.1 --port 5547 --username grab_bag grab_bag_rehearsal   # password: grab_bag
pg_restore --no-owner --dbname "postgresql://grab_bag:grab_bag@127.0.0.1:5547/grab_bag_rehearsal" grab-bag-v1.dump
DATABASE_URL="postgresql://grab_bag:grab_bag@127.0.0.1:5547/grab_bag_rehearsal" pnpm db:migrate
```

If your provider installs its own extensions, `pg_restore` may report that one is unavailable
locally. That is harmless; the application's tables restore regardless. You can then run the app
against the copy (`DATABASE_URL=… pnpm dev`) and open a real organizer link to see your data in
version 2.

**4. Put version 1 out of reach.** Version 1 code cannot run against a version 2 database. If the
old deployment is still live, take it down (or accept that it will error) before the next step.

**5. Migrate.**

```bash
DATABASE_URL="$V1_URL" pnpm db:migrate
```

Expected output: `0002_reconcile_untracked_changes` and `0003_v2_data_model` are applied.

**6. Deploy version 2** with the environment variables mapped as in
[Configuration](CONFIGURATION.md#variables-from-version-1). Keep `OAUTH_TOKEN_ENCRYPTION_KEY`
exactly as it was, so stored Gmail connections can still be opened.

**7. Verify.** `/api/health` returns `ok`; an old organizer link opens its exchange; an old
participant link shows a folded slip that unfolds to the same name as before.

### If something goes wrong

**The migration fails.** Nothing has changed in your tables: the migration is all or nothing. The
output ends with the database's own error, which says what it objected to (an id that is not a
UUID, a participant assigned to someone in a different event). Prisma has recorded the attempt
and will refuse to try again until told the failure is dealt with:

```bash
DATABASE_URL="$V1_URL" pnpm exec prisma migrate resolve --rolled-back 0003_v2_data_model
```

Fix the data the error points at (the preflight finds the rows), then run `pnpm db:migrate`
again.

**You need to go back after a successful migration.** Restore the backup into an empty database
and point version 1 at it:

```bash
pg_restore --no-owner --clean --if-exists --dbname "$V1_URL" grab-bag-v1.dump
```

Anything created in version 2 after the migration is lost by doing this.

### Gmail connections after the upgrade

Stored connections are carried over and re-sealed in the new format the first time each is used.
In practice, connections made while the Google client was in Testing mode will have expired long
ago (see above); those organizers are shown "Reconnect Gmail".

## Routine operations

**Applying future migrations.** Run `DATABASE_URL="<direct url>" pnpm db:migrate` before
deploying the code that needs them. Write migrations so the previous version of the code keeps
working against the new schema, and the order never matters.

**Rotating `OAUTH_TOKEN_ENCRYPTION_KEY`.** Set the new value and redeploy. Existing Gmail
connections stop opening and their organizers are asked to reconnect. There is no need to touch
the database.

**Rotating the Google client secret.** Create a new secret in Google Cloud Console, update
`GOOGLE_CLIENT_SECRET`, redeploy, then delete the old secret.

**Logs.** The app writes one JSON object per line. Useful events to search for: `draw.saved`,
`match.opened`, `gmail.access-revoked`, `invite.email.failed`, `action.failed`.

**Removing an exchange for someone.** There is no admin console. With database access:
`DELETE FROM "Event" WHERE "id" = '<id>';` removes it and everything belonging to it.
