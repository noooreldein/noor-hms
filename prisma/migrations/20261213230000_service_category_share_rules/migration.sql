-- A billable thing has a category, an invoice line points at the service it
-- bills, and a doctor can price a category differently from his default.
ALTER TABLE "Service" ADD COLUMN "category" TEXT NOT NULL DEFAULT 'CONSULTATION';

ALTER TABLE "InvoiceLine" ADD COLUMN "serviceId" TEXT;
CREATE INDEX "InvoiceLine_serviceId_idx" ON "InvoiceLine"("serviceId");
ALTER TABLE "InvoiceLine" ADD CONSTRAINT "InvoiceLine_serviceId_fkey"
  FOREIGN KEY ("serviceId") REFERENCES "Service"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "DoctorShareRule" (
  "id" TEXT NOT NULL,
  "clinicId" TEXT NOT NULL,
  "doctorId" TEXT NOT NULL,
  "category" TEXT NOT NULL,
  "shareBp" INTEGER,
  "visitFeeMinor" INTEGER,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "DoctorShareRule_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "DoctorShareRule_doctorId_category_key" ON "DoctorShareRule"("doctorId", "category");
ALTER TABLE "DoctorShareRule" ADD CONSTRAINT "DoctorShareRule_doctorId_fkey"
  FOREIGN KEY ("doctorId") REFERENCES "Doctor"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "DoctorPayout" ADD COLUMN "breakdown" JSONB;
