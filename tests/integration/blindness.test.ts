import { describe, expect, it } from "vitest";

import { db } from "@/server/db";
import { drawEvent, redrawEvent } from "@/server/draw";
import { addExclusion } from "@/server/exclusions";
import { openMatch, saveWishlist } from "@/server/reveal";

import { createExchange, id, matchesByName, organizerEvent, token } from "./helpers";

/**
 * The promise the whole app rests on: the organizer cannot find out who drew whom.
 *
 * These tests look at exactly what the organizer's page receives from the server and fail if a
 * match could be read out of it, in any field, at any stage of an exchange.
 */
describe("blind organizing", () => {
  it("never puts a match in the organizer's data", async () => {
    const exchange = await createExchange(["Ada", "Ben", "Cy", "Dee", "Eli"]);
    await addExclusion(exchange.adminToken, id(exchange, "Ada"), id(exchange, "Ben"));
    await drawEvent(exchange.adminToken);
    await openMatch(token(exchange, "Ada"));
    await saveWishlist(token(exchange, "Ben"), "A secret wish");
    await redrawEvent(exchange.adminToken);

    const event = await organizerEvent(exchange.adminToken);
    const matches = await matchesByName(exchange.adminToken);

    // No field anywhere in the payload is about recipients.
    const keys = new Set<string>();
    JSON.stringify(event, (key, value: unknown) => {
      keys.add(key);
      return value;
    });
    expect([...keys].filter((key) => /recipient|giver|assign|match|^wishlist$/i.test(key))).toEqual(
      [],
    );

    // Each participant object mentions exactly one person: themselves.
    for (const participant of event.participants) {
      const serialized = JSON.stringify(participant);
      const recipientName = matches[participant.name] ?? "";
      const recipientId = exchange.ids[recipientName] ?? "";
      expect(serialized).not.toContain(recipientId);
      expect(serialized).not.toContain(`"${recipientName}"`);
    }
  });

  it("is identical whoever drew whom", async () => {
    // The strongest form of the promise: change the matches, and only the matches, and the
    // organizer's data does not change by a single byte. Nothing in it can depend on them.
    const names = ["Ada", "Ben", "Cy", "Dee", "Eli"];
    const exchange = await createExchange(names);
    await addExclusion(exchange.adminToken, id(exchange, "Ada"), id(exchange, "Ben"));
    await drawEvent(exchange.adminToken);
    await openMatch(token(exchange, "Ada"));
    await saveWishlist(token(exchange, "Cy"), "A secret wish");

    const views = new Set<string>();
    const arrangements = new Set<string>();
    for (const shift of [1, 2, 3, 4]) {
      // Everyone gives to the person `shift` places along. Written straight to the table so
      // that nothing else about the exchange moves.
      await db().$executeRaw`
        UPDATE "Participant" SET "recipientId" = NULL
        WHERE "eventId" = (SELECT "id" FROM "Event" WHERE "adminToken" = ${exchange.adminToken})`;
      for (const [index, name] of names.entries()) {
        const recipient = names[(index + shift) % names.length] ?? "";
        await db().$executeRaw`
          UPDATE "Participant" SET "recipientId" = ${id(exchange, recipient)}::uuid
          WHERE "id" = ${id(exchange, name)}::uuid`;
      }
      arrangements.add(JSON.stringify(await matchesByName(exchange.adminToken)));
      views.add(JSON.stringify(await organizerEvent(exchange.adminToken)));
    }

    expect(arrangements.size).toBe(4);
    expect(views.size).toBe(1);
  });

  it("gives the participants no particular order after a draw", async () => {
    // If rows were ordered by anything the draw touches, order itself could leak matches.
    const exchange = await createExchange(["Ada", "Ben", "Cy", "Dee"]);
    const before = (await organizerEvent(exchange.adminToken)).participants.map((p) => p.name);

    await drawEvent(exchange.adminToken);
    await redrawEvent(exchange.adminToken);

    const after = (await organizerEvent(exchange.adminToken)).participants.map((p) => p.name);
    expect(after).toEqual(before);
  });
});
