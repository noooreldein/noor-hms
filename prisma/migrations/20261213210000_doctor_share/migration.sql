-- What the clinic owes a doctor for a period: the rule on the doctor, and a row
-- per payout that keeps the rule it was computed with.
ALTER TABLE "Doctor" ADD COLUMN "shareBp" INTEGER NOT NULL DEFAULT 0;

CREATE TABLE "DoctorPayout" (
  "id" TEXT NOT NULL,
  "clinicId" TEXT NOT NULL,
  "doctorId" TEXT NOT NULL,
  "periodStart" TIMESTAMP(3) NOT NULL,
  "periodEnd" TIMESTAMP(3) NOT NULL,
  "baseMinor" INTEGER NOT NULL,
  "shareBp" INTEGER NOT NULL,
  "shareMinor" INTEGER NOT NULL,
  "adjustmentsMinor" INTEGER NOT NULL DEFAULT 0,
  "totalMinor" INTEGER NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'unpaid',
  "note" TEXT,
  "createdById" TEXT,
  "paidAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "DoctorPayout_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "DoctorPayout_doctorId_periodStart_periodEnd_key"
  ON "DoctorPayout"("doctorId", "periodStart", "periodEnd");
CREATE INDEX "DoctorPayout_clinicId_periodEnd_idx" ON "DoctorPayout"("clinicId", "periodEnd");

ALTER TABLE "DoctorPayout" ADD CONSTRAINT "DoctorPayout_clinicId_fkey"
  FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "DoctorPayout" ADD CONSTRAINT "DoctorPayout_doctorId_fkey"
  FOREIGN KEY ("doctorId") REFERENCES "Doctor"("id") ON DELETE CASCADE ON UPDATE CASCADE;
