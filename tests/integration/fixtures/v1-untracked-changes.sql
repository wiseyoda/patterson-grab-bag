-- What `prisma db push` added to the original deployment without recording a migration.
-- Transcribed from the production schema (information_schema, pg_indexes, pg_constraint).
-- Deliberately NOT idempotent: this recreates the drifted state that migration 0002 has to cope
-- with.

ALTER TABLE "Participant" ADD COLUMN "phone" TEXT;

CREATE TABLE "GmailCredential" (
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
CREATE UNIQUE INDEX "GmailCredential_eventId_key" ON "GmailCredential"("eventId");
CREATE INDEX "GmailCredential_eventId_idx" ON "GmailCredential"("eventId");
ALTER TABLE "GmailCredential"
    ADD CONSTRAINT "GmailCredential_eventId_fkey"
    FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "OAuthState" (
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
CREATE UNIQUE INDEX "OAuthState_state_key" ON "OAuthState"("state");
CREATE INDEX "OAuthState_state_idx" ON "OAuthState"("state");
CREATE INDEX "OAuthState_expiresAt_idx" ON "OAuthState"("expiresAt");
