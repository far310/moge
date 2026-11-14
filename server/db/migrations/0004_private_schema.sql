-- Wallet sessions are verified by the application. Supabase browser roles must never access these tables directly.
REVOKE ALL ON SCHEMA moge FROM PUBLIC;
--> statement-breakpoint
DO $migration$
DECLARE item record; role_name text;
BEGIN
  FOR item IN SELECT tablename FROM pg_tables WHERE schemaname = 'moge' LOOP
    EXECUTE format('ALTER TABLE moge.%I ENABLE ROW LEVEL SECURITY', item.tablename);
  END LOOP;
  FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
      EXECUTE format('REVOKE ALL ON SCHEMA moge FROM %I', role_name);
      EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA moge FROM %I', role_name);
      EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA moge FROM %I', role_name);
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA moge REVOKE ALL ON TABLES FROM %I', role_name);
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA moge REVOKE ALL ON SEQUENCES FROM %I', role_name);
    END IF;
  END LOOP;
END
$migration$;
