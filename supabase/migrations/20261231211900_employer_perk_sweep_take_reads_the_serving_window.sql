-- lovable-cron-fallback-reviewed: no cron; this file schedules no job and changes none: it redefines one serving reader so it reads the serving window from public.serving_window_days() instead of a typed number of days, every other byte of its body as its latest definition wrote it, grants restated as they were (reviewed 2026-12-31, feat/1231-window90-w2).
--
-- EMPLOYER_PERK_SWEEP_TAKE READS THE SERVING WINDOW (WINDOW-90 round W2, 2026-12-31).
--
-- The owner moved the job board's posting window from 30 days to 90 ("Let's do 90 days").
-- Before the window moves, every database reader that states it must read it from one
-- place, public.serving_window_days() (20261231210000), which still answers 30. This file
-- moves employer_perk_sweep_take, one of the readers behind the company pages, the directory, the outlook, the perks, the actively-hiring list and the nightly company snapshots.
--
-- NOTHING IT ANSWERS CHANGES. Each site that typed the window as an interval of thirty
-- days now multiplies one day by the helper, which is thirty days; the helper is IMMUTABLE,
-- so the planner folds it to the same constant the old text held and the same indexes
-- serve. Thirty-day MEASUREMENT horizons (a fill curve's day 30, a day-30 cohort, a
-- 30-day trend) are other numbers and keep their own text.
--
-- HOW. Re-issued whole from its LATEST definition, 20261109160000_a_perk_posting_is_read_again_only_when_its_text_changed.sql, with only its 1
-- serving site(s) changed. The pre-check refuses to run unless the
-- live body is byte for byte that definition (md5 of the stored source) or already this
-- file's body (a re-run), so it can never write an older body over a newer one.
--
-- Self-verifying (end-state block): it reads the helper at each serving site, types no
-- serving window in days, is still a definer with its search_path pinned, and keeps its
-- security, volatility, settings, owner, return type and grants, and the roles that
-- could execute it still can and no other role can.

SET LOCAL statement_timeout = '2min';

DO $pre$
DECLARE
  r record;
  v_oid regprocedure;
  v_md5 text;
BEGIN
  IF to_regprocedure('public.serving_window_days()') IS NULL THEN
    RAISE EXCEPTION '20261231211900: public.serving_window_days() does not exist: apply 20261231210000 first';
  END IF;
  -- What each reader is before this file: the end-state block requires every attribute back unchanged.
  FOR r IN SELECT unnest(ARRAY[
    'public.employer_perk_sweep_take(integer, smallint, integer)'
  ]) AS sig LOOP
    v_oid := to_regprocedure(r.sig);
    IF v_oid IS NULL THEN
      RAISE EXCEPTION '20261231211900: % does not exist: this file redefines live readers and creates none', r.sig;
    END IF;
    PERFORM set_config('w2.before_20261231211900', (SELECT concat_ws('|', p.prosecdef, p.provolatile, p.proconfig::text, p.proowner, p.prorettype, (SELECT array_agg(a::text ORDER BY a::text) FROM unnest(p.proacl) a)::text)
      FROM pg_proc p WHERE p.oid = v_oid), false);
  END LOOP;
  -- Each static reader must be the definition this file was written from, or this file's own body (a re-run).
  FOR r IN SELECT * FROM (VALUES
    ('public.employer_perk_sweep_take(integer, smallint, integer)', '20261109160000', '2314a1f2062681fd20d8099c750b7c86', '63a07e29280757b457f953203691c88e')
  ) AS v(sig, source, was, now) LOOP
    SELECT md5(p.prosrc) INTO v_md5 FROM pg_proc p WHERE p.oid = to_regprocedure(r.sig);
    IF v_md5 IS DISTINCT FROM r.was AND v_md5 IS DISTINCT FROM r.now THEN
      RAISE EXCEPTION '20261231211900: the live body of % is neither the % definition nor this file''s: it drifted (another file redefined it). Regenerate this file from the newer body rather than overwrite it', r.sig, r.source;
    END IF;
  END LOOP;
END
$pre$;

