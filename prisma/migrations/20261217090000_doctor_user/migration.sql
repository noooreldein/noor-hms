-- The referring doctor's own login: their orders, and their patients' released reports only.
CREATE TABLE "DoctorUser" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "doctorId" TEXT NOT NULL,
    "sessionVersion" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "DoctorUser_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "DoctorUser_email_key" ON "DoctorUser"("email");
CREATE UNIQUE INDEX "DoctorUser_doctorId_key" ON "DoctorUser"("doctorId");
ALTER TABLE "DoctorUser" ADD CONSTRAINT "DoctorUser_doctorId_fkey" FOREIGN KEY ("doctorId") REFERENCES "Doctor"("id") ON DELETE CASCADE ON UPDATE CASCADE;
