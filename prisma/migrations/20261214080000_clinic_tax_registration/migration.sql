-- The registration number a clinic prints on its documents. Optional: a clinic without one
-- still invoices, and both sheets print nothing rather than a placeholder.
ALTER TABLE "Clinic" ADD COLUMN "taxRegistrationNumber" TEXT;
