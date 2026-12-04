import { describe, expect, it } from "vitest";

import { contentSecurityPolicy } from "./proxy";

const directive = (policy: string, name: string): string | undefined =>
  policy.split("; ").find((part) => part === name || part.startsWith(`${name} `));

describe("contentSecurityPolicy", () => {
  const production = contentSecurityPolicy("NONCE", { isDevelopment: false, isHttps: true });

  it("only runs scripts that carry the nonce", () => {
    expect(directive(production, "script-src")).toBe(
      "script-src 'self' 'nonce-NONCE' 'strict-dynamic'",
    );
    expect(production).not.toContain("unsafe-eval");
  });

  it("locks down everything that is not needed", () => {
    expect(directive(production, "default-src")).toBe("default-src 'self'");
    expect(directive(production, "object-src")).toBe("object-src 'none'");
    expect(directive(production, "base-uri")).toBe("base-uri 'self'");
    expect(directive(production, "frame-ancestors")).toBe("frame-ancestors 'none'");
    expect(directive(production, "connect-src")).toBe("connect-src 'self'");
    expect(directive(production, "form-action")).toBe(
      "form-action 'self' https://accounts.google.com",
    );
    expect(directive(production, "style-src-elem")).toBe("style-src-elem 'self' 'nonce-NONCE'");
    expect(directive(production, "upgrade-insecure-requests")).toBe("upgrade-insecure-requests");
  });

  it("does not ask for HTTPS upgrades over plain HTTP", () => {
    const local = contentSecurityPolicy("NONCE", { isDevelopment: false, isHttps: false });
    expect(directive(local, "upgrade-insecure-requests")).toBeUndefined();
  });

  it("relaxes only what development tooling needs", () => {
    const development = contentSecurityPolicy("NONCE", { isDevelopment: true, isHttps: false });
    expect(directive(development, "script-src")).toContain("'unsafe-eval'");
    expect(directive(development, "connect-src")).toBe("connect-src 'self' ws:");
    expect(directive(development, "frame-ancestors")).toBe("frame-ancestors 'none'");
  });
});
