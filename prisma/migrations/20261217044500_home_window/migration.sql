-- A home visit is sold as a window (9 to 11), which is what a collector's route is built from.
ALTER TABLE "LabOrder" ADD COLUMN "homeSlotEndAt" TIMESTAMP(3);
