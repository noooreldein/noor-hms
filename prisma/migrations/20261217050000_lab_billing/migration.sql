-- A bill for an order, and the money received against it. The invoice is created with the order
-- and carries the order's total; the payments are the source of truth for what was collected.
CREATE TABLE "LabInvoice" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "totalMinor" INTEGER NOT NULL,
    "patientShareMinor" INTEGER NOT NULL,
    "payerShareMinor" INTEGER NOT NULL DEFAULT 0,
    "payerId" TEXT,
    "payerName" TEXT,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "settledAt" TIMESTAMP(3),
    "voidedAt" TIMESTAMP(3),
    "voidReason" TEXT,
    CONSTRAINT "LabInvoice_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "LabInvoice_orderId_key" ON "LabInvoice"("orderId");
CREATE UNIQUE INDEX "LabInvoice_clinicId_number_key" ON "LabInvoice"("clinicId", "number");
CREATE INDEX "LabInvoice_clinicId_status_issuedAt_idx" ON "LabInvoice"("clinicId", "status", "issuedAt");
CREATE INDEX "LabInvoice_clinicId_patientId_idx" ON "LabInvoice"("clinicId", "patientId");
ALTER TABLE "LabInvoice" ADD CONSTRAINT "LabInvoice_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "LabOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "LabInvoice" ADD CONSTRAINT "LabInvoice_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "LabPayment" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "invoiceId" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "receiptNo" TEXT NOT NULL,
    "amountMinor" INTEGER NOT NULL,
    "method" TEXT NOT NULL DEFAULT 'CASH',
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "receivedById" TEXT,
    "receivedByName" TEXT,
    "note" TEXT,
    CONSTRAINT "LabPayment_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "LabPayment_clinicId_receiptNo_key" ON "LabPayment"("clinicId", "receiptNo");
CREATE INDEX "LabPayment_clinicId_receivedAt_idx" ON "LabPayment"("clinicId", "receivedAt");
CREATE INDEX "LabPayment_invoiceId_idx" ON "LabPayment"("invoiceId");
ALTER TABLE "LabPayment" ADD CONSTRAINT "LabPayment_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "LabInvoice"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "LabPayment" ADD CONSTRAINT "LabPayment_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE CASCADE ON UPDATE CASCADE;
