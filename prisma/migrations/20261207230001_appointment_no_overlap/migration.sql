-- Refuse to install the constraint over data that already overlaps, with a
-- message that says what to fix instead of a bare constraint violation.
DO $$
DECLARE conflicts integer;
BEGIN
  SELECT count(*) INTO conflicts FROM (
    SELECT a."doctorId", a."date"
      FROM "Appointment" a
      JOIN "Appointment" b
        ON a."doctorId" = b."doctorId"
       AND a."id" < b."id"
       AND tstzrange(a."date", a."endsAt", '[)') && tstzrange(b."date", b."endsAt", '[)')
     WHERE a."status" <> 'CANCELLED' AND b."status" <> 'CANCELLED'
       AND a."deletedAt" IS NULL AND b."deletedAt" IS NULL
  ) overlapping;

  IF conflicts > 0 THEN
    RAISE EXCEPTION 'Cannot add the appointment overlap constraint: % overlapping active appointments exist. Find them with the query in docs/DEPLOYMENT.md, move or cancel one side of each pair, then re-run the migration.', conflicts;
  END IF;
END $$;

-- Two active appointments for the same doctor can never overlap. Cancelled
-- appointments and walk-ins are outside the constraint, so cancelling frees
-- the slot immediately.
ALTER TABLE "Appointment"
  ADD CONSTRAINT "Appointment_no_overlap"
  EXCLUDE USING gist (
    "doctorId" WITH =,
    tstzrange("date", "endsAt", '[)') WITH &&
  )
  WHERE ("status" <> 'CANCELLED' AND "deletedAt" IS NULL AND "isWalkIn" = false);
