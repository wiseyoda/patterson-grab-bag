import { describe, expect, it } from "vitest";

import { flowCookie } from "./flow-cookie";

describe("the OAuth flow cookie", () => {
  it("is host-bound and secure on HTTPS", () => {
    const cookie = flowCookie(600, "https://gifts.example.com");

    expect(cookie.name).toBe("__Host-gb_oauth");
    // What the `__Host-` prefix demands: Secure, a root path, and no Domain attribute.
    expect(cookie.options).toEqual({
      httpOnly: true,
      secure: true,
      sameSite: "lax",
      path: "/",
      maxAge: 600,
    });
    expect(cookie.options).not.toHaveProperty("domain");
  });

  it("drops the prefix, and only the prefix, on plain HTTP for local development", () => {
    const cookie = flowCookie(600, "http://localhost:3000");

    expect(cookie.name).toBe("gb_oauth");
    expect(cookie.options).toMatchObject({ httpOnly: true, secure: false, sameSite: "lax" });
  });

  it("is cleared by a cookie with the same name and attributes", () => {
    // A `__Host-` cookie can only be overwritten by one that still satisfies the prefix.
    const set = flowCookie(600, "https://gifts.example.com");
    const clear = flowCookie(0, "https://gifts.example.com");

    expect(clear.name).toBe(set.name);
    expect(clear.options).toEqual({ ...set.options, maxAge: 0 });
  });
});
