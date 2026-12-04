import fc from "fast-check";
import { describe, expect, it } from "vitest";

import {
  drawNames,
  findDrawProblem,
  InvalidDrawRequestError,
  listViolations,
  MIN_PARTICIPANTS,
  secureRandomInt,
  type DrawRequest,
  type Pair,
  type RandomInt,
} from "./assignment";

/** Small deterministic generator (mulberry32) so failures are reproducible. */
function seededRandom(seed: number): RandomInt {
  let state = seed >>> 0;
  return (exclusiveMax) => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return Math.floor((((t ^ (t >>> 14)) >>> 0) / 0x1_0000_0000) * exclusiveMax);
  };
}

/**
 * Makes rejection sampling come up empty, so the strategy behind it can be tested. A source that
 * answers 0 never moves a recipient, and the first giver is dealt themselves every time; after
 * `calls` such answers the real source takes over. (Only for requests without kept matches.)
 */
function afterFailedShuffles(calls: number, random: RandomInt): RandomInt {
  let remaining = calls;
  return (exclusiveMax) => (remaining-- > 0 ? 0 : random(exclusiveMax));
}

/** Excludes every pair except "each person may give to the next", leaving one arrangement. */
function ringOnly(participants: readonly string[]): Pair[] {
  const next = new Map(
    participants.map((id, index) => [id, participants[(index + 1) % participants.length]]),
  );
  const exclusions: Pair[] = [];
  for (const [index, a] of participants.entries()) {
    for (const b of participants.slice(index + 1)) {
      if (next.get(a) !== b && next.get(b) !== a) exclusions.push([a, b]);
    }
  }
  return exclusions;
}

const people = (count: number): string[] =>
  Array.from({ length: count }, (_, index) => `p${index}`);

/** Every valid assignment, by brute force. Only usable for small groups. */
function allValidAssignments(request: Omit<DrawRequest, "random">): Map<string, string>[] {
  const { participants, exclusions = [], keep = new Map<string, string>() } = request;
  const givers = participants.filter((id) => !keep.has(id));
  const taken = new Set(keep.values());
  const recipients = participants.filter((id) => !taken.has(id));
  const found: Map<string, string>[] = [];

  const permute = (remaining: string[], chosen: string[]): void => {
    if (remaining.length === 0) {
      const assignment = new Map(keep);
      givers.forEach((giver, index) => assignment.set(giver, chosen[index] ?? ""));
      const fresh = new Map(givers.map((giver) => [giver, assignment.get(giver) ?? ""]));
      // Kept matches are exempt from exclusions, so only judge the newly drawn ones.
      const breaksRule = [...fresh].some(
        ([giver, recipient]) =>
          giver === recipient ||
          exclusions.some(
            ([a, b]) => (a === giver && b === recipient) || (b === giver && a === recipient),
          ),
      );
      if (!breaksRule) found.push(assignment);
      return;
    }
    remaining.forEach((candidate, index) => {
      permute(
        [...remaining.slice(0, index), ...remaining.slice(index + 1)],
        [...chosen, candidate],
      );
    });
  };
  permute(recipients, []);
  return found;
}

const key = (assignment: ReadonlyMap<string, string>): string =>
  [...assignment]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([giver, recipient]) => `${giver}>${recipient}`)
    .join(",");

/** A random group with random exclusions: the input space for the property tests. */
const scenario = fc.integer({ min: MIN_PARTICIPANTS, max: 7 }).chain((size) => {
  const ids = people(size);
  const pair = fc
    .tuple(fc.constantFrom(...ids), fc.constantFrom(...ids))
    .filter(([a, b]) => a !== b);
  return fc.record({
    participants: fc.constant(ids),
    exclusions: fc.array(pair, { maxLength: size * 2 }),
    seed: fc.integer(),
  });
});