-- employer_perk_sweep_take: from 20261109160000_a_perk_posting_is_read_again_only_when_its_text_changed.sql, 1 serving site(s).
CREATE OR REPLACE FUNCTION public.employer_perk_sweep_take(p_limit integer, p_version smallint, p_budget_ms integer DEFAULT 3000)
RETURNS TABLE (company_token text, posting_id text, source text, country text, agency boolean, title text, body text, text_hash text)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
SET statement_timeout = '15s'
AS $$
DECLARE
  v_deadline timestamptz := clock_timestamp() + make_interval(secs => LEAST(GREATEST(COALESCE(p_budget_ms, 3000), 200), 10000) / 1000.0);
  v_left integer := LEAST(GREATEST(COALESCE(p_limit, 0), 0), 2000);
  v_snap date;
  v_got integer;
  b record;
BEGIN
  IF v_left = 0 OR p_version IS NULL THEN
    RETURN;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.employer_perk_sweep_boards q WHERE q.queued_at > now() - interval '20 hours') THEN
    SELECT max(s.snapshot_date) INTO v_snap FROM public.job_board_company_snapshots s;
    IF v_snap IS NOT NULL THEN
      INSERT INTO public.employer_perk_sweep_boards AS q (company_token, open_roles, queued_at)
      SELECT s.company_token, s.open_roles_served, now()
        FROM public.job_board_company_snapshots s
       WHERE s.snapshot_date = v_snap AND COALESCE(s.open_roles_served, 0) > 0
      ON CONFLICT ON CONSTRAINT employer_perk_sweep_boards_pkey DO UPDATE
        SET open_roles = EXCLUDED.open_roles, queued_at = EXCLUDED.queued_at;
      DELETE FROM public.employer_perk_sweep_boards q
       WHERE NOT EXISTS (SELECT 1 FROM public.job_board_company_snapshots s
                          WHERE s.snapshot_date = v_snap AND s.company_token = q.company_token
                            AND COALESCE(s.open_roles_served, 0) > 0);
    END IF;
  END IF;

  FOR b IN
    SELECT q.company_token AS token, q.cursor_id
      FROM public.employer_perk_sweep_boards q
     WHERE q.swept_version IS DISTINCT FROM p_version OR q.swept_at IS NULL OR q.swept_at < q.queued_at
     ORDER BY q.open_roles DESC, q.company_token
     LIMIT 500
  LOOP
    EXIT WHEN v_left <= 0 OR clock_timestamp() > v_deadline;
    RETURN QUERY
      SELECT p.company_token, p.id, p.source, p.country, p.agency, p.title, p.description,
             md5(COALESCE(p.title, '') || E'\n' || COALESCE(p.description, ''))
        FROM public.job_board_postings p
        LEFT JOIN public.employer_perk_postings e ON e.posting_id = p.id
       WHERE p.company_token = b.token
         AND p.missing_since IS NULL
         AND p.effective_posted >= now() - public.serving_window_days() * interval '1 day'
         AND p.source <> 'usajobs'
         AND (b.cursor_id IS NULL OR p.id > b.cursor_id)
         AND (e.posting_id IS NULL
              OR e.extractor_version < p_version
              OR (NOT e.readable AND p.description IS NOT NULL AND octet_length(p.description) >= 200)
              -- a row stored without a hash (a sweep that sent none) is never
              -- re-read on it, so such a sweep cannot loop on its own rows
              OR (e.text_hash IS NOT NULL
                  AND (
                    -- inserted again since the read
                    p.last_seen > e.extracted_at - interval '15 minutes'
                    -- read with no description, and one has arrived (a row
                    -- stored before 20261109160000: its hash is the current
                    -- title's alone)
                    OR (octet_length(p.description) > 0
                        AND (e.read_had_description = false
                             OR (e.read_had_description IS NULL
                                 AND e.text_hash = md5(COALESCE(p.title, '') || E'\n'))))
                    -- not the title the read saw, apostrophes folded
                    OR (e.read_title_md5 IS NOT NULL
                        AND e.read_title_md5 <> md5(translate(COALESCE(p.title, ''), U&'\2018\2019\201B\02BC\FF07', repeat(chr(39), 5))))
                    -- a row that kept no title: a title change logged after the read
                    OR (e.read_title_md5 IS NULL
                        AND EXISTS (SELECT 1 FROM public.job_board_field_changes c
                                     WHERE c.posting_id = p.id
                                       AND c.field = 'title'
                                       AND c.observed_at > e.extracted_at - interval '15 minutes')))))
       ORDER BY p.id
       LIMIT v_left;
    GET DIAGNOSTICS v_got = ROW_COUNT;
    IF v_got = 0 THEN
      UPDATE public.employer_perk_sweep_boards q
         SET swept_at = now(), swept_version = p_version, cursor_id = NULL
       WHERE q.company_token = b.token;
    END IF;
    v_left := v_left - v_got;
  END LOOP;
END;
$$;

REVOKE ALL ON FUNCTION public.employer_perk_sweep_take(integer, smallint, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.employer_perk_sweep_take(integer, smallint, integer) TO service_role;

DO $end$
DECLARE
  r record;
  v_src text;
  n_call int;
BEGIN
  IF public.serving_window_days() IS DISTINCT FROM 30 THEN
    RAISE EXCEPTION 'self-check 20261231211900: serving_window_days() answers %, not 30: W2 moves no window', public.serving_window_days();
  END IF;
  FOR r IN SELECT * FROM (VALUES
    ('public.employer_perk_sweep_take(integer, smallint, integer)', 1, false, false, true)
  ) AS v(sig, sites, anon_x, auth_x, service_x) LOOP
    SELECT regexp_replace(regexp_replace(p.prosrc, '/\*.*?\*/', ' ', 'g'), '--[^\n]*', ' ', 'g') INTO v_src
      FROM pg_proc p WHERE p.oid = to_regprocedure(r.sig);
    IF v_src IS NULL THEN
      RAISE EXCEPTION 'self-check 20261231211900: % is missing', r.sig;
    END IF;
    n_call := (length(v_src) - length(replace(v_src, 'public.serving_window_days() * interval', ''))) / length('public.serving_window_days() * interval');
    IF n_call <> r.sites THEN
      RAISE EXCEPTION 'self-check 20261231211900: % reads the serving window % time(s), expected %', r.sig, n_call, r.sites;
    END IF;
    IF v_src ~* $re$effective_posted\s*>=\s*(now\(\)|v_now)\s*-\s*interval\s*'{1,2}[0-9]+ days$re$ THEN
      RAISE EXCEPTION 'self-check 20261231211900: % still types a serving window in days', r.sig;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_proc p WHERE p.oid = to_regprocedure(r.sig) AND p.prosecdef
                   AND EXISTS (SELECT 1 FROM unnest(p.proconfig) c WHERE c LIKE 'search_path=%')) THEN
      RAISE EXCEPTION 'self-check 20261231211900: % is no longer a definer with its search_path pinned', r.sig;
    END IF;
    IF has_function_privilege('anon', to_regprocedure(r.sig), 'EXECUTE') IS DISTINCT FROM r.anon_x
       OR has_function_privilege('authenticated', to_regprocedure(r.sig), 'EXECUTE') IS DISTINCT FROM r.auth_x
       OR has_function_privilege('service_role', to_regprocedure(r.sig), 'EXECUTE') IS DISTINCT FROM r.service_x THEN
      RAISE EXCEPTION 'self-check 20261231211900: % executes for a different set of roles than before (want anon %, authenticated %, service_role %)', r.sig, r.anon_x, r.auth_x, r.service_x;
    END IF;
    IF (SELECT concat_ws('|', p.prosecdef, p.provolatile, p.proconfig::text, p.proowner, p.prorettype, (SELECT array_agg(a::text ORDER BY a::text) FROM unnest(p.proacl) a)::text) FROM pg_proc p WHERE p.oid = to_regprocedure(r.sig))
       IS DISTINCT FROM nullif(current_setting('w2.before_20261231211900', true), '') THEN
      RAISE EXCEPTION 'self-check 20261231211900: % changed its security, volatility, settings, owner, return type or grants', r.sig;
    END IF;
  END LOOP;
  PERFORM set_config('w2.before_20261231211900', '', false);
END
$end$;
