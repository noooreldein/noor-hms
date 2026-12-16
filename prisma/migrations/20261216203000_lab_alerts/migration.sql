-- CreateTable
CREATE TABLE "LabAlert" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "resultId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "testId" TEXT NOT NULL,
    "flag" TEXT NOT NULL,
    "valueText" TEXT,
    "doctorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "acknowledgedById" TEXT,
    "acknowledgedAt" TIMESTAMP(3),
    "acknowledgedChannel" TEXT,
    "acknowledgedNote" TEXT,

    CONSTRAINT "LabAlert_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "LabAlert_clinicId_acknowledgedAt_idx" ON "LabAlert"("clinicId", "acknowledgedAt");

-- CreateIndex
CREATE INDEX "LabAlert_resultId_idx" ON "LabAlert"("resultId");

-- CreateIndex
CREATE INDEX "LabAlert_clinicId_createdAt_idx" ON "LabAlert"("clinicId", "createdAt");

