import { execFile } from "node:child_process";
import { createCipheriv, randomBytes } from "node:crypto";
import { cp, mkdtemp, readFile, rm, writeFile, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";

import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { Sealer } from "@/server/crypto";

import { migrate, recreateDatabase, withClient } from "./database";

const run = promisify(execFile);
const root = path.resolve(import.meta.dirname, "../..");

/**
 * Upgrading a version 1 database.
 *
 * The original deployment has real exchanges in it, and its schema had drifted from its
 * migration history. This test rebuilds that exact starting point (migration 0001, plus the
 * changes that were pushed without a migration, plus data shaped like production's), runs the
 * current migrations over it, and checks that nothing was lost.
 */

const KEY = Buffer.alloc(32, 5);
const IDS = {
  drawnEvent: "0b9f6d1e-6a7c-4d39-9c35-0f2a7f6f1a01",
  openEvent: "0b9f6d1e-6a7c-4d39-9c35-0f2a7f6f1a02",
  brokenEvent: "0b9f6d1e-6a7c-4d39-9c35-0f2a7f6f1a03",
  ada: "6f1c2c3a-0d0e-4c1b-8a55-3f7b1d2e4a01",
  ben: "6f1c2c3a-0d0e-4c1b-8a55-3f7b1d2e4a02",
  cy: "6f1c2c3a-0d0e-4c1b-8a55-3f7b1d2e4a03",
  dee: "6f1c2c3a-0d0e-4c1b-8a55-3f7b1d2e4a04",
  eli: "6f1c2c3a-0d0e-4c1b-8a55-3f7b1d2e4a05",
  fay: "6f1c2c3a-0d0e-4c1b-8a55-3f7b1d2e4a06",
  gus: "6f1c2c3a-0d0e-4c1b-8a55-3f7b1d2e4a07",
  credential: "9a8b7c6d-1111-4222-8333-444455556666",
} as const;

/** Encrypts the way version 1 did: AES-256-GCM, 16-byte IV, everything base64. */
function encryptAsVersion1(plaintext: string) {
  const iv = randomBytes(16);
  const cipher = createCipheriv("aes-256-gcm", KEY, iv);
  const encrypted = cipher.update(plaintext, "utf8", "base64") + cipher.final("base64");
  return { encrypted, iv: iv.toString("base64"), tag: cipher.getAuthTag().toString("base64") };
}

async function insertVersion1Data(client: pg.Client): Promise<void> {
  const at = "2025-12-02 13:52:06.052";
  await client.query(
    `INSERT INTO "Event" ("id","name","adminToken","budget","eventDate","rules","isLocked","createdAt","updatedAt") VALUES
      ($1,'Wolfe Secret Santa 2025','11111111-aaaa-4bbb-8ccc-000000000001','$50','2025-12-24','One gift.',true,$4,$4),
      ($2,'Wolfe White Elephant 2025','11111111-aaaa-4bbb-8ccc-000000000002','','',NULL,false,$4,$4),
      ($3,'Half-finished','11111111-aaaa-4bbb-8ccc-000000000003',NULL,NULL,NULL,true,$4,$4)`,
    [IDS.drawnEvent, IDS.openEvent, IDS.brokenEvent, at],
  );

  const person = (
    id: string,
    eventId: string,
    name: string,
    extra: Partial<
      Record<"email" | "phone" | "assignedToId" | "status" | "notifiedAt" | "viewedAt", string>
    > = {},
  ) =>
    client.query(
      `INSERT INTO "Participant" ("id","eventId","name","email","phone","accessToken","assignedToId","notificationStatus","notifiedAt","viewedAt","createdAt","updatedAt")
       VALUES ($1,$2,$3,$4,$5,$6,NULL,$7,$8,$9,$10,$10)`,
      [
        id,
        eventId,
        name,
        extra.email ?? null,
        extra.phone ?? null,
        `22222222-aaaa-4bbb-8ccc-${id.slice(-12)}`,
        extra.status ?? "NOT_SENT",
        extra.notifiedAt ?? null,
        extra.viewedAt ?? null,
        at,
      ],
    );

  // A drawn exchange: Ada -> Ben -> Cy -> Ada, in assorted notification states.
  await person(IDS.ada, IDS.drawnEvent, "Ada", {
    email: "ada@example.com",
    phone: "412-555-0101",
    status: "VIEWED",
    notifiedAt: "2025-12-02 14:00:00.000",
    viewedAt: "2025-12-02 15:30:00.000",
  });
  await person(IDS.ben, IDS.drawnEvent, "Ben", {
    email: "ben@example.com",
    phone: "",
    status: "SENT",
    notifiedAt: "2025-12-02 14:00:01.000",
  });
  // VIEWED without a timestamp should not happen, but the migration must not lose the fact.
  await person(IDS.cy, IDS.drawnEvent, "Cy", { email: "", status: "VIEWED" });
  // An exchange still in setup.
  await person(IDS.dee, IDS.openEvent, "Dee");
  await person(IDS.eli, IDS.openEvent, "Eli");
  // "Locked" but with someone unassigned: not a state version 2 can represent.
  await person(IDS.fay, IDS.brokenEvent, "Fay", { status: "VIEWED", viewedAt: at });
  await person(IDS.gus, IDS.brokenEvent, "Gus");

  for (const [giver, recipient] of [
    [IDS.ada, IDS.ben],
    [IDS.ben, IDS.cy],
    [IDS.cy, IDS.ada],
    [IDS.fay, IDS.gus],
  ]) {
    await client.query(`UPDATE "Participant" SET "assignedToId" = $2 WHERE "id" = $1`, [
      giver,
      recipient,
    ]);
  }

  const access = encryptAsVersion1("ya29.access-token");
  const refresh = encryptAsVersion1("1//refresh-token");
  await client.query(
    `INSERT INTO "GmailCredential" ("id","eventId","encryptedAccessToken","encryptedRefreshToken","tokenIV","tokenAuthTag","refreshTokenIV","refreshTokenAuthTag","gmailAddress","tokenExpiresAt","connectedAt")
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'organizer@gmail.com',$9,$9)`,
    [
      IDS.credential,
      IDS.drawnEvent,
      access.encrypted,
      refresh.encrypted,
      access.iv,
      access.tag,
      refresh.iv,
      refresh.tag,
      at,
    ],
  );
  await client.query(
    `INSERT INTO "OAuthState" ("id","state","eventId","adminToken","codeVerifier","verifierIV","verifierAuthTag","expiresAt")
     VALUES ('s1','state','${IDS.drawnEvent}','t','v','iv','tag',$1)`,
    [at],
  );
}

describe("upgrading a version 1 database", () => {
  let url: string;
  let scratch: string;
  let output: string;

  beforeAll(async () => {
    url = await recreateDatabase("grab_bag_migration_test");
    scratch = await mkdtemp(path.join(tmpdir(), "grab-bag-migrations-"));

    // 1. Apply only migration 0001 through Prisma, so it is recorded as applied.
    await cp(
      path.join(root, "prisma/migrations/0001_init"),
      path.join(scratch, "migrations/0001_init"),
      { recursive: true },
    );
    await cp(
      path.join(root, "prisma/migrations/migration_lock.toml"),
      path.join(scratch, "migrations/migration_lock.toml"),
    );
    const config = path.join(scratch, "prisma.config.ts");
    await writeFile(
      config,
      `export default {
        schema: ${JSON.stringify(path.join(root, "prisma/schema.prisma"))},
        migrations: { path: ${JSON.stringify(path.join(scratch, "migrations"))} },
        datasource: { url: process.env.DATABASE_URL },
      };`,
    );
    await migrate(url, config);

    // 2. Recreate the untracked changes and the data.
    await withClient(url, async (client) => {
      await client.query(
        await readFile(path.join(import.meta.dirname, "fixtures/v1-untracked-changes.sql"), "utf8"),
      );
      await insertVersion1Data(client);
    });

    // 3. Run the real migrations, exactly as a deploy would.
    output = await migrate(url);
  });

  afterAll(async () => {
    await rm(scratch, { recursive: true, force: true });
  });

  it("applies the two new migrations and leaves no drift", async () => {
    expect(output).toContain("0002_reconcile_untracked_changes");
    expect(output).toContain("0003_v2_data_model");
    expect(output).not.toContain("0001_init/");

    const { stdout } = await run(
      "pnpm",
      [
        "exec",
        "prisma",
        "migrate",
        "diff",
        "--from-config-datasource",
        "--to-schema",
        "prisma/schema.prisma",
        "--script",
      ],
      { cwd: root, env: { ...process.env, DATABASE_URL: url } },
    );
    expect(stdout).toContain("-- This is an empty migration.");
  });

  it("keeps a drawn exchange intact", async () => {
    await withClient(url, async (client) => {
      const event = await client.query<{ drawnAt: Date | null }>(
        `SELECT "name","adminToken","budget","eventDate"::text AS "eventDate","rules",
                "drawnAt" AT TIME ZONE 'UTC' AS "drawnAt", pg_typeof("id")::text AS "idType"
         FROM "Event" WHERE "id" = $1`,
        [IDS.drawnEvent],
      );
      expect(event.rows[0]).toMatchObject({
        name: "Wolfe Secret Santa 2025",
        adminToken: "11111111-aaaa-4bbb-8ccc-000000000001",
        budget: "$50",
        eventDate: "2025-12-24",
        rules: "One gift.",
        idType: "uuid",
      });
      expect(event.rows[0]?.drawnAt).not.toBeNull();

      const people = await client.query(
        `SELECT p."name", r."name" AS "recipient", p."email", p."phone", p."accessToken",
                p."invitedVia"::text AS "invitedVia",
                to_char(p."invitedAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') AS "invitedAt",
                to_char(p."revealedAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') AS "revealedAt"
         FROM "Participant" p LEFT JOIN "Participant" r ON r."id" = p."recipientId"
         WHERE p."eventId" = $1 ORDER BY p."name"`,
        [IDS.drawnEvent],
      );
      expect(people.rows).toEqual([
        {
          name: "Ada",
          recipient: "Ben",
          email: "ada@example.com",
          phone: "412-555-0101",
          accessToken: `22222222-aaaa-4bbb-8ccc-${IDS.ada.slice(-12)}`,
          invitedVia: "EMAIL",
          invitedAt: "2025-12-02 14:00:00",
          revealedAt: "2025-12-02 15:30:00",
        },
        {
          name: "Ben",
          recipient: "Cy",
          email: "ben@example.com",
          phone: null,
          accessToken: `22222222-aaaa-4bbb-8ccc-${IDS.ben.slice(-12)}`,
          invitedVia: "EMAIL",
          invitedAt: "2025-12-02 14:00:01",
          revealedAt: null,
        },
        {
          name: "Cy",
          recipient: "Ada",
          email: null,
          phone: null,
          accessToken: `22222222-aaaa-4bbb-8ccc-${IDS.cy.slice(-12)}`,
          invitedVia: null,
          invitedAt: null,
          // Backfilled from the row's last update, because the status said it was viewed.
          revealedAt: "2025-12-02 13:52:06",
        },
      ]);
    });
  });

  it("puts exchanges that were not fully drawn back into setup", async () => {
    await withClient(url, async (client) => {
      const events = await client.query(
        `SELECT e."name", e."budget", e."eventDate", e."drawnAt",
                count(p."recipientId")::int AS "assigned", count(p."revealedAt")::int AS "opened"
         FROM "Event" e JOIN "Participant" p ON p."eventId" = e."id"
         WHERE e."id" IN ($1, $2) GROUP BY e."id" ORDER BY e."name"`,
        [IDS.openEvent, IDS.brokenEvent],
      );
      expect(events.rows).toEqual([
        {
          name: "Half-finished",
          budget: null,
          eventDate: null,
          drawnAt: null,
          assigned: 0,
          opened: 0,
        },
        // Blank strings in optional fields become NULL.
        {
          name: "Wolfe White Elephant 2025",
          budget: null,
          eventDate: null,
          drawnAt: null,
          assigned: 0,
          opened: 0,
        },
      ]);
    });
  });

  it("carries the Gmail connection over in a form the app can still open", async () => {
    await withClient(url, async (client) => {
      const { rows } = await client.query(
        `SELECT "gmailAddress", "refreshTokenCiphertext", "eventId"::text AS "eventId" FROM "GmailCredential"`,
      );
      expect(rows).toHaveLength(1);
      const credential = rows[0] as {
        gmailAddress: string;
        refreshTokenCiphertext: string;
        eventId: string;
      };

      expect(credential.gmailAddress).toBe("organizer@gmail.com");
      expect(credential.refreshTokenCiphertext).toMatch(/^v1\./);
      expect(
        new Sealer(KEY).open(
          credential.refreshTokenCiphertext,
          "gmail-refresh-token",
          credential.eventId,
        ),
      ).toBe("1//refresh-token");

      const columns = await client.query(
        `SELECT column_name FROM information_schema.columns WHERE table_name = 'GmailCredential'`,
      );
      expect(columns.rows.map((row: { column_name: string }) => row.column_name).sort()).toEqual([
        "connectedAt",
        "eventId",
        "gmailAddress",
        "id",
        "refreshTokenCiphertext",
        "revokedAt",
      ]);
    });
  });

  it("removes what version 2 no longer uses", async () => {
    await withClient(url, async (client) => {
      const tables = await client.query(
        `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY 1`,
      );
      expect(tables.rows.map((row: { table_name: string }) => row.table_name)).toEqual([
        "Event",
        "Exclusion",
        "GmailCredential",
        "Participant",
        "RateLimitBucket",
        "_prisma_migrations",
      ]);

      const columns = await client.query(
        `SELECT column_name FROM information_schema.columns
         WHERE table_name IN ('Event', 'Participant')
           AND column_name IN ('isLocked', 'notificationStatus', 'assignedToId', 'viewedAt', 'notifiedAt')`,
      );
      expect(columns.rows).toEqual([]);
    });
  });

  it("keeps every migration after the first to a single statement", async () => {
    // Prisma commits a plain file of statements one by one, so a failure half-way would leave
    // the database half-migrated. One DO block is one statement, which Postgres runs all or
    // nothing. (0001 predates the rule and is already applied wherever version 1 ran.)
    const directories = (
      await readdir(path.join(root, "prisma/migrations"), { withFileTypes: true })
    )
      .filter((entry) => entry.isDirectory() && entry.name !== "0001_init")
      .map((entry) => entry.name);
    expect(directories.length).toBeGreaterThanOrEqual(2);

    for (const directory of directories) {
      const sql = await readFile(
        path.join(root, "prisma/migrations", directory, "migration.sql"),
        "utf8",
      );
      const statements = sql
        .split("\n")
        .filter((line) => !/^\s*(--.*)?$/.test(line))
        .join("\n");
      expect(statements, directory).toMatch(
        /^DO \$migration\$\nBEGIN\n[\s\S]+\nEND\n\$migration\$;$/,
      );
      expect(statements.split("$migration$"), directory).toHaveLength(3);
      // Nothing inside may end the transaction early.
      expect(statements, directory).not.toMatch(/^\s*(COMMIT|ROLLBACK|BEGIN\s*;)/im);
    }
  });

  /** A version 1 database holding only what `seed` puts in it. */
  async function version1Database(name: string, seed: string): Promise<string> {
    const database = await recreateDatabase(name);
    await migrate(database, path.join(scratch, "prisma.config.ts"));
    await withClient(database, async (client) => {
      await client.query(
        await readFile(path.join(import.meta.dirname, "fixtures/v1-untracked-changes.sql"), "utf8"),
      );
      await client.query(seed);
    });
    return database;
  }

  it("refuses an assignment that crosses exchanges, which the preflight reports", async () => {
    const crossed = await version1Database(
      "grab_bag_migration_crossed_test",
      `INSERT INTO "Event" ("id","name","adminToken","isLocked","updatedAt") VALUES
         ('${IDS.drawnEvent}','One','tok-1',true,now()), ('${IDS.openEvent}','Two','tok-2',true,now());
       INSERT INTO "Participant" ("id","eventId","name","accessToken","updatedAt") VALUES
         ('${IDS.ada}','${IDS.drawnEvent}','Ada','a',now()), ('${IDS.ben}','${IDS.openEvent}','Ben','b',now());
       UPDATE "Participant" SET "assignedToId" = '${IDS.ben}' WHERE "id" = '${IDS.ada}';`,
    );

    await withClient(crossed, async (client) => {
      const preflight = await readFile(path.join(root, "scripts/v1-upgrade-preflight.sql"), "utf8");
      const [blocking] = (await client.query(preflight)) as unknown as pg.QueryResult<{
        check: string;
        problems: string;
      }>[];
      expect(blocking?.rows.filter((row) => row.problems !== "0")).toEqual([
        { check: "participants assigned to someone in a different event", problems: "1" },
      ]);
    });

    await expect(migrate(crossed)).rejects.toThrow(/assigned to someone in a different event/);

    await withClient(crossed, async (client) => {
      const assigned = await client.query(
        `SELECT "assignedToId" FROM "Participant" WHERE "id" = $1`,
        [IDS.ada],
      );
      expect(assigned.rows).toEqual([{ assignedToId: IDS.ben }]);
    });
  });

  it("changes nothing if the data cannot be migrated", async () => {
    const failing = await version1Database(
      "grab_bag_migration_failure_test",
      `INSERT INTO "Event" ("id","name","adminToken","updatedAt") VALUES ('not-a-uuid','Odd','tok',now())`,
    );

    await expect(migrate(failing)).rejects.toThrow();

    await withClient(failing, async (client) => {
      // Still the version 1 shape: the failed migration rolled back as a whole.
      const columns = await client.query(
        `SELECT column_name FROM information_schema.columns
         WHERE table_name = 'Event' AND column_name IN ('isLocked', 'drawnAt')`,
      );
      expect(columns.rows).toEqual([{ column_name: "isLocked" }]);
      expect((await client.query(`SELECT count(*)::int AS n FROM "OAuthState"`)).rows[0]).toEqual({
        n: 0,
      });
    });
  });
});
