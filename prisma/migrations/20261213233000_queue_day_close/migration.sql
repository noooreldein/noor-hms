-- Closing a doctor's day: the only thing that creates a no-show.
ALTER TABLE "Appointment" ADD COLUMN "noShowUndoneAt" TIMESTAMPTZ(3);

CREATE TABLE "QueueDayClose" (
  "id" TEXT NOT NULL,
  "clinicId" TEXT NOT NULL,
  "doctorId" TEXT NOT NULL,
  "dayKey" TEXT NOT NULL,
  "closedById" TEXT,
  "closedByName" TEXT NOT NULL,
  "noShowCount" INTEGER NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "QueueDayClose_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "QueueDayClose_clinicId_doctorId_dayKey_key" ON "QueueDayClose"("clinicId", "doctorId", "dayKey");
