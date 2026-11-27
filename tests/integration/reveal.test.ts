import { describe, expect, it } from "vitest";

import { drawEvent, redrawEvent } from "@/server/draw";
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
    const exchange = await createExchange(["Ada", "Ben", "Cy", "Dee", "Eli", "Fay"]);
    await drawEvent(exchange.adminToken);

    for (let round = 0; round < 6; round++) {
      const [opened] = await Promise.all([
        openMatch(token(exchange, "Ada")),
        redrawEvent(exchange.adminToken).catch(() => undefined),
      ]);
      // Whatever order the two ran in, what Ada was shown is what the database now says.
      expect((await matchesByName(exchange.adminToken)).Ada).toBe(opened.recipientName);
    }
  });
});

describe("wishlists", () => {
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
