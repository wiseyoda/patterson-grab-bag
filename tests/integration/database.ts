import { execFile } from "node:child_process";
import { promisify } from "node:util";

import pg from "pg";

const run = promisify(execFile);

/**
 * Integration tests run against a real Postgres: the one from `compose.yaml` locally, a service
 * container in CI. Each suite gets its own database on that server, created from scratch.
 */
export const SERVER_URL =
  process.env.TEST_DATABASE_SERVER_URL ?? "postgresql://grab_bag:grab_bag@127.0.0.1:5547/grab_bag";

export function databaseUrl(name: string): string {
  const url = new URL(SERVER_URL);
  url.pathname = `/${name}`;
  return url.toString();
}

export async function recreateDatabase(name: string): Promise<string> {
  const admin = new pg.Client({ connectionString: SERVER_URL });
  try {
    await admin.connect();
  } catch (cause) {
    throw new Error(
      `Could not reach the test database server at ${new URL(SERVER_URL).host}. ` +
        "Start it with `pnpm db:up`.",
      { cause },
    );
  }
  try {
    await admin.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
    await admin.query(`CREATE DATABASE "${name}"`);
  } finally {
    await admin.end();
  }
  return databaseUrl(name);
}

/** Runs `prisma migrate deploy` against `url`, optionally with a different config file. */
export async function migrate(url: string, configPath?: string): Promise<string> {
  const args = ["exec", "prisma", "migrate", "deploy"];
  if (configPath) args.push("--config", configPath);
  const { stdout } = await run("pnpm", args, {
    env: { ...process.env, DATABASE_URL: url },
  });
  return stdout;
}

export async function withClient<T>(
  url: string,
  work: (client: pg.Client) => Promise<T>,
): Promise<T> {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    return await work(client);
  } finally {
    await client.end();
  }
}
