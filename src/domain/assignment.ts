/**
 * Drawing names.
 *
 * A draw gives every participant exactly one recipient so that
 *
 *   1. nobody draws themselves,
 *   2. nobody draws someone they are excluded from (exclusions apply in both directions), and
 *   3. every participant receives exactly one gift.
 *
 * A redraw adds a fourth rule: matches listed in `keep` (the ones people have already opened)
 * stay exactly as they are, and only the remaining givers and recipients are shuffled.
 *
 * How a draw is picked:
 *
 *   - First, rejection sampling: shuffle the open recipients uniformly and accept the first
 *     shuffle that satisfies every rule. Every valid arrangement is equally likely, which is the
 *     fairness people expect from "names out of a hat".
 *   - If the rules are so tight that no shuffle is accepted within the attempt budget, fall back
 *     to a randomized bipartite matching (Kuhn's algorithm over shuffled inputs). It always finds
 *     an arrangement when one exists, at the cost of not being perfectly uniform.
 *
 * Whether any arrangement exists at all is decided up front by the same matching algorithm, so
 * the function never loops forever and never reports "impossible" for a solvable draw.
 *
 * This module is pure. The only ambient dependency is the Web Crypto random source, and callers
 * can replace it (tests pass a seeded generator).
 */

/** With two people each would know who drew them, so three is the smallest secret exchange. */
export const MIN_PARTICIPANTS = 3;

/** Shuffles tried before giving up on perfectly uniform sampling. Each one is O(participants). */
const MAX_UNIFORM_ATTEMPTS = 500;

/** Two participant ids. Order carries no meaning. */
export type Pair = readonly [string, string];

/** Returns an integer in `[0, exclusiveMax)`. */
export type RandomInt = (exclusiveMax: number) => number;

export interface DrawRequest {
  /** Ids of everyone in the exchange. Must be unique. */
  readonly participants: readonly string[];
  /** Pairs who must not draw each other, in either direction. */
  readonly exclusions?: readonly Pair[];
  /**
   * Existing matches (giver id to recipient id) that must not change. Kept matches are honored
   * even if they break an exclusion: they have already been seen and cannot be taken back.
   */
  readonly keep?: ReadonlyMap<string, string>;
  /** Randomness source. Defaults to a cryptographically strong one. */
  readonly random?: RandomInt;
}

export type DrawProblem =
  | { readonly kind: "too-few-participants"; readonly minimum: number; readonly actual: number }
  /** Every match is kept, so there is nothing left to draw. */
  | { readonly kind: "nothing-to-draw" }
  /** This participant is excluded from every recipient still available. */
  | { readonly kind: "no-valid-recipient"; readonly participant: string }
  /** Nobody who still needs a recipient is allowed to give to this participant. */
  | { readonly kind: "no-valid-giver"; readonly participant: string }
  /** Everyone has options, but the options cannot all be satisfied at once. */
  | { readonly kind: "no-valid-arrangement" };

export type DrawOutcome =
  | {
      readonly ok: true;
      /** Giver id to recipient id, for every participant (kept matches included). */
      readonly assignment: ReadonlyMap<string, string>;
      /** "uniform" when every valid arrangement was equally likely, otherwise "matching". */
      readonly strategy: "uniform" | "matching";
    }
  | { readonly ok: false; readonly problem: DrawProblem };

/** Thrown for requests that are malformed rather than merely unsolvable: a caller bug. */
export class InvalidDrawRequestError extends Error {
  override readonly name = "InvalidDrawRequestError";
}

/** Draws names. See the module comment for the rules and the sampling strategy. */
export function drawNames(request: DrawRequest): DrawOutcome {
  const plan = planDraw(request);
  if (!plan.ok) return plan;

  const random = request.random ?? secureRandomInt;
  const uniform = sampleUniformly(plan, random);
  const drawn = uniform ?? findMatching(plan, random);
  if (!drawn) {
    // Unreachable: planDraw already proved a matching exists.
    throw new Error("A feasible draw produced no arrangement");
  }

  return {
    ok: true,
    assignment: new Map([...plan.keep, ...drawn]),
    strategy: uniform ? "uniform" : "matching",
  };
}

/**
 * Explains why a draw cannot happen, or returns `null` if it can. Deterministic, so the
 * organizer page can warn about impossible exclusions before anyone presses the button.
 */
