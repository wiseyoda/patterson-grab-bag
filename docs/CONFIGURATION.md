# Configuration

Grab Bag is configured through environment variables. They are read and validated once, in
`src/server/env.ts`; an invalid value stops the server with a message naming every variable that
is wrong. None of them is exposed to the browser (there are no `NEXT_PUBLIC_` variables).

## Variables

| Variable                     | Required               | Purpose                                                                                        |
| ---------------------------- | ---------------------- | ---------------------------------------------------------------------------------------------- |
| `DATABASE_URL`               | In production          | Postgres connection string. Used by the app and by `prisma migrate`.                           |
| `APP_URL`                    | No                     | Public origin of the site, for links in emails and the Google redirect. See [below](#app_url). |
| `GOOGLE_CLIENT_ID`           | Only for Gmail sending | OAuth client id.                                                                               |
| `GOOGLE_CLIENT_SECRET`       | Only for Gmail sending | OAuth client secret.                                                                           |
| `OAUTH_TOKEN_ENCRYPTION_KEY` | Only for Gmail sending | 32 random bytes, base64. Seals stored Gmail tokens and the OAuth flow cookie.                  |

Vercel sets `VERCEL_ENV`, `VERCEL_PROJECT_PRODUCTION_URL` and `VERCEL_URL` itself; the app reads
them to work out its own address.

### `DATABASE_URL`

A standard `postgres://` or `postgresql://` URL.

Outside production it is optional. When it is not set, both the app and the Prisma CLI use the
database from `compose.yaml`:

```
postgresql://grab_bag:grab_bag@127.0.0.1:5547/grab_bag
```

That default is deliberate. A fresh clone runs with no env file at all, and a machine with nothing
configured can only ever reach the throwaway local database, never a real one. In production
(`NODE_ENV=production`) there is no default and the server refuses to start without it.

There is one variable, not a separate "direct" URL for migrations. But the Prisma CLI reads it
from the real environment only, never from an env file: a `.env.local` can hold a production
connection string without anyone remembering that it does (`vercel env pull` writes one), and a
bare `pnpm db:migrate` must not be able to reach it. With nothing in the environment, migrations
go to the local database. To migrate any other, name it:

```bash
DATABASE_URL="postgresql://…" pnpm db:migrate
```

### `APP_URL`

The origin people reach the site at, such as `https://gifts.example.com`. Links in invitation
emails, the organizer-link email and the Google OAuth redirect are all built from it. A trailing
slash is ignored.

You rarely need to set it. The app resolves its address in this order:

1. `APP_URL`, if set.
2. On Vercel production: `https://$VERCEL_PROJECT_PRODUCTION_URL`.
3. On other Vercel deployments: `https://$VERCEL_URL`.
4. Otherwise `http://localhost:$PORT` (default port 3000).

Set it when the site is served from a custom domain that is not the Vercel production domain, or
when running a production build somewhere other than Vercel.

### Gmail sending

`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `OAUTH_TOKEN_ENCRYPTION_KEY` go together:

- **All three unset:** the feature is off. The "Send from your Gmail" section does not appear and
  organizers share links themselves. Everything else works.
- **All three set:** the feature is on.
- **Some but not all set:** the server reports a configuration error. A half-configured feature
  failing loudly is better than one that silently disappears.

Generate the key with:

```bash
openssl rand -base64 32
```

Changing the key makes every stored Gmail connection unreadable. Nothing breaks: the affected
organizers are shown "Reconnect Gmail" and connect again. Setting up the Google side is covered in
[Deployment](DEPLOYMENT.md#google-oauth).

## A local env file

You do not need one. If you want to try Gmail sending locally, create `.env.local` in the project
root (it is ignored by git):

```bash
# .env.local
GOOGLE_CLIENT_ID="1234567890-abc.apps.googleusercontent.com"
GOOGLE_CLIENT_SECRET="GOCSPX-…"
OAUTH_TOKEN_ENCRYPTION_KEY="<output of: openssl rand -base64 32>"

# Only if you are not using the database from compose.yaml:
# DATABASE_URL="postgresql://user:password@host:5432/database"
```

Next.js loads `.env.local`, then `.env`; variables already present in the environment take
precedence over both. The Prisma CLI loads neither ([why](#database_url)), so a `DATABASE_URL`
set in an env file applies to the running app and not to `pnpm db:migrate`.

## Variables from version 1

Version 1 used different names. If you are upgrading, map them like this:

| Version 1                    | Version 2                                                                            |
| ---------------------------- | ------------------------------------------------------------------------------------ |
| `DIRECT_URL`                 | `DATABASE_URL` (use the same direct `postgres://` value)                             |
| `PRISMA_DATABASE_URL`        | Not used. Version 2 connects with the `pg` driver, not through Prisma Accelerate.    |
| `NEXT_PUBLIC_APP_URL`        | `APP_URL`, and usually unnecessary                                                   |
| `GOOGLE_REDIRECT_URI`        | Not used. It is derived: `<APP_URL>/api/auth/gmail/callback` (the path is unchanged) |
| `GOOGLE_CLIENT_ID`           | Unchanged                                                                            |
| `GOOGLE_CLIENT_SECRET`       | Unchanged                                                                            |
| `OAUTH_TOKEN_ENCRYPTION_KEY` | Unchanged. Keep the same value so existing Gmail connections can still be opened.    |
| `RESEND_API_KEY`             | Not used since version 1 moved to Gmail                                              |
