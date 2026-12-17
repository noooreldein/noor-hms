-- A label can exist before the sample does: a home collector prints the tube label before the
-- door, so a specimen row in the LABELLED state has no collection time yet.
ALTER TABLE "Specimen" ALTER COLUMN "collectedAt" DROP NOT NULL;
