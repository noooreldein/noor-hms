-- A specimen is a tube. CBC (EDTA) and creatinine (SERUM) are both BLOOD and are
-- two different tubes, so the container is part of what a barcode identifies.
ALTER TABLE "Specimen" ADD COLUMN "container" TEXT;
