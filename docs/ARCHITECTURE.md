# Architecture

Grab Bag is a Next.js application backed by Postgres. This document explains how the code is
organized, what the data looks like, and how the operations that matter (the draw, opening a
match, sending invitations) work.

- [Layers](#layers)
- [Request flow](#request-flow)
- [Data model](#data-model)
- [The life of an exchange](#the-life-of-an-exchange)
- [The draw](#the-draw)
- [Concurrency](#concurrency)
- [Opening a match](#opening-a-match)
- [Invitations and Gmail](#invitations-and-gmail)
- [Errors and logging](#errors-and-logging)
- [Rendering and the interface](#rendering-and-the-interface)

## Layers

```mermaid
flowchart TD
    UI["src/components<br/>Client and server components"]
    APP["src/app<br/>Pages, Server Actions, 2 route handlers"]
    SERVER["src/server<br/>Services, database, crypto, Gmail, rate limiting"]
    DOMAIN["src/domain<br/>Pure logic: draw, dates, parsing, validation"]
    DB[("Postgres")]
    GOOGLE["Google OAuth and Gmail API"]

    UI --> APP
    UI --> DOMAIN
    APP --> SERVER
    APP --> DOMAIN
    SERVER --> DOMAIN
    SERVER --> DB
    SERVER --> GOOGLE
```

Dependencies point downward only.

| Layer            | Contains                                                                                                                                      | Rules                                                                                                            |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `src/domain`     | The draw algorithm, calendar dates, roster parsing, validation schemas, invite text                                                           | Pure functions. No I/O, no Node, no React, no Next. Enforced by an ESLint rule. Safe to import from the browser. |
| `src/server`     | Services (`events`, `participants`, `exclusions`, `draw`, `reveal`, `invitations`), the Prisma client, sealing, Gmail, rate limiting, logging | Every file starts with `import "server-only"`, so importing one into a client bundle fails the build.            |
| `src/app`        | Routes. Pages load data through services; Server Actions validate input and call services                                                     | Thin. No business rules here: an action is "parse, call one service, refresh".                                   |
| `src/components` | The interface, grouped by screen (`landing`, `organizer`, `reveal`) plus shared `ui` primitives                                               | Client components import _types_ from `src/server`, never values.                                                |

The split exists so that the parts that must be right can be tested without a browser or a
framework: the draw algorithm is exercised by property-based tests as plain functions, and the
services by integration tests against a real database.

## Request flow

Reading and writing take different paths.

**Reading.** A page is a Server Component. It calls a service, gets a view model, and renders.
The organizer's view model is built by a query that does not select who drew whom, so there is
nothing for the page to leak.

```
GET /admin/<token>  ->  page.tsx  ->  getOrganizerEvent(token)  ->  Prisma  ->  Postgres
```

**Writing.** Mutations are [Server Actions](https://nextjs.org/docs/app/guides/server-actions),
called from forms and event handlers.

```
<form action={addParticipantAction.bind(null, token)}>
        │
        ▼
runFormAction(schema, formData, work)      src/server/action.ts
   1. validate with a Zod schema            -> field errors back to the form
   2. call the service                      -> AppError becomes a message for the person
   3. refresh()                             -> the page re-renders with fresh data
```

`src/server/action.ts` is the single boundary where untrusted input becomes typed input and where
failures are sorted into two kinds:

- `AppError`: an expected failure, with a message written for the person using the app. Shown.
- anything else: a bug or an outage. Logged with a stack trace; the person sees a generic message.

There are only two HTTP route handlers, both for things that cannot be Server Actions:
`/api/auth/gmail/callback` (Google redirects a browser to it) and `/api/health` (for monitors).

## Data model

```mermaid
erDiagram
    Event ||--o{ Participant : has
    Event ||--o{ Exclusion : has
    Event ||--o| GmailCredential : "may have"
    Participant |o--o| Participant : "gives to (recipientId)"
    Participant ||--o{ Exclusion : "is in"

    Event {
        uuid id PK
        text adminToken UK "organizer's capability token"
        text name
        date eventDate "a calendar date, no time zone"
        text budget "free text"
        text rules
        timestamptz drawnAt "null until names are drawn"
    }
    Participant {
        uuid id PK
        uuid eventId FK
        text accessToken UK "participant's capability token"
        text name
        text email
        text phone
        text wishlist
        uuid recipientId FK,UK "who they give to"
        timestamptz invitedAt
        InviteChannel invitedVia "EMAIL or LINK"
        timestamptz revealedAt "first time they opened their match"
    }
    Exclusion {
        uuid id PK
        uuid eventId FK
        uuid participantAId FK "smaller id"
        uuid participantBId FK "larger id"
    }
    GmailCredential {
        uuid id PK
        uuid eventId FK,UK
        text gmailAddress
        text refreshTokenCiphertext "sealed"
        timestamptz revokedAt
    }
```

`RateLimitBucket` (not shown) holds fixed-window counters and is unrelated to the others.

### Invariants

| Invariant                                                                 | Enforced by                                                                                                                                   |
| ------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Each participant receives at most one gift                                | Unique index on `Participant.recipientId`                                                                                                     |
| Nobody gives to themselves                                                | `CHECK ("recipientId" <> "id")`, and the draw algorithm                                                                                       |
| While an event is drawn, every participant has a recipient                | `src/server/draw.ts` (all writes happen in one transaction under the event lock)                                                              |
| Before the draw, nobody has a recipient, an invitation or an opened match | `resetDraw` clears them, `invitations.ts` records under the event lock, and migration 0003 does the same for data carried over from version 1 |
| An exclusion is stored once per pair                                      | `CHECK ("participantAId" < "participantBId")` plus a unique index                                                                             |
| The roster and exclusions do not change while drawn                       | `participants.ts` and `exclusions.ts` check `drawnAt` under the event lock                                                                    |
| Names are unique within an exchange, ignoring case                        | `participants.ts`, under the event lock                                                                                                       |

A participant's status ("not sent", "sent", "opened") is not stored. It is derived from
`invitedAt` and `revealedAt` by `participantStatus` in `src/domain`, so it cannot drift out of
step with them.

### Dates

`eventDate` is a calendar date, not an instant. Inside the application it is a `PlainDate`
(a branded `YYYY-MM-DD` string, `src/domain/plain-date.ts`) and is converted to a UTC-midnight
`Date` only at the database boundary and when formatting. This is what keeps "December 24" from
becoming "December 23" for a viewer west of Greenwich. Instants (`drawnAt`, `revealedAt`, …) are
`timestamptz` and are formatted in the viewer's own time zone by the `LocalTime` component.

## The life of an exchange

```mermaid
stateDiagram-v2
    [*] --> Setup: create
    Setup --> Setup: add / edit / remove people,<br/>add / remove exclusions
    Setup --> Drawn: draw names
    Drawn --> Drawn: redraw (unopened matches only),<br/>send links, open matches
    Drawn --> Setup: reset the draw
    Setup --> [*]: delete
    Drawn --> [*]: delete
```

- **Setup.** The roster is open. Nobody has a match.
- **Drawn.** Everyone has a match. The roster and exclusions are frozen. Names and contact details
  can still be corrected.
- **Redraw** reshuffles only the people who have not opened their match. A match somebody has
  seen is never changed underneath them.
- **Reset** throws every match away, including opened ones, and returns to setup. Links survive.

## The draw

`src/domain/assignment.ts` is the heart of the application: one file of pure functions.

A draw is a perfect matching in a bipartite graph. On one side are the people who still need a
recipient; on the other, the people nobody gives to yet. An edge joins a giver to a recipient if
they are different people and not excluded from each other. For a first draw both sides are
everyone. For a redraw, kept matches are removed from both sides first.

**Knowing when it is impossible.** Before anything random happens, Kuhn's matching algorithm runs
once, deterministically, to decide whether any solution exists. That is why the function never
loops forever, never reports "impossible" for a solvable draw, and can tell the organizer _why_ a
draw cannot happen ("Ada is kept apart from everyone they could give to") before they press the
button.

**Picking a matching fairly.** Three strategies, tried in order. The first two make every valid
arrangement exactly equally likely, which is the fairness of names out of a hat.

| Strategy               | Used when                                                     | How                                                                                                                                                                                                                                     | Uniform |
| ---------------------- | ------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- |
| 1. Rejection sampling  | Always first                                                  | Deal recipients to givers with a uniform shuffle (Fisher-Yates, cryptographically strong and unbiased) and keep the first deal that breaks no rule. A deal is abandoned at its first bad pair, which changes the cost and not the odds. | Yes     |
| 2. Exact sampling      | Step 1 kept failing, and at most 18 people need a recipient   | Count the valid arrangements outright by dynamic programming over subsets of recipients, then pick one of them by number.                                                                                                               | Yes     |
| 3. Randomized matching | Step 1 kept failing, and more than 18 people need a recipient | Kuhn's algorithm over shuffled inputs. Always finds an arrangement, but some are likelier than others.                                                                                                                                  | No      |

With no exclusions about 37% of deals are accepted (the classic derangement probability, 1/e), so
step 1 usually takes two or three tries. Tight rules lower that figure, and how the draw copes
depends on the size of the group:

- **Up to 18 people** are always drawn uniformly: step 1 gets a short try and step 2 is exact
  however tight the rules are. Fourteen people who may each give only to the next (one valid
  arrangement in 87 billion) is found at once.
- **Larger groups** give step 1 four million placements before giving up. Five households of six
  who must not draw within their own, or three households of ten, are drawn uniformly in well
  under a second.
- **Step 3 is the one exception to uniformity**, and it takes both conditions at once: more than
  18 people _and_ rules that leave fewer than roughly one valid deal in a million. That is not
  an exotic rule set, only a lopsided one: two households of eleven or more who may only draw
  from each other already get there now and then, and reliably from about thirteen each. There is little
  randomness to be had in such a draw anyway, and the result records which strategy produced it,
  which the server logs.

The properties are checked by `fast-check` against a brute-force enumeration of every valid
assignment for groups of up to seven: the result never breaks a rule, the function fails exactly
when no assignment exists, and kept matches are preserved. Uniformity is measured for both
uniform strategies separately, over thousands of draws each.

The server adds one more guard. `listViolations` re-checks the finished assignment immediately
before it is written, and the write is refused if it reports anything.

## Concurrency

Whatever changes the roster, the exclusions, the draw, or the record of who has been sent and
who has opened a link runs inside `withEventLock` (`src/server/event-lock.ts`): a transaction that
first takes a `SELECT … FOR UPDATE` row lock on the event.

This serializes those changes per exchange, which is what makes the invariants above cheap to
keep:

- Two "Draw names" requests arriving together run one after the other; the second sees the event
  already drawn and is refused. (Tested: `draw.test.ts`, "runs once when two draws arrive at the
  same moment".)
- A participant cannot be added half-way through a draw.
- A match cannot be opened in the middle of a redraw that would have changed it (see below).
- A batch of invitation emails that is overtaken by a reset stops, and marks nobody as sent in
  an exchange that is back in setup. (Tested: `gmail.test.ts`, "stops, and leaves nobody marked
  as invited, if the draw is reset mid-batch".)

Different exchanges never wait on each other. Reads take no locks.

A few writes deliberately stay outside the lock, because each is a single statement that no
invariant depends on: saving a wishlist's text, storing or removing the Gmail connection, and
deleting the whole exchange.

## Opening a match

This is the one path where a match leaves the server, so it is deliberately narrow.

1. `GET /reveal/<token>` renders the participant's page. `getParticipantView` does not select the
   recipient, so the name is not in the HTML, the RSC payload, or the link preview. Loading the
   page records nothing.
2. The participant taps "Unfold your slip". That calls the `openMatchAction` Server Action (a
   `POST`), which calls `openMatch`.
3. `openMatch` takes the event lock, reads the recipient, sets `revealedAt` if this is the first
   time, and returns the recipient's name and current wishlist.
4. Folding the slip back up discards the name in the browser. Unfolding asks the server again, so
   a page left open through a redraw or a reset cannot show a name that is no longer true.

Two consequences follow from this shape:

- **Link previews and mail scanners are harmless.** They fetch URLs with `GET`. They get a page
  with no match in it and do not mark anything as opened.
- **Redraws are safe.** Because both `openMatch` and `redrawEvent` hold the same lock, either the
  redraw finishes first and the participant is shown the new match, or the open finishes first and
  the redraw treats that match as kept. A participant is never shown a name that the database then
  changes. (Tested: `reveal.test.ts`, "is never contradicted by a redraw running at the same
  moment".)

## Invitations and Gmail

An organizer can pass links along themselves, or connect a Gmail account and let the application
send them. The second is optional and the deployment can leave it switched off entirely
(see [Configuration](CONFIGURATION.md)).

**Connecting** is OAuth 2.0 authorization code with PKCE (`src/server/gmail/connection.ts`):

```mermaid
sequenceDiagram
    participant B as Browser
    participant A as Grab Bag
    participant G as Google

    B->>A: connectGmailAction(adminToken)
    A->>A: create state + PKCE verifier,<br/>seal both into a 10-minute cookie
    A-->>B: redirect to Google's consent screen
    B->>G: approve "send email on your behalf"
    G-->>B: redirect to /api/auth/gmail/callback?code&state
    B->>A: GET callback (cookie attached)
    A->>A: open cookie, compare state, check expiry
    A->>G: exchange code + verifier for tokens
    G-->>A: refresh token, ID token (email)
    A->>A: seal refresh token against the event id, store it
    A-->>B: redirect to the organizer page
```

The flow state lives in a sealed cookie rather than a table, so there is nothing to clean up and
nothing to replay: the cookie is single use and expires in ten minutes.

**Sending** (`src/server/invitations.ts`) opens a _session_ per batch: one request to Google for a
short-lived access token, then one `messages.send` call per recipient. Access tokens are never
stored. If Google rejects the refresh token, the credential is marked revoked and the organizer is
asked to reconnect. One bad address does not stop the batch; the summary names who was missed.

A batch is built to be repeated. Its default audience is everyone who has not been sent a link,
each email is recorded and counted against the daily limit as it goes, and a batch stops
starting new sends 45 seconds into the request so that it finishes inside it. Whatever interrupts
it, the organizer is told how far it got, and pressing the button again sends only what is
still owed. An exchange runs one batch at a time: the second of two simultaneous presses is
refused, because both would otherwise read the same list and email everyone on it twice.

The guarantee is deliberately "at least once". An email is recorded after Gmail accepts it, not
before, so a request that dies between the two leaves someone emailed but still marked as not
sent, and a repeat would email them again. The other order would turn that rare failure into
someone marked as sent who never heard a thing, which is the worse mistake.

Messages are built by `src/server/gmail/mime.ts`, which strips line breaks from every header value
(no header injection) and encodes non-ASCII text as RFC 2047 words. The HTML body is produced by
`templates.ts`, which escapes every value that came from a person.

## Errors and logging

`src/server/logger.ts` writes one JSON object per line: `level`, `event` (a stable dotted name such
as `draw.saved` or `gmail.access-revoked`), `time`, and fields. Values under keys that look
sensitive (`token`, `secret`, `ciphertext`, …) are redacted as a safety net; the working rule is
that code logs ids and never tokens.

Unexpected errors in Server Actions are logged with their stack and the action's name. Rendering
errors are caught by `src/app/error.tsx`, which shows Next's error digest so a report can be
matched to its log entry.

## Rendering and the interface

- Every page is rendered per request. The Content-Security-Policy carries a per-request nonce
  (`src/proxy.ts`), and a prerendered page would have no nonce for its scripts.
- The organizer page re-fetches its data every 20 seconds while visible and drawn, so "opened"
  marks appear without a reload (`OrganizerPageEffects`).
- Dialogs are native `<dialog>` elements; there is no component library. See
  [Design](DESIGN.md) and [decision 6](decisions/0006-platform-primitives-and-strict-csp.md).
