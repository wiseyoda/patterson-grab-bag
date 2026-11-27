/**
 * Creates a demo exchange in the configured database and prints its links.
 *
 *   pnpm db:seed              nine people, two pairs kept apart, not drawn yet
 *   pnpm db:seed --drawn      the same, with names drawn, a few links sent and two slips opened
 *
 * Every run creates a new exchange. It refuses to run against anything but a local database.
 */
import { eventDetailsSchema, participantDetailsSchema } from "@/domain/schemas";
import { adminUrl, revealUrl } from "@/server/app-url";
import { db } from "@/server/db";
import { drawEvent } from "@/server/draw";
import { env } from "@/server/env";
import { createEvent, getOrganizerEvent } from "@/server/events";
import { addExclusion } from "@/server/exclusions";
import { markInvitedByLink } from "@/server/invitations";
import { addParticipants } from "@/server/participants";
import { openMatch, saveWishlist } from "@/server/reveal";

const PEOPLE = [
  ["Katie Patterson", "katie@example.com", "412-555-0139"],
  ["Patrick Patterson", "patrick@example.com", "412-555-0123"],
  ["Bill Wolfe", "", "412-555-0147"],
  ["Grandma Jo", "", ""],
  ["Sam Rivera", "sam@example.com", ""],
  ["Priya Shah", "priya@example.com", "412-555-0166"],
  ["Mateo Rivera", "mateo@example.com", ""],
  ["Nora Wolfe", "nora@example.com", "412-555-0182"],
  ["Uncle Dev", "", "412-555-0190"],
] as const;

async function main(): Promise<void> {
  const host = new URL(env().DATABASE_URL).hostname;
  if (!["localhost", "127.0.0.1", "::1"].includes(host)) {
    throw new Error(`Refusing to seed a database on ${host}: this script is for local use only.`);
  }

  const { adminToken } = await createEvent(
    eventDetailsSchema.parse({
      name: "Wolfe Secret Santa 2026",
      eventDate: "2026-12-24",
      budget: "$50",
      rules: "One gift each, wrapped, no gift cards.\nWe open them after dinner at Grandma Jo's.",
    }),
  );
  await addParticipants(
    adminToken,
    PEOPLE.map(([name, email, phone]) => participantDetailsSchema.parse({ name, email, phone })),
  );

  const event = await getOrganizerEvent(adminToken);
  if (!event) throw new Error("The exchange vanished right after it was created");
  const person = (name: string) => {
    const found = event.participants.find((participant) => participant.name === name);
    if (!found) throw new Error(`No participant named ${name}`);
    return found;
  };

  await addExclusion(adminToken, person("Katie Patterson").id, person("Patrick Patterson").id);
  await addExclusion(adminToken, person("Sam Rivera").id, person("Mateo Rivera").id);
  await saveWishlist(
    person("Bill Wolfe").accessToken,
    "Fly-fishing anything.\nCoffee, the darker the better.",
  );

  if (process.argv.includes("--drawn")) {
    await drawEvent(adminToken);
    for (const name of ["Katie Patterson", "Bill Wolfe", "Priya Shah", "Nora Wolfe"]) {
      await markInvitedByLink(adminToken, person(name).id);
    }
    await openMatch(person("Katie Patterson").accessToken);
    await openMatch(person("Nora Wolfe").accessToken);
  }

  console.log(`\nCreated "${event.name}"\n`);
  console.log(`  Organizer page   ${adminUrl(adminToken)}`);
  console.log(`  Katie's page     ${revealUrl(person("Katie Patterson").accessToken)}`);
  console.log(`  Sam's page       ${revealUrl(person("Sam Rivera").accessToken)}\n`);
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => db().$disconnect());
