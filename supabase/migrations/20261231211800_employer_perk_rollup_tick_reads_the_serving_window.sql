-- lovable-cron-fallback-reviewed: no cron; this file schedules no job and changes none: it redefines one serving reader so it reads the serving window from public.serving_window_days() instead of a typed number of days, every other byte of its body as its latest definition wrote it, grants restated as they were (reviewed 2026-12-31, feat/1231-window90-w2).
--
-- EMPLOYER_PERK_ROLLUP_TICK READS THE SERVING WINDOW (WINDOW-90 round W2, 2026-12-31).
--
-- The owner moved the job board's posting window from 30 days to 90 ("Let's do 90 days").
-- Before the window moves, every database reader that states it must read it from one
-- place, public.serving_window_days() (20261231210000), which still answers 30. This file
-- moves employer_perk_rollup_tick, one of the readers behind the company pages, the directory, the outlook, the perks, the actively-hiring list and the nightly company snapshots.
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
    RAISE EXCEPTION '20261231211800: public.serving_window_days() does not exist: apply 20261231210000 first';
  END IF;
  -- What each reader is before this file: the end-state block requires every attribute back unchanged.
  FOR r IN SELECT unnest(ARRAY[
    'public.employer_perk_rollup_tick(integer)'
  ]) AS sig LOOP
    v_oid := to_regprocedure(r.sig);
    IF v_oid IS NULL THEN
      RAISE EXCEPTION '20261231211800: % does not exist: this file redefines live readers and creates none', r.sig;
    END IF;
    PERFORM set_config('w2.before_20261231211800', (SELECT concat_ws('|', p.prosecdef, p.provolatile, p.proconfig::text, p.proowner, p.prorettype, (SELECT array_agg(a::text ORDER BY a::text) FROM unnest(p.proacl) a)::text)
      FROM pg_proc p WHERE p.oid = v_oid), false);
  END LOOP;
  -- Each static reader must be the definition this file was written from, or this file's own body (a re-run).
  FOR r IN SELECT * FROM (VALUES
    ('public.employer_perk_rollup_tick(integer)', '20261102164000', '9aae6b71edb84efce1fdc62f5ff98fa3', 'cd38dd3c18220c3e9fef90e84b189483')
  ) AS v(sig, source, was, now) LOOP
    SELECT md5(p.prosrc) INTO v_md5 FROM pg_proc p WHERE p.oid = to_regprocedure(r.sig);
    IF v_md5 IS DISTINCT FROM r.was AND v_md5 IS DISTINCT FROM r.now THEN
      RAISE EXCEPTION '20261231211800: the live body of % is neither the % definition nor this file''s: it drifted (another file redefined it). Regenerate this file from the newer body rather than overwrite it', r.sig, r.source;
    END IF;
  END LOOP;
END
$pre$;

-- employer_perk_rollup_tick: from 20261102164000_a_perk_is_shown_only_from_the_extractor_output_its_audit_judged.sql, 1 serving site(s).
CREATE OR REPLACE FUNCTION public.employer_perk_rollup_tick(p_budget_ms integer DEFAULT 90000)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
SET statement_timeout = '110s'
AS $$
DECLARE
  v_started  timestamptz := clock_timestamp();
  v_deadline timestamptz := clock_timestamp() + make_interval(secs => LEAST(GREATEST(COALESCE(p_budget_ms, 90000), 1000), 100000) / 1000.0);
  v_chunk    integer := COALESCE((SELECT c.rollup_chunk FROM public.employer_profile_config c WHERE c.id), 50000);
  v_cursor   text;
  v_lap_started timestamptz;
  v_lap_finished timestamptz;
  v_tokens   text[];
  v_last     text;
  v_n        integer;
  v_chunks   integer := 0;
  v_boards   integer := 0;
  v_rows     integer := 0;
  v_pruned   integer := 0;
  v_state    text := 'budget';
  v_budget   numeric := LEAST(GREATEST(COALESCE(p_budget_ms, 90000), 1000), 100000);
  v_est      numeric;
  v_slowest  numeric := 0;
  v_t0       timestamptz;
  v_work     integer;
