-- A home visit is its own object: who goes, when, where, and what happened.
CREATE TABLE "LabCollectionVisit" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'REQUESTED',
    "windowStart" TIMESTAMP(3) NOT NULL,
    "windowEnd" TIMESTAMP(3) NOT NULL,
    "address" TEXT NOT NULL,
    "phone" TEXT,
    "collectorId" TEXT,
    "collectorName" TEXT,
    "routeOrder" INTEGER,
    "assignedAt" TIMESTAMP(3),
    "collectedAt" TIMESTAMP(3),
    "receivedAt" TIMESTAMP(3),
    "missedAt" TIMESTAMP(3),
    "missedReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "LabCollectionVisit_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "LabCollectionVisit_orderId_key" ON "LabCollectionVisit"("orderId");
CREATE INDEX "LabCollectionVisit_clinicId_status_windowStart_idx" ON "LabCollectionVisit"("clinicId", "status", "windowStart");
CREATE INDEX "LabCollectionVisit_clinicId_collectorName_windowStart_idx" ON "LabCollectionVisit"("clinicId", "collectorName", "windowStart");
CREATE INDEX "LabCollectionVisit_clinicId_patientId_idx" ON "LabCollectionVisit"("clinicId", "patientId");
ALTER TABLE "LabCollectionVisit" ADD CONSTRAINT "LabCollectionVisit_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "LabOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "LabCollectionVisit" ADD CONSTRAINT "LabCollectionVisit_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE CASCADE ON UPDATE CASCADE;
