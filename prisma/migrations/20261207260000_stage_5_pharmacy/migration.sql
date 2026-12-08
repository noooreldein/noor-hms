-- CreateEnum
CREATE TYPE "StockReason" AS ENUM ('PURCHASE', 'DISPENSE', 'RETURN', 'ADJUSTMENT', 'EXPIRED', 'DAMAGE');

-- AlterTable
ALTER TABLE "Medicine" ADD COLUMN     "expiryDate" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "StockMovement" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "medicineId" TEXT NOT NULL,
    "delta" INTEGER NOT NULL,
    "balanceAfter" INTEGER NOT NULL,
    "reason" "StockReason" NOT NULL,
    "note" TEXT,
    "dispenseId" TEXT,
    "prescriptionId" TEXT,
    "userId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StockMovement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Dispense" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "doctorId" TEXT,
    "prescriptionId" TEXT,
    "totalMinor" INTEGER NOT NULL DEFAULT 0,
    "note" TEXT,
    "dispensedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "voidedAt" TIMESTAMP(3),
    "voidedById" TEXT,
    "voidReason" TEXT,
    "appointmentId" TEXT,

    CONSTRAINT "Dispense_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DispenseLine" (
    "id" TEXT NOT NULL,
    "dispenseId" TEXT NOT NULL,
    "medicineId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "qty" INTEGER NOT NULL,
    "unitPriceMinor" INTEGER NOT NULL,
    "totalMinor" INTEGER NOT NULL,

    CONSTRAINT "DispenseLine_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "StockMovement_clinicId_createdAt_idx" ON "StockMovement"("clinicId", "createdAt");

-- CreateIndex
CREATE INDEX "StockMovement_medicineId_createdAt_idx" ON "StockMovement"("medicineId", "createdAt");

-- CreateIndex
CREATE INDEX "Dispense_clinicId_createdAt_idx" ON "Dispense"("clinicId", "createdAt");

-- CreateIndex
CREATE INDEX "Dispense_patientId_idx" ON "Dispense"("patientId");

-- CreateIndex
CREATE INDEX "DispenseLine_dispenseId_idx" ON "DispenseLine"("dispenseId");

-- AddForeignKey
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_medicineId_fkey" FOREIGN KEY ("medicineId") REFERENCES "Medicine"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_dispenseId_fkey" FOREIGN KEY ("dispenseId") REFERENCES "Dispense"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Dispense" ADD CONSTRAINT "Dispense_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Dispense" ADD CONSTRAINT "Dispense_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Dispense" ADD CONSTRAINT "Dispense_doctorId_fkey" FOREIGN KEY ("doctorId") REFERENCES "Doctor"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Dispense" ADD CONSTRAINT "Dispense_prescriptionId_fkey" FOREIGN KEY ("prescriptionId") REFERENCES "Prescription"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Dispense" ADD CONSTRAINT "Dispense_appointmentId_fkey" FOREIGN KEY ("appointmentId") REFERENCES "Appointment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DispenseLine" ADD CONSTRAINT "DispenseLine_dispenseId_fkey" FOREIGN KEY ("dispenseId") REFERENCES "Dispense"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DispenseLine" ADD CONSTRAINT "DispenseLine_medicineId_fkey" FOREIGN KEY ("medicineId") REFERENCES "Medicine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- What the database itself guarantees about the pharmacy shelf.
-- ---------------------------------------------------------------------------

-- A shelf count can never go below zero, whatever code path writes it.
ALTER TABLE "Medicine" ADD CONSTRAINT "Medicine_stock_non_negative" CHECK ("stock" >= 0);

-- A movement is a real change, and the running balance it records is real too.
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_delta_not_zero" CHECK ("delta" <> 0);
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_balance_non_negative" CHECK ("balanceAfter" >= 0);

-- A dispense line is a positive quantity at a real price, and its total is the
-- product of the two: the printed paper cannot disagree with the arithmetic.
ALTER TABLE "DispenseLine" ADD CONSTRAINT "DispenseLine_qty_positive" CHECK ("qty" > 0);
ALTER TABLE "DispenseLine" ADD CONSTRAINT "DispenseLine_price_non_negative" CHECK ("unitPriceMinor" >= 0);
ALTER TABLE "DispenseLine" ADD CONSTRAINT "DispenseLine_total_matches" CHECK ("totalMinor" = "qty" * "unitPriceMinor");
ALTER TABLE "Dispense" ADD CONSTRAINT "Dispense_total_non_negative" CHECK ("totalMinor" >= 0);

-- ---------------------------------------------------------------------------
-- Opening balances.
--
-- Medicines that already had stock on the shelf when this migration ran get one
-- ADJUSTMENT row so their history explains the count instead of starting at a
-- number with nothing behind it. Without this the first dispense would leave a
-- balance the movement list could not account for.
-- ---------------------------------------------------------------------------
INSERT INTO "StockMovement" ("id", "clinicId", "medicineId", "delta", "balanceAfter", "reason", "note", "createdAt")
SELECT 'opening_' || "id", "clinicId", "id", "stock", "stock", 'ADJUSTMENT',
       'رصيد افتتاحي — قبل تفعيل سجل حركة المخزون', CURRENT_TIMESTAMP
FROM "Medicine"
WHERE "stock" <> 0;
