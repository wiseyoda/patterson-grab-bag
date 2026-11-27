# 4. Server Actions over an API, and one lock per exchange

## Context

Version 1 had fourteen JSON API routes and client pages that fetched from them with hand-written
loading, error and refetch logic, in one 1,400-line component. Nothing else consumed the API.

Several operations can race: two presses of "Draw names", adding a participant during a draw, a
participant opening their slip during a redraw.

## Decision

Pages are Server Components that call services directly. Mutations are Server Actions. There is no
JSON API.

Every operation that changes the roster, the exclusions, the draw, or the record of who has been
sent and who has opened a link runs in a transaction that first locks that exchange's row
(`SELECT … FOR UPDATE`). Single-statement writes that no invariant depends on (a wishlist's
text, the Gmail connection, deleting the exchange) do not take it.

## Consequences

- A whole layer disappears: no route handlers, no client fetch code, no response types kept in sync
  by hand. Arguments and results are type-checked end to end.
- Next.js checks the `Origin` of Server Action requests, which covers cross-site request forgery.
- Server Actions are still public endpoints, callable with arguments of any type. Each one
  validates what it is given and each takes the secret token, so the authorization model did not
  change. `tests/integration/actions.test.ts` calls them the way a stranger could.
- Changes to one exchange happen one at a time, which makes the invariants simple to reason about.
  The cost is that they cannot run in parallel, which for a list of at most a hundred people is no
  cost at all.
- Different exchanges do not contend. Reads take no locks.
- There is no API for another client to use. If one is ever needed, the services are already
  separate from the transport and can be exposed.
