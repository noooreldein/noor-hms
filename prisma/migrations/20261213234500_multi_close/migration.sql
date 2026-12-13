-- A day can be closed more than once: the second close takes the slots that
-- passed after the first, so nothing is stranded as «متأخر» forever.
DROP INDEX IF EXISTS "QueueDayClose_clinicId_doctorId_dayKey_key";
CREATE INDEX "QueueDayClose_clinicId_doctorId_dayKey_createdAt_idx" ON "QueueDayClose"("clinicId", "doctorId", "dayKey", "createdAt");
