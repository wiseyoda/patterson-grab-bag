import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  reactCompiler: true,
  typedRoutes: true,
  poweredByHeader: false,
  // `pg` is a plain Node library: keep it out of the server bundle.
  serverExternalPackages: ["pg"],

  /**
   * Static security headers. The Content-Security-Policy carries a per-request nonce, so it is
   * set in `src/proxy.ts` instead.
   */
  headers() {
    return Promise.resolve([
      {
        source: "/:path*",
        headers: [
          // Organiser and participant links are secrets. Never send them to another origin.
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=(), browsing-topics=()",
          },
          // No "preload": joining browsers' preload lists is a decision for whoever owns the
          // domain, not something a response header should volunteer.
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
        ],
      },
      {
        // Pages behind a secret link: keep them out of search indexes and shared caches.
        source: "/:area(admin|reveal)/:path*",
        headers: [
          { key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" },
          { key: "Cache-Control", value: "private, no-store" },
        ],
      },
    ]);
  },
};

export default nextConfig;
