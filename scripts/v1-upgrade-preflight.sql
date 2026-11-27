-- Preflight for upgrading a version 1 database (see docs/DEPLOYMENT.md, "Upgrading from version 1").
--
-- Read-only. Run it against the version 1 database BEFORE migrating:
--
--   psql "$DATABASE_URL" --file scripts/v1-upgrade-preflight.sql
--
-- Every row should report 0 problems. A non-zero count names data that migration 0003 would
-- refuse to convert (it would then roll back and change nothing), so fix it first.

SELECT 'event ids that are not UUIDs' AS "check", count(*) AS problems
FROM "Event" WHERE "id" !~* '^[0-9a-f]{8}-([0-9a-f]{4}-){3}[0-9a-f]{12}$'
UNION ALL
SELECT 'participant ids that are not UUIDs', count(*)
FROM "Participant" WHERE "id" !~* '^[0-9a-f]{8}-([0-9a-f]{4}-){3}[0-9a-f]{12}$'
UNION ALL
SELECT 'participant event references that are not UUIDs', count(*)
FROM "Participant" WHERE "eventId" !~* '^[0-9a-f]{8}-([0-9a-f]{4}-){3}[0-9a-f]{12}$'
UNION ALL
SELECT 'assignments that are not UUIDs', count(*)
FROM "Participant"
WHERE "assignedToId" IS NOT NULL
  AND "assignedToId" !~* '^[0-9a-f]{8}-([0-9a-f]{4}-){3}[0-9a-f]{12}$'
UNION ALL
SELECT 'Gmail credential ids or event references that are not UUIDs', count(*)
FROM "GmailCredential"
WHERE "id" !~* '^[0-9a-f]{8}-([0-9a-f]{4}-){3}[0-9a-f]{12}$'
   OR "eventId" !~* '^[0-9a-f]{8}-([0-9a-f]{4}-){3}[0-9a-f]{12}$'
UNION ALL
SELECT 'event dates that are not YYYY-MM-DD', count(*)
FROM "Event"
WHERE NULLIF(btrim("eventDate"), '') IS NOT NULL
  AND btrim("eventDate") !~ '^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$'
UNION ALL
SELECT 'participants assigned to themselves', count(*)
FROM "Participant" WHERE "assignedToId" = "id"
UNION ALL
SELECT 'notification statuses the migration does not know', count(*)
FROM "Participant" WHERE "notificationStatus" NOT IN ('NOT_SENT', 'SENT', 'VIEWED')
ORDER BY 1;

-- For information only: how the draw state will be carried over.
SELECT
    count(*) FILTER (WHERE fully_drawn) AS "events that stay drawn",
    count(*) FILTER (WHERE "isLocked" AND NOT fully_drawn) AS "locked events that return to setup",
    count(*) FILTER (WHERE NOT "isLocked") AS "events already in setup"
FROM (
    SELECT e."isLocked",
           e."isLocked"
             AND EXISTS (SELECT 1 FROM "Participant" p WHERE p."eventId" = e."id")
             AND NOT EXISTS (
                 SELECT 1 FROM "Participant" p
                 WHERE p."eventId" = e."id" AND p."assignedToId" IS NULL
             ) AS fully_drawn
    FROM "Event" e
) AS events;
