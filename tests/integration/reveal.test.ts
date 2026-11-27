import { describe, expect, it } from "vitest";

import { db } from "@/server/db";
import { drawEvent, redrawEvent } from "@/server/draw";
import { RATE_LIMITS } from "@/server/rate-limit";
import { getParticipantView, openMatch, saveWishlist } from "@/server/reveal";

import { createExchange, expectAppError, matchesByName, organizerEvent, token } from "./helpers";

describe("the participant's page", () => {
  it("shows the exchange but not the match", async () => {
    const exchange = await createExchange(["Ada", "Ben", "Cy"], { rules: "Wrap it." });
    await drawEvent(exchange.adminToken);

    const view = await getParticipantView(token(exchange, "Ada"));

    expect(view).toEqual({
      name: "Ada",
      wishlist: null,
      revealedAt: null,
      event: {
        name: "Test Exchange",
        eventDate: "2026-12-24",
        budget: "$25",
        rules: "Wrap it.",
        isDrawn: true,
        participantCount: 3,
      },
    });
    expect(JSON.stringify(view)).not.toMatch(/Ben|Cy/);
  });

  it("does not count as opening the match", async () => {
    const exchange = await createExchange();
    await drawEvent(exchange.adminToken);

    // A link preview or mail scanner fetching the page several times.
    for (let fetches = 0; fetches < 3; fetches++) await getParticipantView(token(exchange, "Ada"));

    const ada = (await organizerEvent(exchange.adminToken)).participants[0];
    expect(ada?.revealedAt).toBeNull();
  });

  it("returns null for an unknown link", async () => {
    expect(await getParticipantView("no-such-token-0000000000000000")).toBeNull();
  });
});

describe("opening a match", () => {
  it("reveals the recipient and records the first opening only", async () => {
    const exchange = await createExchange();
    await drawEvent(exchange.adminToken);
    const expected = (await matchesByName(exchange.adminToken)).Ada;

    const first = await openMatch(token(exchange, "Ada"));
    const openedAt = (await getParticipantView(token(exchange, "Ada")))?.revealedAt;
    const second = await openMatch(token(exchange, "Ada"));

    expect(first).toEqual({ recipientName: expected, recipientWishlist: null, firstTime: true });
    expect(second).toEqual({ recipientName: expected, recipientWishlist: null, firstTime: false });
    expect(openedAt).toBeInstanceOf(Date);
    expect((await getParticipantView(token(exchange, "Ada")))?.revealedAt).toEqual(openedAt);
  });

  it("is not possible before names are drawn", async () => {
    const exchange = await createExchange();

    await expectAppError(openMatch(token(exchange, "Ada")), "not-drawn");
    await expectAppError(openMatch("no-such-token-0000000000000000"), "not-found");
  });

  it("is never contradicted by a redraw running at the same moment", async () => {
    // A fresh exchange each round: once Ada has opened, her match is kept and later redraws
    // could not contradict it however they were timed.
    for (let round = 0; round < 16; round++) {
      const exchange = await createExchange(["Ada", "Ben", "Cy", "Dee", "Eli", "Fay"]);
      await drawEvent(exchange.adminToken);

      // Alternate which request leaves first, to vary who reaches the lock first.
      const open = () => openMatch(token(exchange, "Ada"));
      const redraw = () => redrawEvent(exchange.adminToken);
      let opening: ReturnType<typeof open>;
      let redrawing: ReturnType<typeof redraw>;
      if (round % 2 === 0) {
        opening = open();
        redrawing = redraw();
      } else {
        redrawing = redraw();
        opening = open();
      }
      const [opened, redrawn] = await Promise.all([opening, redrawing]);

      // Whatever order the two ran in, what Ada was shown is what the database now says...
      expect((await matchesByName(exchange.adminToken)).Ada).toBe(opened.recipientName);
      // ...and the redraw either saw her slip as opened and kept it, or ran first and kept none.
      expect(redrawn.kept).toBeLessThanOrEqual(1);
      expect(redrawn.redrawn + redrawn.kept).toBe(6);
    }
  });
});

describe("wishlists", () => {
  it("can be saved often, but not endlessly, and a made-up link costs nothing", async () => {
    const exchange = await createExchange();

    await expectAppError(saveWishlist("no-such-token-0000000000000000", "Socks"), "not-found");
    expect(await db().rateLimitBucket.count()).toBe(0);

    for (let save = 0; save < RATE_LIMITS.wishlist.limit; save++) {
      await saveWishlist(token(exchange, "Ada"), `Draft ${save}`);
    }
    await expectAppError(saveWishlist(token(exchange, "Ada"), "One more"), "rate-limited");
    // The limit is each participant's own.
    await saveWishlist(token(exchange, "Ben"), "Socks");
    expect((await getParticipantView(token(exchange, "Ada")))?.wishlist).toBe("Draft 59");
  });

  it("are shown to the person who drew you, and to nobody else", async () => {
    const exchange = await createExchange(["Ada", "Ben", "Cy"]);
    await drawEvent(exchange.adminToken);
    const matches = await matchesByName(exchange.adminToken);
    const adasRecipient = matches.Ada ?? "";

    await saveWishlist(token(exchange, adasRecipient), "Wool socks, size 10");

    expect((await openMatch(token(exchange, "Ada"))).recipientWishlist).toBe("Wool socks, size 10");
    expect((await getParticipantView(token(exchange, adasRecipient)))?.wishlist).toBe(
      "Wool socks, size 10",
    );
    // The organizer learns that a wishlist exists, never what it says.
    const event = await organizerEvent(exchange.adminToken);
    expect(event.participants.find((p) => p.name === adasRecipient)?.hasWishlist).toBe(true);
    expect(JSON.stringify(event)).not.toContain("Wool socks");
  });

  it("can be written before the draw and cleared again", async () => {
    const exchange = await createExchange();

    await saveWishlist(token(exchange, "Ada"), "Anything but candles");
    expect((await getParticipantView(token(exchange, "Ada")))?.wishlist).toBe(
      "Anything but candles",
    );

    await saveWishlist(token(exchange, "Ada"), null);
    expect((await getParticipantView(token(exchange, "Ada")))?.wishlist).toBeNull();
    await expectAppError(saveWishlist("no-such-token-0000000000000000", "x"), "not-found");
  });
});
