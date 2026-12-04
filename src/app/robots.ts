import type { MetadataRoute } from "next";

/**
 * Only the home page is public. Organizer and participant pages sit behind secret links and are
 * also marked `noindex` in their headers; this is a second line, for crawlers that guess.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/admin/", "/reveal/", "/api/"] }],
  };
}
