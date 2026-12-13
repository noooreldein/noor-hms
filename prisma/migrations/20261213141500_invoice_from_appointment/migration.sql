-- An invoice belongs to one visit: the day list can tell a finished visit that
-- has been billed from one reception still has to raise, and a visit can never
-- be billed twice.
ALTER TABLE "Invoice" ADD COLUMN "appointmentId" TEXT;

CREATE UNIQUE INDEX "Invoice_appointmentId_key" ON "Invoice"("appointmentId");

ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_appointmentId_fkey"
  FOREIGN KEY ("appointmentId") REFERENCES "Appointment"("id") ON DELETE SET NULL ON UPDATE CASCADE;
