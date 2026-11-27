import { describe, expect, it } from "vitest";

import { LIMITS } from "@/domain/limits";
import { participantDetailsSchema } from "@/domain/schemas";
import { db } from "@/server/db";
import { drawEvent } from "@/server/draw";
import { addExclusion, removeExclusion } from "@/server/exclusions";
import {
  addParticipant,
  addParticipants,
  removeParticipant,
  updateParticipant,
} from "@/server/participants";

import { createExchange, expectAppError, id, organizerEvent } from "./helpers";

const person = (name: string, email = "", phone = "") =>
  participantDetailsSchema.parse({ name, email, phone });

describe("roster", () => {
  it("adds people in order, each with their own link token", async () => {
    const { adminToken } = await createExchange([]);

    await addParticipant(adminToken, person("Katie", "katie@example.com", "412-555-0139"));
    await addParticipant(adminToken, person("Bill"));

    const { participants } = await organizerEvent(adminToken);
    expect(participants).toMatchObject([
      { name: "Katie", email: "katie@example.com", phone: "412-555-0139", hasWishlist: false },
      { name: "Bill", email: null, phone: null },
    ]);
    expect(new Set(participants.map((participant) => participant.accessToken)).size).toBe(2);
  });

  it("refuses a second person with the same name, whatever the capitalization", async () => {
    const { adminToken } = await createExchange(["Ada"]);

    const error = await expectAppError(addParticipant(adminToken, person("ada")), "conflict");

    expect(error.message).toBe(
      "ada is already on the list. Add a last name or an initial to tell two people apart.",
    );
  });

  it("lets a person be corrected even if an older exchange holds two names alike", async () => {
    // Version 1 allowed "Ann" and "ann" side by side, and upgraded exchanges keep them.
    const exchange = await createExchange(["Ann", "Bo", "Cy"]);
    await db().participant.update({ where: { id: id(exchange, "Bo") }, data: { name: "ann" } });
    const details = (name: string) =>
      participantDetailsSchema.parse({ name, email: "new@example.com", phone: "" });

    await updateParticipant(exchange.adminToken, id(exchange, "Ann"), details("Ann"));
    await updateParticipant(exchange.adminToken, id(exchange, "Ann"), details("ANN"));

    // Nobody new may take the name, though.
    await expectAppError(
      updateParticipant(exchange.adminToken, id(exchange, "Cy"), details("Ann")),
      "conflict",
    );
    const { participants } = await organizerEvent(exchange.adminToken);
    expect(participants.map((p) => [p.name, p.email])).toEqual([
      ["ANN", "new@example.com"],
      ["ann", "bo@example.com"],
      ["Cy", "cy@example.com"],
    ]);
  });

  it("imports a list and skips names that are already there", async () => {
    const { adminToken } = await createExchange(["Ada"]);

    const summary = await addParticipants(adminToken, [person("Ada"), person("Ben"), person("Cy")]);

    expect(summary).toEqual({ added: 2, alreadyListed: ["Ada"] });
    expect((await organizerEvent(adminToken)).participants.map((p) => p.name)).toEqual([
      "Ada",
      "Ben",
      "Cy",
    ]);
  });

  it("caps the size of an exchange", async () => {
    const { adminToken } = await createExchange([]);
    const crowd = Array.from({ length: LIMITS.participants }, (_, index) => person(`P${index}`));
    await addParticipants(adminToken, crowd);

    await expectAppError(addParticipant(adminToken, person("One Too Many")), "limit-reached");
    await expectAppError(addParticipants(adminToken, [person("Another")]), "limit-reached");
  });

  it("lets details be corrected at any time, even after the draw", async () => {
    const exchange = await createExchange();
    await drawEvent(exchange.adminToken);

    await updateParticipant(
      exchange.adminToken,
      id(exchange, "Ada"),
      person("Ada Lovelace", "ada@new.example"),
    );

    expect((await organizerEvent(exchange.adminToken)).participants[0]).toMatchObject({
      name: "Ada Lovelace",
      email: "ada@new.example",
    });
    await expectAppError(
      updateParticipant(exchange.adminToken, id(exchange, "Ada"), person("Ben")),
      "conflict",
    );
  });

  it("removes a person along with their exclusions", async () => {
    const exchange = await createExchange();
    await addExclusion(exchange.adminToken, id(exchange, "Ada"), id(exchange, "Ben"));

    await removeParticipant(exchange.adminToken, id(exchange, "Ada"));

    const event = await organizerEvent(exchange.adminToken);
    expect(event.participants.map((p) => p.name)).toEqual(["Ben", "Cy", "Dee"]);
    expect(event.exclusions).toEqual([]);
  });

  it("freezes the roster once names are drawn", async () => {
    const exchange = await createExchange();
    await drawEvent(exchange.adminToken);

    await expectAppError(addParticipant(exchange.adminToken, person("Late")), "roster-frozen");
    await expectAppError(addParticipants(exchange.adminToken, [person("Late")]), "roster-frozen");
    await expectAppError(
      removeParticipant(exchange.adminToken, id(exchange, "Ada")),
      "roster-frozen",
    );
  });

  it("cannot reach into another exchange", async () => {
    const mine = await createExchange();
    const theirs = await createExchange();

    await expectAppError(removeParticipant(mine.adminToken, id(theirs, "Ada")), "not-found");
    await expectAppError(
      updateParticipant(mine.adminToken, id(theirs, "Ada"), person("Hacked")),
      "not-found",
    );
    expect((await organizerEvent(theirs.adminToken)).participants).toHaveLength(4);
  });
});

