-- A company or insurer that owes part of the bill, and the split stored on the
-- invoice at the moment it is raised.
CREATE TABLE "Payer" (
  "id" TEXT NOT NULL,
  "clinicId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "kind" TEXT NOT NULL DEFAULT 'COMPANY',
  "contactPhone" TEXT,
  "contractRef" TEXT,
  "coverageBp" INTEGER NOT NULL DEFAULT 0,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Payer_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "Payer_clinicId_name_idx" ON "Payer"("clinicId", "name");
ALTER TABLE "Payer" ADD CONSTRAINT "Payer_clinicId_fkey"
  FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "PayerPayment" (
  "id" TEXT NOT NULL,
  "clinicId" TEXT NOT NULL,
  "payerId" TEXT NOT NULL,
  "amountMinor" INTEGER NOT NULL,
  "method" TEXT NOT NULL DEFAULT 'TRANSFER',
  "reference" TEXT,
  "note" TEXT,
  "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdById" TEXT,
  CONSTRAINT "PayerPayment_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "PayerPayment_clinicId_receivedAt_idx" ON "PayerPayment"("clinicId", "receivedAt");
ALTER TABLE "PayerPayment" ADD CONSTRAINT "PayerPayment_payerId_fkey"
  FOREIGN KEY ("payerId") REFERENCES "Payer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Invoice" ADD COLUMN "payerId" TEXT;
ALTER TABLE "Invoice" ADD COLUMN "payerShareMinor" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Invoice" ADD COLUMN "patientShareMinor" INTEGER NOT NULL DEFAULT 0;
CREATE INDEX "Invoice_payerId_idx" ON "Invoice"("payerId");
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_payerId_fkey"
  FOREIGN KEY ("payerId") REFERENCES "Payer"("id") ON DELETE SET NULL ON UPDATE CASCADE;
