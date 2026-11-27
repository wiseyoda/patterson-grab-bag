import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";

import { adminPath, appUrl } from "@/server/app-url";
import { AppError } from "@/server/errors";
import { finishGmailConnection } from "@/server/gmail/connection";
import { flowCookie } from "@/server/gmail/flow-cookie";
import { sendOrganizerLinkEmail } from "@/server/invitations";
import { log } from "@/server/logger";

/**
 * Where Google sends the organizer after the consent screen.
 *
 * All the checking happens in `finishGmailConnection`. This handler only moves values in and
 * out of HTTP: it reads the query string and the flow cookie, clears the cookie, and redirects back to the page the organizer came from with the outcome in `?gmail=`.
 * The path of this route is registered with Google, so it must not change.
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const query = request.nextUrl.searchParams;
  const jar = await cookies();
  // The cookie is single use. It is cleared by overwriting it with the same attributes: a
  // `__Host-` cookie can only be replaced by one that is also Secure and path-scoped.
  const cookie = flowCookie(0);
  const sealedFlow = jar.get(cookie.name)?.value;
  jar.set(cookie.name, "", cookie.options);

  const backTo = (path: string, outcome: string): NextResponse =>
    NextResponse.redirect(new URL(`${path}?gmail=${outcome}`, appUrl()), 303);

  try {
    const outcome = await finishGmailConnection({
      code: query.get("code"),
      state: query.get("state"),
      error: query.get("error"),
      flowCookie: sealedFlow,
    });

    if (outcome.status === "rejected") return backTo("/", outcome.reason);
    if (outcome.status === "failed") return backTo(adminPath(outcome.adminToken), outcome.reason);

    // A convenience, not a requirement: now that we can send mail, send the organizer their own
    // link for safekeeping. If it fails the connection still stands.
    try {
      await sendOrganizerLinkEmail(outcome.adminToken, outcome.address);
      return backTo(adminPath(outcome.adminToken), "connected-and-sent");
    } catch (error) {
      log.warn("gmail.connect.link-email-skipped", { reason: String(error) });
      return backTo(adminPath(outcome.adminToken), "connected");
    }
  } catch (error) {
    if (!(error instanceof AppError)) log.error("gmail.callback.failed", error);
    return backTo("/", "error");
  }
}