describe("drawNames", () => {
  it("gives everyone exactly one recipient who is not themselves", () => {
    const participants = people(9);
    const outcome = drawNames({ participants, random: seededRandom(1) });

    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.strategy).toBe("uniform");
    expect(listViolations(participants, outcome.assignment)).toEqual([]);
    expect(new Set(outcome.assignment.values()).size).toBe(participants.length);
  });

  it("never breaks a rule, and fails only when no arrangement exists", () => {
    fc.assert(
      fc.property(scenario, ({ participants, exclusions, seed }) => {
        const outcome = drawNames({ participants, exclusions, random: seededRandom(seed) });
        const possible = allValidAssignments({ participants, exclusions });

        if (possible.length === 0) {
          expect(outcome.ok).toBe(false);
          return;
        }
        expect(outcome.ok).toBe(true);
        if (!outcome.ok) return;
        expect(listViolations(participants, outcome.assignment, exclusions)).toEqual([]);
      }),
      { numRuns: 300 },
    );
  });

  it("keeps opened matches untouched on a redraw", () => {
    fc.assert(
      fc.property(scenario, fc.integer({ min: 0, max: 6 }), (input, keepCount) => {
        const { participants, exclusions, seed } = input;
        const first = drawNames({ participants, exclusions, random: seededRandom(seed) });
        fc.pre(first.ok);

        const keep = new Map([...first.assignment].slice(0, keepCount));
        const redraw = drawNames({
          participants,
          exclusions,
          keep,
          random: seededRandom(seed + 1),
        });

        if (keep.size === participants.length) {
          expect(redraw).toEqual({ ok: false, problem: { kind: "nothing-to-draw" } });
          return;
        }
        // The first draw itself satisfies the kept matches, so a redraw is always possible.
        expect(redraw.ok).toBe(true);
        if (!redraw.ok) return;
        for (const [giver, recipient] of keep) {
          expect(redraw.assignment.get(giver)).toBe(recipient);
        }
        expect(listViolations(participants, redraw.assignment, exclusions)).toEqual([]);
      }),
      { numRuns: 300 },
    );
  });

  it("is reproducible for a given random source", () => {
    const request = { participants: people(8), exclusions: [["p0", "p1"]] as Pair[] };
    const first = drawNames({ ...request, random: seededRandom(42) });
    const second = drawNames({ ...request, random: seededRandom(42) });
    expect(first).toEqual(second);
  });

  it("makes every valid arrangement about equally likely", () => {
    // Four people with one couple excluded leaves a handful of arrangements to count.
    const request = { participants: people(4), exclusions: [["p0", "p1"]] as Pair[] };
    const expected = allValidAssignments(request);
    const random = seededRandom(2026);
    const counts = new Map<string, number>();
    const runs = 6_000;

    for (let run = 0; run < runs; run++) {
      const outcome = drawNames({ ...request, random });
      if (!outcome.ok) throw new Error("expected a draw");
      expect(outcome.strategy).toBe("uniform");
      const id = key(outcome.assignment);
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }

    expect(new Set(counts.keys())).toEqual(new Set(expected.map(key)));
    const share = runs / expected.length;
    for (const count of counts.values()) {
      // Each arrangement should land within 15% of an even share; the seed makes this stable.
      expect(Math.abs(count - share) / share).toBeLessThan(0.15);
    }
  });

  it("stays exactly uniform when shuffles keep failing", () => {
    // Three couples kept apart: 80 arrangements. Rejection sampling is made to fail every time,
    // so each of these draws comes from counting.
    const request = {
      participants: people(6),
      exclusions: [
        ["p0", "p1"],
        ["p2", "p3"],
        ["p4", "p5"],
      ] as Pair[],
    };
    const expected = allValidAssignments(request);
    expect(expected).toHaveLength(80);
    const random = seededRandom(1843);
    const counts = new Map<string, number>();
    const runs = 64_000;

    for (let run = 0; run < runs; run++) {
      const outcome = drawNames({ ...request, random: afterFailedShuffles(6 * 50, random) });
      if (!outcome.ok) throw new Error("expected a draw");
      expect(outcome.strategy).toBe("uniform");
      const id = key(outcome.assignment);
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }

    expect(new Set(counts.keys())).toEqual(new Set(expected.map(key)));
    const share = runs / expected.length;
    for (const count of counts.values()) {
      expect(Math.abs(count - share) / share).toBeLessThan(0.15);
    }
  });

  it("finds the one arrangement in 87 billion without giving up uniformity", () => {
    // 14 people who may each give only to the next: one valid arrangement out of 14! shuffles.
    const participants = people(14);
    const exclusions = ringOnly(participants);

    const outcome = drawNames({ participants, exclusions, random: seededRandom(7) });

    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.strategy).toBe("uniform");
    expect(listViolations(participants, outcome.assignment, exclusions)).toEqual([]);
  });

  it("counts correctly at the largest size it takes on", () => {
    // 18 people, nobody excluded, and rejection sampling switched off: the count is the number
    // of derangements of 18, which only just fits in a double.
    const participants = people(18);
    const random = afterFailedShuffles(18 * 50, seededRandom(99));

    const outcome = drawNames({ participants, random });

    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.strategy).toBe("uniform");
    expect(listViolations(participants, outcome.assignment)).toEqual([]);
  });

  it("gives the same valid answers whichever uniform strategy runs", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: MIN_PARTICIPANTS, max: 7 }),
        fc.array(fc.tuple(fc.nat(6), fc.nat(6)), { maxLength: 8 }),
        fc.integer(),
        (count, rawPairs, seed) => {
          const participants = people(count);
          const exclusions = rawPairs
            .filter(([a, b]) => a !== b && a < count && b < count)
            .map(([a, b]): Pair => [`p${a}`, `p${b}`]);
          const valid = new Set(allValidAssignments({ participants, exclusions }).map(key));

          const outcome = drawNames({
            participants,
            exclusions,
            random: afterFailedShuffles(count * 50, seededRandom(seed)),
          });

          expect(outcome.ok).toBe(valid.size > 0);
          if (outcome.ok) expect(valid.has(key(outcome.assignment))).toBe(true);
        },
      ),
      { numRuns: 300 },
    );
  });

  it("falls back to matching only for a large group with almost no valid arrangements", () => {
    // The same ring with 20 people is past what counting takes on, and one arrangement in 20!
    // is not something shuffling will find.
    const participants = people(20);
    const exclusions = ringOnly(participants);

    const outcome = drawNames({ participants, exclusions, random: seededRandom(7) });

    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.strategy).toBe("matching");
    expect(listViolations(participants, outcome.assignment, exclusions)).toEqual([]);
  });

  it("samples household-sized rules uniformly", () => {
    // Five households of six, nobody drawing within their own: about one shuffle in 400 is
    // valid, which used to exhaust the attempt budget half the time.
    const participants = people(30);
    const exclusions: Pair[] = [];
    for (const [index, a] of participants.entries()) {
      for (const [other, b] of participants.entries()) {
        if (index < other && Math.floor(index / 6) === Math.floor(other / 6)) {
          exclusions.push([a, b]);
        }
      }
    }
    const random = seededRandom(30);

    for (let run = 0; run < 25; run++) {
      const outcome = drawNames({ participants, exclusions, random });
      if (!outcome.ok) throw new Error("expected a draw");
      expect(outcome.strategy).toBe("uniform");
      expect(listViolations(participants, outcome.assignment, exclusions)).toEqual([]);
    }
  });

  it("uses a secure random source by default", () => {
    const participants = people(6);
    const outcome = drawNames({ participants });
    expect(outcome.ok).toBe(true);
    if (outcome.ok) expect(listViolations(participants, outcome.assignment)).toEqual([]);
  });

  it("rejects malformed requests loudly", () => {
    expect(() => drawNames({ participants: ["a", "a", "b"] })).toThrow(InvalidDrawRequestError);
    expect(() => drawNames({ participants: people(3), keep: new Map([["p0", "p0"]]) })).toThrow(
      InvalidDrawRequestError,
    );
    expect(() => drawNames({ participants: people(3), keep: new Map([["p0", "ghost"]]) })).toThrow(
      InvalidDrawRequestError,
    );
    expect(() =>
      drawNames({
        participants: people(4),
        keep: new Map([
          ["p0", "p2"],
          ["p1", "p2"],
        ]),
      }),
    ).toThrow(InvalidDrawRequestError);
  });
});

