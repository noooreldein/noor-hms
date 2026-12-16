-- Messages prepared for a patient or a doctor, and the named approval behind each one.
CREATE TABLE "LabNotice" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "orderId" TEXT,
    "resultId" TEXT,
    "kind" TEXT NOT NULL DEFAULT 'RESULT_READY',
    "channel" TEXT NOT NULL DEFAULT 'WHATSAPP',
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "body" TEXT NOT NULL,
    "preparedById" TEXT,
    "preparedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "approvedBody" TEXT,
    "cancelledById" TEXT,
    "cancelledAt" TIMESTAMP(3),
    "sentById" TEXT,
    "sentAt" TIMESTAMP(3),
    CONSTRAINT "LabNotice_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "LabNotice_clinicId_status_preparedAt_idx" ON "LabNotice"("clinicId", "status", "preparedAt");
CREATE INDEX "LabNotice_clinicId_patientId_idx" ON "LabNotice"("clinicId", "patientId");
