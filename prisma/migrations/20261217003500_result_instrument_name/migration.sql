-- Which machine produced the number, so a report can say «جهاز كوباس» instead of a blank.
ALTER TABLE "LabResult" ADD COLUMN "instrumentName" TEXT;
