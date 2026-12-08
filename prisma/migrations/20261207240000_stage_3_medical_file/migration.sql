-- CreateEnum
CREATE TYPE "VitalType" AS ENUM ('BLOOD_PRESSURE', 'TEMPERATURE', 'PULSE', 'RESPIRATORY_RATE', 'SPO2', 'WEIGHT', 'HEIGHT', 'GLUCOSE');

-- AlterTable
ALTER TABLE "Patient" ADD COLUMN     "nameNorm" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "nationalId" TEXT,
ADD COLUMN     "phoneNorm" TEXT NOT NULL DEFAULT '';

-- CreateTable
CREATE TABLE "VisitNote" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "doctorId" TEXT NOT NULL,
    "appointmentId" TEXT,
    "complaint" TEXT NOT NULL,
    "examination" TEXT,
    "diagnoses" JSONB NOT NULL DEFAULT '[]',
    "plan" TEXT,
    "followUpAt" TIMESTAMPTZ(3),
    "prescriptionId" TEXT,
    "copiedFromId" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "VisitNote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Vital" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "type" "VitalType" NOT NULL,
    "value" DOUBLE PRECISION NOT NULL,
    "value2" DOUBLE PRECISION,
    "unit" TEXT NOT NULL,
    "measuredAt" TIMESTAMPTZ(3) NOT NULL,
    "inRange" BOOLEAN NOT NULL DEFAULT true,
    "flags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "recordedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "Vital_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "VisitNote_appointmentId_key" ON "VisitNote"("appointmentId");

-- CreateIndex
CREATE UNIQUE INDEX "VisitNote_prescriptionId_key" ON "VisitNote"("prescriptionId");

-- CreateIndex
CREATE INDEX "VisitNote_clinicId_createdAt_idx" ON "VisitNote"("clinicId", "createdAt");

-- CreateIndex
CREATE INDEX "VisitNote_patientId_createdAt_idx" ON "VisitNote"("patientId", "createdAt");

-- CreateIndex
CREATE INDEX "VisitNote_doctorId_createdAt_idx" ON "VisitNote"("doctorId", "createdAt");

-- CreateIndex
CREATE INDEX "Vital_patientId_type_measuredAt_idx" ON "Vital"("patientId", "type", "measuredAt");

-- CreateIndex
CREATE INDEX "Vital_clinicId_measuredAt_idx" ON "Vital"("clinicId", "measuredAt");

-- CreateIndex
CREATE INDEX "Patient_clinicId_nameNorm_idx" ON "Patient"("clinicId", "nameNorm");

-- CreateIndex
CREATE INDEX "Patient_clinicId_phoneNorm_idx" ON "Patient"("clinicId", "phoneNorm");

-- CreateIndex
CREATE INDEX "Patient_clinicId_nationalId_idx" ON "Patient"("clinicId", "nationalId");

-- AddForeignKey
ALTER TABLE "VisitNote" ADD CONSTRAINT "VisitNote_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VisitNote" ADD CONSTRAINT "VisitNote_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VisitNote" ADD CONSTRAINT "VisitNote_doctorId_fkey" FOREIGN KEY ("doctorId") REFERENCES "Doctor"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VisitNote" ADD CONSTRAINT "VisitNote_appointmentId_fkey" FOREIGN KEY ("appointmentId") REFERENCES "Appointment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VisitNote" ADD CONSTRAINT "VisitNote_prescriptionId_fkey" FOREIGN KEY ("prescriptionId") REFERENCES "Prescription"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VisitNote" ADD CONSTRAINT "VisitNote_copiedFromId_fkey" FOREIGN KEY ("copiedFromId") REFERENCES "VisitNote"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Vital" ADD CONSTRAINT "Vital_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Vital" ADD CONSTRAINT "Vital_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- ===== Stage 3 additions Prisma cannot express =====
-- 1. A national ID is unique per clinic among live patients only: a deleted
--    patient's ID must be free to register again.
CREATE UNIQUE INDEX "Patient_clinicId_nationalId_live_key"
  ON "Patient" ("clinicId", "nationalId")
  WHERE "nationalId" IS NOT NULL AND "deletedAt" IS NULL;

-- 2. Tolerant search needs a trigram index for the `contains` on the folded
--    name. pg_trgm ships with PostgreSQL but is not always installed by the
--    provider; when it cannot be created the btree indexes above still serve
--    prefix searches and `contains` falls back to a scan.
DO $$
BEGIN
  CREATE EXTENSION IF NOT EXISTS pg_trgm;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'pg_trgm not available (%): name search will scan until it is installed', SQLERRM;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_trgm') THEN
    CREATE INDEX IF NOT EXISTS "Patient_nameNorm_trgm_idx" ON "Patient" USING gin ("nameNorm" gin_trgm_ops);
    CREATE INDEX IF NOT EXISTS "Patient_phoneNorm_trgm_idx" ON "Patient" USING gin ("phoneNorm" gin_trgm_ops);
  END IF;
END $$;

-- 3. Fold the rows that were written before these columns existed, with the
--    same rules as src/lib/patient-search.ts: drop tashkeel and tatweel, fold
--    أ إ آ ٱ ة ى ؤ ئ, turn Arabic-Indic digits into ASCII, punctuation into a
--    space, collapse runs of spaces, lowercase.
--    Written with nested replace() on purpose: translate() and regexp character
--    classes map bytewise under a C locale and corrupt Arabic text, while
--    replace() matches whole strings.
UPDATE "Patient" SET
  "nameNorm" = btrim(regexp_replace(lower(
    replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace("name", 'ً', ''), 'ٌ', ''), 'ٍ', ''), 'َ', ''), 'ُ', ''), 'ِ', ''), 'ّ', ''), 'ْ', ''), 'ٰ', ''), 'ـ', ''), 'ٓ', ''), 'ٕ', ''), 'ٖ', ''), 'ٗ', ''), '٘', ''), 'ٙ', ''), 'ٚ', ''), 'ٛ', ''), 'ٜ', ''), 'ٝ', ''), 'ٞ', ''), 'ٟ', ''), 'أ', 'ا'), 'إ', 'ا'), 'آ', 'ا'), 'ٱ', 'ا'), 'ة', 'ه'), 'ى', 'ي'), 'ؤ', 'و'), 'ئ', 'ي'), '٠', '0'), '١', '1'), '٢', '2'), '٣', '3'), '٤', '4'), '٥', '5'), '٦', '6'), '٧', '7'), '٨', '8'), '٩', '9'), '۰', '0'), '۱', '1'), '۲', '2'), '۳', '3'), '۴', '4'), '۵', '5'), '۶', '6'), '۷', '7'), '۸', '8'), '۹', '9'), '،', ' '), ',', ' '), '.', ' '), '؛', ' '), ';', ' '), ':', ' '), '(', ' '), ')', ' '), '"', ' '), '''', ' '), '!', ' '), '?', ' '), '/', ' '), '\', ' '), '_', ' '), '-', ' '), '[', ' '), ']', ' '), '{', ' '), '}', ' '), '«', ' '), '»', ' '), '؟', ' '), '٪', ' '), '%', ' '), '#', ' '), '@', ' '), '+', ' '), '=', ' '), '*', ' '), '&', ' '), '|', ' '), '~', ' '), '`', ' '), '^', ' '), '$', ' ')
  ), '\s+', ' ', 'g')),
  "phoneNorm" = regexp_replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace("phone", '٠','0'), '١','1'), '٢','2'), '٣','3'), '٤','4'), '٥','5'), '٦','6'), '٧','7'), '٨','8'), '٩','9'), '[^0-9]', '', 'g');
