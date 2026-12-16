-- The test as it was when the line was ordered: a rename or a unit change must not rewrite
-- a report that was already printed.
ALTER TABLE "LabOrderLine" ADD COLUMN "nameArSnapshot" TEXT;
ALTER TABLE "LabOrderLine" ADD COLUMN "nameEnSnapshot" TEXT;
ALTER TABLE "LabOrderLine" ADD COLUMN "unitSnapshot" TEXT;
