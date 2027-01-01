-- lovable-cron-fallback-reviewed: no cron; this file schedules no job and changes none: it redefines one serving reader so it reads the serving window from public.serving_window_days() instead of a typed number of days, every other byte of its body as its latest definition wrote it, grants restated as they were (reviewed 2026-12-31, feat/1231-window90-w2).
--
-- GET_EMPLOYER_PERKS READS THE SERVING WINDOW (WINDOW-90 round W2, 2026-12-31).
--
-- The owner moved the job board's posting window from 30 days to 90 ("Let's do 90 days").
-- Before the window moves, every database reader that states it must read it from one
-- place, public.serving_window_days() (20261231210000), which still answers 30. This file
-- moves get_employer_perks, one of the readers behind the company pages, the directory, the outlook, the perks, the actively-hiring list and the nightly company snapshots.
--
-- NOTHING IT ANSWERS CHANGES. Each site that typed the window as an interval of thirty
-- days now multiplies one day by the helper, which is thirty days; the helper is IMMUTABLE,
-- so the planner folds it to the same constant the old text held and the same indexes
-- serve. Thirty-day MEASUREMENT horizons (a fill curve's day 30, a day-30 cohort, a
-- 30-day trend) are other numbers and keep their own text.
--
-- HOW. Re-issued whole from its LATEST definition, 20261102164000_a_perk_is_shown_only_from_the_extractor_output_its_audit_judged.sql, with only its 1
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
    RAISE EXCEPTION '20261231212000: public.serving_window_days() does not exist: apply 20261231210000 first';
  END IF;
  -- What each reader is before this file: the end-state block requires every attribute back unchanged.
  FOR r IN SELECT unnest(ARRAY[
    'public.get_employer_perks(text)'
  ]) AS sig LOOP
    v_oid := to_regprocedure(r.sig);
    IF v_oid IS NULL THEN
      RAISE EXCEPTION '20261231212000: % does not exist: this file redefines live readers and creates none', r.sig;
    END IF;
    PERFORM set_config('w2.before_20261231212000', (SELECT concat_ws('|', p.prosecdef, p.provolatile, p.proconfig::text, p.proowner, p.prorettype, (SELECT array_agg(a::text ORDER BY a::text) FROM unnest(p.proacl) a)::text)
      FROM pg_proc p WHERE p.oid = v_oid), false);
  END LOOP;
  -- Each static reader must be the definition this file was written from, or this file's own body (a re-run).
  FOR r IN SELECT * FROM (VALUES
    ('public.get_employer_perks(text)', '20261102164000', 'b1d2fe0d7745d09c2e267bd031615461', '87fe51480f7f6dc3e843735da0f262ea')
  ) AS v(sig, source, was, now) LOOP
    SELECT md5(p.prosrc) INTO v_md5 FROM pg_proc p WHERE p.oid = to_regprocedure(r.sig);
    IF v_md5 IS DISTINCT FROM r.was AND v_md5 IS DISTINCT FROM r.now THEN
      RAISE EXCEPTION '20261231212000: the live body of % is neither the % definition nor this file''s: it drifted (another file redefined it). Regenerate this file from the newer body rather than overwrite it', r.sig, r.source;
    END IF;
  END LOOP;
END
$pre$;

-- get_employer_perks: from 20261102164000_a_perk_is_shown_only_from_the_extractor_output_its_audit_judged.sql, 1 serving site(s).
CREATE OR REPLACE FUNCTION public.get_employer_perks(p_token text)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
SET statement_timeout = '3s'
AS $$
  WITH cfg AS (
    SELECT COALESCE((SELECT c.publish_paused FROM public.employer_profile_config c WHERE c.id), true) AS paused,
           COALESCE((SELECT c.suppressed_sources FROM public.employer_profile_config c WHERE c.id), '{}'::text[]) AS skip
  ),
  live AS (
    SELECT pp.perk, pp.audited_version
      FROM public.employer_profile_perk_publish pp, cfg
     WHERE NOT cfg.paused
       AND pp.published
       AND pp.perk IN ('health', 'dental', 'vision', 'life_dis', 'retire', 'pto', 'parental', 'equity', 'visa_not_offered')
       AND pp.last_audited_at IS NOT NULL
       AND pp.last_audited_at >= now() - interval '45 days'
       AND pp.audited_version IS NOT NULL
  ),
  srcs AS (
    SELECT DISTINCT e.source FROM public.employer_perk_postings e WHERE e.company_token = p_token
    UNION
    SELECT DISTINCT r.source FROM public.employer_perk_rollups r WHERE r.company_token = p_token
  ),
  shared AS (SELECT count(*) > 1 AS collision FROM srcs),
  withheld AS (
    SELECT f.source, f.flag AS reason, f.share FROM public.employer_perk_board_flags f
     WHERE f.company_token = p_token AND EXISTS (SELECT 1 FROM live)
    UNION ALL
    SELECT s.source, 'vendor_text_not_stored', NULL::numeric FROM srcs s, cfg
     WHERE s.source = ANY (cfg.skip) AND EXISTS (SELECT 1 FROM live)
  ),
  claims AS (
    SELECT r.source, r.country, r.perk, r.k, r.n, r.qualified_share, r.standard_text, r.as_of, l.line,
           l.pto_days, l.pto_plus_holidays,
           CASE WHEN EXISTS (SELECT 1 FROM public.job_board_postings p
                              WHERE p.id = r.quote_posting_id AND p.missing_since IS NULL
                                AND p.effective_posted >= now() - public.serving_window_days() * interval '1 day')
                THEN r.quote_posting_id END AS posting
      FROM public.employer_perk_rollups r
      JOIN live ON live.perk = r.perk AND r.extractor_version = live.audited_version
      JOIN public.employer_perk_lines l ON l.line_hash = r.quote_hash
     WHERE r.company_token = p_token
       AND NOT (SELECT collision FROM shared)
       AND NOT EXISTS (SELECT 1 FROM withheld w WHERE w.source = r.source)
       AND r.n >= 5 AND r.k >= 2 AND r.k * 10 >= r.n
       AND (r.perk <> 'visa_not_offered' OR r.k >= 3)
  )
  SELECT jsonb_build_object(
    'token', p_token,
    'collision', (SELECT collision FROM shared) AND EXISTS (SELECT 1 FROM live),
    'expiry_days', 45,
    'published_keys', COALESCE((SELECT jsonb_agg(lk.perk ORDER BY lk.perk) FROM live lk), '[]'::jsonb),
    'perks', COALESCE((SELECT jsonb_agg(jsonb_build_object(
               'source', c.source, 'country', c.country, 'perk', c.perk, 'k', c.k, 'n', c.n,
               'qualified_share', c.qualified_share, 'standard_text', c.standard_text, 'as_of', c.as_of,
               'quote', c.line, 'quote_posting_id', c.posting,
               'baseline', (SELECT jsonb_build_object('statute', b.statute, 'minimum', b.minimum, 'note', b.note,
                                                      'source_url', b.source_url, 'read_on', b.read_on,
                                                      'applies_in', b.applies_in,
                                                      'also', CASE WHEN b.also_statute IS NOT NULL AND b.also_source_url IS NOT NULL THEN
                                                                jsonb_build_object('statute', b.also_statute, 'applies_in', b.also_applies_in,
                                                                                   'source_url', b.also_source_url) END)
                              FROM public.perk_legal_baselines b
                             WHERE b.country = c.country AND b.perk = c.perk
                               AND NOT (c.perk = 'pto' AND c.pto_days IS NOT NULL AND b.minimum_days IS NOT NULL
                                        AND c.pto_days > CASE WHEN c.pto_plus_holidays
                                                              THEN COALESCE(b.minimum_days_plus_holidays, b.minimum_days)
                                                              ELSE b.minimum_days END)))
               ORDER BY c.country, c.perk) FROM claims c), '[]'::jsonb),
    'withheld', COALESCE((SELECT jsonb_agg(jsonb_build_object('source', w.source, 'reason', w.reason, 'share', w.share)
                                           ORDER BY w.source, w.reason) FROM withheld w), '[]'::jsonb)
  )