export function findDrawProblem(request: Omit<DrawRequest, "random">): DrawProblem | null {
  const plan = planDraw(request);
  return plan.ok ? null : plan.problem;
}

/**
 * Lists every rule a finished assignment breaks. An empty list means the assignment is valid.
 * The server runs this as a last check before saving a draw.
 *
 * `keptGivers` are participants whose match was carried over from an earlier draw. Their matches
 * are still checked for structure (one gift each, nobody gives to themselves) but not against
 * exclusions, for the same reason `DrawRequest.keep` is: they cannot be taken back.
 */
export function listViolations(
  participants: readonly string[],
  assignment: ReadonlyMap<string, string>,
  exclusions: readonly Pair[] = [],
  keptGivers: ReadonlySet<string> = new Set(),
): string[] {
  const violations: string[] = [];
  const everyone = new Set(participants);
  const excluded = buildExclusionIndex(exclusions);
  const timesReceived = new Map<string, number>();

  for (const giver of participants) {
    const recipient = assignment.get(giver);
    if (recipient === undefined) {
      violations.push(`${giver} has no recipient`);
      continue;
    }
    if (!everyone.has(recipient)) violations.push(`${giver} gives to an unknown participant`);
    if (recipient === giver) violations.push(`${giver} gives to themselves`);
    if (!keptGivers.has(giver) && excluded.get(giver)?.has(recipient)) {
      violations.push(`${giver} gives to ${recipient}, who they are excluded from`);
    }
    timesReceived.set(recipient, (timesReceived.get(recipient) ?? 0) + 1);
  }

  for (const giver of assignment.keys()) {
    if (!everyone.has(giver)) violations.push(`${giver} is not a participant but has a recipient`);
  }
  for (const participant of participants) {
    const count = timesReceived.get(participant) ?? 0;
    if (count !== 1) violations.push(`${participant} receives ${count} gifts instead of 1`);
  }

  return violations;
}

// ---------------------------------------------------------------------------------------------
// Planning
// ---------------------------------------------------------------------------------------------

interface DrawPlan {
  readonly ok: true;
  readonly keep: ReadonlyMap<string, string>;
  /** Participants who still need a recipient. */
  readonly givers: readonly string[];
  /** Participants nobody gives to yet. Always the same length as `givers`. */
  readonly recipients: readonly string[];
  /** For each giver, the recipients they are allowed to draw. */
  readonly options: ReadonlyMap<string, ReadonlySet<string>>;
}

type PlanResult = DrawPlan | { readonly ok: false; readonly problem: DrawProblem };

function planDraw(request: Omit<DrawRequest, "random">): PlanResult {
  const { participants } = request;
  const keep = request.keep ?? new Map<string, string>();
  const everyone = new Set(participants);

  if (everyone.size !== participants.length) {
    throw new InvalidDrawRequestError("Participant ids must be unique");
  }
  const keptRecipients = new Set<string>();
  for (const [giver, recipient] of keep) {
    if (!everyone.has(giver) || !everyone.has(recipient)) {
      throw new InvalidDrawRequestError("A kept match refers to someone outside the exchange");
    }
    if (giver === recipient) {
      throw new InvalidDrawRequestError("A kept match assigns a participant to themselves");
    }
    if (keptRecipients.has(recipient)) {
      throw new InvalidDrawRequestError("Two kept matches share a recipient");
    }
    keptRecipients.add(recipient);
  }

  if (participants.length < MIN_PARTICIPANTS) {
    return {
      ok: false,
      problem: {
        kind: "too-few-participants",
        minimum: MIN_PARTICIPANTS,
        actual: participants.length,
      },
    };
  }

  const givers = participants.filter((id) => !keep.has(id));
  const recipients = participants.filter((id) => !keptRecipients.has(id));
  if (givers.length === 0) return { ok: false, problem: { kind: "nothing-to-draw" } };

  const excluded = buildExclusionIndex(request.exclusions ?? []);
  const options = new Map<string, Set<string>>();
  const reachable = new Set<string>();
  for (const giver of givers) {
    const allowed = new Set(
      recipients.filter((recipient) => recipient !== giver && !excluded.get(giver)?.has(recipient)),
    );
    if (allowed.size === 0) {
      return { ok: false, problem: { kind: "no-valid-recipient", participant: giver } };
    }
    options.set(giver, allowed);
    for (const recipient of allowed) reachable.add(recipient);
  }

  const stranded = recipients.find((recipient) => !reachable.has(recipient));
  if (stranded !== undefined) {
    return { ok: false, problem: { kind: "no-valid-giver", participant: stranded } };
  }

  const plan: DrawPlan = { ok: true, keep, givers, recipients, options };
  // Deterministic feasibility check: no randomness, so the answer is stable between calls.
  if (!findMatching(plan, null)) {
    return { ok: false, problem: { kind: "no-valid-arrangement" } };
  }
  return plan;
}

