# 3. A uniform draw, with a matching algorithm as the safety net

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
2. Sample by rejection: shuffle uniformly, accept the first shuffle in which every pair is allowed.
3. If nothing is accepted in 500 attempts, return a randomized matching instead.

Randomness comes from the platform's cryptographic generator, with rejection to remove modulo
bias. The source is injectable so tests can be deterministic.

## Consequences

- When step 2 succeeds, which is nearly always, every valid arrangement is equally likely. That is
  the fairness people assume, and it is testable: the suite compares against brute force.
- The draw never hangs and never wrongly reports "impossible".
- The organizer can be told why a draw is impossible before trying.
- First draws, redraws with kept matches, and exclusions are one algorithm, not three.
- When step 3 is used the result is valid but not perfectly uniform. This only happens when the
  exclusions leave very few arrangements, where there is little randomness to be had anyway. The
  strategy used is logged.
- Two people can draw each other. That is how a hat works; it is not a defect.

## Alternatives considered

**Uniform sampling of constrained matchings in general** is as hard as computing a matrix
permanent. Rejection sampling gets exact uniformity cheaply in the cases that actually occur.

**Keeping the single-cycle guarantee** would make the draw a Hamiltonian-cycle search once
exclusions exist, for a property nobody asked for.
