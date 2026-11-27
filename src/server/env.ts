import "server-only";

import { z } from "zod";

/**
 * Server configuration, read from the environment once and validated.
 *
 * Nothing here is exposed to the browser: there are no `NEXT_PUBLIC_` variables in this app.
 * `docs/CONFIGURATION.md` documents every variable.
 */

/**
 * The database started by `pnpm db:up` (see `compose.yaml`). Outside production this is the
 * default, so a fresh clone runs without any env file, and a forgotten variable can never point
 * a development machine at real data. Production has no default: it must be configured.
 */
export const LOCAL_DATABASE_URL = "postgresql://grab_bag:grab_bag@127.0.0.1:5547/grab_bag";

const base64Key = z.string().refine((value) => Buffer.from(value, "base64").length === 32, {
  error: "must be 32 random bytes, base64 encoded (generate with: openssl rand -base64 32)",
});

const absoluteUrl = z.url({ protocol: /^https?$/ }).transform((value) => value.replace(/\/+$/, ""));

const blankToUndefined = (value: unknown): unknown =>
  typeof value === "string" && value.trim() === "" ? undefined : value;

const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess(blankToUndefined, schema.optional());

const schema = z.object({
  DATABASE_URL: z.url({
    protocol: /^postgres(ql)?$/,
    error: "is required in production and must be a postgres:// connection string",
  }),
  /** Public origin of the deployment. Optional on Vercel, where it is derived. */
  APP_URL: optional(absoluteUrl),
  GOOGLE_CLIENT_ID: optional(z.string().min(1)),
  GOOGLE_CLIENT_SECRET: optional(z.string().min(1)),
  OAUTH_TOKEN_ENCRYPTION_KEY: optional(base64Key),

  // Provided by Vercel.
  VERCEL_ENV: optional(z.enum(["production", "preview", "development"])),
  VERCEL_PROJECT_PRODUCTION_URL: optional(z.string()),
  VERCEL_URL: optional(z.string()),
  PORT: optional(z.string().regex(/^\d+$/)),
});

export type Env = z.output<typeof schema>;

export class ConfigurationError extends Error {
  override readonly name = "ConfigurationError";
}

let cached: Env | undefined;

/** The validated environment. Throws a `ConfigurationError` naming every invalid variable. */
export function env(): Env {
  cached ??= parseEnv(process.env);
  return cached;
}

/** Exported for tests; the app calls `env()`. */
export function parseEnv(source: Record<string, string | undefined>): Env {
  const isProduction = source.NODE_ENV === "production";
  const result = schema.safeParse({
    ...source,
    DATABASE_URL: source.DATABASE_URL ?? (isProduction ? undefined : LOCAL_DATABASE_URL),
  });
  if (!result.success) {
    const problems = result.error.issues
      .map((issue) => `  ${issue.path.join(".")}: ${issue.message}`)
      .join("\n");
    throw new ConfigurationError(`Invalid environment configuration:\n${problems}`);
  }
  return result.data;
}

export interface GmailConfig {
  readonly clientId: string;
  readonly clientSecret: string;
  /** 32-byte master key for sealing OAuth tokens and OAuth flow state. */
  readonly encryptionKey: Buffer;
}

/**
 * Settings for sending email through an organizer's Gmail account, or `null` when the feature
 * is switched off (none of the three variables set). Setting only some of them is a mistake and
 * throws, so a half-configured deployment fails loudly instead of quietly hiding the feature.
 */
export function gmailConfig(config: Env = env()): GmailConfig | null {
  const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, OAUTH_TOKEN_ENCRYPTION_KEY } = config;
  const provided = [GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, OAUTH_TOKEN_ENCRYPTION_KEY].filter(
    (value) => value !== undefined,
  ).length;

  if (provided === 0) return null;
  if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET || !OAUTH_TOKEN_ENCRYPTION_KEY) {
    throw new ConfigurationError(
      "Gmail sending needs GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET and " +
        "OAUTH_TOKEN_ENCRYPTION_KEY to all be set (or all be left empty to turn it off).",
    );
  }
  return {
    clientId: GOOGLE_CLIENT_ID,
    clientSecret: GOOGLE_CLIENT_SECRET,
    encryptionKey: Buffer.from(OAUTH_TOKEN_ENCRYPTION_KEY, "base64"),
  };
}
