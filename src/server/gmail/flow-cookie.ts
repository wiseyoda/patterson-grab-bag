import "server-only";

import { appUrl } from "../app-url";

/**
 * The cookie that carries the sealed OAuth flow state between "Connect Gmail" and Google's
 * redirect back (see `connection.ts`).
 *
 * `SameSite=Lax` is required, not a compromise: the redirect back from Google is a cross-site
 * top-level navigation, which is exactly what Lax allows and Strict would block. On HTTPS the
 * `__Host-` prefix pins the cookie to this exact host and forbids a `Domain` attribute.
 */
export function flowCookie(maxAgeSeconds: number) {
  const secure = appUrl().startsWith("https://");
  return {
    name: flowCookieName(),
    options: {
      httpOnly: true,
      secure,
      sameSite: "lax",
      path: "/",
      maxAge: maxAgeSeconds,
    } as const,
  };
}

export function flowCookieName(): string {
  return appUrl().startsWith("https://") ? "__Host-gb_oauth" : "gb_oauth";
}