describe("exclusions", () => {
  it("stores a pair once, whichever way round it is given", async () => {
    const exchange = await createExchange();
    const [ada, ben] = [id(exchange, "Ada"), id(exchange, "Ben")];

    await addExclusion(exchange.adminToken, ben, ada);

    await expectAppError(addExclusion(exchange.adminToken, ada, ben), "conflict");
    const { exclusions } = await organizerEvent(exchange.adminToken);
    expect(exclusions).toHaveLength(1);
    expect(new Set([exclusions[0]?.participantAId, exclusions[0]?.participantBId])).toEqual(
      new Set([ada, ben]),
    );
  });

  it("rejects pairs that make no sense", async () => {
    const mine = await createExchange();
    const theirs = await createExchange();

    await expectAppError(
      addExclusion(mine.adminToken, id(mine, "Ada"), id(mine, "Ada")),
      "invalid-input",
    );
    await expectAppError(
      addExclusion(mine.adminToken, id(mine, "Ada"), id(theirs, "Ben")),
      "not-found",
    );
  });

  it("can be removed before the draw but not after", async () => {
    const exchange = await createExchange();
    await addExclusion(exchange.adminToken, id(exchange, "Ada"), id(exchange, "Ben"));
    await addExclusion(exchange.adminToken, id(exchange, "Cy"), id(exchange, "Dee"));
    const [first, second] = (await organizerEvent(exchange.adminToken)).exclusions;
    if (!first || !second) throw new Error("expected two exclusions");

    await removeExclusion(exchange.adminToken, first.id);
    await drawEvent(exchange.adminToken);

    await expectAppError(removeExclusion(exchange.adminToken, second.id), "roster-frozen");
    await expectAppError(
      addExclusion(exchange.adminToken, id(exchange, "Ada"), id(exchange, "Cy")),
      "roster-frozen",
    );
  });

  it("reports why a draw is impossible before anyone tries", async () => {
    const exchange = await createExchange(["Ada", "Ben", "Cy"]);
    expect((await organizerEvent(exchange.adminToken)).drawProblem).toBeNull();

    await addExclusion(exchange.adminToken, id(exchange, "Ada"), id(exchange, "Ben"));
    await addExclusion(exchange.adminToken, id(exchange, "Ada"), id(exchange, "Cy"));

    expect((await organizerEvent(exchange.adminToken)).drawProblem).toEqual({
      kind: "no-valid-recipient",
      participant: id(exchange, "Ada"),
    });
  });
});
