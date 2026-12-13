-- Cash changing hands: the giver's count and the receiver's count, both stored.
CREATE TABLE "CashHandover" (
  "id" TEXT NOT NULL,
  "clinicId" TEXT NOT NULL,
  "dayId" TEXT NOT NULL,
  "giverId" TEXT NOT NULL,
  "receiverId" TEXT NOT NULL,
  "receivedMinor" INTEGER NOT NULL,
  "givenMinor" INTEGER NOT NULL,
  "differenceMinor" INTEGER NOT NULL,
  "note" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CashHandover_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "CashHandover_dayId_key" ON "CashHandover"("dayId");
CREATE INDEX "CashHandover_clinicId_createdAt_idx" ON "CashHandover"("clinicId", "createdAt");
ALTER TABLE "CashHandover" ADD CONSTRAINT "CashHandover_dayId_fkey"
  FOREIGN KEY ("dayId") REFERENCES "CashDay"("id") ON DELETE CASCADE ON UPDATE CASCADE;
