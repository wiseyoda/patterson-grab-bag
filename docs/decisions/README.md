# Decisions

Short records of the choices that shaped Grab Bag: what was decided, why, and what it costs.
They are written so that someone who disagrees can see what they would be trading away.

| #                                                | Decision                                                                  |
| ------------------------------------------------ | ------------------------------------------------------------------------- |
| [1](0001-links-instead-of-accounts.md)           | Secret links instead of accounts                                          |
| [2](0002-reveal-on-request.md)                   | A match leaves the server only when its owner asks for it                 |
| [3](0003-uniform-draw-with-matching-fallback.md) | A uniform draw, exact when it has to be, with matching as the last resort |
| [4](0004-server-actions-and-an-event-lock.md)    | Server Actions over an API, and one lock per exchange                     |
| [5](0005-gmail-refresh-token-only.md)            | Store only a sealed Gmail refresh token                                   |
| [6](0006-platform-primitives-and-strict-csp.md)  | Platform primitives and a strict Content-Security-Policy                  |
| [7](0007-no-env-file-for-local-development.md)   | Local development needs no env file                                       |
| [8](0008-migrate-version-1-in-place.md)          | Migrate the version 1 database in place                                   |

A new decision gets the next number. A decision that is reversed is not deleted: it is marked
superseded and links to its replacement.
