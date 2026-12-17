-- A place for tax before the e-invoice rules reach the lab: the receipt prints a tax line when it
-- is not zero, so the document does not have to be reshaped later.
ALTER TABLE "LabInvoice" ADD COLUMN "taxMinor" INTEGER NOT NULL DEFAULT 0;
