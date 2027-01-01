-- lovable-cron-fallback-reviewed: no cron; this file schedules no job and changes none: it redefines one serving reader so it reads the serving window from public.serving_window_days() instead of a typed number of days, every other byte of its body as its latest definition wrote it, grants restated as they were (reviewed 2026-12-31, feat/1231-window90-w2).
--
-- POSTING_TRUTH READS THE SERVING WINDOW (WINDOW-90 round W2, 2026-12-31).
--
-- The owner moved the job board's posting window from 30 days to 90 ("Let's do 90 days").
-- Before the window moves, every database reader that states it must read it from one
-- place, public.serving_window_days() (20261231210000), which still answers 30. This file
-- moves posting_truth, one of the readers behind the headline and facet counts, the filter coverage, the apply-host list, the meaning-match rescue tier and the posting check.
--
-- NOTHING IT ANSWERS CHANGES. Each site that typed the window as an interval of thirty
-- days now multiplies one day by the helper, which is thirty days; the helper is IMMUTABLE,
-- so the planner folds it to the same constant the old text held and the same indexes
-- serve. Thirty-day MEASUREMENT horizons (a fill curve's day 30, a day-30 cohort, a
-- 30-day trend) are other numbers and keep their own text.
--
-- HOW. Re-issued whole from its LATEST definition, 20261206100000_a_posting_is_answered_by_what_we_saw_of_it.sql, with only its 1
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
    RAISE EXCEPTION '20261231211600: public.serving_window_days() does not exist: apply 20261231210000 first';
  END IF;
  -- What each reader is before this file: the end-state block requires every attribute back unchanged.
  FOR r IN SELECT unnest(ARRAY[
    'public.posting_truth(text[])'
  ]) AS sig LOOP
    v_oid := to_regprocedure(r.sig);
    IF v_oid IS NULL THEN
      RAISE EXCEPTION '20261231211600: % does not exist: this file redefines live readers and creates none', r.sig;
    END IF;
    PERFORM set_config('w2.before_20261231211600', (SELECT concat_ws('|', p.prosecdef, p.provolatile, p.proconfig::text, p.proowner, p.prorettype, (SELECT array_agg(a::text ORDER BY a::text) FROM unnest(p.proacl) a)::text)
      FROM pg_proc p WHERE p.oid = v_oid), false);
  END LOOP;
  -- Each static reader must be the definition this file was written from, or this file's own body (a re-run).
  FOR r IN SELECT * FROM (VALUES
    ('public.posting_truth(text[])', '20261206100000', '6af8a089cce08524278da9c5e4c455a3', 'f67d6d604c8ab7bbb8fd5a7cb8361c00')
  ) AS v(sig, source, was, now) LOOP
    SELECT md5(p.prosrc) INTO v_md5 FROM pg_proc p WHERE p.oid = to_regprocedure(r.sig);
    IF v_md5 IS DISTINCT FROM r.was AND v_md5 IS DISTINCT FROM r.now THEN
      RAISE EXCEPTION '20261231211600: the live body of % is neither the % definition nor this file''s: it drifted (another file redefined it). Regenerate this file from the newer body rather than overwrite it', r.sig, r.source;
    END IF;
  END LOOP;
END
$pre$;

