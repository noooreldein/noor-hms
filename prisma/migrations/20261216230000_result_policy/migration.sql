-- The policy a result was signed under travels with the result, so an old report
-- still explains itself after the lab changes its policy.
ALTER TABLE "LabResult" ADD COLUMN "authorisationPolicy" TEXT;
