-- AlterTable
ALTER TABLE "Clinic" ADD COLUMN     "timezone" TEXT NOT NULL DEFAULT 'Africa/Cairo';

-- AlterTable
ALTER TABLE "Doctor" ADD COLUMN     "slotMinutes" INTEGER NOT NULL DEFAULT 20;

-- Appointment times become timestamptz: an appointment is an instant, and the
-- overlap constraint needs a zone-aware range. Existing values were written as
-- UTC instants by Prisma into a timestamp column, so they are re-read as UTC.
ALTER TABLE "Appointment" ALTER COLUMN "date" TYPE TIMESTAMPTZ(3) USING "date" AT TIME ZONE 'UTC';

-- AlterTable
-- endsAt is added nullable, backfilled from each doctor's slot length, then
-- made NOT NULL: existing rows cannot be given a value in a single statement.
ALTER TABLE "Appointment" ADD COLUMN     "checkedInAt" TIMESTAMPTZ(3),
ADD COLUMN     "endsAt" TIMESTAMPTZ(3),
ADD COLUMN     "isWalkIn" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "serviceId" TEXT;

UPDATE "Appointment" a
   SET "endsAt" = a."date" + (COALESCE(d."slotMinutes", 20) || ' minutes')::interval
  FROM "Doctor" d
 WHERE d."id" = a."doctorId";

UPDATE "Appointment" SET "endsAt" = "date" + interval '20 minutes' WHERE "endsAt" IS NULL;

ALTER TABLE "Appointment" ALTER COLUMN "endsAt" SET NOT NULL;

-- CreateTable
CREATE TABLE "ClinicHours" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "weekday" INTEGER NOT NULL,
    "startMinute" INTEGER NOT NULL,
    "endMinute" INTEGER NOT NULL,

    CONSTRAINT "ClinicHours_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkingHours" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "doctorId" TEXT NOT NULL,
    "weekday" INTEGER NOT NULL,
    "startMinute" INTEGER NOT NULL,
    "endMinute" INTEGER NOT NULL,

    CONSTRAINT "WorkingHours_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DoctorTimeOff" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "doctorId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "startMinute" INTEGER,
    "endMinute" INTEGER,
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DoctorTimeOff_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Service" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "doctorId" TEXT,
    "name" TEXT NOT NULL,
    "minutes" INTEGER NOT NULL DEFAULT 20,
    "price" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Service_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ClinicHours_clinicId_weekday_idx" ON "ClinicHours"("clinicId", "weekday");

-- CreateIndex
CREATE INDEX "WorkingHours_doctorId_weekday_idx" ON "WorkingHours"("doctorId", "weekday");

-- CreateIndex
CREATE INDEX "DoctorTimeOff_doctorId_date_idx" ON "DoctorTimeOff"("doctorId", "date");

-- CreateIndex
CREATE INDEX "Service_clinicId_idx" ON "Service"("clinicId");

-- CreateIndex
CREATE INDEX "Service_doctorId_idx" ON "Service"("doctorId");

-- CreateIndex
CREATE INDEX "Appointment_doctorId_date_idx" ON "Appointment"("doctorId", "date");

-- CreateIndex
CREATE INDEX "Appointment_doctorId_checkedInAt_idx" ON "Appointment"("doctorId", "checkedInAt");

-- AddForeignKey
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "Service"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClinicHours" ADD CONSTRAINT "ClinicHours_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkingHours" ADD CONSTRAINT "WorkingHours_doctorId_fkey" FOREIGN KEY ("doctorId") REFERENCES "Doctor"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DoctorTimeOff" ADD CONSTRAINT "DoctorTimeOff_doctorId_fkey" FOREIGN KEY ("doctorId") REFERENCES "Doctor"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Service" ADD CONSTRAINT "Service_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Service" ADD CONSTRAINT "Service_doctorId_fkey" FOREIGN KEY ("doctorId") REFERENCES "Doctor"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- btree_gist lets a text column ("doctorId") take part in a GiST exclusion
-- constraint together with a time range. It is created here, in its own
-- migration, because an extension created in the same transaction as the
-- constraint that uses it cannot be resolved yet (PostgreSQL reports the
-- opclass functions as non-immutable).
CREATE EXTENSION IF NOT EXISTS btree_gist;