describe("findDrawProblem", () => {
  it("returns null when a draw is possible", () => {
    expect(findDrawProblem({ participants: people(3) })).toBeNull();
  });

  it("requires at least three participants", () => {
    expect(findDrawProblem({ participants: people(2) })).toEqual({
      kind: "too-few-participants",
      minimum: 3,
      actual: 2,
    });
  });

  it("names the participant who has nobody left to give to", () => {
    const problem = findDrawProblem({
      participants: people(3),
      exclusions: [
        ["p0", "p1"],
        ["p0", "p2"],
      ],
    });
    expect(problem).toEqual({ kind: "no-valid-recipient", participant: "p0" });
  });

  it("names the participant nobody is allowed to give to", () => {
    // p0 has opened and keeps giving to p1, so p0 no longer needs a recipient but still needs a
    // giver. Everyone left to draw is excluded from p0, yet each of them has other options.
    const problem = findDrawProblem({
      participants: people(4),
      keep: new Map([["p0", "p1"]]),
      exclusions: [
        ["p1", "p0"],
        ["p2", "p0"],
        ["p3", "p0"],
      ],
    });
    expect(problem).toEqual({ kind: "no-valid-giver", participant: "p0" });
  });

  it("detects exclusions that are individually fine but jointly impossible", () => {
    // p0 and p1 may each only give to p2, so one of them is always left without a recipient.
    const problem = findDrawProblem({
      participants: people(4),
      exclusions: [
        ["p0", "p1"],
        ["p0", "p3"],
        ["p1", "p3"],
      ],
    });
    expect(problem).toEqual({ kind: "no-valid-arrangement" });
  });

  it("agrees with brute force on whether a draw exists", () => {
    fc.assert(
      fc.property(scenario, ({ participants, exclusions }) => {
        const possible = allValidAssignments({ participants, exclusions }).length > 0;
        expect(findDrawProblem({ participants, exclusions }) === null).toBe(possible);
      }),
      { numRuns: 300 },
    );
  });
});

