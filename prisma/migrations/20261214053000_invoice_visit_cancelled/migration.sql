-- A cancelled visit keeps its invoice, and the invoice says so.
--
-- The cancellation is not a money state: InvoiceStatus keeps answering «is this paid»
-- from the money alone. This column records that the visit the invoice billed was
-- called off, and resolutionKind records what the desk decided about the money.
CREATE TYPE "ResolutionKind" AS ENUM ('VOID', 'CREDIT_NOTE');

ALTER TABLE "Invoice"
  ADD COLUMN "visitCancelledAt" TIMESTAMP(3),
  ADD COLUMN "resolutionKind" "ResolutionKind",
  ADD COLUMN "resolvedAt" TIMESTAMP(3),
  ADD COLUMN "resolvedById" TEXT,
  ADD COLUMN "resolutionNote" TEXT;
