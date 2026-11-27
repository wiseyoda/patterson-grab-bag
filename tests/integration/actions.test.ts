import { beforeEach, describe, expect, it, vi } from "vitest";

import { IDLE } from "@/lib/action-result";
import { db } from "@/server/db";
import { drawEvent } from "@/server/draw";

import { createExchange, id, organizerEvent, token } from "./helpers";

// The two pieces of Next.js the actions touch that only exist inside a request.
const refresh = vi.hoisted(() => vi.fn());
vi.mock("next/cache", () => ({ refresh }));
vi.mock("next/headers", () => ({
  cookies: () => Promise.resolve({ set: vi.fn(), get: vi.fn(), delete: vi.fn() }),
  headers: () => Promise.resolve(new Headers({ "x-forwarded-for": "203.0.113.9" })),
}));

const admin = await import("@/app/admin/[adminToken]/actions");
const reveal = await import("@/app/reveal/[accessToken]/actions");

/**
 * Server Actions are public endpoints: the argument types in their signatures are a description
 * of what the app's own pages send, not a guarantee about what arrives. These tests call them
 * the way a stranger could.
 */
const form = (fields: Record<string, string>): FormData => {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
};
/** Passes a value of the wrong type where the signature promises another. */
const wrong = (value: unknown): never => value as never;

beforeEach(() => {
  refresh.mockClear();
});

describe("organizer actions", () => {
  it("refuse a link that is not shaped like one of ours", async () => {
    const details = form({ name: "Renamed", eventDate: "", budget: "", rules: "" });

    for (const bad of ["", "short", "../../etc/passwd", "a".repeat(200), wrong(null)]) {
      expect(await admin.drawAction(bad)).toEqual({
        ok: false,
        message: "We couldn't find that link.",
      });
      expect(await admin.updateEventAction(bad, IDLE, details)).toMatchObject({
        status: "error",
        message: "We couldn't find that link.",
      });
    }
  });

  it("answer a malformed request with an error, not a crash", async () => {
    const exchange = await createExchange();

    for (const notAForm of ["name=Renamed", { name: "Renamed" }, null, 42]) {
      expect(
        await admin.updateEventAction(exchange.adminToken, IDLE, wrong(notAForm)),
      ).toMatchObject({ status: "error", fieldErrors: {} });
      expect(
        await admin.addParticipantAction(exchange.adminToken, IDLE, wrong(notAForm)),
      ).toMatchObject({ status: "error" });
    }
    expect(await admin.importParticipantsAction(exchange.adminToken, wrong(["Zed"]))).toEqual({
      ok: false,
      message: "That list is too long to import in one go.",
    });
    expect(await admin.sendInvitesAction(exchange.adminToken, wrong({ all: true }))).toEqual({
      ok: false,
      message: "We couldn't find that person.",
    });

    const event = await organizerEvent(exchange.adminToken);
    expect(event.name).toBe("Test Exchange");
    expect(event.participants).toHaveLength(4);
  });

  it("delete only on the typed confirmation", async () => {
    const exchange = await createExchange();

    for (const confirmation of ["", "yes", wrong(true), wrong(undefined)]) {
      expect(await admin.deleteEventAction(exchange.adminToken, confirmation)).toEqual({
        ok: false,
        message: 'Type "delete" to confirm.',
      });
    }
    expect(await db().event.count()).toBe(1);

    expect(await admin.deleteEventAction(exchange.adminToken, " Delete ")).toEqual({
      ok: true,
      data: undefined,
    });
    expect(await db().event.count()).toBe(0);
  });

  it("cannot be pointed at a person in somebody else's exchange", async () => {
    const mine = await createExchange();
    const theirs = await createExchange();
    await drawEvent(theirs.adminToken);
    const stranger = id(theirs, "Ada");

    const attempts = [
      await admin.removeParticipantAction(mine.adminToken, stranger),
      await admin.addExclusionAction(mine.adminToken, id(mine, "Ada"), stranger),
      await admin.removeParticipantAction(mine.adminToken, "not-an-id"),
    ];
    await admin.markInvitedAction(mine.adminToken, stranger);
    await admin.updateParticipantAction(mine.adminToken, stranger, IDLE, form({ name: "Mallory" }));

    expect(attempts.every((attempt) => !attempt.ok)).toBe(true);
    const untouched = (await organizerEvent(theirs.adminToken)).participants[0];
    expect(untouched).toMatchObject({ name: "Ada", invitedAt: null });
  });

  it("re-render the page after a change, and not after a refusal", async () => {
    const exchange = await createExchange();

    await admin.removeParticipantAction(exchange.adminToken, "not-an-id");
    expect(refresh).not.toHaveBeenCalled();

    expect(await admin.drawAction(exchange.adminToken)).toEqual({
      ok: true,
      data: { participants: 4 },
    });
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});

describe("participant actions", () => {
  it("return a match and nothing else", async () => {
    const exchange = await createExchange(["Ada", "Ben", "Cy"]);
    await drawEvent(exchange.adminToken);

    const result = await reveal.openMatchAction(token(exchange, "Ada"));

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(Object.keys(result.data).sort()).toEqual([
      "firstTime",
      "recipientName",
      "recipientWishlist",
    ]);
  });

  it("refuse an organizer's link, a made-up one and a malformed request alike", async () => {
    const exchange = await createExchange();
    await drawEvent(exchange.adminToken);

    for (const bad of [exchange.adminToken, "no-such-token-0000000000000000", wrong({})]) {
      expect(await reveal.openMatchAction(bad)).toEqual({
        ok: false,
        message: "We couldn't find that link.",
      });
    }
    expect(
      await reveal.saveWishlistAction(token(exchange, "Ada"), IDLE, wrong("wishlist=x")),
    ).toMatchObject({ status: "error" });
  });

  it("save a wishlist within its length limit only", async () => {
    const exchange = await createExchange();
    const save = (wishlist: string) =>
      reveal.saveWishlistAction(token(exchange, "Ada"), IDLE, form({ wishlist }));

    expect(await save("x".repeat(1_001))).toMatchObject({ status: "error" });
    expect(await save("Wool socks")).toEqual({ status: "success", message: "Wishlist saved" });
    expect(await save("   ")).toEqual({ status: "success", message: "Wishlist cleared" });
  });
});
