/**
 * Deny-all row level security for a database that is also exposed over HTTP.
 *
 * Supabase publishes the `public` schema over PostgREST, and `anon` holds table grants there by
 * default. HMS never uses that surface — it talks to Postgres directly — but a table grant is
 * a table grant: without RLS, anyone holding the project's anon key reads patients, invoices
 * and visit notes.
 *
 * The posture here is deny-all with no policies, which is the smallest thing that can go wrong
 * later. It works because of one Postgres fact: a table's owner bypasses RLS. Prisma connects
 * as the owner, so enabling RLS changes nothing for the app, and closing the grants closes the
 * HTTP surface completely.
 *
 * `FORCE ROW LEVEL SECURITY` is deliberately NOT set: forcing it would lock the app out too,
 * and the only way back would be owner policies — a second mechanism saying what the grants
 * already say.
 *
 * The table list comes from `pg_tables`, never from a hand-written list: a list a person
 * maintains is a list that will be one table behind.
 */
export const DENY_ALL_RLS_SQL: string[] = [
  // 1. RLS on every table in public, whatever exists at this moment
  `DO $$
   DECLARE t record;
   BEGIN
     FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
       EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t.tablename);
     END LOOP;
   END $$`,
  // 2. and the grants that would otherwise let anon and authenticated read straight past it
  `DO $$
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
   END $$`,
];

/** Run the statements one at a time: each is a single statement, so a driver that refuses
 *  multi-statement strings still runs them, and a failure names the step that failed. */
export async function applyDenyAllRls(db: { $executeRawUnsafe(sql: string): Promise<number> }): Promise<void> {
  for (const sql of DENY_ALL_RLS_SQL) await db.$executeRawUnsafe(sql);
}
