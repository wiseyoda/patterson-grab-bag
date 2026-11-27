import { NextResponse, type NextRequest } from "next/server";

/**
 * Sets a strict, nonce-based Content-Security-Policy on every page.
 *
 * Scripts run only if they carry this request's nonce (Next.js adds it to its own tags), so
 * markup injected into a page cannot execute anything. The static headers that do not need a
 * nonce live in `next.config.ts`.
 */
export function proxy(request: NextRequest): NextResponse {
  const nonce = Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString("base64");
  const policy = contentSecurityPolicy(nonce, {
    isDevelopment: process.env.NODE_ENV !== "production",
    // Behind a proxy (Vercel) the original scheme arrives in a header.
    isHttps:
      request.headers.get("x-forwarded-proto") === "https" || request.nextUrl.protocol === "https:",
  });

  // Next.js reads the nonce from the request's CSP header while rendering.
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("Content-Security-Policy", policy);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", policy);
  return response;
}

export function contentSecurityPolicy(
  nonce: string,
  { isDevelopment, isHttps }: { readonly isDevelopment: boolean; readonly isHttps: boolean },
): string {
  const directives: Record<string, string[]> = {
    "default-src": ["'self'"],
    // Development needs eval for React's error overlays and source-mapped stacks.
    "script-src": [
      "'self'",
      `'nonce-${nonce}'`,
      "'strict-dynamic'",
      ...(isDevelopment ? ["'unsafe-eval'"] : []),
    ],
    // Stylesheets need the nonce; inline `style` attributes are allowed because animated
    // elements are server-rendered with them. Styles cannot run code, so this is low risk.
    "style-src-elem": ["'self'", isDevelopment ? "'unsafe-inline'" : `'nonce-${nonce}'`],
    "style-src-attr": ["'unsafe-inline'"],
    // Fallback for browsers that predate the two directives above.
    "style-src": ["'self'", "'unsafe-inline'"],
    "img-src": ["'self'", "data:", "blob:"],
    "font-src": ["'self'"],
    "connect-src": ["'self'", ...(isDevelopment ? ["ws:"] : [])],
    // Connecting Gmail ends in a redirect to Google's consent screen.
    "form-action": ["'self'", "https://accounts.google.com"],
    "frame-ancestors": ["'none'"],
    "base-uri": ["'self'"],
    "object-src": ["'none'"],
    // Only meaningful over HTTPS; over plain HTTP (a local production build) it would break
    // every same-origin request.
    ...(isHttps ? { "upgrade-insecure-requests": [] } : {}),
  };

  return Object.entries(directives)
    .map(([name, values]) => [name, ...values].join(" "))
    .join("; ");
}

export const config = {
  matcher: [
    {
      // Pages only: API routes return JSON or redirects, and static assets are not documents.
      source: "/((?!api/|_next/static|_next/image|.*\\.(?:ico|png|svg|webmanifest|txt)$).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
