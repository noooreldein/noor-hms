-- The catalogue's history: a change is an event with a date, not an edit that rewrites it.
CREATE TABLE "LabTestChange" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "testId" TEXT NOT NULL,
    "field" TEXT NOT NULL,
    "oldValue" TEXT,
    "newValue" TEXT,
    "effectiveFrom" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reason" TEXT,
    "changedById" TEXT,
    "changedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "LabTestChange_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "LabTestChange_clinicId_testId_effectiveFrom_idx" ON "LabTestChange"("clinicId", "testId", "effectiveFrom");
