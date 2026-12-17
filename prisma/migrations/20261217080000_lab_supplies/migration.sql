-- What the bench consumes, the lots on the shelf, and the ledger that moves them.
CREATE TABLE "LabSupply" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "nameAr" TEXT NOT NULL,
    "nameEn" TEXT,
    "category" TEXT NOT NULL DEFAULT 'REAGENT',
    "unit" TEXT NOT NULL DEFAULT 'علبة',
    "supplier" TEXT,
    "reorderAt" INTEGER NOT NULL DEFAULT 0,
    "notes" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "LabSupply_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "LabSupply_clinicId_code_key" ON "LabSupply"("clinicId", "code");
CREATE INDEX "LabSupply_clinicId_active_nameAr_idx" ON "LabSupply"("clinicId", "active", "nameAr");

CREATE TABLE "LabSupplyLot" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "supplyId" TEXT NOT NULL,
    "lotNo" TEXT NOT NULL,
    "expiresOn" TIMESTAMP(3),
    "receivedOn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "onHand" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "LabSupplyLot_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "LabSupplyLot_supplyId_lotNo_key" ON "LabSupplyLot"("supplyId", "lotNo");
CREATE INDEX "LabSupplyLot_clinicId_expiresOn_idx" ON "LabSupplyLot"("clinicId", "expiresOn");
ALTER TABLE "LabSupplyLot" ADD CONSTRAINT "LabSupplyLot_supplyId_fkey" FOREIGN KEY ("supplyId") REFERENCES "LabSupply"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "LabSupplyMovement" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "lotId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "onHandAfter" INTEGER NOT NULL,
    "byName" TEXT,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "note" TEXT,
    CONSTRAINT "LabSupplyMovement_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "LabSupplyMovement_clinicId_at_idx" ON "LabSupplyMovement"("clinicId", "at");
CREATE INDEX "LabSupplyMovement_lotId_at_idx" ON "LabSupplyMovement"("lotId", "at");
ALTER TABLE "LabSupplyMovement" ADD CONSTRAINT "LabSupplyMovement_lotId_fkey" FOREIGN KEY ("lotId") REFERENCES "LabSupplyLot"("id") ON DELETE CASCADE ON UPDATE CASCADE;