$$;

REVOKE ALL ON FUNCTION public.get_employer_perks(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_employer_perks(text) TO anon, authenticated, service_role;

DO $end$
DECLARE
  r record;
  v_src text;
  n_call int;
BEGIN
  IF public.serving_window_days() IS DISTINCT FROM 30 THEN
    RAISE EXCEPTION 'self-check 20261231212000: serving_window_days() answers %, not 30: W2 moves no window', public.serving_window_days();
  END IF;
  FOR r IN SELECT * FROM (VALUES
    ('public.get_employer_perks(text)', 1, true, true, true)
  ) AS v(sig, sites, anon_x, auth_x, service_x) LOOP
    SELECT regexp_replace(regexp_replace(p.prosrc, '/\*.*?\*/', ' ', 'g'), '--[^\n]*', ' ', 'g') INTO v_src
      FROM pg_proc p WHERE p.oid = to_regprocedure(r.sig);
    IF v_src IS NULL THEN
      RAISE EXCEPTION 'self-check 20261231212000: % is missing', r.sig;
    END IF;
    n_call := (length(v_src) - length(replace(v_src, 'public.serving_window_days() * interval', ''))) / length('public.serving_window_days() * interval');
    IF n_call <> r.sites THEN
      RAISE EXCEPTION 'self-check 20261231212000: % reads the serving window % time(s), expected %', r.sig, n_call, r.sites;
    END IF;
    IF v_src ~* $re$effective_posted\s*>=\s*(now\(\)|v_now)\s*-\s*interval\s*'{1,2}[0-9]+ days$re$ THEN
      RAISE EXCEPTION 'self-check 20261231212000: % still types a serving window in days', r.sig;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_proc p WHERE p.oid = to_regprocedure(r.sig) AND p.prosecdef
                   AND EXISTS (SELECT 1 FROM unnest(p.proconfig) c WHERE c LIKE 'search_path=%')) THEN
      RAISE EXCEPTION 'self-check 20261231212000: % is no longer a definer with its search_path pinned', r.sig;
    END IF;
    IF has_function_privilege('anon', to_regprocedure(r.sig), 'EXECUTE') IS DISTINCT FROM r.anon_x
       OR has_function_privilege('authenticated', to_regprocedure(r.sig), 'EXECUTE') IS DISTINCT FROM r.auth_x
       OR has_function_privilege('service_role', to_regprocedure(r.sig), 'EXECUTE') IS DISTINCT FROM r.service_x THEN
      RAISE EXCEPTION 'self-check 20261231212000: % executes for a different set of roles than before (want anon %, authenticated %, service_role %)', r.sig, r.anon_x, r.auth_x, r.service_x;
    END IF;
    IF (SELECT concat_ws('|', p.prosecdef, p.provolatile, p.proconfig::text, p.proowner, p.prorettype, (SELECT array_agg(a::text ORDER BY a::text) FROM unnest(p.proacl) a)::text) FROM pg_proc p WHERE p.oid = to_regprocedure(r.sig))
       IS DISTINCT FROM nullif(current_setting('w2.before_20261231212000', true), '') THEN
      RAISE EXCEPTION 'self-check 20261231212000: % changed its security, volatility, settings, owner, return type or grants', r.sig;
    END IF;
  END LOOP;
  PERFORM set_config('w2.before_20261231212000', '', false);
END
$end$;