BEGIN
  INSERT INTO public.employer_perk_rollup_state (id) VALUES (true) ON CONFLICT (id) DO NOTHING;
  SELECT s.lap_cursor, s.lap_started_at, s.lap_finished_at, COALESCE(s.ms_per_krow, 0)
    INTO v_cursor, v_lap_started, v_lap_finished, v_est
    FROM public.employer_perk_rollup_state s WHERE s.id FOR UPDATE;
  -- One chunk is expected to take at most a third of the budget.
  IF v_est > 0 THEN
    v_chunk := GREATEST(1000, LEAST(v_chunk, floor((v_budget / 3.0) / v_est * 1000)::integer));
  END IF;

  IF v_cursor IS NULL AND v_lap_finished IS NOT NULL AND v_lap_finished >= date_trunc('day', now()) THEN
    RETURN jsonb_build_object('ok', true, 'state', 'lap_done_today', 'lap_finished_at', v_lap_finished);
  END IF;
  IF v_cursor IS NULL THEN
    v_cursor := '';
    v_lap_started := now();
    UPDATE public.employer_perk_rollup_state s
       SET lap_started_at = v_lap_started, lap_cursor = '', lap_finished_at = NULL, chunks = 0, boards = 0, rows_written = 0
     WHERE s.id;
  END IF;

  LOOP
    IF clock_timestamp() >= v_deadline THEN
      v_state := 'budget';
      EXIT;
    END IF;
    -- Never start a chunk the slowest one seen would carry past the budget.
    IF v_chunks > 0
       AND clock_timestamp() + make_interval(secs => 1.5 * GREATEST(v_est, v_slowest) * v_chunk / 1000.0 / 1000.0) > v_deadline THEN
      v_state := 'budget';
      EXIT;
    END IF;
    v_t0 := clock_timestamp();

    SELECT array_agg(DISTINCT w.company_token), max(w.company_token) INTO v_tokens, v_last
      FROM (SELECT e.company_token FROM public.employer_perk_postings e
             WHERE e.company_token > v_cursor
             ORDER BY e.company_token
             LIMIT v_chunk) w;

    IF v_last IS NULL THEN
      DELETE FROM public.employer_perk_rollups r WHERE r.company_token > v_cursor;
      DELETE FROM public.employer_perk_board_flags f WHERE f.company_token > v_cursor;
      DELETE FROM public.employer_perk_lines l
       WHERE l.line_hash IN (SELECT o.line_hash FROM public.employer_perk_lines o
                              WHERE o.last_seen_at < now() - interval '45 days' LIMIT 50000);
      DELETE FROM public.employer_profile_runs r WHERE r.started_at < now() - interval '30 days';
      v_lap_finished := now();
      v_cursor := NULL;
      v_state := 'lap_finished';
      EXIT;
    END IF;

    SELECT count(*)::integer INTO v_work FROM public.employer_perk_postings e WHERE e.company_token = ANY (v_tokens);

    -- Rows whose posting left the serving set are not "open postings".
    DELETE FROM public.employer_perk_postings e
     WHERE e.company_token = ANY (v_tokens)
       AND NOT EXISTS (SELECT 1 FROM public.job_board_postings p
                        WHERE p.id = e.posting_id
                          AND p.missing_since IS NULL
                          AND p.effective_posted >= now() - public.serving_window_days() * interval '1 day');
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_pruned := v_pruned + v_n;

    DELETE FROM public.employer_perk_rollups r WHERE r.company_token > v_cursor AND r.company_token <= v_last;
    DELETE FROM public.employer_perk_board_flags f WHERE f.company_token > v_cursor AND f.company_token <= v_last;

    -- A franchisee sets its own benefits: a board where 30% or more of the
    -- readable postings say so shows none. An agency board's perks are the
    -- agency's, never its clients'.
    INSERT INTO public.employer_perk_board_flags (source, company_token, flag, share, postings, as_of)
    SELECT e.source, e.company_token, 'franchise',
           round((count(*) FILTER (WHERE e.franchise))::numeric / count(*), 3), count(*)::integer, now()
      FROM public.employer_perk_postings e
     WHERE e.company_token = ANY (v_tokens) AND e.readable
     GROUP BY e.source, e.company_token
    HAVING (count(*) FILTER (WHERE e.franchise)) * 10 >= 3 * count(*)
    ON CONFLICT DO NOTHING;
    INSERT INTO public.employer_perk_board_flags (source, company_token, flag, share, postings, as_of)
    SELECT e.source, e.company_token, 'agency',
           round((count(*) FILTER (WHERE e.agency))::numeric / count(*), 3), count(*)::integer, now()
      FROM public.employer_perk_postings e
     WHERE e.company_token = ANY (v_tokens)
     GROUP BY e.source, e.company_token
    HAVING (count(*) FILTER (WHERE e.agency)) * 2 >= count(*)
    ON CONFLICT DO NOTHING;

    WITH base AS (
      SELECT e.posting_id, e.source, e.company_token, e.country, e.perks_y, e.perks_q, e.perks_n, e.quote_line_hash, e.extracted_at,
             e.extractor_version
        FROM public.employer_perk_postings e
       WHERE e.company_token = ANY (v_tokens)
         AND e.readable AND e.english AND NOT e.franchise AND NOT e.agency
         AND e.country IS NOT NULL AND e.country <> ''
         AND NOT EXISTS (SELECT 1 FROM public.employer_perk_board_flags f
                          WHERE f.company_token = e.company_token AND f.source = e.source)
    ),
    grp AS (
      SELECT b.source, b.company_token, b.country, count(*)::integer AS n, min(b.extracted_at) AS read_from,
             CASE WHEN min(b.extractor_version) = max(b.extractor_version) THEN min(b.extractor_version) END AS version
        FROM base b
       GROUP BY b.source, b.company_token, b.country
      HAVING count(*) >= 5
    ),
    hits AS (
      SELECT b.source, b.company_token, b.country, k.perk, b.posting_id,
             (k.counts = 'positive' AND ((b.perks_q >> k.bit) & 1) = 1) AS hedged,
             b.quote_line_hash[k.bit + 1] AS qh
        FROM base b
        JOIN grp g ON g.source = b.source AND g.company_token = b.company_token AND g.country = b.country
       CROSS JOIN public.employer_profile_perk_publish k
       WHERE CASE WHEN k.counts = 'negation' THEN ((b.perks_n >> k.bit) & 1) = 1
                  ELSE (((b.perks_y | b.perks_q) >> k.bit) & 1) = 1 END
    ),
    agg AS (
      SELECT h.source, h.company_token, h.country, h.perk, count(*)::integer AS k,
             (count(*) FILTER (WHERE h.hedged))::integer AS q
        FROM hits h
       GROUP BY h.source, h.company_token, h.country, h.perk
    ),
    modal AS (
      SELECT DISTINCT ON (x.source, x.company_token, x.country, x.perk)
             x.source, x.company_token, x.country, x.perk, x.qh, x.cnt, x.pid
        FROM (SELECT h.source, h.company_token, h.country, h.perk, h.qh, count(*)::integer AS cnt, min(h.posting_id) AS pid
                FROM hits h WHERE h.qh IS NOT NULL
               GROUP BY h.source, h.company_token, h.country, h.perk, h.qh) x
       ORDER BY x.source, x.company_token, x.country, x.perk, x.cnt DESC, x.qh
    )
    INSERT INTO public.employer_perk_rollups
      (source, company_token, country, perk, k, n, standard_text, qualified_share, quote_hash, quote_posting_id, as_of, extractor_version)
    SELECT a.source, a.company_token, a.country, a.perk, a.k, g.n,
           COALESCE(m.cnt * 5 >= a.k * 4, false),
           round(a.q::numeric / a.k, 3),
           m.qh, m.pid, g.read_from, g.version
      FROM agg a
      JOIN grp g ON g.source = a.source AND g.company_token = a.company_token AND g.country = a.country
      LEFT JOIN modal m ON m.source = a.source AND m.company_token = a.company_token AND m.country = a.country AND m.perk = a.perk
     WHERE a.k >= 2 AND a.k * 10 >= g.n
    ON CONFLICT DO NOTHING;
    GET DIAGNOSTICS v_n = ROW_COUNT;

    v_rows := v_rows + v_n;
    v_chunks := v_chunks + 1;
    v_boards := v_boards + COALESCE(cardinality(v_tokens), 0);
    v_cursor := v_last;
    v_slowest := GREATEST(v_slowest,
      extract(epoch FROM clock_timestamp() - v_t0) * 1000.0 * 1000.0 / GREATEST(v_work, 1));
  END LOOP;

  UPDATE public.employer_perk_rollup_state s
     SET lap_cursor = v_cursor, lap_started_at = v_lap_started, lap_finished_at = v_lap_finished,
         chunks = s.chunks + v_chunks, boards = s.boards + v_boards, rows_written = s.rows_written + v_rows,
         ms_per_krow = CASE WHEN v_chunks > 0 THEN round(v_slowest, 3) ELSE s.ms_per_krow END,
         updated_at = now()
   WHERE s.id;
  INSERT INTO public.employer_profile_runs (kind, started_at, finished_at, ok, boards, postings_written, note)
  VALUES ('rollup', v_started, clock_timestamp(), true, v_boards, v_rows,
          format('state=%s chunks=%s pruned=%s cursor=%s', v_state, v_chunks, v_pruned, COALESCE(v_cursor, '(lap done)')));
  RETURN jsonb_build_object('ok', true, 'state', v_state, 'chunks', v_chunks, 'boards', v_boards, 'rows', v_rows,
                            'pruned', v_pruned, 'cursor', v_cursor, 'chunk_rows', v_chunk, 'ms_per_krow', round(v_slowest, 3),
                            'ms', round(extract(epoch FROM clock_timestamp() - v_started) * 1000));
