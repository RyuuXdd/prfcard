-- AlterTable: add sequential codeNumber for immutable XDD-001 card codes
ALTER TABLE "profile_card" ADD COLUMN "codeNumber" SERIAL NOT NULL;

-- Assign deterministic sequential codeNumber, title, and slug to any existing rows ordered by creation time
WITH ordered AS (
  SELECT
    id,
    ROW_NUMBER() OVER (ORDER BY "createdAt" ASC, id ASC) AS seq
  FROM "profile_card"
)
UPDATE "profile_card" AS p
SET
  "codeNumber" = ordered.seq,
  "title" = 'XDD-' || LPAD(ordered.seq::text, 3, '0'),
  "slug" = 'xdd-' || LPAD(ordered.seq::text, 3, '0')
FROM ordered
WHERE p.id = ordered.id;

-- CreateIndex
CREATE UNIQUE INDEX "profile_card_codeNumber_key" ON "profile_card"("codeNumber");

-- Synchronize PostgreSQL sequence with current max codeNumber (starts at 1 when table is empty)
SELECT setval(
  pg_get_serial_sequence('profile_card', 'codeNumber'),
  COALESCE((SELECT MAX("codeNumber") FROM "profile_card"), 1),
  (SELECT COUNT(*) > 0 FROM "profile_card")
);
