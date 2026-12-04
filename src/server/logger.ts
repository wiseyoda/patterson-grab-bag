import "server-only";

/**
 * Structured logging: one JSON object per line on stdout/stderr, which is what Vercel (and any
 * other log collector) indexes.
 *
 * Organiser and participant tokens are credentials. Values under sensitive-looking keys are
 * redacted here as a safety net, but the rule for callers is simpler: log ids, never tokens.
 */

type Level = "info" | "warn" | "error";
export type LogFields = Readonly<Record<string, unknown>>;

const SENSITIVE_KEY = /token|secret|password|authorization|cookie|ciphertext|verifier/i;

function redact(value: unknown, depth = 0): unknown {
  if (value === null || typeof value !== "object" || depth > 4) return value;
  if (Array.isArray(value)) return value.map((item) => redact(item, depth + 1));
  if (value instanceof Date) return value.toISOString();
  return Object.fromEntries(
    Object.entries(value).map(([key, inner]) => [
      key,
      SENSITIVE_KEY.test(key) ? "[redacted]" : redact(inner, depth + 1),
    ]),
  );
}

function describeError(error: unknown): Record<string, unknown> {
  if (error instanceof Error) {
    return {
      name: error.name,
      message: error.message,
      stack: error.stack,
      ...(error.cause === undefined ? {} : { cause: describeError(error.cause) }),
    };
  }
  return { message: String(error) };
}

function write(level: Level, event: string, fields: LogFields, error?: unknown): void {
  const entry = {
    level,
    event,
    time: new Date().toISOString(),
    ...(redact(fields) as Record<string, unknown>),
    ...(error === undefined ? {} : { error: describeError(error) }),
  };
  const line = JSON.stringify(entry);
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}

export const log = {
  /** `event` is a stable, dotted name such as "draw.completed": searchable and countable. */
  info: (event: string, fields: LogFields = {}): void => {
    write("info", event, fields);
  },
  warn: (event: string, fields: LogFields = {}): void => {
    write("warn", event, fields);
  },
  error: (event: string, error: unknown, fields: LogFields = {}): void => {
    write("error", event, fields, error);
  },
};
