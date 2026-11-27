"use server";

import { refresh } from "next/cache";

import { wishlistSchema } from "@/domain/schemas";
import type { ActionResult, FormState } from "@/lib/action-result";
import { parseToken, runAction, runFormAction } from "@/server/action";
import { enforceRateLimit, RATE_LIMITS } from "@/server/rate-limit";
import { openMatch, saveWishlist, type Match } from "@/server/reveal";

/**
 * What a participant can do from their private page. As on the organizer side, the token in the
 * link is the authorization: each call can only reach the participant it belongs to.
 */

/**
 * Opens the participant's slip. This is the only way a match ever leaves the server, and it
 * takes a deliberate tap: nothing that merely loads the page (a link preview, a mail scanner)
 * can trigger it.
 */
export async function openMatchAction(accessToken: string): Promise<ActionResult<Match>> {
  return runAction("match.open", () => openMatch(parseToken(accessToken)));
}

export async function saveWishlistAction(
  accessToken: string,
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  return runFormAction("wishlist.save", wishlistSchema, formData, async ({ wishlist }) => {
    const token = parseToken(accessToken);
    await enforceRateLimit(RATE_LIMITS.wishlist, token);
    await saveWishlist(token, wishlist);
    // React resets a form to its default values once its action finishes. Refreshing makes the
    // saved text the new default, so the field keeps showing what was just typed.
    refresh();
    return wishlist === null ? "Wishlist cleared" : "Wishlist saved";
  });
}
