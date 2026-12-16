-- Removed deliberately, not by accident.
--
-- The owner's ruling: the system carries the number, it has no opinion about it. So the
-- critical classification, the alert it raised and the acknowledgement record around it
-- are gone, and with them the flag the system computed, the previous-value comparison and
-- the delta verdict. Nothing in this product now reads a result value.
--
-- What stays is the record: the value as it arrived, the unit, the range the lab
-- configured, who entered it, who signed it, when, under which policy, and the analyser's
-- own name and flag character as the machine said them.
DROP TABLE IF EXISTS "LabAlert";
ALTER TABLE "LabResult" DROP COLUMN IF EXISTS "flag";
ALTER TABLE "LabResult" DROP COLUMN IF EXISTS "previousValue";
ALTER TABLE "LabResult" DROP COLUMN IF EXISTS "deltaFlag";
