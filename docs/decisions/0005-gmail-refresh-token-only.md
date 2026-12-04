# 5. Store only a sealed Gmail refresh token

## Context

To send invitations from an organizer's own address, the app holds an OAuth authorization for
their Gmail account. Version 1 stored both the access token and the refresh token, each encrypted
with its own initialization vector and tag in separate columns (seven columns in all), and kept
OAuth flow state in a database table.

## Decision

- Request the narrowest scope that works: `gmail.send`. It cannot read mail.
- Store one thing: the refresh token, sealed with AES-256-GCM in a single versioned value.
- Derive the key per purpose with HKDF, and bind the event id into the ciphertext.
- Fetch an access token when something needs sending, use it for the batch, and discard it.
- Keep OAuth flow state in a sealed, ten-minute, `HttpOnly` cookie instead of a table.

## Consequences

- Less secret material at rest, and one column instead of seven.
- No token-refresh race and no expiry bookkeeping: there is nothing cached to go stale.
- A sealed token copied onto another exchange's row will not open.
- Each batch of emails costs one extra request to Google, a few hundred milliseconds.
- The OAuth flow needs no cleanup job and leaves nothing behind if abandoned.
- Tokens stored by version 1 are still readable (the format is versioned) and are re-sealed on
  first use.
- Losing or rotating the encryption key disconnects every Gmail account. Organizers reconnect; no
  data is lost.
