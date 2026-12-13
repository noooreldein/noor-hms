-- The desk's manual place in the live queue, and the trace of who moved whom.
ALTER TABLE "Appointment" ADD COLUMN "queueRank" INTEGER;
ALTER TABLE "Appointment" ADD COLUMN "queueMovedBy" TEXT;
ALTER TABLE "Appointment" ADD COLUMN "queueMoveReason" TEXT;
ALTER TABLE "Appointment" ADD COLUMN "queueMovedAt" TIMESTAMPTZ(3);
