import { describe, expect, it } from "vitest";

import { eventDetailsSchema } from "@/domain/schemas";
import { db } from "@/server/db";
import { createEvent, deleteEvent, getOrganizerEvent, updateEvent } from "@/server/events";
import { addExclusion } from "@/server/exclusions";

import { createExchange, expectAppError, id, organizerEvent } from "./helpers";

describe("events", () => {
  it("creates an exchange behind a fresh secret token", async () => {
    const details = eventDetailsSchema.parse({
      name: "Wolfe Secret Santa",
      eventDate: "2026-12-24",
      budget: "$50",
      rules: "One gift each.",
    });

    const first = await createEvent(details);
    const second = await createEvent(details);

    expect(first.adminToken).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(second.adminToken).not.toBe(first.adminToken);
    expect(await organizerEvent(first.adminToken)).toMatchObject({
      name: "Wolfe Secret Santa",
      eventDate: "2026-12-24",
      budget: "$50",
      rules: "One gift each.",
      drawnAt: null,
      participants: [],
      exclusions: [],
    });
  });

  it("stores the event date as a calendar date, not an instant", async () => {
    const { adminToken } = await createExchange(["Ada", "Ben", "Cy"], { eventDate: "2026-12-24" });

    const rows = await db().$queryRaw<{ day: string; type: string }[]>`
      SELECT "eventDate"::text AS day, pg_typeof("eventDate")::text AS type
      FROM "Event" WHERE "adminToken" = ${adminToken}`;

    expect(rows).toEqual([{ day: "2026-12-24", type: "date" }]);
    expect((await organizerEvent(adminToken)).eventDate).toBe("2026-12-24");
  });

  it("returns null for a token that matches nothing", async () => {
    expect(await getOrganizerEvent("no-such-token-0000000000000000")).toBeNull();
  });

  it("updates details", async () => {
    const { adminToken } = await createExchange();

    await updateEvent(
      adminToken,
      eventDetailsSchema.parse({ name: "Renamed", eventDate: "", budget: "", rules: "Be kind." }),
    );

    expect(await organizerEvent(adminToken)).toMatchObject({
      name: "Renamed",
      eventDate: null,
      budget: null,
      rules: "Be kind.",
    });
  });

  it("deletes the exchange and everything in it", async () => {
    const exchange = await createExchange();
    await addExclusion(exchange.adminToken, id(exchange, "Ada"), id(exchange, "Ben"));

    await deleteEvent(exchange.adminToken);

    expect(await getOrganizerEvent(exchange.adminToken)).toBeNull();
    expect(await db().participant.count()).toBe(0);
    expect(await db().exclusion.count()).toBe(0);
    await expectAppError(deleteEvent(exchange.adminToken), "not-found");
  });
});
