-- A visit note carried no date of its own, so every screen printed the row's insertion
-- time. The seed proved what that means: three notes stamped «14/12/2026 04:19» beside a
-- visit history spanning 04/12 to 19/12, because all three were written in the same
-- second by the seed. A note stamped with the wrong day is a record that lies, which is
-- worse than a blank field.
ALTER TABLE "VisitNote" ADD COLUMN "noteDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- Existing rows: the clinical date is the appointment's date when the note has one.
UPDATE "VisitNote" v
   SET "noteDate" = a."date"
  FROM "Appointment" a
 WHERE v."appointmentId" = a."id";
