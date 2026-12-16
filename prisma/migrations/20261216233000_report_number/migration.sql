-- The report number a patient quotes on the phone, and the digit style the lab prints.
ALTER TABLE "Clinic" ADD COLUMN "numeralStyle" TEXT NOT NULL DEFAULT 'LATIN';
ALTER TABLE "LabOrder" ADD COLUMN "reportNo" INTEGER;
CREATE UNIQUE INDEX "LabOrder_clinicId_reportNo_key" ON "LabOrder"("clinicId", "reportNo");
