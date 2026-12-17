-- A box of samples moving from a branch to the central lab, and the manifest that accounts for it.
CREATE TABLE "LabTransfer" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "fromBranch" TEXT NOT NULL,
    "toLab" TEXT NOT NULL,
    "courier" TEXT,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "packedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "packedByName" TEXT,
    "dispatchedAt" TIMESTAMP(3),
    "arrivedAt" TIMESTAMP(3),
    "notes" TEXT,
    CONSTRAINT "LabTransfer_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "LabTransfer_clinicId_number_key" ON "LabTransfer"("clinicId", "number");
CREATE INDEX "LabTransfer_clinicId_status_packedAt_idx" ON "LabTransfer"("clinicId", "status", "packedAt");

CREATE TABLE "LabTransferItem" (
    "id" TEXT NOT NULL,
    "transferId" TEXT NOT NULL,
    "specimenId" TEXT NOT NULL,
    "barcode" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PACKED',
    "receivedAt" TIMESTAMP(3),
    "reason" TEXT,
    CONSTRAINT "LabTransferItem_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "LabTransferItem_specimenId_key" ON "LabTransferItem"("specimenId");
CREATE INDEX "LabTransferItem_transferId_idx" ON "LabTransferItem"("transferId");
ALTER TABLE "LabTransferItem" ADD CONSTRAINT "LabTransferItem_transferId_fkey" FOREIGN KEY ("transferId") REFERENCES "LabTransfer"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "LabTransferItem" ADD CONSTRAINT "LabTransferItem_specimenId_fkey" FOREIGN KEY ("specimenId") REFERENCES "Specimen"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
