# Changelog

Notable changes to Grab Bag. Versions follow [Semantic Versioning](https://semver.org/).

## 2.0.0

A ground-up rebuild of the proof of concept. The database is upgraded in place: existing
exchanges, matches and links carry over. See
[Upgrading from version 1](docs/DEPLOYMENT.md#upgrading-from-version-1).

### Added

- **Keep apart.** Pairs of people who must not draw each other. The organizer is told before
  drawing if the rules make a draw impossible, and why.
- **Wishlists.** Each participant can leave gift hints that only the person who drew them can read.
- **Send links any way.** Text message, the device's mail app, the share sheet, or copy, as well
  as Gmail. Sending no longer depends on connecting a Google account. "Sent" can be taken back
  if a message did not actually go.
- **Email in batches that can be repeated.** One button emails everyone who has not been sent
  their link; pressing it again never sends a second copy. Once everyone has theirs, it becomes
  a reminder for those who have not opened it.
- **Paste a list** from a spreadsheet, a group email or notes, with a live preview. Emails and
  phone numbers are recognized wherever they appear on a line.
- **Reset the draw** to reopen the list, and edit a person's name or contact details at any time.
- **Progress at a glance**: who has been sent a link and who has opened their slip, updating live.
- **Exchanges you organized are remembered in your browser**, so a lost link is not a lost exchange.
- Dark mode, a phone-first layout, and full keyboard and screen-reader support.
- A health check endpoint, structured logs, and rate limiting.

### Changed

- **The draw is uniform.** Every arrangement that fits the rules is equally likely, exactly, for
  any group whose rules can be sampled or counted (the documented exception is more than 18
  people split into two large camps that may only draw from each other). Version 1 always produced one big loop, which ruled
  out arrangements a real hat allows.
- **A redraw works whenever one is possible.** It keeps the slips people have opened and redraws
  the rest, replacing version 1's "needs at least three unopened" rule and its retry loop.
- **A slip is opened by tapping, not by loading the page.** Link previews and mail scanners can no
  longer mark a slip as viewed, and the name is not on the page until asked for. The slip folds
  away again on return visits.
- **Event details can be edited after the draw.**
- The interface was redesigned from scratch around a single image: names on slips of paper.
- Mutations moved from fourteen JSON API routes to Server Actions.
- Gmail authorization stores one sealed refresh token instead of seven columns, and the OAuth flow
  keeps its state in a sealed cookie instead of a table.
- Environment variables were renamed and reduced
  ([mapping](docs/CONFIGURATION.md#variables-from-version-1)). Local development needs none.
- Tooling: Next.js 16.4, React 19.3, Prisma 7, TypeScript 6, Tailwind 4.3, ESLint 10, pnpm,
  Vitest and Playwright (previously npm and Jest).

### Fixed

- Calendar dates no longer shift by a day depending on time zone (they are stored as dates).
- Blank phone and email cells imported from a list were stored as empty strings.
- Two simultaneous draws, or a draw racing a roster change, could corrupt assignments. Changes to
  an exchange are now serialized.
- User-supplied text was interpolated unescaped into HTML emails.
- The committed migration did not match the database (`prisma db push` had been used). The
  history is reconciled.
- `prisma migrate` no longer reads env files, so a production connection string left in one
  cannot be migrated by accident.
- Unknown links returned the wrong page or a `500`; they now return a plain `404`.

### Security

- Next.js upgraded past the React Server Components vulnerabilities affecting 16.0.x.
- A strict, nonce-based Content-Security-Policy, `Referrer-Policy: no-referrer`, and `noindex`
  and `no-store` on every page behind a secret link.
- New links use 192-bit tokens. The application never logs tokens.
- Sealed secrets use per-purpose derived keys and are bound to the exchange they belong to.
- Input length limits everywhere, a cap of 100 people per exchange, and rate limits on creating
  exchanges and sending email.
- Email headers cannot be injected through names or titles.

### Removed

- The Resend integration (unused since version 1 moved to Gmail) and the file-based error log.
- The `projects/` monorepo layout: the app now lives at the repository root.

## 1.0.0

The original proof of concept (November and December 2025): create an exchange, add people, draw
names, and email each person a link through the organizer's Gmail account.
