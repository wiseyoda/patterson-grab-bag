import { describe, expect, it } from "vitest";

import { appUrl } from "./app-url";
import { ConfigurationError, gmailConfig, LOCAL_DATABASE_URL, parseEnv } from "./env";

const base = { DATABASE_URL: "postgresql://user:pass@db.example.com:5432/app" };
const key = Buffer.alloc(32, 1).toString("base64");

describe("parseEnv", () => {
  it("accepts a minimal production configuration", () => {
    expect(parseEnv({ ...base, NODE_ENV: "production" })).toMatchObject(base);
  });

  it("defaults to the local database outside production only", () => {
    expect(parseEnv({ NODE_ENV: "development" }).DATABASE_URL).toBe(LOCAL_DATABASE_URL);
    expect(parseEnv({}).DATABASE_URL).toBe(LOCAL_DATABASE_URL);
    expect(() => parseEnv({ NODE_ENV: "production" })).toThrow(/DATABASE_URL: is required/);
  });

  it("names every invalid variable at once", () => {
    const attempt = () =>
      parseEnv({
        DATABASE_URL: "mysql://nope",
        APP_URL: "not a url",
        OAUTH_TOKEN_ENCRYPTION_KEY: "too-short",
      });

    expect(attempt).toThrow(ConfigurationError);
    expect(attempt).toThrow(/DATABASE_URL/);
    expect(attempt).toThrow(/APP_URL/);
    expect(attempt).toThrow(/OAUTH_TOKEN_ENCRYPTION_KEY: must be 32 random bytes/);
  });

  it("treats blank optional variables as unset", () => {
    const env = parseEnv({ ...base, APP_URL: "  ", GOOGLE_CLIENT_ID: "" });
    expect(env.APP_URL).toBeUndefined();
    expect(env.GOOGLE_CLIENT_ID).toBeUndefined();
  });
});

describe("gmailConfig", () => {
  it("is off when nothing is set", () => {
    expect(gmailConfig(parseEnv(base))).toBeNull();
  });

  it("is on when everything is set", () => {
    const config = gmailConfig(
      parseEnv({
        ...base,
        GOOGLE_CLIENT_ID: "id",
        GOOGLE_CLIENT_SECRET: "secret",
        OAUTH_TOKEN_ENCRYPTION_KEY: key,
      }),
    );
    expect(config).toMatchObject({ clientId: "id", clientSecret: "secret" });
    expect(config?.encryptionKey).toHaveLength(32);
  });

  it("refuses a half-configured setup", () => {
    expect(() => gmailConfig(parseEnv({ ...base, GOOGLE_CLIENT_ID: "id" }))).toThrow(
      ConfigurationError,
    );
  });
});

describe("appUrl", () => {
  it("prefers APP_URL and trims trailing slashes", () => {
    expect(appUrl(parseEnv({ ...base, APP_URL: "https://gifts.example.com/" }))).toBe(
      "https://gifts.example.com",
    );
  });

  it("uses the production domain on Vercel production", () => {
    const env = parseEnv({
      ...base,
      VERCEL_ENV: "production",
      VERCEL_PROJECT_PRODUCTION_URL: "grab-bag.vercel.app",
      VERCEL_URL: "grab-bag-abc123.vercel.app",
    });
    expect(appUrl(env)).toBe("https://grab-bag.vercel.app");
  });

  it("uses the deployment's own domain on previews", () => {
    const env = parseEnv({
      ...base,
      VERCEL_ENV: "preview",
      VERCEL_PROJECT_PRODUCTION_URL: "grab-bag.vercel.app",
      VERCEL_URL: "grab-bag-abc123.vercel.app",
    });
    expect(appUrl(env)).toBe("https://grab-bag-abc123.vercel.app");
  });

  it("falls back to localhost", () => {
    expect(appUrl(parseEnv(base))).toBe("http://localhost:3000");
    expect(appUrl(parseEnv({ ...base, PORT: "4000" }))).toBe("http://localhost:4000");
  });
});
