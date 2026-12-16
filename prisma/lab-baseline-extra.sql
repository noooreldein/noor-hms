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
-- Money is never negative, and the parts always add up to the total. The clinic
-- keeps these in its stage-4 migration; a lab takes payment for tests, so it needs
-- the same last line of defence. The Medicine constraint is left out: the lab
-- edition has no shelf.
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_money_nonnegative"
  CHECK ("subtotalMinor" >= 0 AND "discountMinor" >= 0 AND "taxMinor" >= 0
         AND "totalMinor" >= 0 AND "paidMinor" >= 0);
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_total_is_parts"
  CHECK ("totalMinor" = "subtotalMinor" - "discountMinor" + "taxMinor");
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_paid_within_total"
  CHECK ("paidMinor" <= "totalMinor");
ALTER TABLE "InvoiceLine" ADD CONSTRAINT "InvoiceLine_money_nonnegative"
  CHECK ("qty" >= 0 AND "unitMinor" >= 0 AND "lineTotalMinor" >= 0);
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_amount_positive"
  CHECK ("amountMinor" > 0);
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_change_nonnegative"
  CHECK ("changeMinor" IS NULL OR "changeMinor" >= 0);
