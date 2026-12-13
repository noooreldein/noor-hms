-- The clinic's payment term: how many days after issue an invoice falls due.
ALTER TABLE "Clinic" ADD COLUMN "paymentTermDays" INTEGER NOT NULL DEFAULT 0;
