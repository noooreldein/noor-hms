-- Where a result came from, and the analyser's own flag character as received.
ALTER TABLE "LabResult" ADD COLUMN "source" TEXT NOT NULL DEFAULT 'MANUAL';
ALTER TABLE "LabResult" ADD COLUMN "instrumentFlag" TEXT;
