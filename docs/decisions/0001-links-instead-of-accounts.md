# 1. Secret links instead of accounts

## Context

The people who use this are a family or a group of colleagues, once a year. Some of them are not
comfortable with technology. Whatever they have to do to see who they drew has to work first time,
on a phone, from a text message.

## Decision

There are no accounts, passwords or sign-in. The organizer gets one unguessable link that controls
the exchange. Each participant gets one unguessable link that opens their own slip. Holding the
link is the authorization.

Tokens are 192 random bits. Everything that could leak a URL is closed off: no referrers, no
indexing, no caching, no third-party requests, no tokens in logs.

## Consequences

- Taking part is one tap. There is nothing to remember, reset or get locked out of.
- There is no user table, no session store, and no authentication code to get wrong.
- A link can be forwarded, and whoever has it can use it. The app cannot tell the difference.
- A lost organizer link is a lost exchange. The app mitigates this by telling the organizer to save
  it, offering to email it to them, and remembering it in the browser that created it.
- The organizer is shown participants' links in order to send them, and so could open one. See
  [Security](../SECURITY.md#accepted-risks).

## Alternatives considered

**Email magic links.** Stronger, but requires every participant to have email and the deployment
to have a mail service, and adds a step exactly where the least technical users are.

**A password on the organizer page.** Protects against a forwarded organizer link but brings back
password reset, and the organizer link is already as hard to guess as a good password.
