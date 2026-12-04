import { expect, startExchange, test } from "./support";

test.describe("security headers", () => {
  test("every page carries a nonce-based policy and never leaks its address", async ({ page }) => {
    const violations: string[] = [];
    page.on("console", (message) => {
      if (/Content Security Policy|Refused to/i.test(message.text()))
        violations.push(message.text());
    });

    const home = await page.goto("/");
    const headers = home?.headers() ?? {};
    const policy = headers["content-security-policy"] ?? "";

    expect(policy).toMatch(/script-src 'self' 'nonce-[A-Za-z0-9+/=]+' 'strict-dynamic'(;|$)/);
    expect(policy).not.toContain("unsafe-eval");
    expect(policy).toContain("frame-ancestors 'none'");
    expect(policy).toContain("object-src 'none'");
    expect(headers["referrer-policy"]).toBe("no-referrer");
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["x-frame-options"]).toBe("DENY");
    expect(headers["x-powered-by"]).toBeUndefined();

    // A different nonce for every response.
    const again = await page.goto("/");
    expect(again?.headers()["content-security-policy"]).not.toBe(policy);

    // The policy must not break the app's own scripts and styles.
    await startExchange(page, `Headers ${Date.now()}`);
    await page.getByRole("button", { name: "Edit" }).click();
    await expect(page.getByRole("dialog", { name: "Exchange details" })).toBeVisible();
    expect(violations).toEqual([]);
  });

  test("pages behind secret links are kept out of indexes and caches", async ({ page }) => {
    await startExchange(page, `Secret ${Date.now()}`);
    const response = await page.reload();
    const headers = response?.headers() ?? {};

    expect(headers["x-robots-tag"]).toBe("noindex, nofollow, noarchive");
    expect(headers["cache-control"]).toContain("no-store");
  });

  test("robots.txt and the health check behave", async ({ request }) => {
    const robots = await (await request.get("/robots.txt")).text();
    expect(robots).toContain("Disallow: /admin/");
    expect(robots).toContain("Disallow: /reveal/");

    const health = await request.get("/api/health");
    expect(health.status()).toBe(200);
    expect(await health.json()).toEqual({ status: "ok" });
  });
});
