# Security

What Grab Bag protects, how, and where it deliberately stops.

- [What is being protected](#what-is-being-protected)
- [Links are keys](#links-are-keys)
- [What each party can see](#what-each-party-can-see)
- [Threats and mitigations](#threats-and-mitigations)
- [Accepted risks](#accepted-risks)
- [Secrets at rest](#secrets-at-rest)
- [Data and deletion](#data-and-deletion)
- [Reporting a problem](#reporting-a-problem)

## What is being protected

In order of importance:

1. **Who drew whom.** The whole point of the application. A match should be known to exactly one
   person: the giver.
2. **Control of an exchange.** Only its organizer should be able to change the roster, redraw, send
   invitations or delete it.
3. **Personal details.** Names, email addresses, phone numbers and wishlists of the participants.
4. **The organizer's Gmail authorization**, when they have connected one.

The realistic adversaries are a curious participant, a curious organizer, somebody who comes
across a forwarded link, and the usual automated traffic that probes any public website. This is
not designed to withstand a compromise of the hosting account or the database.

## Links are keys

There are no accounts. Possession of a link is the authorization, in the manner of a shared
document's "anyone with the link" URL:

| Link                    | Grants                                                      |
| ----------------------- | ----------------------------------------------------------- |
| `/admin/<adminToken>`   | Full control of one exchange, and nothing about its matches |
| `/reveal/<accessToken>` | One participant's match and wishlist                        |

Tokens are 24 random bytes from the operating system's generator (192 bits), written as 32
URL-safe characters (`generateToken` in `src/server/crypto.ts`). Exchanges created by version 1
have UUIDv4 tokens (122 random bits), which remain valid. Either is far beyond guessing: at a
million guesses a second, finding one particular 122-bit token takes longer than the age of the
universe by many orders of magnitude.

Because the URL _is_ the credential, the application takes care not to leak URLs:

- `Referrer-Policy: no-referrer` on every response, so a link never travels to another site in a
  `Referer` header.
- `X-Robots-Tag: noindex, nofollow, noarchive` and `Cache-Control: private, no-store` on both
  kinds of page, and they are disallowed in `robots.txt`.
- The application never writes tokens to its logs. The logger redacts any field whose name looks
  sensitive, and the services log ids instead. (The hosting platform's own request logs are
  another matter: see [accepted risks](#accepted-risks).)
- No third-party scripts, fonts, analytics or images are loaded, so there is no third party to
  see a URL. Fonts are self-hosted at build time.
- A link that matches nothing returns the same `404` whether the token is malformed, unknown, or
  belonged to a deleted exchange.

## What each party can see

|                                | Organizer                 | A participant            | Whoever drew that participant |
| ------------------------------ | ------------------------- | ------------------------ | ----------------------------- |
| The roster and contact details | Yes                       | No (only the head count) | No                            |
| Who a participant drew         | **No**                    | Only their own           | n/a                           |
| A participant's wishlist       | Only _whether_ one exists | Their own                | Yes                           |
| Who has opened their slip      | Yes                       | No                       | No                            |
| Every participant's link       | Yes (see below)           | Only their own           | No                            |

"The organizer cannot see matches" is enforced in code, not by convention:

- The query behind the organizer's page (`getOrganizerEvent` in `src/server/events.ts`) does not
  select who drew whom. Even "can a redraw happen?" is answered without the matches.
- `tests/integration/blindness.test.ts` proves the consequence: it rewrites the matches four
  different ways, changing nothing else, and requires the organizer's data to come out byte for
  byte identical. It also fails if any field is named for recipients, or if a participant's
  entry mentions their recipient.
- `tests/e2e/privacy.spec.ts` is a coarser check from the outside: in a real browser, no response
  the organizer page receives contains a field about recipients.
- The draw's result goes from the algorithm straight into the database. No service returns it.

## Threats and mitigations

| Threat                                                                         | Mitigation                                                                                                                                                                                                                                               |
| ------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Guessing or enumerating tokens                                                 | 192-bit tokens. Token shape is validated before any database query.                                                                                                                                                                                      |
| A link preview or mail scanner "opening" a slip                                | A match is returned only by a `POST` Server Action triggered by a tap. `GET` returns a page with no match in it and records nothing. Tested in `privacy.spec.ts`.                                                                                        |
| Someone glancing at a participant's phone                                      | The page always starts folded, including on return visits, and can be folded again. A folded slip has no name in the page at all: nothing for a screen reader, a search or a copy to find.                                                               |
| Cross-site scripting                                                           | React escapes all output; there is no `dangerouslySetInnerHTML`. A strict Content-Security-Policy allows only scripts carrying a per-request nonce, with `object-src 'none'` and `base-uri 'self'`. The email templates escape every interpolated value. |
| Cross-site request forgery                                                     | All mutations are Server Actions, which Next.js accepts only when the `Origin` matches the host. Every action also requires the unguessable token as an argument. The one state-changing `GET` (the OAuth callback) is bound to a sealed cookie.         |
| Clickjacking                                                                   | `frame-ancestors 'none'` and `X-Frame-Options: DENY`.                                                                                                                                                                                                    |
| SQL injection                                                                  | All queries go through Prisma or tagged-template raw queries, which are parameterized. Tokens and ids are shape-checked first.                                                                                                                           |
| Email header injection through a name or event title                           | `mime.ts` strips line breaks from every header value and refuses malformed addresses. Tested with injection attempts.                                                                                                                                    |
| One organizer reaching into another exchange                                   | Every service call finds the exchange by token and filters participants and exclusions by that exchange's id. Tested: "cannot reach into another exchange".                                                                                              |
| Forged or replayed OAuth callback                                              | `state` is compared in constant time against a value sealed in an `HttpOnly`, `SameSite=Lax`, ten-minute cookie; PKCE binds the code to the verifier in that cookie.                                                                                     |
| A stolen database row being moved to another exchange                          | The Gmail refresh token is sealed with the event id as authenticated data, so it will not open under any other id.                                                                                                                                       |
| Abuse: mass creation of exchanges, or using a connected Gmail as a spam cannon | Rate limits on creating exchanges (per client address), on invitation emails and organizer-link emails (per exchange), and on wishlist saves (per participant). An exchange is capped at 100 people. All inputs have length limits.                      |
| Race conditions corrupting a draw                                              | All changes to an exchange are serialized by a row lock. See [Architecture](ARCHITECTURE.md#concurrency).                                                                                                                                                |
| Host header poisoning of links in emails                                       | Links and the OAuth redirect are built from configuration (`appUrl`), never from request headers.                                                                                                                                                        |

Response headers are asserted in `tests/e2e/security.spec.ts`, and the policy itself in
`src/proxy.test.ts`.

## Accepted risks

These are known, deliberate limits. Each is the price of something the design wants more.

**A link can be forwarded.** Anyone who is sent, or shown, a link can use it. That is inherent in
having no accounts, which is what lets a grandparent take part with one tap.

**The organizer could open a participant's link.** The organizer page shows each participant's
link so that it can be sent on. An organizer determined to cheat can open one, unfold the slip
and look. The application cannot prevent that without accounts for every participant. What it
does is make it a deliberate act rather than an accident, and partly visible: opening a slip
nobody has opened marks it "opened", with a time, which the participant sees on their own page
("You first opened your slip on…"). That trace exists only for the first opening. Once a
participant has opened their own slip, a later look by the organizer leaves no mark. "The
organizer cannot see matches" is a promise about what the organizer's page is given, not about
what a dishonest organizer can do with links they hold.

**The hosting platform's request logs contain tokens.** A token is part of the URL path, and web
servers, proxies and platforms such as Vercel record the paths they serve. The application
cannot keep its URLs out of logs it does not write. Access to those logs should be treated like
access to the database.

**The organizer's link is remembered by their browser.** Opening an organizer page stores its link
and the exchange's name in that browser's local storage, so the home page can offer the way back
(a lost link is otherwise a lost exchange). Anyone else using the same browser profile can follow
it. The home page lists what is remembered and each entry has a "forget" button; nothing is sent
anywhere.

**Tokens and matches are stored in plaintext.** Anyone with read access to the database can see
every link and every match. Hashing organizer tokens would not help here, since the matches sit in
the same database. Database access is the trust boundary.

**The rate limit trusts `X-Forwarded-For`.** On Vercel, and behind any proxy that overwrites the
header, the first address in it is reliable. Run without such a proxy, a client could vary the
header to evade the per-address limit on creating exchanges. The per-exchange limits do not depend
on it.

**Inline `style` attributes are allowed** (`style-src-attr 'unsafe-inline'`), because animated
elements are server-rendered with them. Styles cannot execute code, and stylesheets themselves
still require the nonce.

**The Gmail connection is as trustworthy as the Google OAuth client behind it.** While that client
is in Google's "Testing" state, only listed test users can connect and their authorization expires
after seven days. See [Deployment](DEPLOYMENT.md#google-oauth).

## Secrets at rest

The only secret the application stores is an organizer's Gmail **refresh token**, and only if they
connect an account. It is sealed with AES-256-GCM (`Sealer` in `src/server/crypto.ts`):

- The key for each purpose is derived from `OAUTH_TOKEN_ENCRYPTION_KEY` with HKDF-SHA256, so a
  value sealed for one purpose cannot be opened as another.
- The event id is bound in as additional authenticated data.
- The envelope is versioned (`v2.<iv>.<tag>.<ciphertext>`). Tokens stored by version 1 (`v1.…`)
  can still be opened and are re-sealed in the current format the first time they are used.

Access tokens are requested when needed and held only in memory for the duration of a send. The
scope requested is `gmail.send`, which can send mail and cannot read, search or delete it.

Disconnecting deletes the stored token first and then asks Google to revoke it.

## Data and deletion

The application stores what an organizer types (exchange name, date, budget, note, and each
participant's name and optional email and phone), each participant's optional wishlist, the
matches, and timestamps for when links were sent and first opened. Rate-limit counters are keyed
by a hash of what they count (a client address, an exchange id or a participant id), never the
value itself, and are overwritten or swept once their window has passed.

Deleting an exchange removes all of it in one statement: participants, exclusions, wishlists,
matches and any Gmail connection are deleted by cascading foreign keys. There are no backups made
by the application, no analytics, and no third parties who receive any of it, other than Google
when an organizer chooses to send email through Gmail.

Nothing is deleted automatically. An exchange lives until its organizer deletes it.

## Reporting a problem

Open a private security advisory on the repository (Security, then "Report a vulnerability"), or
contact the maintainer directly. Please do not open a public issue for something exploitable.
