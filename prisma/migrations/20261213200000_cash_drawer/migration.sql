-- The clinic's cash drawer: one point per cash point, one row per point per
-- business day. The expected figure is never stored; it is summed from the
-- payments that were taken in cash, so a count can never be compared against a
-- number that was written down and then went stale.
CREATE TABLE "CashPoint" (
  "id" TEXT NOT NULL,
  "clinicId" TEXT NOT NULL,
  "key" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "userId" TEXT,
  "name" TEXT NOT NULL,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CashPoint_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CashPoint_clinicId_key_key" ON "CashPoint"("clinicId", "key");

ALTER TABLE "CashPoint" ADD CONSTRAINT "CashPoint_clinicId_fkey"
  FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "CashDay" (
  "id" TEXT NOT NULL,
  "clinicId" TEXT NOT NULL,
  "pointId" TEXT NOT NULL,
  "businessDay" DATE NOT NULL,
  "openingFloatMinor" INTEGER NOT NULL DEFAULT 0,
  "countedMinor" INTEGER,
  "handoverMinor" INTEGER,
  "differenceMinor" INTEGER,
  "note" TEXT,
  "status" TEXT NOT NULL DEFAULT 'open',
  "openedById" TEXT,
  "closedById" TEXT,
  "openedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "closedAt" TIMESTAMP(3),
  CONSTRAINT "CashDay_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CashDay_pointId_businessDay_key" ON "CashDay"("pointId", "businessDay");
CREATE INDEX "CashDay_clinicId_businessDay_idx" ON "CashDay"("clinicId", "businessDay");

ALTER TABLE "CashDay" ADD CONSTRAINT "CashDay_pointId_fkey"
  FOREIGN KEY ("pointId") REFERENCES "CashPoint"("id") ON DELETE CASCADE ON UPDATE CASCADE;
