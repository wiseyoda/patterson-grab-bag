import { describe, expect, it } from "vitest";

import { LIMITS } from "@/domain/limits";
import { db } from "@/server/db";
import { drawEvent, redrawEvent, resetDraw } from "@/server/draw";
import { addExclusion } from "@/server/exclusions";
import { markInvitedByLink } from "@/server/invitations";
import { addParticipant } from "@/server/participants";
import { openMatch } from "@/server/reveal";

import {
  createExchange,
  expectAppError,
  id,
  matchesByName,
  organizerEvent,
  token,
} from "./helpers";

const NAMES = ["Ada", "Ben", "Cy", "Dee", "Eli", "Fay"];

function expectValidDraw(matches: Record<string, string | null>): void {
  const givers = Object.keys(matches);
  const recipients = Object.values(matches);
  expect(recipients.every((recipient) => recipient !== null)).toBe(true);
  expect(new Set(recipients)).toEqual(new Set(givers));
  for (const [giver, recipient] of Object.entries(matches)) expect(recipient).not.toBe(giver);
}

describe("drawing names", () => {
  it("gives everyone exactly one recipient and marks the exchange as drawn", async () => {
    const { adminToken } = await createExchange(NAMES);

    const result = await drawEvent(adminToken);

    expect(result).toEqual({ participants: 6 });
    expectValidDraw(await matchesByName(adminToken));
    expect((await organizerEvent(adminToken)).drawnAt).toBeInstanceOf(Date);
  });

  it("respects exclusions in both directions", async () => {
    const exchange = await createExchange(["Ada", "Ben", "Cy", "Dee"]);
    await addExclusion(exchange.adminToken, id(exchange, "Ada"), id(exchange, "Ben"));
    await addExclusion(exchange.adminToken, id(exchange, "Cy"), id(exchange, "Dee"));

    await drawEvent(exchange.adminToken);

    const matches = await matchesByName(exchange.adminToken);
    expectValidDraw(matches);
    expect(matches.Ada).not.toBe("Ben");
    expect(matches.Ben).not.toBe("Ada");
    expect(matches.Cy).not.toBe("Dee");
    expect(matches.Dee).not.toBe("Cy");
  });

  it("draws the largest exchange allowed", async () => {
    const crowd = Array.from({ length: LIMITS.participants }, (_, index) => `P${index}`);
    const { adminToken } = await createExchange(crowd);

    expect(await drawEvent(adminToken)).toEqual({ participants: LIMITS.participants });
    expectValidDraw(await matchesByName(adminToken));
    expect(await redrawEvent(adminToken)).toEqual({ redrawn: LIMITS.participants, kept: 0 });
    expectValidDraw(await matchesByName(adminToken));
  });

  it("refuses to draw twice", async () => {
    const { adminToken } = await createExchange();
    await drawEvent(adminToken);
    const before = await matchesByName(adminToken);

    await expectAppError(drawEvent(adminToken), "conflict");

    expect(await matchesByName(adminToken)).toEqual(before);
  });

  it("runs once when two draws arrive at the same moment", async () => {
    const { adminToken } = await createExchange(NAMES);

    const results = await Promise.allSettled([drawEvent(adminToken), drawEvent(adminToken)]);

    expect(results.map((result) => result.status).sort()).toEqual(["fulfilled", "rejected"]);
    expectValidDraw(await matchesByName(adminToken));
  });

  it("explains what is wrong when a draw is impossible", async () => {
    const tooFew = await createExchange(["Ada", "Ben"]);
    const error = await expectAppError(drawEvent(tooFew.adminToken), "draw-impossible");
    expect(error.message).toContain("Add one more person");

    const blocked = await createExchange(["Ada", "Ben", "Cy"]);
    await addExclusion(blocked.adminToken, id(blocked, "Ada"), id(blocked, "Ben"));
    await addExclusion(blocked.adminToken, id(blocked, "Ada"), id(blocked, "Cy"));
    const blockedError = await expectAppError(drawEvent(blocked.adminToken), "draw-impossible");
    expect(blockedError.message).toContain("Ada is kept apart from everyone");
    expect((await organizerEvent(blocked.adminToken)).drawnAt).toBeNull();
  });

  it("is prevented by the database from ever assigning someone to themselves", async () => {
    const exchange = await createExchange();
    const ada = id(exchange, "Ada");

    await expect(
      db().participant.update({ where: { id: ada }, data: { recipientId: ada } }),
    ).rejects.toThrow(/Participant_recipient_not_self/);
  });
});

