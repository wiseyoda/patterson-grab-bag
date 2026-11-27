"use server";

import type { Route } from "next";
import { redirect } from "next/navigation";

import { eventDetailsSchema } from "@/domain/schemas";
import type { FormState } from "@/lib/action-result";
import { runFormAction } from "@/server/action";
import { adminPath } from "@/server/app-url";
import { createEvent } from "@/server/events";
import { clientAddress, enforceRateLimit, RATE_LIMITS } from "@/server/rate-limit";

// The home page asks for the essentials only; the note to participants is added later.
const newExchangeSchema = eventDetailsSchema.pick({ name: true, eventDate: true, budget: true });

/** Creates an exchange and sends its organizer to their private page. */
export async function createExchangeAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  return runFormAction("exchange.create", newExchangeSchema, formData, async (details) => {
    await enforceRateLimit(RATE_LIMITS.createEvent, await clientAddress());
    const { adminToken } = await createEvent({ ...details, rules: null });
    redirect(`${adminPath(adminToken)}?new=1` as Route);
  });
}
