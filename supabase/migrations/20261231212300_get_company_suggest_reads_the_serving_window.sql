-- lovable-cron-fallback-reviewed: no cron; this file schedules no job and changes none: it redefines one serving reader so it reads the serving window from public.serving_window_days() instead of a typed number of days, every other byte of its body as its latest definition wrote it, grants restated as they were (reviewed 2026-12-31, feat/1231-window90-w2).
--
-- GET_COMPANY_SUGGEST READS THE SERVING WINDOW (WINDOW-90 round W2, 2026-12-31).
--
-- The owner moved the job board's posting window from 30 days to 90 ("Let's do 90 days").
-- Before the window moves, every database reader that states it must read it from one
-- place, public.serving_window_days() (20261231210000), which still answers 30. This file
-- moves get_company_suggest, one of the readers behind the company pages, the directory, the outlook, the perks, the actively-hiring list and the nightly company snapshots.
--
-- NOTHING IT ANSWERS CHANGES. Each site that typed the window as an interval of thirty
-- days now multiplies one day by the helper, which is thirty days; the helper is IMMUTABLE,
-- so the planner folds it to the same constant the old text held and the same indexes
-- serve. Thirty-day MEASUREMENT horizons (a fill curve's day 30, a day-30 cohort, a
-- 30-day trend) are other numbers and keep their own text.
--
-- HOW. Re-issued whole from its LATEST definition, 20261009100200_federal_jobs_were_credited_to_whichever_agency_sorted_last.sql, with only its 1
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
    RAISE EXCEPTION '20261231212300: public.serving_window_days() does not exist: apply 20261231210000 first';
  END IF;
  -- What each reader is before this file: the end-state block requires every attribute back unchanged.
  FOR r IN SELECT unnest(ARRAY[
    'public.get_company_suggest(text)'
  ]) AS sig LOOP
    v_oid := to_regprocedure(r.sig);
    IF v_oid IS NULL THEN
      RAISE EXCEPTION '20261231212300: % does not exist: this file redefines live readers and creates none', r.sig;
    END IF;
    PERFORM set_config('w2.before_20261231212300', (SELECT concat_ws('|', p.prosecdef, p.provolatile, p.proconfig::text, p.proowner, p.prorettype, (SELECT array_agg(a::text ORDER BY a::text) FROM unnest(p.proacl) a)::text)
      FROM pg_proc p WHERE p.oid = v_oid), false);
  END LOOP;
  -- Each static reader must be the definition this file was written from, or this file's own body (a re-run).
  FOR r IN SELECT * FROM (VALUES
    ('public.get_company_suggest(text)', '20261009100200', '32cb4a0d89316a59add74bf9a41ae391', 'd717e7540dbb8eaee16bc74641d0c9cf')
  ) AS v(sig, source, was, now) LOOP
    SELECT md5(p.prosrc) INTO v_md5 FROM pg_proc p WHERE p.oid = to_regprocedure(r.sig);
    IF v_md5 IS DISTINCT FROM r.was AND v_md5 IS DISTINCT FROM r.now THEN
      RAISE EXCEPTION '20261231212300: the live body of % is neither the % definition nor this file''s: it drifted (another file redefined it). Regenerate this file from the newer body rather than overwrite it', r.sig, r.source;
    END IF;
  END LOOP;
END
$pre$;