describe("redrawing", () => {
  it("keeps matches that have been opened and reshuffles the rest", async () => {
    const exchange = await createExchange(NAMES);
    await drawEvent(exchange.adminToken);
    await openMatch(token(exchange, "Ada"));
    await openMatch(token(exchange, "Ben"));
    const before = await matchesByName(exchange.adminToken);

    // Redraw repeatedly: the kept matches must hold every time, whatever the shuffle.
    for (let round = 0; round < 8; round++) {
      const result = await redrawEvent(exchange.adminToken);
      expect(result).toEqual({ redrawn: 4, kept: 2 });

      const after = await matchesByName(exchange.adminToken);
      expectValidDraw(after);
      expect(after.Ada).toBe(before.Ada);
      expect(after.Ben).toBe(before.Ben);
    }
  });

  it("does not un-invite people whose match changed", async () => {
    const exchange = await createExchange();
    await drawEvent(exchange.adminToken);
    await markInvitedByLink(exchange.adminToken, id(exchange, "Cy"));

    await redrawEvent(exchange.adminToken);

    const cy = (await organizerEvent(exchange.adminToken)).participants.find(
      (participant) => participant.name === "Cy",
    );
    expect(cy?.invitedAt).toBeInstanceOf(Date);
    expect(cy?.invitedVia).toBe("LINK");
  });

  it("has nothing to do once everyone has opened", async () => {
    const exchange = await createExchange(["Ada", "Ben", "Cy"]);
    await drawEvent(exchange.adminToken);
    for (const name of ["Ada", "Ben", "Cy"]) await openMatch(token(exchange, name));

    const error = await expectAppError(redrawEvent(exchange.adminToken), "draw-impossible");

    expect(error.message).toContain("nothing left to redraw");
    expect((await organizerEvent(exchange.adminToken)).drawProblem).toEqual({
      kind: "nothing-to-draw",
    });
  });

  it("needs a draw to redraw", async () => {
    const { adminToken } = await createExchange();
    await expectAppError(redrawEvent(adminToken), "not-drawn");
  });
});

describe("resetting the draw", () => {
  it("clears matches, invitations and opens, and reopens the roster", async () => {
    const exchange = await createExchange();
    await drawEvent(exchange.adminToken);
    await markInvitedByLink(exchange.adminToken, id(exchange, "Ada"));
    await openMatch(token(exchange, "Ben"));

    await resetDraw(exchange.adminToken);

    const event = await organizerEvent(exchange.adminToken);
    expect(event.drawnAt).toBeNull();
    for (const participant of event.participants) {
      expect(participant).toMatchObject({ invitedAt: null, invitedVia: null, revealedAt: null });
    }
    expect(Object.values(await matchesByName(exchange.adminToken))).toEqual([
      null,
      null,
      null,
      null,
    ]);
    // Links survive a reset, and the roster accepts changes again.
    expect(event.participants.map((participant) => participant.accessToken)).toEqual(
      Object.values(exchange.tokens),
    );
    await addParticipant(exchange.adminToken, { name: "Late", email: null, phone: null });
    await drawEvent(exchange.adminToken);
    expectValidDraw(await matchesByName(exchange.adminToken));
  });

  it("needs a draw to reset", async () => {
    const { adminToken } = await createExchange();
    await expectAppError(resetDraw(adminToken), "not-drawn");
  });
});
