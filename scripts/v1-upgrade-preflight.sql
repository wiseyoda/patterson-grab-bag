-- Preflight for upgrading a version 1 database (see docs/DEPLOYMENT.md, "Upgrading from version 1").
--
-- Read-only. Run it against the version 1 database BEFORE migrating:
--
--   psql "$DATABASE_URL" --file scripts/v1-upgrade-preflight.sql
--
-- It prints three tables:
--
--   1. Blocking problems. Every row must report 0. A non-zero count names data that migration
--      0003 refuses to convert (it would roll back and change nothing), so fix it first.
--   2. Things worth knowing. Nothing here stops the upgrade; each row says what to expect.
--   3. How many exchanges carry over as drawn.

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
SELECT 'participants assigned to someone in a different event', count(*)
FROM "Participant" AS giver
JOIN "Participant" AS recipient ON recipient."id" = giver."assignedToId"
WHERE recipient."eventId" <> giver."eventId"
UNION ALL
SELECT 'notification statuses the migration does not know', count(*)
FROM "Participant" WHERE "notificationStatus" NOT IN ('NOT_SENT', 'SENT', 'VIEWED')
ORDER BY 1;

-- Not blocking. Version 2 is stricter about new input than version 1 was; rows that predate the
-- rules are kept as they are and keep working.
SELECT 'names in one event that differ only by capital letters' AS "worth knowing",
       count(*) AS "rows",
       'kept; a new name must be unique, these may stay' AS "what happens"
FROM (
    SELECT 1 FROM "Participant" GROUP BY "eventId", lower("name") HAVING count(*) > 1
) AS duplicates
UNION ALL
SELECT 'names longer than 60 characters or containing a line break', count(*),
       'kept; must be shortened the next time that person is edited'
FROM "Participant" WHERE length("name") > 60 OR "name" ~ '[\r\n]'
UNION ALL
SELECT 'email values that are not an address', count(*),
       'kept; the app cannot email them until corrected'
FROM "Participant"
WHERE NULLIF(btrim("email"), '') IS NOT NULL
  -- The same shape src/domain/contact.ts accepts.
  AND (
      length(btrim("email")) > 254
      OR lower(btrim("email"))
          !~ '^[^[:space:]@<>()\[\]\\,;:"]+@[^[:space:]@<>()\[\]\\,;:"]+\.[^[:space:]@<>()\[\]\\,;:".]{2,}$'
  )
UNION ALL
SELECT 'participants in locked events that were never completely drawn', count(*),
       'assignment, sent and viewed marks are cleared; the event returns to setup'
FROM "Participant" AS p
JOIN "Event" AS e ON e."id" = p."eventId"
WHERE e."isLocked"
  AND EXISTS (
      SELECT 1 FROM "Participant" AS other
      WHERE other."eventId" = e."id" AND other."assignedToId" IS NULL
  )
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
