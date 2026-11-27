# 2. A match leaves the server only when its owner asks for it

## Context

Version 1 returned the match from a `GET` request made when the participant's page loaded, and
marked the slip as viewed at the same moment.

That has two problems. Messaging apps and mail scanners fetch links by themselves to build
previews and check for malware, which marked slips as viewed that nobody had seen (and "viewed"
slips are the ones a redraw must not change). And a page that shows the name as soon as it loads
shows it to whoever happens to be looking at the screen.

## Decision

The participant's page is rendered without the match. The name is fetched by a Server Action, which
is a `POST`, only when the participant taps "Unfold your slip". That call is also what records the
first opening.

The page starts folded on every visit, including after the first, and can be folded again.

The organizer's data never includes matches at all.

## Consequences

- Automated fetches see nothing and change nothing.
- A participant can open their link at the party, check the date and budget, and not flash the
  name at the person next to them.
- Opening a slip costs one extra round trip, which is hidden inside the unfolding animation.
- Without JavaScript a participant cannot see their match. Accepted: the alternative is a `GET`
  that reveals it.
- The blindness of the organizer is a property of the data returned by the server, so it can be,
  and is, asserted by tests.
