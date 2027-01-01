-- lovable-cron-fallback-reviewed: no cron; this file schedules nothing (reviewed 2027-01-01, fix/0101-debug-d8-database, full debug round D8).
--
-- EVERY DEFINER NAMES ITS SEARCH PATH, AND A TRIGGER IS NOBODY'S RPC (full
-- debug round D8, 2027-01-01; findings D8-03 and D8-04).
--
-- D8-03. Five SECURITY DEFINER wrappers around the mail queue were created
-- with no SET search_path: enqueue_email(text, jsonb), read_email_batch(text,
-- integer, integer), delete_email(text, bigint), move_to_dlq(text, text,
-- bigint, jsonb) (20260702190811) and enqueue_email_delayed(text, jsonb,
-- integer) (20260709124621). They are the only 5 of about 400 definers in the
-- lane without one. EXECUTE is service_role only, and every object they name
-- is qualified (pgmq.send, pgmq.read, pgmq.delete, pgmq.create), so nothing
-- is reachable today; a definer that inherits its caller's path is still the
-- shape a search-path hijack needs.
-- The pinned path is public, extensions, pg_temp. That is what these
-- functions already resolve against: Supabase's default path is "$user",
-- public, extensions, and no role named like the owner holds a schema. pg_temp
-- is named last so it is never searched first. The bodies are not touched,
-- and no mail is held: ALTER FUNCTION ... SET changes only the setting.
-- Lovable owns and may regenerate these wrappers; a regenerated copy without
-- the setting works exactly as before.
--
-- D8-04. public.agent_searches_cap() is a SECURITY DEFINER trigger function
-- (20260803130000, last defined in 20260803142806) that was never revoked, so
-- PUBLIC, anon and authenticated hold EXECUTE. A trigger function cannot be
-- called through PostgREST or directly (it raises), so this closes a door that
-- opens onto nothing. The trigger keeps firing: a trigger runs its function
-- without an EXECUTE check for the role that wrote the row.
--
-- The search-path step is catalogue-driven (by name, every overload the
-- catalogue holds, never a hand-listed signature), so a copy Lovable
-- regenerated with other argument names is covered. The REVOKE is plain.
-- Safe to re-run.
-- Touches nothing window-90 W3 touches. Verify:
-- src/test/debug-d8-0101/every-definer-names-its-search-path-and-a-trigger-is-nobodys-rpc.test.ts

DO $$
DECLARE
  r record;
  n integer := 0;
BEGIN
  FOR r IN
    SELECT p.oid::regprocedure AS sig
      FROM pg_proc p JOIN pg_namespace ns ON ns.oid = p.pronamespace
     WHERE ns.nspname = 'public'
       AND p.proname = ANY (ARRAY['enqueue_email', 'read_email_batch', 'delete_email', 'move_to_dlq', 'enqueue_email_delayed'])
       AND p.prosecdef
  LOOP
    EXECUTE format('ALTER FUNCTION %s SET search_path = public, extensions, pg_temp', r.sig);
    n := n + 1;
  END LOOP;
  IF n < 5 THEN
    RAISE NOTICE 'D8-03: pinned the search path on % mail-queue definer(s); fewer than 5 exist here', n;
  END IF;
END $$;

REVOKE ALL ON FUNCTION public.agent_searches_cap() FROM PUBLIC, anon, authenticated;

-- The end state, read back from the catalogue: none of the five mail-queue
-- definers is left without a search_path setting, and agent_searches_cap (if
-- present) is closed to the client roles. Any OTHER public definer without
-- the setting (one created outside this folder, such as Lovable's own) is
-- named in a WARNING, not failed: it is for a reviewed follow-up, and this
-- file must not stop on an object it did not write.
DO $$
DECLARE
  v_missing text;
  v_others text;
  v_open text;
BEGIN
  SELECT string_agg(p.oid::regprocedure::text, ', ' ORDER BY p.proname) INTO v_missing
    FROM pg_proc p JOIN pg_namespace ns ON ns.oid = p.pronamespace
   WHERE ns.nspname = 'public' AND p.prosecdef
     AND p.proname = ANY (ARRAY['enqueue_email', 'read_email_batch', 'delete_email', 'move_to_dlq', 'enqueue_email_delayed'])
     AND NOT EXISTS (SELECT 1 FROM unnest(coalesce(p.proconfig, ARRAY[]::text[])) c WHERE c LIKE 'search_path=%');
  IF v_missing IS NOT NULL THEN
    RAISE EXCEPTION 'mail-queue definers still without a search_path: %', v_missing;
  END IF;

  SELECT string_agg(p.oid::regprocedure::text, ', ' ORDER BY p.proname) INTO v_others
    FROM pg_proc p JOIN pg_namespace ns ON ns.oid = p.pronamespace
   WHERE ns.nspname = 'public' AND p.prosecdef
     AND NOT EXISTS (SELECT 1 FROM unnest(coalesce(p.proconfig, ARRAY[]::text[])) c WHERE c LIKE 'search_path=%');
  IF v_others IS NOT NULL THEN
    RAISE WARNING 'D8-03: other public SECURITY DEFINER functions without a search_path (not changed here): %', v_others;
  END IF;

  SELECT string_agg(p.oid::regprocedure::text, ', ') INTO v_open
    FROM pg_proc p JOIN pg_namespace ns ON ns.oid = p.pronamespace
   WHERE ns.nspname = 'public' AND p.proname = 'agent_searches_cap'
     AND (has_function_privilege('anon', p.oid, 'EXECUTE') OR has_function_privilege('authenticated', p.oid, 'EXECUTE'));
  IF v_open IS NOT NULL THEN
    RAISE EXCEPTION '% is still executable by a client role', v_open;
  END IF;
END $$;