-- posting_truth: from 20261206100000_a_posting_is_answered_by_what_we_saw_of_it.sql, 1 serving site(s).
CREATE OR REPLACE FUNCTION public.posting_truth(p_ids text[])
RETURNS TABLE (
  pt_id text,
  pt_source text,
  pt_token text,
  pt_title text,
  pt_company text,
  pt_row_found boolean,
  pt_listed boolean,
  pt_in_window boolean,
  pt_missing_since timestamptz,
  pt_posted_at timestamptz,
  pt_has_closure boolean,
  pt_closed_at timestamptz,
  pt_seen_gone_at timestamptz,
  pt_closures integer,
  pt_untrusted_gone_at timestamptz,
  pt_untrusted_kind text,
  pt_aged_at timestamptz,
  pt_board_known boolean,
  pt_bucket text,
  pt_read_at timestamptz,
  pt_read_state text,
  pt_capped boolean
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
SET statement_timeout = '10s'
AS $$
  WITH ids AS (
    SELECT DISTINCT x AS jid
    FROM unnest(p_ids[1:10]) AS x
    WHERE x IS NOT NULL AND x <> ''
  ),
  seen AS (
    -- get_application_lifecycle's closure read, by the board first: the
    -- token reaches job_board_closures_curve_idx and the id filters that
    -- board. Every closure of these ids, read once, with the collector's
    -- verdict on it.
    SELECT c.posting_id, c.closed_at, c.posted_at, c.source, c.title, c.company, c.absence_basis,
           (COALESCE(c.superseded, false) OR COALESCE(c.suspect, false)) AS untrusted,
           CASE WHEN COALESCE(c.suspect, false) THEN 'suspect'
                WHEN COALESCE(c.superseded, false) THEN 'superseded' END AS untrusted_kind
    FROM ids
    JOIN public.job_board_closures c
      ON c.company_token = split_part(ids.jid, ':', 2)
     AND c.posting_id = ids.jid
  ),
  cl AS (
    -- A takedown is a closure the collector trusted: never superseded, never
    -- stamped suspect. The newest, and how many the id has had.
    SELECT DISTINCT ON (s.posting_id)
      s.posting_id, s.closed_at, s.posted_at, s.source, s.title, s.company, s.absence_basis,
      (count(*) OVER (PARTITION BY s.posting_id))::integer AS n
    FROM seen s
    WHERE NOT s.untrusted
    ORDER BY s.posting_id, s.closed_at DESC
  ),
  ucl AS (
    -- The newest closure the collector did not trust: gone at a read while a
    -- posting of the same title stayed listed (superseded), or gone with so
    -- much of the board at once that the read may have been short (suspect).
    -- Not a takedown, but the posting was listed and is no longer.
    SELECT DISTINCT ON (s.posting_id)
      s.posting_id, s.closed_at, s.posted_at, s.source, s.title, s.company, s.untrusted_kind
    FROM seen s
    WHERE s.untrusted
    ORDER BY s.posting_id, s.closed_at DESC
  ),
  liv AS (
    -- Listed: not stamped missing at our last read. In the window: the
    -- board's own serving fence, the same predicate every list applies.
    SELECT p.id, p.source, p.title, p.company, p.posted_at, p.missing_since,
           (p.missing_since IS NULL) AS listed,
           COALESCE(p.effective_posted >= now() - public.serving_window_days() * interval '1 day', false) AS in_window
    FROM public.job_board_postings p
    WHERE p.id IN (SELECT ids.jid FROM ids)
  ),
  aged AS (
    SELECT a.id, a.posted_at, a.aged_at
    FROM public.job_board_aged_out a
    WHERE a.id IN (SELECT ids.jid FROM ids)
  ),
  toks AS (
    SELECT DISTINCT split_part(ids.jid, ':', 1) AS src, split_part(ids.jid, ':', 2) AS tok
    FROM ids
    WHERE split_part(ids.jid, ':', 2) <> ''
  ),
  board AS (
    SELECT t.src, t.tok,
           ob.bucket,
           lr.observed_at AS read_at,
           lr.state AS read_state,
           -- Workday's CXS states at most 2,000 and wraps there, so a stated
           -- total of exactly 2,000 is the cap, not the board (the fill
           -- curve's own rule). Unknown when no complete read in the last
           -- seven days stated a total.
           CASE WHEN ft.feed_total IS NULL THEN NULL
                ELSE ((ft.source = 'workday' OR t.tok LIKE '%~wd%') AND ft.feed_total = 2000)
           END AS capped,
           (ob.company_token IS NOT NULL OR lr.observed_at IS NOT NULL
             OR EXISTS (SELECT 1 FROM public.job_board_verifications v
                         WHERE v.company_token IN (t.tok, t.src || ':' || t.tok))) AS known
    FROM toks t
    LEFT JOIN public.job_board_board_observability ob ON ob.company_token = t.tok
    LEFT JOIN LATERAL (
      SELECT bs.observed_at, bs.state
      FROM public.job_board_board_state bs
      WHERE bs.company_token = t.tok
      ORDER BY bs.observed_on DESC
      LIMIT 1
    ) lr ON true
    LEFT JOIN LATERAL (
      SELECT bs.feed_total, bs.source
      FROM public.job_board_board_state bs
      WHERE bs.company_token = t.tok
        AND bs.observed_on >= current_date - 7
        AND bs.feed_total IS NOT NULL
        AND bs.state IN ('ok', 'empty')
      ORDER BY bs.observed_on DESC
      LIMIT 1
    ) ft ON true
  )
  SELECT
    ids.jid,
    lower(COALESCE(NULLIF(liv.source, ''), NULLIF(cl.source, ''), NULLIF(ucl.source, ''), split_part(ids.jid, ':', 1))),
    split_part(ids.jid, ':', 2),
    COALESCE(liv.title, cl.title, ucl.title),
    COALESCE(liv.company, cl.company, ucl.company),
    (liv.id IS NOT NULL),
    COALESCE(liv.listed, false),
    COALESCE(liv.in_window, false),
    liv.missing_since,
    -- The employer's date, from whichever record of the posting holds it.
    COALESCE(liv.posted_at, cl.posted_at, ucl.posted_at, aged.posted_at),
    (cl.posting_id IS NOT NULL),
    -- A takedown's date, except where the collector dated it by the lap that
    -- could first see it: that date is when we saw it gone, said apart.
    CASE WHEN cl.posting_id IS NOT NULL AND cl.absence_basis IS DISTINCT FROM 'lap_backfill' THEN cl.closed_at END,
    CASE WHEN cl.posting_id IS NOT NULL AND cl.absence_basis IS NOT DISTINCT FROM 'lap_backfill' THEN cl.closed_at END,
    COALESCE(cl.n, 0),
    ucl.closed_at,
    ucl.untrusted_kind,
    aged.aged_at,
    COALESCE(b.known, false),
    b.bucket,
    b.read_at,
    b.read_state,
    b.capped
  FROM ids
  LEFT JOIN cl ON cl.posting_id = ids.jid
  LEFT JOIN ucl ON ucl.posting_id = ids.jid
  LEFT JOIN liv ON liv.id = ids.jid
  LEFT JOIN aged ON aged.id = ids.jid
  LEFT JOIN board b ON b.src = split_part(ids.jid, ':', 1) AND b.tok = split_part(ids.jid, ':', 2)
  ORDER BY ids.jid
$$;

REVOKE ALL ON FUNCTION public.posting_truth(text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.posting_truth(text[]) TO service_role;

DO $end$
DECLARE
  r record;
  v_src text;
  n_call int;
BEGIN
  IF public.serving_window_days() IS DISTINCT FROM 30 THEN
    RAISE EXCEPTION 'self-check 20261231211600: serving_window_days() answers %, not 30: W2 moves no window', public.serving_window_days();
  END IF;
  FOR r IN SELECT * FROM (VALUES
    ('public.posting_truth(text[])', 1, false, false, true)
  ) AS v(sig, sites, anon_x, auth_x, service_x) LOOP
    SELECT regexp_replace(regexp_replace(p.prosrc, '/\*.*?\*/', ' ', 'g'), '--[^\n]*', ' ', 'g') INTO v_src
      FROM pg_proc p WHERE p.oid = to_regprocedure(r.sig);
    IF v_src IS NULL THEN
      RAISE EXCEPTION 'self-check 20261231211600: % is missing', r.sig;
    END IF;
    n_call := (length(v_src) - length(replace(v_src, 'public.serving_window_days() * interval', ''))) / length('public.serving_window_days() * interval');
    IF n_call <> r.sites THEN
      RAISE EXCEPTION 'self-check 20261231211600: % reads the serving window % time(s), expected %', r.sig, n_call, r.sites;
    END IF;
    IF v_src ~* $re$effective_posted\s*>=\s*(now\(\)|v_now)\s*-\s*interval\s*'{1,2}[0-9]+ days$re$ THEN
      RAISE EXCEPTION 'self-check 20261231211600: % still types a serving window in days', r.sig;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_proc p WHERE p.oid = to_regprocedure(r.sig) AND p.prosecdef
                   AND EXISTS (SELECT 1 FROM unnest(p.proconfig) c WHERE c LIKE 'search_path=%')) THEN
      RAISE EXCEPTION 'self-check 20261231211600: % is no longer a definer with its search_path pinned', r.sig;
    END IF;
    IF has_function_privilege('anon', to_regprocedure(r.sig), 'EXECUTE') IS DISTINCT FROM r.anon_x
       OR has_function_privilege('authenticated', to_regprocedure(r.sig), 'EXECUTE') IS DISTINCT FROM r.auth_x
       OR has_function_privilege('service_role', to_regprocedure(r.sig), 'EXECUTE') IS DISTINCT FROM r.service_x THEN
      RAISE EXCEPTION 'self-check 20261231211600: % executes for a different set of roles than before (want anon %, authenticated %, service_role %)', r.sig, r.anon_x, r.auth_x, r.service_x;
    END IF;
    IF (SELECT concat_ws('|', p.prosecdef, p.provolatile, p.proconfig::text, p.proowner, p.prorettype, (SELECT array_agg(a::text ORDER BY a::text) FROM unnest(p.proacl) a)::text) FROM pg_proc p WHERE p.oid = to_regprocedure(r.sig))
       IS DISTINCT FROM nullif(current_setting('w2.before_20261231211600', true), '') THEN
      RAISE EXCEPTION 'self-check 20261231211600: % changed its security, volatility, settings, owner, return type or grants', r.sig;
    END IF;
  END LOOP;
  PERFORM set_config('w2.before_20261231211600', '', false);
END
$end$;