-- get_company_suggest: from 20261009100200_federal_jobs_were_credited_to_whichever_agency_sorted_last.sql, 1 serving site(s).
CREATE OR REPLACE FUNCTION public.get_company_suggest(p_q text)
RETURNS TABLE(name text, tokens text[], open_roles int, feed_total int, feed_total_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
SET statement_timeout = '5s'
AS $$
  WITH q AS (SELECT lower(btrim(coalesce(p_q, ''))) AS s),
  -- The two keys read, split out once: each read of the whole cached row
  -- detoasts several MB, so nothing below touches m.v again.
  facets AS MATERIALIZED (
    SELECT m.v -> 'companiesFacet' AS cf,
           COALESCE(m.v -> 'carriedEmployers', '{}'::jsonb) AS ce
    FROM public.job_board_meta m WHERE m.k = 'facets'
  ),
  -- The feeds whose carried employers match, resolved ONCE before the
  -- per-row filter (a correlated EXISTS under the OR ran per facet row).
  carried_hit AS MATERIALIZED (
    SELECT DISTINCT k.key AS token
    FROM facets f, q,
         LATERAL jsonb_each(f.ce) AS k,
         LATERAL jsonb_array_elements_text(k.value) AS n
    WHERE length(q.s) >= 3 AND lower(n.value) LIKE '%' || q.s || '%'
  ),
  rows AS (
    SELECT e ->> 'name' AS name,
           e ->> 'token' AS token,
           COALESCE((e ->> 'count')::int, 0) AS c
    FROM facets f,
         LATERAL jsonb_array_elements(f.cf) AS e
  ),
  hit AS (
    SELECT r.name, r.token, r.c
    FROM rows r, q
    WHERE length(q.s) >= 3
      AND (lower(r.name) LIKE '%' || q.s || '%'
           OR r.token = ANY ((SELECT coalesce(array_agg(token), '{}') FROM carried_hit)::text[]))
  ),
  merged AS (
    SELECT h.name,
           array_agg(h.token ORDER BY h.c DESC, h.token) AS tokens,
           (lower(h.name) LIKE (SELECT s FROM q) || '%') AS prefix_hit,
           length(h.name) AS name_len,
           max(h.c) AS top_c
    FROM hit h
    GROUP BY h.name
    ORDER BY 3 DESC, 4, 5 DESC
    LIMIT 8
  )
  SELECT m.name,
         m.tokens,
         (SELECT count(*)::int
            FROM public.job_board_postings p
           WHERE p.company_token = ANY (m.tokens)
             AND p.missing_since IS NULL
             AND p.effective_posted >= now() - public.serving_window_days() * interval '1 day') AS open_roles,
         CASE WHEN array_length(m.tokens, 1) = 1 THEN v.feed_total END AS feed_total,
         CASE WHEN array_length(m.tokens, 1) = 1 THEN v.verified_at END AS feed_total_at
  FROM merged m
  LEFT JOIN public.job_board_verifications v
         ON array_length(m.tokens, 1) = 1
        AND v.company_token = m.tokens[1]
  ORDER BY m.prefix_hit DESC, m.name_len, m.top_c DESC;
$$;

REVOKE ALL ON FUNCTION public.get_company_suggest(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_company_suggest(text) TO anon, authenticated, service_role;

DO $end$
DECLARE
  r record;
  v_src text;
  n_call int;
BEGIN
  IF public.serving_window_days() IS DISTINCT FROM 30 THEN
    RAISE EXCEPTION 'self-check 20261231212300: serving_window_days() answers %, not 30: W2 moves no window', public.serving_window_days();
  END IF;
  FOR r IN SELECT * FROM (VALUES
    ('public.get_company_suggest(text)', 1, true, true, true)
  ) AS v(sig, sites, anon_x, auth_x, service_x) LOOP
    SELECT regexp_replace(regexp_replace(p.prosrc, '/\*.*?\*/', ' ', 'g'), '--[^\n]*', ' ', 'g') INTO v_src
      FROM pg_proc p WHERE p.oid = to_regprocedure(r.sig);
    IF v_src IS NULL THEN
      RAISE EXCEPTION 'self-check 20261231212300: % is missing', r.sig;
    END IF;
    n_call := (length(v_src) - length(replace(v_src, 'public.serving_window_days() * interval', ''))) / length('public.serving_window_days() * interval');
    IF n_call <> r.sites THEN
      RAISE EXCEPTION 'self-check 20261231212300: % reads the serving window % time(s), expected %', r.sig, n_call, r.sites;
    END IF;
    IF v_src ~* $re$effective_posted\s*>=\s*(now\(\)|v_now)\s*-\s*interval\s*'{1,2}[0-9]+ days$re$ THEN
      RAISE EXCEPTION 'self-check 20261231212300: % still types a serving window in days', r.sig;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_proc p WHERE p.oid = to_regprocedure(r.sig) AND p.prosecdef
                   AND EXISTS (SELECT 1 FROM unnest(p.proconfig) c WHERE c LIKE 'search_path=%')) THEN
      RAISE EXCEPTION 'self-check 20261231212300: % is no longer a definer with its search_path pinned', r.sig;
    END IF;
    IF has_function_privilege('anon', to_regprocedure(r.sig), 'EXECUTE') IS DISTINCT FROM r.anon_x
       OR has_function_privilege('authenticated', to_regprocedure(r.sig), 'EXECUTE') IS DISTINCT FROM r.auth_x
       OR has_function_privilege('service_role', to_regprocedure(r.sig), 'EXECUTE') IS DISTINCT FROM r.service_x THEN
      RAISE EXCEPTION 'self-check 20261231212300: % executes for a different set of roles than before (want anon %, authenticated %, service_role %)', r.sig, r.anon_x, r.auth_x, r.service_x;
    END IF;
    IF (SELECT concat_ws('|', p.prosecdef, p.provolatile, p.proconfig::text, p.proowner, p.prorettype, (SELECT array_agg(a::text ORDER BY a::text) FROM unnest(p.proacl) a)::text) FROM pg_proc p WHERE p.oid = to_regprocedure(r.sig))
       IS DISTINCT FROM nullif(current_setting('w2.before_20261231212300', true), '') THEN
      RAISE EXCEPTION 'self-check 20261231212300: % changed its security, volatility, settings, owner, return type or grants', r.sig;
    END IF;
  END LOOP;
  PERFORM set_config('w2.before_20261231212300', '', false);
END
$end$;
