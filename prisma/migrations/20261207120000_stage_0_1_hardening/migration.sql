-- AlterTable
ALTER TABLE "User" ADD COLUMN     "deletedAt" TIMESTAMP(3),
ADD COLUMN     "sessionVersion" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "Patient" ADD COLUMN     "deletedAt" TIMESTAMP(3),
ADD COLUMN     "deletedBy" TEXT;

-- AlterTable
ALTER TABLE "Appointment" ADD COLUMN     "deletedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Prescription" ADD COLUMN     "deletedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Invoice" ADD COLUMN     "deletedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "PatientUser" ADD COLUMN     "emailVerifiedAt" TIMESTAMP(3),
ADD COLUMN     "sessionVersion" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "verifyTokenExp" TIMESTAMP(3),
ADD COLUMN     "verifyTokenHash" TEXT;

-- AlterTable
ALTER TABLE "MedicalAttachment" ADD COLUMN     "deletedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "InvoiceCounter" (
    "clinicId" TEXT NOT NULL,
    "lastNumber" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InvoiceCounter_pkey" PRIMARY KEY ("clinicId")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "actorType" TEXT NOT NULL,
    "actorId" TEXT,
    "actorName" TEXT,
    "action" TEXT NOT NULL,
    "entity" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "patientId" TEXT,
    "before" JSONB,
    "after" JSONB,
    "ip" TEXT,
    "userAgent" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AuditLog_clinicId_createdAt_idx" ON "AuditLog"("clinicId", "createdAt");

-- CreateIndex
CREATE INDEX "AuditLog_entity_entityId_idx" ON "AuditLog"("entity", "entityId");

-- CreateIndex
CREATE INDEX "AuditLog_patientId_createdAt_idx" ON "AuditLog"("patientId", "createdAt");

-- CreateIndex
CREATE INDEX "Patient_clinicId_deletedAt_idx" ON "Patient"("clinicId", "deletedAt");

-- CreateIndex
CREATE INDEX "Appointment_patientId_deletedAt_idx" ON "Appointment"("patientId", "deletedAt");

-- CreateIndex
CREATE INDEX "Prescription_patientId_deletedAt_idx" ON "Prescription"("patientId", "deletedAt");

-- CreateIndex
CREATE INDEX "Invoice_patientId_deletedAt_idx" ON "Invoice"("patientId", "deletedAt");

-- CreateIndex
CREATE INDEX "PatientUser_verifyTokenHash_idx" ON "PatientUser"("verifyTokenHash");

-- CreateIndex
CREATE INDEX "MedicalAttachment_patientId_deletedAt_idx" ON "MedicalAttachment"("patientId", "deletedAt");


-- Backfill the per-clinic invoice counter from numbers already issued, so the
-- next invoice cannot collide with an existing one. Numbers are `INV-...-<digits>`;
-- the trailing digits are the sequence.
INSERT INTO "InvoiceCounter" ("clinicId", "lastNumber", "updatedAt")
SELECT
    "clinicId",
    COALESCE(MAX(CASE WHEN "number" ~ '[0-9]+$' THEN substring("number" from '([0-9]+)$')::int ELSE 0 END), 0),
    CURRENT_TIMESTAMP
FROM "Invoice"
GROUP BY "clinicId"
ON CONFLICT ("clinicId") DO NOTHING;
