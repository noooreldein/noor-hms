-- How much of a payer's share its transfers have settled, so an invoice can be
-- called paid when the company paid even though the patient's payment was only
-- their share of it.
ALTER TABLE "Invoice" ADD COLUMN "payerPaidMinor" INTEGER NOT NULL DEFAULT 0;