describe("listViolations", () => {
  it("reports each kind of broken rule", () => {
    const violations = listViolations(
      ["a", "b", "c", "d"],
      new Map([
        ["a", "a"],
        ["b", "c"],
        ["c", "b"],
        ["zed", "a"],
      ]),
      [["b", "c"]],
    );

    expect(violations).toEqual(
      expect.arrayContaining([
        "a gives to themselves",
        "b gives to c, who they are excluded from",
        "c gives to b, who they are excluded from",
        "d has no recipient",
        "zed is not a participant but has a recipient",
        "d receives 0 gifts instead of 1",
      ]),
    );
  });

  it("does not judge kept matches against exclusions", () => {
    const assignment = new Map([
      ["a", "b"],
      ["b", "c"],
      ["c", "a"],
    ]);

    expect(listViolations(["a", "b", "c"], assignment, [["a", "b"]])).toEqual([
      "a gives to b, who they are excluded from",
    ]);
    expect(listViolations(["a", "b", "c"], assignment, [["a", "b"]], new Set(["a"]))).toEqual([]);
  });
});

describe("secureRandomInt", () => {
  it("stays inside the requested range", () => {
    for (let run = 0; run < 2_000; run++) {
      const value = secureRandomInt(7);
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(7);
    }
    expect(secureRandomInt(1)).toBe(0);
  });

  it("rejects nonsensical ranges", () => {
    expect(() => secureRandomInt(0)).toThrow(RangeError);
    expect(() => secureRandomInt(2.5)).toThrow(RangeError);
  });
});
