-- Deny-all row level security for a database that is also exposed over HTTP.
--
-- Supabase publishes the `public` schema over PostgREST and `anon` holds table grants there by
-- default. HMS never uses that surface, but a grant is a grant: without RLS, anyone holding the
-- project's anon key reads patients, invoices and visit notes. RLS with no policies, plus the
-- grants revoked, makes every table invisible to anon and authenticated while the app is
-- unaffected — the app connects as the table owner, and an owner bypasses RLS.
--
-- FORCE ROW LEVEL SECURITY is deliberately not set: it would lock the app out and need owner
-- policies, a second mechanism saying what the grants already say.
--
-- The database test reads THIS file and runs it, so the thing tested is the thing shipped;
-- there is no second copy to drift. PROVE=1 in that test rolls the database back to the
-- pre-migration state and skips this file, and every assertion below must then fail.

DO $$
DECLARE t record;
BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t.tablename);
  END LOOP;
END $$;

DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA public FROM %I', r);
      EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM %I', r);
      EXECUTE format('REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM %I', r);
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM %I', r);
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM %I', r);
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM %I', r);
    END IF;
  END LOOP;
END $$;
