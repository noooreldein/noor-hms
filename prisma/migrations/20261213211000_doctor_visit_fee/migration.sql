-- A doctor can be paid per visit, by percentage of what was collected, or both;
-- a clinic in Egypt usually agrees a small fee per visit plus a share.
ALTER TABLE "Doctor" ADD COLUMN "visitFeeMinor" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "DoctorPayout" ADD COLUMN "visitFeeMinor" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "DoctorPayout" ADD COLUMN "visits" INTEGER NOT NULL DEFAULT 0;
