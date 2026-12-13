-- One reorder of a live queue; a correction is another row, never an edit.
CREATE TABLE "QueueMove" (
  "id" TEXT NOT NULL,
  "clinicId" TEXT NOT NULL,
  "doctorId" TEXT NOT NULL,
  "dayKey" TEXT NOT NULL,
  "appointmentId" TEXT NOT NULL,
  "patientName" TEXT NOT NULL,
  "movedById" TEXT,
  "movedByName" TEXT NOT NULL,
  "reason" TEXT NOT NULL,
  "fromPosition" INTEGER NOT NULL,
  "toPosition" INTEGER NOT NULL,
  "beforeOrder" JSONB NOT NULL,
  "afterOrder" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "QueueMove_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "QueueMove_clinicId_doctorId_dayKey_createdAt_idx" ON "QueueMove"("clinicId", "doctorId", "dayKey", "createdAt");
