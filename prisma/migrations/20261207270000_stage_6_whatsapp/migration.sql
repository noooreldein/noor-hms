-- AlterTable
ALTER TABLE "Appointment" ADD COLUMN     "reminderError" TEXT,
ADD COLUMN     "reminderSentAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Clinic" ADD COLUMN     "waDisplayName" TEXT,
ADD COLUMN     "waPhoneNumberId" TEXT;

-- AlterTable
ALTER TABLE "WhatsAppLog" ADD COLUMN     "error" TEXT,
ADD COLUMN     "fromPhone" TEXT,
ADD COLUMN     "provider" TEXT,
ADD COLUMN     "providerMessageId" TEXT,
ADD COLUMN     "templateLang" TEXT,
ADD COLUMN     "templateName" TEXT;

-- CreateTable
CREATE TABLE "WhatsAppInbound" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "fromPhone" TEXT NOT NULL,
    "patientId" TEXT,
    "body" TEXT NOT NULL,
    "providerMessageId" TEXT NOT NULL,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "handledAt" TIMESTAMP(3),
    "handledById" TEXT,

    CONSTRAINT "WhatsAppInbound_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "WhatsAppInbound_providerMessageId_key" ON "WhatsAppInbound"("providerMessageId");

-- CreateIndex
CREATE INDEX "WhatsAppInbound_clinicId_receivedAt_idx" ON "WhatsAppInbound"("clinicId", "receivedAt");

-- CreateIndex
CREATE INDEX "WhatsAppInbound_fromPhone_idx" ON "WhatsAppInbound"("fromPhone");

-- CreateIndex
CREATE INDEX "WhatsAppInbound_patientId_idx" ON "WhatsAppInbound"("patientId");

-- CreateIndex
CREATE UNIQUE INDEX "Clinic_waPhoneNumberId_key" ON "Clinic"("waPhoneNumberId");

-- CreateIndex
CREATE INDEX "WhatsAppLog_providerMessageId_idx" ON "WhatsAppLog"("providerMessageId");

