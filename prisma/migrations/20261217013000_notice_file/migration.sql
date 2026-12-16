-- The notice carries the printed report itself, and the approval binds its bytes.
ALTER TABLE "LabNotice" ADD COLUMN "filePath" TEXT;
ALTER TABLE "LabNotice" ADD COLUMN "fileHash" TEXT;
ALTER TABLE "LabNotice" ADD COLUMN "fileBytes" INTEGER;
ALTER TABLE "LabNotice" ADD COLUMN "approvedHash" TEXT;