END;
$$;

REVOKE ALL ON FUNCTION public.employer_perk_rollup_tick(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.employer_perk_rollup_tick(integer) TO service_role;

DO $end$
DECLARE
  r record;
  v_src text;
  n_call int;
BEGIN
  IF public.serving_window_days() IS DISTINCT FROM 30 THEN
    RAISE EXCEPTION 'self-check 20261231211800: serving_window_days() answers %, not 30: W2 moves no window', public.serving_window_days();
  END IF;
  FOR r IN SELECT * FROM (VALUES
    ('public.employer_perk_rollup_tick(integer)', 1, false, false, true)
  ) AS v(sig, sites, anon_x, auth_x, service_x) LOOP
    SELECT regexp_replace(regexp_replace(p.prosrc, '/\*.*?\*/', ' ', 'g'), '--[^\n]*', ' ', 'g') INTO v_src
      FROM pg_proc p WHERE p.oid = to_regprocedure(r.sig);
    IF v_src IS NULL THEN
      RAISE EXCEPTION 'self-check 20261231211800: % is missing', r.sig;
    END IF;
    n_call := (length(v_src) - length(replace(v_src, 'public.serving_window_days() * interval', ''))) / length('public.serving_window_days() * interval');
    IF n_call <> r.sites THEN
      RAISE EXCEPTION 'self-check 20261231211800: % reads the serving window % time(s), expected %', r.sig, n_call, r.sites;
    END IF;
    IF v_src ~* $re$effective_posted\s*>=\s*(now\(\)|v_now)\s*-\s*interval\s*'{1,2}[0-9]+ days$re$ THEN
      RAISE EXCEPTION 'self-check 20261231211800: % still types a serving window in days', r.sig;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_proc p WHERE p.oid = to_regprocedure(r.sig) AND p.prosecdef
                   AND EXISTS (SELECT 1 FROM unnest(p.proconfig) c WHERE c LIKE 'search_path=%')) THEN
      RAISE EXCEPTION 'self-check 20261231211800: % is no longer a definer with its search_path pinned', r.sig;
    END IF;
    IF has_function_privilege('anon', to_regprocedure(r.sig), 'EXECUTE') IS DISTINCT FROM r.anon_x
       OR has_function_privilege('authenticated', to_regprocedure(r.sig), 'EXECUTE') IS DISTINCT FROM r.auth_x
       OR has_function_privilege('service_role', to_regprocedure(r.sig), 'EXECUTE') IS DISTINCT FROM r.service_x THEN
      RAISE EXCEPTION 'self-check 20261231211800: % executes for a different set of roles than before (want anon %, authenticated %, service_role %)', r.sig, r.anon_x, r.auth_x, r.service_x;
    END IF;
    IF (SELECT concat_ws('|', p.prosecdef, p.provolatile, p.proconfig::text, p.proowner, p.prorettype, (SELECT array_agg(a::text ORDER BY a::text) FROM unnest(p.proacl) a)::text) FROM pg_proc p WHERE p.oid = to_regprocedure(r.sig))
       IS DISTINCT FROM nullif(current_setting('w2.before_20261231211800', true), '') THEN
      RAISE EXCEPTION 'self-check 20261231211800: % changed its security, volatility, settings, owner, return type or grants', r.sig;
    END IF;
  END LOOP;
  PERFORM set_config('w2.before_20261231211800', '', false);
END
$end$;
