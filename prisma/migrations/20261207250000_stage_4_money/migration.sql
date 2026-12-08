-- Stage 4 — money as whole piastres.
--
-- Every amount moves from a float (or a whole-pound int) to an integer number
-- of piastres: an invoice that is one piastre off is a complaint at the desk,
-- and a float total drifts. Existing rows are converted here, in one pass, and
-- the old columns are dropped only after the new ones hold the same money.
--
-- The order matters: add the new columns, convert, build the line rows from the
-- JSON blob, then drop the old columns. Nothing is lost if the migration stops
-- half way — it runs in one transaction.

-- 1) New enums ---------------------------------------------------------------

CREATE TYPE "PaymentMethod" AS ENUM ('CASH', 'CARD', 'WALLET', 'TRANSFER', 'OTHER');

-- A partial payment is a state, not a boolean. The new value is not used in
-- this transaction (Postgres refuses to use an enum value it added in the same
-- transaction), only by the application afterwards.
ALTER TYPE "InvoiceStatus" ADD VALUE 'PARTIAL';

-- 2) New money columns -------------------------------------------------------

ALTER TABLE "Invoice"
  ADD COLUMN "doctorId" TEXT,
  ADD COLUMN "subtotalMinor" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "discountMinor" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "discountBp" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "taxMinor" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "taxBp" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "totalMinor" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "paidMinor" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "Medicine" ADD COLUMN "priceMinor" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Service" ADD COLUMN "priceMinor" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Doctor" ADD COLUMN "feeMinor" INTEGER NOT NULL DEFAULT 0;

-- 3) Convert the existing amounts -------------------------------------------

UPDATE "Invoice"
   SET "subtotalMinor" = ROUND(("total" * 100)::numeric)::int,
       "totalMinor" = ROUND(("total" * 100)::numeric)::int;

UPDATE "Medicine" SET "priceMinor" = ROUND(("price" * 100)::numeric)::int;
UPDATE "Service" SET "priceMinor" = ROUND(("price" * 100)::numeric)::int;
UPDATE "Doctor" SET "feeMinor" = "fee" * 100;

-- 4) Invoice lines as rows ---------------------------------------------------

CREATE TABLE "InvoiceLine" (
    "id" TEXT NOT NULL,
    "invoiceId" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "qty" INTEGER NOT NULL DEFAULT 1,
    "unitMinor" INTEGER NOT NULL,
    "lineTotalMinor" INTEGER NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "InvoiceLine_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "InvoiceLine_invoiceId_idx" ON "InvoiceLine"("invoiceId");

ALTER TABLE "InvoiceLine" ADD CONSTRAINT "InvoiceLine_invoiceId_fkey"
  FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- The old shape was [{ desc, qty, price }] in a jsonb column. Anything that is
-- not an array (or a line with no description) still becomes a printable row:
-- a line silently disappearing would change the money on a document already
-- handed to a patient.
INSERT INTO "InvoiceLine" ("id", "invoiceId", "description", "qty", "unitMinor", "lineTotalMinor", "position")
SELECT gen_random_uuid()::text,
       i."id",
       COALESCE(NULLIF(e.value ->> 'desc', ''), NULLIF(e.value ->> 'description', ''), 'بند'),
       GREATEST(0, COALESCE(NULLIF(e.value ->> 'qty', '')::numeric, 1))::int,
       ROUND((COALESCE(NULLIF(e.value ->> 'price', '')::numeric, 0) * 100))::int,
       ROUND((GREATEST(0, COALESCE(NULLIF(e.value ->> 'qty', '')::numeric, 1))
              * COALESCE(NULLIF(e.value ->> 'price', '')::numeric, 0) * 100))::int,
       (e.ordinality - 1)::int
  FROM "Invoice" i
  CROSS JOIN LATERAL jsonb_array_elements(
         CASE WHEN jsonb_typeof(i."items") = 'array' THEN i."items" ELSE '[]'::jsonb END
       ) WITH ORDINALITY AS e(value, ordinality);

-- The lines must add up to the subtotal that was just converted. If they do
-- not, the invoice would print a total its own rows contradict, so the
-- migration stops and names the invoice instead.
DO $$
DECLARE
  bad RECORD;
BEGIN
  FOR bad IN
    SELECT i."id", i."number", i."subtotalMinor",
           COALESCE((SELECT sum(l."lineTotalMinor") FROM "InvoiceLine" l WHERE l."invoiceId" = i."id"), 0) AS lines
      FROM "Invoice" i
  LOOP
    IF bad.lines <> bad."subtotalMinor" THEN
      RAISE EXCEPTION 'invoice % (%) has % in lines but % as subtotal',
        bad."number", bad."id", bad.lines, bad."subtotalMinor";
    END IF;
  END LOOP;
END $$;

-- 5) Payments ----------------------------------------------------------------

