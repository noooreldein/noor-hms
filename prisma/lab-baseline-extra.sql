-- What the clinic's migrations do in raw SQL that Prisma's schema cannot
-- express, for the lab edition's baseline.
--
-- The clinic keeps these inside its own migration history. The lab edition has
-- no history yet (nothing is installed), so its baseline is generated from the
-- lab schema — and Prisma can only generate what it can model. This file is the
-- rest: the two guarantees that live in PostgreSQL itself.

-- Two active appointments for the same doctor can never overlap. Cancelled
-- appointments and walk-ins are outside it, so cancelling frees the slot.
ALTER TABLE "Appointment"
  ADD CONSTRAINT "Appointment_no_overlap"
  EXCLUDE USING gist (
    "doctorId" WITH =,
    tstzrange("date", "endsAt", '[)') WITH &&
  )
  WHERE ("status" <> 'CANCELLED' AND "deletedAt" IS NULL AND "isWalkIn" = false);

-- A national ID is unique per clinic among live patients only: a deleted
-- patient's ID must be free to register again.
CREATE UNIQUE INDEX "Patient_clinicId_nationalId_live_key"
  ON "Patient" ("clinicId", "nationalId")
  WHERE "nationalId" IS NOT NULL AND "deletedAt" IS NULL;
