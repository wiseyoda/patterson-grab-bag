# 3. A uniform draw, exact when it has to be, with matching as the last resort

## Context

Version 1 used Sattolo's algorithm, which produces a single cycle through all participants. That
guarantees nobody draws themselves, but it cannot honor exclusions (pairs who must not draw each
other), cannot keep some matches fixed during a redraw, and quietly rules out arrangements that
real hat draws produce, such as two people drawing each other.

Version 1's partial redraw shuffled and retried five times, which fails often enough to matter.

## Decision

Treat the draw as a perfect matching between people who need a recipient and people who need a
giver, where an edge means "allowed".

1. Decide feasibility up front with a deterministic matching algorithm (Kuhn's).
2. Sample by rejection: deal recipients with a uniform shuffle and accept the first deal in which
   every pair is allowed, abandoning a deal at its first bad pair.
3. If that keeps failing and at most 18 people need a recipient, count every valid arrangement
   (dynamic programming over subsets of recipients) and pick one by number.
4. Only if it keeps failing for a larger group, return a randomized matching instead.

Randomness comes from the platform's cryptographic generator, with rejection to remove modulo
bias. The source is injectable so tests can be deterministic.

## Consequences

- Steps 2 and 3 make every valid arrangement exactly equally likely. That is the fairness people
  assume, and it is testable: the suite measures both against brute force.
- The draw never hangs and never wrongly reports "impossible".
- The organizer can be told why a draw is impossible before trying.
- First draws, redraws with kept matches, and exclusions are one algorithm, not three.
- Step 4 is valid but not uniform. Reaching it takes more than 18 people _and_ rules that leave
  fewer than about one valid deal in a million: two households of eleven or more who may only
  draw from each other.
  The strategy used is recorded in the result and logged.
- Step 3 costs memory and time that grow as 2^n, which is why it stops at 18 (a quarter of a
  million subsets, a few milliseconds). Eighteen is also the largest group whose arrangement
  count a double holds exactly.
- Two people can draw each other. That is how a hat works; it is not a defect.

## History

The first version of this decision had no step 3 and gave step 2 a flat 500 attempts. An
independent review measured the result: with whole households kept apart, between 13% and 63% of
draws fell through to the non-uniform matching, whose likeliest arrangement was 1.8 times its
least likely. Early abandonment, a budget counted in work, and the exact sampler removed every
case that was measured.

## Alternatives considered

**Uniform sampling of constrained matchings in general** is as hard as computing a matrix
permanent, which is what step 3 does by brute force and why it cannot scale. Rejection sampling
gets exact uniformity cheaply in the cases that actually occur, and counting covers the small
groups where it cannot.

**Keeping the single-cycle guarantee** would make the draw a Hamiltonian-cycle search once
exclusions exist, for a property nobody asked for.
