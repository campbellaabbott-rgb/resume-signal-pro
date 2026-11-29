-- lovable-cron-fallback-reviewed: no cron; this file schedules no job and changes none (reviewed 2026-11-21, bug round of 2026-11-19, lane db-guards, S8-103).
--
-- AN OWNER CANNOT RESTAMP A TRACKED ROW AS THE SERVICE'S (bug round of
-- 2026-11-19, lane db-guards: S8-103).
--
-- WHAT WAS WRONG. 20261009134200 gave public.user_applications a written_by
-- column so the 2,000-row tracker cap could leave out the rows the agent's
-- tracker mirror writes: owner_row_cap stamps it on INSERT ('service' for
-- the service role, 'client' for anyone else) and counts only the rows where
-- written_by IS DISTINCT FROM 'service'. Nothing guarded it after the
-- insert. authenticated holds UPDATE on every column of the table
-- (20260704160023) and the owner's update policy checks only
-- auth.uid() = user_id, so a free account could save 2,000 rows, PATCH its
-- own rows to {"written_by":"service"}, and save 2,000 more, round after
-- round. job_id may be NULL, so the (user_id, job_id) index does not stop
-- it, and each row can hold about 575 KB under the length bounds: one
-- account growing storage without limit. The only UPDATE triggers on the
-- table were UPDATE OF job_id and UPDATE OF posting_closed_at.
--
-- WHAT THIS CHANGES. A BEFORE UPDATE OF written_by trigger keeps the old
-- value unless the caller is the service role (auth.role(), the rule the
-- cap and the job_id trigger already use). The member's other edits go
-- through untouched: a PATCH that also names written_by changes the status
-- or the notes and leaves who wrote the row alone, so the client sees no
-- new refusal. The insert arm of an upsert is stamped by owner_row_cap as
-- before, and its update arm passes through this trigger. A trigger rather
-- than column grants, so the column grants a later lane gives authenticated
-- (the matching build's fit_tier) are not touched. A migration that must
-- restamp rows sets the service role's claim first, as the self-check
-- below does.
--
-- The trigger function is SECURITY INVOKER with a fixed search_path: it
-- reads no table, only NEW, OLD and auth.role(). Closed to PUBLIC, anon and
-- authenticated by name (a trigger runs without its caller's EXECUTE).
--
-- AND THE TRACKER IS CLOSED TO STRANGERS. Supabase's default privileges gave
-- anon ALL on the table; only row level security (no policy names anon)
-- kept a stranger from seeing a row, so the publishable key read 200 [] and
-- one permissive policy would have opened every member's tracker. Every
-- reader and writer of the table is signed in (the account page, the board,
-- the morning queue, the export) or the service role, so anon and PUBLIC
-- now hold nothing on it and a stranger's read is refused (42501).
-- authenticated and service_role keep exactly what they hold. No column or
-- table changes.
--
-- Depends on: user_applications.written_by (20261009134200). Safe to re-run.
-- Verify: src/test/a-free-account-cannot-lift-its-own-tracker-cap.test.ts
-- (pglite, started from Supabase's default grants); the DO block below
-- checks the catalogue and, on a tracker row that exists, runs an UPDATE as
-- authenticated and one as the service role inside a block it undoes.

CREATE OR REPLACE FUNCTION public.user_applications_written_by_kept()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $kept$
BEGIN
  -- Who wrote a row is decided by the cap on insert, and only our servers
  -- may say otherwise later.
  IF COALESCE(auth.role(), '') <> 'service_role' THEN
    NEW.written_by := OLD.written_by;
  END IF;
  RETURN NEW;
END
$kept$;

COMMENT ON FUNCTION public.user_applications_written_by_kept() IS
  'BEFORE UPDATE OF written_by on user_applications: a caller that is not the service role keeps the row''s '
  'written_by, so a member cannot mark their own rows as the agent mirror''s and lift the 2,000-row cap. '
  'Trigger only. 20261207141000 (S8-103).';

REVOKE ALL ON FUNCTION public.user_applications_written_by_kept() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS user_applications_written_by_kept_trg ON public.user_applications;
CREATE TRIGGER user_applications_written_by_kept_trg
  BEFORE UPDATE OF written_by ON public.user_applications
  FOR EACH ROW EXECUTE FUNCTION public.user_applications_written_by_kept();

REVOKE ALL ON TABLE public.user_applications FROM PUBLIC, anon;

-- ── self-check ───────────────────────────────────────────────────────────────
-- The catalogue first, then the trigger exercised on a tracker row that
-- exists, inside a block that always ends by raising RB000, so the row and
-- the request claims it sets are put back. A database with no tracker row
-- yet (a fresh branch) checks the catalogue only and says so.
DO $check$
DECLARE
  v_fn oid := to_regprocedure('public.user_applications_written_by_kept()');
  v_trg record;
  v_row record;
  v_flip text;
  v_after text;
BEGIN
  IF v_fn IS NULL THEN
    RAISE EXCEPTION 'self-check: user_applications_written_by_kept() is missing';
  END IF;
  IF (SELECT prosecdef FROM pg_proc WHERE oid = v_fn) THEN
    RAISE EXCEPTION 'self-check: user_applications_written_by_kept is SECURITY DEFINER, want INVOKER';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_proc p, unnest(coalesce(p.proconfig, '{}'::text[])) c
                  WHERE p.oid = v_fn AND c = 'search_path=public') THEN
    RAISE EXCEPTION 'self-check: user_applications_written_by_kept has no fixed search_path';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
              WHERE p.oid = v_fn AND a.grantee = 0 AND a.privilege_type = 'EXECUTE')
     OR has_function_privilege('anon', v_fn, 'EXECUTE')
     OR has_function_privilege('authenticated', v_fn, 'EXECUTE') THEN
    RAISE EXCEPTION 'self-check: user_applications_written_by_kept is executable by PUBLIC or a client role';
  END IF;

  SELECT t.tgenabled, t.tgtype, t.tgfoid,
         (SELECT array_agg(a.attname::text ORDER BY a.attname)
            FROM pg_attribute a
           WHERE a.attrelid = t.tgrelid AND a.attnum = ANY (t.tgattr::int2[])) AS cols
    INTO v_trg
    FROM pg_trigger t
   WHERE t.tgrelid = 'public.user_applications'::regclass
     AND t.tgname = 'user_applications_written_by_kept_trg'
     AND NOT t.tgisinternal;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'self-check: user_applications_written_by_kept_trg is missing';
  END IF;
  IF v_trg.tgenabled = 'D' THEN
    RAISE EXCEPTION 'self-check: user_applications_written_by_kept_trg is disabled';
  END IF;
  -- tgtype bits: 1 row, 2 before, 16 update.
  IF (v_trg.tgtype & 1) = 0 OR (v_trg.tgtype & 2) = 0 OR (v_trg.tgtype & 16) = 0 OR v_trg.tgfoid <> v_fn THEN
    RAISE EXCEPTION 'self-check: user_applications_written_by_kept_trg is not a BEFORE UPDATE row trigger running the keeper';
  END IF;
  IF v_trg.cols IS DISTINCT FROM ARRAY['written_by']::text[] THEN
    RAISE EXCEPTION 'self-check: user_applications_written_by_kept_trg fires on % (want written_by alone)', v_trg.cols;
  END IF;
  -- The cap this guards still leaves out the service's rows.
  IF position('written_by IS DISTINCT FROM' IN coalesce(pg_get_functiondef(to_regprocedure('public.owner_row_cap()')), '')) = 0 THEN
    RAISE EXCEPTION 'self-check: owner_row_cap no longer counts by written_by, so this guard guards nothing';
  END IF;
  -- A stranger holds nothing on the tracker; its members still read it.
  IF EXISTS (SELECT 1 FROM pg_class c, aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) a
              WHERE c.oid = 'public.user_applications'::regclass AND a.grantee = 0)
     OR has_any_column_privilege('anon', 'public.user_applications', 'SELECT')
     OR has_any_column_privilege('anon', 'public.user_applications', 'INSERT')
     OR has_any_column_privilege('anon', 'public.user_applications', 'UPDATE')
     OR has_table_privilege('anon', 'public.user_applications', 'DELETE') THEN
    RAISE EXCEPTION 'self-check: anon or PUBLIC still holds a privilege on user_applications';
  END IF;
  IF NOT has_any_column_privilege('authenticated', 'public.user_applications', 'SELECT')
     OR NOT has_table_privilege('service_role', 'public.user_applications', 'SELECT') THEN
    RAISE EXCEPTION 'self-check: the tracker is closed to its members or to the service role';
  END IF;

  SELECT a.id, a.written_by INTO v_row FROM public.user_applications a LIMIT 1;
  IF NOT FOUND THEN
    RAISE NOTICE 'self-check: no tracker row to exercise the keeper on; the catalogue checks passed';
    RETURN;
  END IF;
  v_flip := CASE WHEN v_row.written_by = 'service' THEN 'client' ELSE 'service' END;

  BEGIN
    -- What PostgREST sets for a signed-in member's PATCH.
    PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
    PERFORM set_config('request.jwt.claims', '{"role":"authenticated"}', true);
    UPDATE public.user_applications SET written_by = v_flip WHERE id = v_row.id;
    SELECT a.written_by INTO v_after FROM public.user_applications a WHERE a.id = v_row.id;
    IF v_after IS DISTINCT FROM v_row.written_by THEN
      RAISE EXCEPTION 'self-check: an UPDATE as authenticated changed written_by from % to %', v_row.written_by, v_after;
    END IF;

    -- And for the service role, which may.
    PERFORM set_config('request.jwt.claim.role', 'service_role', true);
    PERFORM set_config('request.jwt.claims', '{"role":"service_role"}', true);
    UPDATE public.user_applications SET written_by = v_flip WHERE id = v_row.id;
    SELECT a.written_by INTO v_after FROM public.user_applications a WHERE a.id = v_row.id;
    IF v_after IS DISTINCT FROM v_flip THEN
      RAISE EXCEPTION 'self-check: the service role could not set written_by to % (it reads %)', v_flip, v_after;
    END IF;

    RAISE EXCEPTION USING ERRCODE = 'RB000', MESSAGE = 'self-check passed; its writes are undone';
  EXCEPTION WHEN SQLSTATE 'RB000' THEN
    NULL;
  END;
END
$check$;