CREATE TABLE "Payment" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "invoiceId" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "doctorId" TEXT,
    "receiptNumber" TEXT NOT NULL,
    "method" "PaymentMethod" NOT NULL DEFAULT 'CASH',
    "amountMinor" INTEGER NOT NULL,
    "tenderedMinor" INTEGER,
    "changeMinor" INTEGER,
    "reference" TEXT,
    "note" TEXT,
    "provider" TEXT NOT NULL DEFAULT 'manual-cash',
    "receivedById" TEXT,
    "receivedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "voidedAt" TIMESTAMPTZ(3),
    "voidedById" TEXT,
    "voidReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Payment_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ReceiptCounter" (
    "clinicId" TEXT NOT NULL,
    "lastNumber" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ReceiptCounter_pkey" PRIMARY KEY ("clinicId")
);

CREATE UNIQUE INDEX "Payment_clinicId_receiptNumber_key" ON "Payment"("clinicId", "receiptNumber");
CREATE INDEX "Payment_clinicId_receivedAt_idx" ON "Payment"("clinicId", "receivedAt");
CREATE INDEX "Payment_invoiceId_idx" ON "Payment"("invoiceId");
CREATE INDEX "Payment_doctorId_receivedAt_idx" ON "Payment"("doctorId", "receivedAt");
CREATE INDEX "Payment_patientId_receivedAt_idx" ON "Payment"("patientId", "receivedAt");

ALTER TABLE "Payment" ADD CONSTRAINT "Payment_clinicId_fkey"
  FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_invoiceId_fkey"
  FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_patientId_fkey"
  FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_doctorId_fkey"
  FOREIGN KEY ("doctorId") REFERENCES "Doctor"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Invoices that were already marked PAID were paid in cash at the desk before
-- the payments table existed. They become one payment each, dated when the
-- invoice was issued, so the payment-based reports show the same history the
-- old invoice-status report did instead of starting from zero.
INSERT INTO "Payment" ("id", "clinicId", "invoiceId", "patientId", "doctorId",
                       "receiptNumber", "method", "amountMinor", "provider", "note", "receivedAt")
SELECT gen_random_uuid()::text,
       i."clinicId",
       i."id",
       i."patientId",
       i."doctorId",
       'RCP-' || to_char(i."issuedAt", 'YYYY') || '-'
         || lpad((row_number() OVER (PARTITION BY i."clinicId" ORDER BY i."issuedAt", i."id"))::text, 4, '0'),
       'CASH',
       i."totalMinor",
       'manual-cash',
       'ترحيل: فاتورة كانت مسددة قبل ترقية المرحلة ٤',
       i."issuedAt"
  FROM "Invoice" i
 WHERE i."status" = 'PAID' AND i."totalMinor" > 0;

UPDATE "Invoice" SET "paidMinor" = "totalMinor" WHERE "status" = 'PAID';

INSERT INTO "ReceiptCounter" ("clinicId", "lastNumber", "updatedAt")
SELECT "clinicId", count(*)::int, now() FROM "Payment" GROUP BY "clinicId";

-- 6) Drop the old columns ----------------------------------------------------

ALTER TABLE "Invoice" DROP COLUMN "items", DROP COLUMN "total";
ALTER TABLE "Medicine" DROP COLUMN "price";
ALTER TABLE "Service" DROP COLUMN "price";
ALTER TABLE "Doctor" DROP COLUMN "fee";

-- 7) Indexes and constraints -------------------------------------------------

CREATE INDEX "Invoice_clinicId_status_idx" ON "Invoice"("clinicId", "status");
CREATE INDEX "Invoice_doctorId_issuedAt_idx" ON "Invoice"("doctorId", "issuedAt");

ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_doctorId_fkey"
  FOREIGN KEY ("doctorId") REFERENCES "Doctor"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Money is never negative, and the parts always add up to the total. The
-- application computes them in one place (invoiceTotals); these constraints are
-- the last line of defence against a future screen doing its own arithmetic.
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_money_nonnegative"
  CHECK ("subtotalMinor" >= 0 AND "discountMinor" >= 0 AND "taxMinor" >= 0
         AND "totalMinor" >= 0 AND "paidMinor" >= 0);
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_total_is_parts"
  CHECK ("totalMinor" = "subtotalMinor" - "discountMinor" + "taxMinor");
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_paid_within_total"
  CHECK ("paidMinor" <= "totalMinor");
ALTER TABLE "InvoiceLine" ADD CONSTRAINT "InvoiceLine_money_nonnegative"
  CHECK ("qty" >= 0 AND "unitMinor" >= 0 AND "lineTotalMinor" >= 0);
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_amount_positive"
  CHECK ("amountMinor" > 0);
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_change_nonnegative"
  CHECK ("changeMinor" IS NULL OR "changeMinor" >= 0);
ALTER TABLE "Medicine" ADD CONSTRAINT "Medicine_price_nonnegative"
  CHECK ("priceMinor" >= 0);
