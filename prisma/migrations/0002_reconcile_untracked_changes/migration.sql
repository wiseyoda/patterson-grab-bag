-- Reconcile the migration history with changes that were applied to the original deployment
-- using `prisma db push` and never recorded: the participant phone number and the two Gmail
-- OAuth tables.
--
-- Every statement is idempotent, so this migration is a no-op on a database that already has
-- these objects and builds them on a fresh one. Either way the history and the schema agree
-- again before 0003 reshapes the model.
--
-- The statements sit inside a single DO block so that they succeed or fail together; the header
-- of 0003 explains why that needs saying.

DO $migration$
BEGIN
    ALTER TABLE "Participant" ADD COLUMN IF NOT EXISTS "phone" TEXT;

    CREATE TABLE IF NOT EXISTS "GmailCredential" (
        "id" TEXT NOT NULL,
        "eventId" TEXT NOT NULL,
        "encryptedAccessToken" TEXT NOT NULL,
        "encryptedRefreshToken" TEXT NOT NULL,
        "tokenIV" TEXT NOT NULL,
        "tokenAuthTag" TEXT NOT NULL,
        "refreshTokenIV" TEXT NOT NULL,
        "refreshTokenAuthTag" TEXT NOT NULL,
        "gmailAddress" TEXT NOT NULL,
        "tokenExpiresAt" TIMESTAMP(3) NOT NULL,
        "connectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "revokedAt" TIMESTAMP(3),

        CONSTRAINT "GmailCredential_pkey" PRIMARY KEY ("id")
    );

    CREATE UNIQUE INDEX IF NOT EXISTS "GmailCredential_eventId_key" ON "GmailCredential"("eventId");
    CREATE INDEX IF NOT EXISTS "GmailCredential_eventId_idx" ON "GmailCredential"("eventId");

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'GmailCredential_eventId_fkey'
          AND connamespace = current_schema()::regnamespace
    ) THEN
        ALTER TABLE "GmailCredential"
            ADD CONSTRAINT "GmailCredential_eventId_fkey"
            FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;

    CREATE TABLE IF NOT EXISTS "OAuthState" (
        "id" TEXT NOT NULL,
        "state" TEXT NOT NULL,
        "eventId" TEXT NOT NULL,
        "adminToken" TEXT NOT NULL,
        "codeVerifier" TEXT NOT NULL,
        "verifierIV" TEXT NOT NULL,
        "verifierAuthTag" TEXT NOT NULL,
        "expiresAt" TIMESTAMP(3) NOT NULL,
        "usedAt" TIMESTAMP(3),

        CONSTRAINT "OAuthState_pkey" PRIMARY KEY ("id")
    );

    CREATE UNIQUE INDEX IF NOT EXISTS "OAuthState_state_key" ON "OAuthState"("state");
    CREATE INDEX IF NOT EXISTS "OAuthState_state_idx" ON "OAuthState"("state");
    CREATE INDEX IF NOT EXISTS "OAuthState_expiresAt_idx" ON "OAuthState"("expiresAt");
END
$migration$;
