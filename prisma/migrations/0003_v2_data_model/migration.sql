-- Version 2 data model.
--
-- Reshapes the proof-of-concept tables in place and keeps every existing event, participant and
-- Gmail connection, and the assignments of every exchange that was completely drawn. Existing
-- organizer and participant links keep working because the tokens are not touched.
--
-- Everything below is ONE statement: a single DO block. That is what makes the migration all or
-- nothing. If any step fails, for example on an id that is not a UUID, nothing is changed and
-- the error names the cause.
--
-- It has to be spelled out this way because Prisma gives no such guarantee. It runs a plain
-- file of statements one at a time, each committed as it goes, so a file that fails half-way
-- stays half-applied. (It happens to send a file whole when the file contains dollar-quoting,
-- which is not something to build on.) An explicit BEGIN and COMMIT would also be atomic, but a
-- failure inside them is reported as "current transaction is aborted" and the real reason is
-- lost. A single statement is atomic in Postgres whatever tool sends it.
--
-- `tests/integration/migrations.test.ts` checks the upgrade against a copy of the old schema
-- with representative data, checks that a failure changes nothing, and checks that every
-- migration after the first keeps this shape.

DO $migration$
BEGIN
    -- ---------------------------------------------------------------------------------------------
    -- 0. Data that would be wrong, not merely old
    -- ---------------------------------------------------------------------------------------------

    -- The old schema let a participant be assigned to anyone, including someone in another event.
    -- Carried over, that would show one exchange's participant a name from another. Nothing can
    -- repair it automatically, so stop here; scripts/v1-upgrade-preflight.sql finds the rows.
    IF EXISTS (
        SELECT 1
        FROM "Participant" AS giver
        JOIN "Participant" AS recipient ON recipient."id" = giver."assignedToId"
        WHERE recipient."eventId" <> giver."eventId"
    ) THEN
        RAISE EXCEPTION 'A participant is assigned to someone in a different event'
            USING HINT = 'scripts/v1-upgrade-preflight.sql counts the rows.';
    END IF;

    -- ---------------------------------------------------------------------------------------------
    -- 1. Objects that are replaced outright
    -- ---------------------------------------------------------------------------------------------

    -- OAuth flow state now travels in a sealed, short-lived cookie instead of a table.
    DROP TABLE "OAuthState";

    -- Foreign keys are dropped while the id columns change type, and recreated at the end.
    ALTER TABLE "Participant"
        DROP CONSTRAINT "Participant_eventId_fkey",
        DROP CONSTRAINT "Participant_assignedToId_fkey";
    ALTER TABLE "GmailCredential" DROP CONSTRAINT "GmailCredential_eventId_fkey";

    -- Both are duplicates of the unique index on the same column.
    DROP INDEX "Participant_accessToken_idx";
    DROP INDEX "GmailCredential_eventId_idx";

    CREATE TYPE "InviteChannel" AS ENUM ('EMAIL', 'LINK');

    -- ---------------------------------------------------------------------------------------------
    -- 2. Event
    -- ---------------------------------------------------------------------------------------------

    -- Ids become native uuids, the event date a real date, and timestamps time-zone aware. The old
    -- columns held UTC wall-clock values, so they are read back as UTC.
    ALTER TABLE "Event"
        ALTER COLUMN "id" TYPE UUID USING "id"::uuid,
        ALTER COLUMN "eventDate" TYPE DATE USING NULLIF(btrim("eventDate"), '')::date,
        ALTER COLUMN "createdAt" TYPE TIMESTAMPTZ(3) USING "createdAt" AT TIME ZONE 'UTC',
        ALTER COLUMN "updatedAt" TYPE TIMESTAMPTZ(3) USING "updatedAt" AT TIME ZONE 'UTC',
        ADD COLUMN "drawnAt" TIMESTAMPTZ(3);

    UPDATE "Event"
    SET "budget" = NULLIF(btrim("budget"), ''),
        "rules" = NULLIF(btrim("rules"), '');

    -- ---------------------------------------------------------------------------------------------
    -- 3. Participant
    -- ---------------------------------------------------------------------------------------------

    ALTER TABLE "Participant" RENAME COLUMN "assignedToId" TO "recipientId";
    ALTER TABLE "Participant" RENAME COLUMN "notifiedAt" TO "invitedAt";
    ALTER TABLE "Participant" RENAME COLUMN "viewedAt" TO "revealedAt";
    ALTER INDEX "Participant_assignedToId_key" RENAME TO "Participant_recipientId_key";

    ALTER TABLE "Participant"
        ALTER COLUMN "id" TYPE UUID USING "id"::uuid,
        ALTER COLUMN "eventId" TYPE UUID USING "eventId"::uuid,
        ALTER COLUMN "recipientId" TYPE UUID USING "recipientId"::uuid,
        ALTER COLUMN "invitedAt" TYPE TIMESTAMPTZ(3) USING "invitedAt" AT TIME ZONE 'UTC',
        ALTER COLUMN "revealedAt" TYPE TIMESTAMPTZ(3) USING "revealedAt" AT TIME ZONE 'UTC',
        ALTER COLUMN "createdAt" TYPE TIMESTAMPTZ(3) USING "createdAt" AT TIME ZONE 'UTC',
        ALTER COLUMN "updatedAt" TYPE TIMESTAMPTZ(3) USING "updatedAt" AT TIME ZONE 'UTC',
        ADD COLUMN "wishlist" TEXT,
        ADD COLUMN "invitedVia" "InviteChannel";

    -- `notificationStatus` duplicated what the two timestamps already say. Backfill a timestamp in
    -- the unlikely case the status was set without one, then drop the column.
    UPDATE "Participant"
    SET "revealedAt" = COALESCE("revealedAt", "updatedAt")
    WHERE "notificationStatus" = 'VIEWED';

    UPDATE "Participant"
    SET "invitedAt" = COALESCE("invitedAt", "updatedAt")
    WHERE "notificationStatus" = 'SENT';

    -- The proof of concept could only invite by email.
    UPDATE "Participant" SET "invitedVia" = 'EMAIL' WHERE "invitedAt" IS NOT NULL;

    -- Bulk import used to store blank cells as empty strings.
    UPDATE "Participant"
    SET "email" = NULLIF(btrim("email"), ''),
        "phone" = NULLIF(btrim("phone"), '');

    ALTER TABLE "Participant" DROP COLUMN "notificationStatus";

    -- ---------------------------------------------------------------------------------------------
    -- 4. Draw state: `isLocked` becomes `drawnAt`
    -- ---------------------------------------------------------------------------------------------

    -- An event counts as drawn only if it was locked and every participant has a recipient.
    UPDATE "Event" AS e
    SET "drawnAt" = e."updatedAt"
    WHERE e."isLocked"
      AND EXISTS (SELECT 1 FROM "Participant" AS p WHERE p."eventId" = e."id")
      AND NOT EXISTS (
          SELECT 1 FROM "Participant" AS p WHERE p."eventId" = e."id" AND p."recipientId" IS NULL
      );

    -- Everything else is still in setup, where nobody has a recipient, an invite or an opened
    -- match.
    UPDATE "Participant" AS p
    SET "recipientId" = NULL,
        "invitedAt" = NULL,
        "invitedVia" = NULL,
        "revealedAt" = NULL
    FROM "Event" AS e
    WHERE p."eventId" = e."id"
      AND e."drawnAt" IS NULL
      AND (p."recipientId" IS NOT NULL OR p."invitedAt" IS NOT NULL OR p."revealedAt" IS NOT NULL);

    ALTER TABLE "Event" DROP COLUMN "isLocked";

    ALTER TABLE "Participant"
        ADD CONSTRAINT "Participant_recipient_not_self" CHECK ("recipientId" <> "id");

    -- ---------------------------------------------------------------------------------------------
    -- 5. GmailCredential: keep only the sealed refresh token
    -- ---------------------------------------------------------------------------------------------

    -- Access tokens are short-lived and are now fetched when needed instead of being stored. The
    -- refresh token moves into one self-describing value: "v1.<iv>.<auth tag>.<ciphertext>", all
    -- base64, which `src/server/crypto.ts` still knows how to open.
    ALTER TABLE "GmailCredential"
        ALTER COLUMN "id" TYPE UUID USING "id"::uuid,
        ALTER COLUMN "eventId" TYPE UUID USING "eventId"::uuid,
        ALTER COLUMN "connectedAt" TYPE TIMESTAMPTZ(3) USING "connectedAt" AT TIME ZONE 'UTC',
        ALTER COLUMN "revokedAt" TYPE TIMESTAMPTZ(3) USING "revokedAt" AT TIME ZONE 'UTC',
        ADD COLUMN "refreshTokenCiphertext" TEXT;

    UPDATE "GmailCredential"
    SET "refreshTokenCiphertext" =
        'v1.' || "refreshTokenIV" || '.' || "refreshTokenAuthTag" || '.' || "encryptedRefreshToken";

    ALTER TABLE "GmailCredential"
        ALTER COLUMN "refreshTokenCiphertext" SET NOT NULL,
        DROP COLUMN "encryptedAccessToken",
        DROP COLUMN "tokenIV",
        DROP COLUMN "tokenAuthTag",
        DROP COLUMN "tokenExpiresAt",
        DROP COLUMN "encryptedRefreshToken",
        DROP COLUMN "refreshTokenIV",
        DROP COLUMN "refreshTokenAuthTag";

    -- ---------------------------------------------------------------------------------------------
    -- 6. New tables
    -- ---------------------------------------------------------------------------------------------

    CREATE TABLE "Exclusion" (
        "id" UUID NOT NULL,
        "eventId" UUID NOT NULL,
        "participantAId" UUID NOT NULL,
        "participantBId" UUID NOT NULL,
        "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

        CONSTRAINT "Exclusion_pkey" PRIMARY KEY ("id"),
        -- One row per unordered pair: the smaller id always goes first.
        CONSTRAINT "Exclusion_ordered_pair" CHECK ("participantAId" < "participantBId")
    );

    CREATE INDEX "Exclusion_eventId_idx" ON "Exclusion"("eventId");
    CREATE INDEX "Exclusion_participantBId_idx" ON "Exclusion"("participantBId");
    CREATE UNIQUE INDEX "Exclusion_participantAId_participantBId_key"
        ON "Exclusion"("participantAId", "participantBId");

    CREATE TABLE "RateLimitBucket" (
        "key" TEXT NOT NULL,
        "windowStart" TIMESTAMPTZ(3) NOT NULL,
        "count" INTEGER NOT NULL,
        "expiresAt" TIMESTAMPTZ(3) NOT NULL,

        CONSTRAINT "RateLimitBucket_pkey" PRIMARY KEY ("key")
    );

    CREATE INDEX "RateLimitBucket_expiresAt_idx" ON "RateLimitBucket"("expiresAt");

    -- ---------------------------------------------------------------------------------------------
    -- 7. Foreign keys
    -- ---------------------------------------------------------------------------------------------

    ALTER TABLE "Participant"
        ADD CONSTRAINT "Participant_eventId_fkey"
            FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE,
        ADD CONSTRAINT "Participant_recipientId_fkey"
            FOREIGN KEY ("recipientId") REFERENCES "Participant"("id")
            ON DELETE SET NULL ON UPDATE CASCADE;

    ALTER TABLE "Exclusion"
        ADD CONSTRAINT "Exclusion_eventId_fkey"
            FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE,
        ADD CONSTRAINT "Exclusion_participantAId_fkey"
            FOREIGN KEY ("participantAId") REFERENCES "Participant"("id")
            ON DELETE CASCADE ON UPDATE CASCADE,
        ADD CONSTRAINT "Exclusion_participantBId_fkey"
            FOREIGN KEY ("participantBId") REFERENCES "Participant"("id")
            ON DELETE CASCADE ON UPDATE CASCADE;

    ALTER TABLE "GmailCredential"
        ADD CONSTRAINT "GmailCredential_eventId_fkey"
            FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;
END
$migration$;
