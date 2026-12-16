-- A lab's sections are its own data, with the Arabic name the bench actually says.
CREATE TABLE "LabSection" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "nameAr" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "LabSection_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "LabSection_clinicId_code_key" ON "LabSection"("clinicId", "code");
CREATE INDEX "LabSection_clinicId_active_idx" ON "LabSection"("clinicId", "active");
