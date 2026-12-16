-- An analyser authenticates with a token, not a session.
ALTER TABLE "Clinic" ADD COLUMN "instrumentToken" TEXT;
CREATE UNIQUE INDEX "Clinic_instrumentToken_key" ON "Clinic"("instrumentToken");