function buildExclusionIndex(exclusions: readonly Pair[]): Map<string, Set<string>> {
  const index = new Map<string, Set<string>>();
  const link = (from: string, to: string): void => {
    const existing = index.get(from);
    if (existing) existing.add(to);
    else index.set(from, new Set([to]));
  };
  for (const [a, b] of exclusions) {
    link(a, b);
    link(b, a);
  }
  return index;
}

// ---------------------------------------------------------------------------------------------
// Sampling
// ---------------------------------------------------------------------------------------------

/**
 * Tries uniformly random pairings of givers to recipients and returns the first valid one.
 * Because each candidate is uniform over all pairings, the accepted one is uniform over the valid
 * pairings. Returns `null` if the attempt budget runs out.
 */
function sampleUniformly(plan: DrawPlan, random: RandomInt): Map<string, string> | null {
  for (let attempt = 0; attempt < MAX_UNIFORM_ATTEMPTS; attempt++) {
    const candidate = shuffled(plan.recipients, random);
    const drawn = new Map<string, string>();
    for (const [index, giver] of plan.givers.entries()) {
      const recipient = candidate[index];
      if (recipient === undefined || !plan.options.get(giver)?.has(recipient)) break;
      drawn.set(giver, recipient);
    }
    if (drawn.size === plan.givers.length) return drawn;
  }
  return null;
}

/**
 * Kuhn's augmenting-path algorithm for bipartite perfect matching. Returns `null` when no
 * perfect matching exists. With a random source the giver order and each option list are
 * shuffled first so repeated calls give different answers; without one it is deterministic.
 */
function findMatching(plan: DrawPlan, random: RandomInt | null): Map<string, string> | null {
  const order = random ? shuffled(plan.givers, random) : plan.givers;
  const optionLists = new Map<string, readonly string[]>();
  for (const giver of order) {
    const allowed = [...(plan.options.get(giver) ?? [])];
    optionLists.set(giver, random ? shuffled(allowed, random) : allowed);
  }

  const giverOf = new Map<string, string>();
  const tryToPlace = (giver: string, visited: Set<string>): boolean => {
    for (const recipient of optionLists.get(giver) ?? []) {
      if (visited.has(recipient)) continue;
      visited.add(recipient);
      const current = giverOf.get(recipient);
      // Take a free recipient, or move the current giver elsewhere to make room.
      if (current === undefined || tryToPlace(current, visited)) {
        giverOf.set(recipient, giver);
        return true;
      }
    }
    return false;
  };

  for (const giver of order) {
    if (!tryToPlace(giver, new Set())) return null;
  }

  const drawn = new Map<string, string>();
  for (const [recipient, giver] of giverOf) drawn.set(giver, recipient);
  return drawn;
}

/** Returns a uniformly shuffled copy ("inside-out" Fisher-Yates). */
function shuffled<T>(items: readonly T[], random: RandomInt): T[] {
  const result: T[] = [];
  for (const item of items) {
    const position = random(result.length + 1);
    if (position === result.length) {
      result.push(item);
    } else {
      // `position` is inside the array here, so the element exists.
      result.push(result[position] as T);
      result[position] = item;
    }
  }
  return result;
}

/** Unbiased integer in `[0, exclusiveMax)` from the platform's cryptographic random source. */
export function secureRandomInt(exclusiveMax: number): number {
  if (!Number.isInteger(exclusiveMax) || exclusiveMax < 1 || exclusiveMax > 0x1_0000_0000) {
    throw new RangeError("exclusiveMax must be an integer between 1 and 2^32");
  }
  // Reject values from the incomplete final bucket so every result is equally likely.
  const limit = 0x1_0000_0000 - (0x1_0000_0000 % exclusiveMax);
  const buffer = new Uint32Array(1);
  let value: number;
  do {
    globalThis.crypto.getRandomValues(buffer);
    value = buffer[0] ?? 0;
  } while (value >= limit);
  return value % exclusiveMax;
}
