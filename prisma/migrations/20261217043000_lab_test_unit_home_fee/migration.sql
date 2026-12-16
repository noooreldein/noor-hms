-- The unit a test is reported in lives on the test, because the printed result takes its
-- unit from the order line's copy of it rather than from a reference range that may not be
-- the one in play. A home visit is priced on the lab and copied onto the order, so the fee
-- is part of the total from the moment the order is placed.
ALTER TABLE "LabTest" ADD COLUMN "unit" TEXT;
ALTER TABLE "LabOrder" ADD COLUMN "homeFeeMinor" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Clinic" ADD COLUMN "homeCollectionFeeMinor" INTEGER NOT NULL DEFAULT 0;
