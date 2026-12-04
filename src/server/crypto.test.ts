import { createCipheriv, randomBytes } from "node:crypto";

import { describe, expect, it } from "vitest";

import {
  constantTimeEqual,
  createPkcePair,
  generateToken,
  SealError,
  Sealer,
  sha256Hex,
} from "./crypto";

const masterKey = Buffer.alloc(32, 7);
const sealer = new Sealer(masterKey);

/** Builds a value exactly as version 1 stored it and migration 0003 reassembles it. */
function sealAsVersion1(plaintext: string, key: Buffer): string {
  const iv = randomBytes(16);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = cipher.update(plaintext, "utf8", "base64") + cipher.final("base64");
  return `v1.${iv.toString("base64")}.${cipher.getAuthTag().toString("base64")}.${encrypted}`;
}

describe("Sealer", () => {
  it("round-trips a secret", () => {
    const sealed = sealer.seal("1//refresh-token ✓", "gmail-refresh-token", "event-1");

    expect(sealed).toMatch(/^v2\.[\w-]+\.[\w-]+\.[\w-]+$/);
    expect(sealed).not.toContain("refresh-token");
    expect(sealer.open(sealed, "gmail-refresh-token", "event-1")).toBe("1//refresh-token ✓");
  });

  it("produces a different envelope every time", () => {
    expect(sealer.seal("same", "oauth-state")).not.toBe(sealer.seal("same", "oauth-state"));
  });

  it("refuses to open a value under a different context", () => {
    const sealed = sealer.seal("secret", "gmail-refresh-token", "event-1");
    expect(() => sealer.open(sealed, "gmail-refresh-token", "event-2")).toThrow(SealError);
  });

  it("refuses to open a value for a different purpose", () => {
    const sealed = sealer.seal("secret", "oauth-state", "ctx");
    expect(() => sealer.open(sealed, "gmail-refresh-token", "ctx")).toThrow(SealError);
  });

  it("refuses to open a value sealed with another key", () => {
    const sealed = new Sealer(Buffer.alloc(32, 9)).seal("secret", "oauth-state");
    expect(() => sealer.open(sealed, "oauth-state")).toThrow(SealError);
  });

  it("detects tampering", () => {
    const [version, iv, tag, ciphertext] = sealer.seal("secret", "oauth-state").split(".");
    const flipped = Buffer.from(ciphertext ?? "", "base64url");
    flipped[0] = (flipped[0] ?? 0) ^ 1;
    const tampered = [version, iv, tag, flipped.toString("base64url")].join(".");

    expect(() => sealer.open(tampered, "oauth-state")).toThrow(SealError);
  });

  it.each(["", "v2", "v2.a.b", "v2.a.b.c.d", "v9.a.b.c", "not an envelope"])(
    "rejects the malformed value %j",
    (value) => {
      expect(() => sealer.open(value, "oauth-state")).toThrow(SealError);
    },
  );

  it("still opens refresh tokens written by version 1", () => {
    const legacy = sealAsVersion1("1//legacy-refresh-token", masterKey);

    expect(Sealer.isLegacy(legacy)).toBe(true);
    expect(sealer.open(legacy, "gmail-refresh-token", "ignored-for-v1")).toBe(
      "1//legacy-refresh-token",
    );
    expect(Sealer.isLegacy(sealer.seal("x", "gmail-refresh-token"))).toBe(false);
  });

  it("does not accept the version 1 format for anything else", () => {
    const legacy = sealAsVersion1("state", masterKey);
    expect(() => sealer.open(legacy, "oauth-state")).toThrow(SealError);
  });

  it("requires a 32-byte key", () => {
    expect(() => new Sealer(Buffer.alloc(16))).toThrow(SealError);
  });
});

describe("generateToken", () => {
  it("returns 32 URL-safe characters and does not repeat", () => {
    const tokens = new Set(Array.from({ length: 500 }, generateToken));
    expect(tokens.size).toBe(500);
    for (const token of tokens) expect(token).toMatch(/^[A-Za-z0-9_-]{32}$/);
  });
});

describe("createPkcePair", () => {
  it("derives the S256 challenge from the verifier", () => {
    const { verifier, challenge } = createPkcePair();
    expect(verifier).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(Buffer.from(sha256Hex(verifier), "hex").toString("base64url")).toBe(challenge);
  });
});

describe("constantTimeEqual", () => {
  it("compares by value, including different lengths", () => {
    expect(constantTimeEqual("abc", "abc")).toBe(true);
    expect(constantTimeEqual("abc", "abd")).toBe(false);
    expect(constantTimeEqual("abc", "abcd")).toBe(false);
  });
});
