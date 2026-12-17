-- A bill records the quote it started from and any discount applied to it, with the reason and
-- the person: a lab that cannot show «خصم 50 ج.م» will edit the total somewhere worse.
ALTER TABLE "LabInvoice" ADD COLUMN "subtotalMinor" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "LabInvoice" ADD COLUMN "discountMinor" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "LabInvoice" ADD COLUMN "discountReason" TEXT;
ALTER TABLE "LabInvoice" ADD COLUMN "discountById" TEXT;
ALTER TABLE "LabInvoice" ADD COLUMN "discountByName" TEXT;
-- existing bills were opened before discounts existed: their quote is their total
UPDATE "LabInvoice" SET "subtotalMinor" = "totalMinor" WHERE "subtotalMinor" = 0;
