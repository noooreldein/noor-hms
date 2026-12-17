-- The patient's file number: sequential per clinic, assigned in creation order, never reused.
ALTER TABLE "Patient" ADD COLUMN "fileNo" INTEGER;

-- Backfill what exists, oldest first inside each clinic.
WITH numbered AS (
  SELECT id, ROW_NUMBER() OVER (PARTITION BY "clinicId" ORDER BY "createdAt" ASC, id ASC) AS rn
  FROM "Patient"
)
UPDATE "Patient" p SET "fileNo" = n.rn FROM numbered n WHERE p.id = n.id;

CREATE UNIQUE INDEX "Patient_clinicId_fileNo_key" ON "Patient"("clinicId", "fileNo");
