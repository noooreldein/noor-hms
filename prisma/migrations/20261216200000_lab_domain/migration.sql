-- CreateTable
CREATE TABLE "LabTest" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "nameAr" TEXT NOT NULL,
    "nameEn" TEXT,
    "section" TEXT NOT NULL,
    "specimenType" TEXT NOT NULL DEFAULT 'BLOOD',
    "container" TEXT,
    "turnaroundHours" INTEGER NOT NULL DEFAULT 24,
    "priceMinor" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "LabTest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LabReferenceRange" (
    "id" TEXT NOT NULL,
    "testId" TEXT NOT NULL,
    "sex" TEXT NOT NULL DEFAULT 'ANY',
    "ageFromDays" INTEGER NOT NULL DEFAULT 0,
    "ageToDays" INTEGER,
    "unit" TEXT,
    "low" DOUBLE PRECISION,
    "high" DOUBLE PRECISION,
    "criticalLow" DOUBLE PRECISION,
    "criticalHigh" DOUBLE PRECISION,
    "textValue" TEXT,
    "note" TEXT,

    CONSTRAINT "LabReferenceRange_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LabPackage" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "nameAr" TEXT NOT NULL,
    "nameEn" TEXT,
    "priceMinor" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "LabPackage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LabPackageItem" (
    "id" TEXT NOT NULL,
    "packageId" TEXT NOT NULL,
    "testId" TEXT NOT NULL,

    CONSTRAINT "LabPackageItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LabOrder" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "orderingDoctorId" TEXT,
    "packageId" TEXT,
    "priority" TEXT NOT NULL DEFAULT 'ROUTINE',
    "status" TEXT NOT NULL DEFAULT 'ORDERED',
    "homeCollection" BOOLEAN NOT NULL DEFAULT false,
    "homeAddress" TEXT,
    "homeSlotAt" TIMESTAMP(3),
    "notes" TEXT,
    "totalMinor" INTEGER NOT NULL DEFAULT 0,
    "orderedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "releasedAt" TIMESTAMP(3),
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "LabOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LabOrderLine" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "testId" TEXT NOT NULL,
    "priceMinor" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ORDERED',

    CONSTRAINT "LabOrderLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Specimen" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "barcode" TEXT NOT NULL,
    "specimenType" TEXT NOT NULL DEFAULT 'BLOOD',
    "status" TEXT NOT NULL DEFAULT 'COLLECTED',
    "collectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "collectedBy" TEXT,
    "receivedAt" TIMESTAMP(3),
    "rejectionReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Specimen_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LabResult" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "orderLineId" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "testId" TEXT NOT NULL,
    "specimenId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "valueNumeric" DOUBLE PRECISION,
    "valueText" TEXT,
    "unit" TEXT,
    "flag" TEXT,
    "rangeLow" DOUBLE PRECISION,
    "rangeHigh" DOUBLE PRECISION,
    "previousValue" DOUBLE PRECISION,
    "deltaFlag" BOOLEAN NOT NULL DEFAULT false,
    "comment" TEXT,
    "enteredById" TEXT,
    "enteredAt" TIMESTAMP(3),
    "authorisedById" TEXT,
    "authorisedAt" TIMESTAMP(3),
    "releasedAt" TIMESTAMP(3),
    "replacesId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LabResult_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "LabTest_clinicId_section_active_idx" ON "LabTest"("clinicId", "section", "active");

-- CreateIndex
CREATE UNIQUE INDEX "LabTest_clinicId_code_key" ON "LabTest"("clinicId", "code");

-- CreateIndex
CREATE INDEX "LabReferenceRange_testId_sex_idx" ON "LabReferenceRange"("testId", "sex");

-- CreateIndex
CREATE INDEX "LabPackage_clinicId_active_idx" ON "LabPackage"("clinicId", "active");

-- CreateIndex
CREATE UNIQUE INDEX "LabPackageItem_packageId_testId_key" ON "LabPackageItem"("packageId", "testId");

-- CreateIndex
CREATE INDEX "LabOrder_clinicId_status_orderedAt_idx" ON "LabOrder"("clinicId", "status", "orderedAt");

-- CreateIndex
CREATE INDEX "LabOrder_clinicId_patientId_idx" ON "LabOrder"("clinicId", "patientId");

-- CreateIndex
CREATE INDEX "LabOrderLine_orderId_idx" ON "LabOrderLine"("orderId");

-- CreateIndex
CREATE UNIQUE INDEX "Specimen_barcode_key" ON "Specimen"("barcode");

-- CreateIndex
CREATE INDEX "Specimen_clinicId_status_collectedAt_idx" ON "Specimen"("clinicId", "status", "collectedAt");

-- CreateIndex
CREATE INDEX "Specimen_orderId_idx" ON "Specimen"("orderId");

-- CreateIndex
CREATE UNIQUE INDEX "LabResult_orderLineId_key" ON "LabResult"("orderLineId");

-- CreateIndex
CREATE INDEX "LabResult_clinicId_status_idx" ON "LabResult"("clinicId", "status");

-- CreateIndex
CREATE INDEX "LabResult_patientId_testId_createdAt_idx" ON "LabResult"("patientId", "testId", "createdAt");

-- AddForeignKey
ALTER TABLE "LabReferenceRange" ADD CONSTRAINT "LabReferenceRange_testId_fkey" FOREIGN KEY ("testId") REFERENCES "LabTest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LabPackageItem" ADD CONSTRAINT "LabPackageItem_packageId_fkey" FOREIGN KEY ("packageId") REFERENCES "LabPackage"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LabPackageItem" ADD CONSTRAINT "LabPackageItem_testId_fkey" FOREIGN KEY ("testId") REFERENCES "LabTest"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LabOrder" ADD CONSTRAINT "LabOrder_packageId_fkey" FOREIGN KEY ("packageId") REFERENCES "LabPackage"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LabOrderLine" ADD CONSTRAINT "LabOrderLine_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "LabOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LabOrderLine" ADD CONSTRAINT "LabOrderLine_testId_fkey" FOREIGN KEY ("testId") REFERENCES "LabTest"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Specimen" ADD CONSTRAINT "Specimen_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "LabOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LabResult" ADD CONSTRAINT "LabResult_orderLineId_fkey" FOREIGN KEY ("orderLineId") REFERENCES "LabOrderLine"("id") ON DELETE CASCADE ON UPDATE CASCADE;

