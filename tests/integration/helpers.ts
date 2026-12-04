import { expect } from "vitest";

import { eventDetailsSchema, participantDetailsSchema } from "@/domain/schemas";
import { db } from "@/server/db";
import { AppError, type ErrorCode } from "@/server/errors";
import { createEvent, getOrganizerEvent, type OrganizerEvent } from "@/server/events";
import { addParticipants } from "@/server/participants";

export interface Exchange {
  readonly adminToken: string;
  /** Participant ids by name. */
  readonly ids: Readonly<Record<string, string>>;
  /** Participant link tokens by name. */
  readonly tokens: Readonly<Record<string, string>>;
}

/** Creates an exchange with the given people. An "@" in a name's entry adds an email address. */
export async function createExchange(
  people: readonly string[] = ["Ada", "Ben", "Cy", "Dee"],
  details: Partial<Record<"name" | "eventDate" | "budget" | "rules", string>> = {},
): Promise<Exchange> {
  const { adminToken } = await createEvent(
    eventDetailsSchema.parse({
      name: "Test Exchange",
      eventDate: "2026-12-24",
      budget: "$25",
      rules: "",
      ...details,
    }),
  );
  await addParticipants(
    adminToken,
    people.map((name) =>
      participantDetailsSchema.parse({
        name,
        email: `${name.toLowerCase()}@example.com`,
        phone: "",
      }),
    ),
  );

  const event = await organizerEvent(adminToken);
  return {
    adminToken,
    ids: Object.fromEntries(event.participants.map((person) => [person.name, person.id])),
    tokens: Object.fromEntries(
      event.participants.map((person) => [person.name, person.accessToken]),
    ),
  };
}

export async function organizerEvent(adminToken: string): Promise<OrganizerEvent> {
  const event = await getOrganizerEvent(adminToken);
  if (!event) throw new Error("expected the exchange to exist");
  return event;
}

/** Who gives to whom, by name. Reads the database directly: no service exposes this. */
export async function matchesByName(adminToken: string): Promise<Record<string, string | null>> {
  const participants = await db().participant.findMany({
    where: { event: { adminToken } },
    select: { name: true, recipient: { select: { name: true } } },
  });
  return Object.fromEntries(
    participants.map((participant) => [participant.name, participant.recipient?.name ?? null]),
  );
}

/** Asserts that a promise rejects with an `AppError` carrying the given code. */
export async function expectAppError(
  promise: Promise<unknown>,
  code: ErrorCode,
): Promise<AppError> {
  const error = await promise.then(
    () => undefined,
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(AppError);
  expect((error as AppError).code).toBe(code);
  return error as AppError;
}

export function id(exchange: Exchange, name: string): string {
  const value = exchange.ids[name];
  if (!value) throw new Error(`no participant named ${name}`);
  return value;
}

export function token(exchange: Exchange, name: string): string {
  const value = exchange.tokens[name];
  if (!value) throw new Error(`no participant named ${name}`);
  return value;
}
