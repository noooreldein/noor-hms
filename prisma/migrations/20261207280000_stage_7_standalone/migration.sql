-- Stage 7: standalone build. A clinic runs its own copy of this database, so
-- subscription state and plan tiers have nothing to bill and nothing to gate.
ALTER TABLE "Clinic"
  DROP COLUMN IF EXISTS "plan",
  DROP COLUMN IF EXISTS "stripeCustomerId",
  DROP COLUMN IF EXISTS "stripeSubscriptionId",
  DROP COLUMN IF EXISTS "subscriptionStatus",
  DROP COLUMN IF EXISTS "trialEndsAt";

DROP TYPE IF EXISTS "Plan";
DROP TYPE IF EXISTS "SubStatus";
