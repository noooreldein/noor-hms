-- A credit note reverses part or all of an invoice, and it is a document: its own numbered
-- series, its own tax figures, its own reason. The invoice keeps its status and its
-- payments; creditedMinor is the cached sum the invoice reads.
CREATE TYPE "CreditNoteReason" AS ENUM ('CANCELLED_VISIT', 'WRONG_AMOUNT', 'DUPLICATE', 'OTHER');

ALTER TABLE "Invoice" ADD COLUMN "creditedMinor" INTEGER NOT NULL DEFAULT 0;

CREATE TABLE "CreditNoteCounter" (
    "clinicId" TEXT NOT NULL,
    "lastNumber" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "CreditNoteCounter_pkey" PRIMARY KEY ("clinicId")
);

CREATE TABLE "CreditNote" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "invoiceId" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "payerId" TEXT,
    "number" TEXT NOT NULL,
    "reason" "CreditNoteReason" NOT NULL,
    "reasonNote" TEXT,
    "amountMinor" INTEGER NOT NULL,
    "subtotalMinor" INTEGER NOT NULL DEFAULT 0,
    "taxMinor" INTEGER NOT NULL DEFAULT 0,
    "taxBp" INTEGER NOT NULL DEFAULT 0,
    "totalMinor" INTEGER NOT NULL DEFAULT 0,
    "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "issuedById" TEXT,
    "deletedAt" TIMESTAMP(3),
    CONSTRAINT "CreditNote_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CreditNote_clinicId_number_key" ON "CreditNote"("clinicId", "number");
CREATE INDEX "CreditNote_clinicId_invoiceId_idx" ON "CreditNote"("clinicId", "invoiceId");

ALTER TABLE "CreditNoteCounter" ADD CONSTRAINT "CreditNoteCounter_clinicId_fkey"
  FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CreditNote" ADD CONSTRAINT "CreditNote_clinicId_fkey"
  FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CreditNote" ADD CONSTRAINT "CreditNote_invoiceId_fkey"
  FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CreditNote" ADD CONSTRAINT "CreditNote_patientId_fkey"
  FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CreditNote" ADD CONSTRAINT "CreditNote_payerId_fkey"
  FOREIGN KEY ("payerId") REFERENCES "Payer"("id") ON DELETE SET NULL ON UPDATE CASCADE;
