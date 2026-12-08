-- Stage 9: WhatsApp through the clinic's own number (Baileys), next to Meta.
--
-- Two things change here. A clinic now says which sender it uses, and the fake
-- pairing that only proved a code came back to us is gone: linking a number is
-- done by WhatsApp itself, either with an 8-character pairing code or a QR.
--
-- The session is stored server-side so a restart does not force the clinic to
-- link the number again; the link row is what the settings screen reads.

-- Which sender the clinic chose.
CREATE TYPE "WhatsAppProviderKind" AS ENUM ('NONE', 'META', 'BAILEYS');

ALTER TABLE "Clinic"
  ADD COLUMN "waProvider" "WhatsAppProviderKind" NOT NULL DEFAULT 'NONE',
  ADD COLUMN "waLastError" TEXT;

-- A clinic that already carries a Meta number id was sending through Meta.
UPDATE "Clinic" SET "waProvider" = 'META' WHERE "waPhoneNumberId" IS NOT NULL;

-- The self-pairing columns only ever held a code we generated and mailed back to
-- the same number; nothing reads them now that WhatsApp issues the code.
ALTER TABLE "Clinic"
  DROP COLUMN IF EXISTS "waCodeHash",
  DROP COLUMN IF EXISTS "waCodeExp",
  DROP COLUMN IF EXISTS "waDisplayName";

CREATE TABLE "WhatsAppSession" (
  "clinicId"  TEXT NOT NULL,
  "creds"     TEXT NOT NULL,
  "keys"      TEXT NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "WhatsAppSession_pkey" PRIMARY KEY ("clinicId")
);

CREATE TABLE "WhatsAppLink" (
  "clinicId"    TEXT NOT NULL,
  "phone"       TEXT,
  "status"      TEXT NOT NULL DEFAULT 'IDLE',
  "pairingCode" TEXT,
  "qr"          TEXT,
  "error"       TEXT,
  "updatedAt"   TIMESTAMP(3) NOT NULL,
  CONSTRAINT "WhatsAppLink_pkey" PRIMARY KEY ("clinicId")
);
