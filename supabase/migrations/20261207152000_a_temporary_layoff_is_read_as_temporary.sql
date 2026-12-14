-- lovable-cron-fallback-reviewed: no cron; this file schedules nothing (reviewed 2026-11-21 in the bug fix lane data-pages).
--
-- A TEMPORARY LAYOFF IS READ AS TEMPORARY (S10-122).
--
-- A state WARN notice says whether the layoff or closure is permanent or
-- temporary, and layoff-filings stores it (warn.ts temporaryOf, the column
-- layoff_filings.is_temporary, NULL when the notice says neither). Neither
-- reader returned it, so the line printed " (site closure)" for every notice
-- of type closure: a temporary closure read as a site shutting for good, on
-- the card beside the roles a job seeker is weighing.
--
-- 1. Both readers return the flag as stored: lf_is_temporary on
--    get_employer_layoff_filings, la_is_temporary on
--    get_employer_layoff_filings_all (TRUE, FALSE, or NULL when the notice
--    says neither and for every 8-K). The page prints a temporary clause
--    instead of " (site closure)" when it is TRUE.
-- 2. A RETURNS TABLE change cannot be CREATE OR REPLACE'd, so each reader is
--    dropped and created in this one file, with its body otherwise exactly
--    what runs live: 20261009160000's text with the site expression
--    20261113110000 put in from the catalogue (public.layoff_site_text). The
--    drop happens only after the live bodies are read for that expression and
--    for the predicates this file restates; a live reader that drifted from
--    them is refused, and nothing is dropped. Their comments are restated
--    with the new column, and their grants re-issued exactly as before:
--    REVOKE from PUBLIC, anon and authenticated first, then EXECUTE to anon,
--    authenticated and service_role (both are client-callable readers on the
--    census allowlist under the same signatures; neither gains a caller).
--
-- agent-mcp reads lf_* by name through the service role; an added column
-- changes none of its answers.
--
-- The last block reads the end state back and runs both new bodies over two
-- temporary tables: a temporary closure notice must answer TRUE and a
-- permanent one FALSE. Nothing outside the session's temporary schema is
-- written. Safe to run twice.

SET LOCAL statement_timeout = '2min';

-- 0. the live readers are what this file restates, or nothing is dropped.
DO $drift$
DECLARE
  v_fn  text;
  v_def text;
  v_need text[] := ARRAY[
    'public.layoff_site_text(f.site_raw, f.site_city) AS site_text',
    'm.matched_via IN (''exact_multitoken'', ''alias'')',
    'f.status = ''active''',
    'f.form IS DISTINCT FROM ''8-K/A''',
    'CASE WHEN f.source = ''state_warn'' THEN true ELSE f.is_workforce_event END AS workforce'
  ];
  v_bit text;
BEGIN
  FOREACH v_fn IN ARRAY ARRAY['public.get_employer_layoff_filings(text[])', 'public.get_employer_layoff_filings_all(text)'] LOOP
    IF to_regprocedure(v_fn) IS NULL THEN
      CONTINUE;
    END IF;
    v_def := pg_get_functiondef(to_regprocedure(v_fn));
    IF position('is_temporary' IN v_def) > 0 THEN
      CONTINUE;
    END IF;
    FOREACH v_bit IN ARRAY v_need LOOP
      IF position(v_bit IN v_def) = 0 THEN
        RAISE EXCEPTION '%: the live definition no longer holds "%"; it drifted from 20261009160000 and 20261113110000 -- refusing to replace it', v_fn, v_bit;
      END IF;
    END LOOP;
  END LOOP;
END
$drift$;

-- 1. the card and detail reader.
DROP FUNCTION IF EXISTS public.get_employer_layoff_filings(text[]);
CREATE OR REPLACE FUNCTION public.get_employer_layoff_filings(p_tokens text[])
RETURNS TABLE (
  lf_company_token  text,
  lf_source         text,
  lf_relation       text,
  lf_filer          text,
  lf_event_date     date,
  lf_event_basis    text,
  lf_public_date    date,
  lf_public_basis   text,
  lf_state          text,
  lf_site           text,
  lf_workers        int,
  lf_event_type     text,
  lf_effective_date date,
  lf_pct            numeric,
  lf_headcount      int,
  lf_form           text,
  lf_source_url     text,
  lf_source_name    text,
  lf_read_at        timestamptz,
  lf_more_n         int,
  lf_workforce      boolean,
  lf_is_temporary   boolean
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
SET statement_timeout = '5s'
AS $$
  WITH k AS (
    SELECT 90 AS layoff_display_max_age_days,
           50 AS layoff_warn_min_workers
  ),
  toks AS (
    SELECT DISTINCT t.tok
    FROM unnest((COALESCE(p_tokens, '{}'::text[]))[1:200]) AS t(tok)
    WHERE t.tok IS NOT NULL AND t.tok <> ''
  ),
  q AS (
    SELECT m.company_token AS tok,
           m.relation      AS rel,
           f.source, f.filer_raw, f.event_date, f.event_basis, f.public_date, f.public_basis,
           f.state, public.layoff_site_text(f.site_raw, f.site_city) AS site_text, f.workers, f.event_type, f.effective_date,
           f.pct, f.headcount, f.form, f.source_url, f.source_name, f.source_read_at,
           CASE WHEN f.source = 'state_warn' THEN true ELSE f.is_workforce_event END AS workforce,
           f.is_temporary  AS temporary,
           row_number() OVER (PARTITION BY m.company_token ORDER BY f.event_date DESC, f.public_date DESC, f.filing_id) AS rn,
           count(*)     OVER (PARTITION BY m.company_token) AS n_all
    FROM public.layoff_matches m
    JOIN public.layoff_filings f ON f.filing_id = m.filing_id
    WHERE m.company_token IN (SELECT t.tok FROM toks t)
      AND m.matched_via IN ('exact_multitoken', 'alias')
      AND f.status = 'active'
      AND f.source_url IS NOT NULL
      AND f.event_date >= current_date - (SELECT kk.layoff_display_max_age_days FROM k kk)
      AND f.event_date <= f.source_read_at::date
      AND (f.source <> 'state_warn' OR f.workers >= (SELECT kk.layoff_warn_min_workers FROM k kk))
      AND f.form IS DISTINCT FROM '8-K/A'
  )
  SELECT
    t.tok             AS lf_company_token,
    q.source          AS lf_source,
    q.rel             AS lf_relation,
    q.filer_raw       AS lf_filer,
    q.event_date      AS lf_event_date,
    q.event_basis     AS lf_event_basis,
    q.public_date     AS lf_public_date,
    q.public_basis    AS lf_public_basis,
    q.state::text     AS lf_state,
    q.site_text       AS lf_site,
    q.workers         AS lf_workers,
    q.event_type      AS lf_event_type,
    q.effective_date  AS lf_effective_date,
    q.pct             AS lf_pct,
    q.headcount       AS lf_headcount,
    q.form            AS lf_form,
    q.source_url      AS lf_source_url,
    q.source_name     AS lf_source_name,
    q.source_read_at  AS lf_read_at,
    CASE WHEN q.tok IS NULL THEN 0 ELSE (q.n_all - 1)::int END AS lf_more_n,
    q.workforce       AS lf_workforce,
    q.temporary       AS lf_is_temporary
  FROM toks t
  LEFT JOIN q ON q.tok = t.tok AND q.rn = 1
  ORDER BY t.tok;
$$;

COMMENT ON FUNCTION public.get_employer_layoff_filings(text[]) IS
  'One row per distinct board token asked (up to 200): the newest qualifying layoff filing joined to '
  'that token by layoff_matches, or a row with lf_source NULL when nothing qualifies -- a row is an '
  'answer and no row is never no filing. Qualifying means matched via alias or exact_multitoken, '
  'status active, a source_url, event_date within the display window and not after our read, a WARN '
  'row stating at least the single-site worker bar (NULL never prints), and never an 8-K/A. Prints '
  'filer_raw, both dates with their bases, and our read time; no adjective, no verdict. lf_site is '
  'public.layoff_site_text (the street with its town, 20261113110000). lf_workforce: TRUE for a WARN '
  'notice, the parser''s is_workforce_event for an 8-K (NULL/FALSE = an exit-cost filing that '
  'describes no workforce event we could read). lf_is_temporary: the notice''s own permanent or '
  'temporary wording as stored (TRUE temporary, FALSE permanent, NULL when it says neither and for '
  'every 8-K), so a temporary closure is never printed as a site closure (20261207152000).';

REVOKE ALL ON FUNCTION public.get_employer_layoff_filings(text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_employer_layoff_filings(text[]) TO anon, authenticated, service_role;

-- 2. the employer page reader.
DROP FUNCTION IF EXISTS public.get_employer_layoff_filings_all(text);
CREATE OR REPLACE FUNCTION public.get_employer_layoff_filings_all(p_token text)
RETURNS TABLE (
  la_company_token  text,
  la_source         text,
  la_relation       text,
  la_filer          text,
  la_event_date     date,
  la_event_basis    text,
  la_public_date    date,
  la_public_basis   text,
  la_state          text,
  la_site           text,
  la_workers        int,
  la_event_type     text,
  la_effective_date date,
  la_pct            numeric,
  la_headcount      int,
  la_form           text,
  la_source_url     text,
  la_source_name    text,
  la_read_at        timestamptz,
  la_total_n        int,
  la_workforce      boolean,
  la_is_temporary   boolean
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
SET statement_timeout = '5s'
AS $$
  WITH k AS (
    SELECT 90 AS layoff_display_max_age_days,
           50 AS layoff_warn_min_workers
  ),
  q AS (
    SELECT m.company_token AS tok,
           m.relation      AS rel,
           f.source, f.filer_raw, f.event_date, f.event_basis, f.public_date, f.public_basis,
           f.state, public.layoff_site_text(f.site_raw, f.site_city) AS site_text, f.workers, f.event_type, f.effective_date,
           f.pct, f.headcount, f.form, f.source_url, f.source_name, f.source_read_at, f.filing_id,
           CASE WHEN f.source = 'state_warn' THEN true ELSE f.is_workforce_event END AS workforce,
           f.is_temporary  AS temporary,
           count(*) OVER () AS n_all
    FROM public.layoff_matches m
    JOIN public.layoff_filings f ON f.filing_id = m.filing_id
    WHERE m.company_token = p_token
      AND m.matched_via IN ('exact_multitoken', 'alias')
      AND f.status = 'active'
      AND f.source_url IS NOT NULL
      AND f.event_date >= current_date - (SELECT kk.layoff_display_max_age_days FROM k kk)
      AND f.event_date <= f.source_read_at::date
      AND (f.source <> 'state_warn' OR f.workers >= (SELECT kk.layoff_warn_min_workers FROM k kk))
      AND f.form IS DISTINCT FROM '8-K/A'
  )
  SELECT
    q.tok             AS la_company_token,
    q.source          AS la_source,
    q.rel             AS la_relation,
    q.filer_raw       AS la_filer,
    q.event_date      AS la_event_date,
    q.event_basis     AS la_event_basis,
    q.public_date     AS la_public_date,
    q.public_basis    AS la_public_basis,
    q.state::text     AS la_state,
    q.site_text       AS la_site,
    q.workers         AS la_workers,
    q.event_type      AS la_event_type,
    q.effective_date  AS la_effective_date,
    q.pct             AS la_pct,
    q.headcount       AS la_headcount,
    q.form            AS la_form,
    q.source_url      AS la_source_url,
    q.source_name     AS la_source_name,
    q.source_read_at  AS la_read_at,
    q.n_all::int      AS la_total_n,
    q.workforce       AS la_workforce,
    q.temporary       AS la_is_temporary
  FROM q
  ORDER BY q.event_date DESC, q.public_date DESC, q.filing_id
  LIMIT 20;
$$;

COMMENT ON FUNCTION public.get_employer_layoff_filings_all(text) IS
  'Every qualifying layoff filing joined to one board token, newest first, at most 20, under exactly '
  'the predicates get_employer_layoff_filings uses (alias or exact_multitoken match, status active, a '
  'source_url, the display window, not after our read, the WARN worker bar, never an 8-K/A). '
  'la_total_n is the count before the limit. Lander only; zero rows prints nothing. la_site, '
  'la_workforce and la_is_temporary as lf_site, lf_workforce and lf_is_temporary (20261207152000).';

REVOKE ALL ON FUNCTION public.get_employer_layoff_filings_all(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_employer_layoff_filings_all(text) TO anon, authenticated, service_role;

-- 3. the end state, read back, and both bodies run over two notices.
DO $verify$
DECLARE
  v_fn     text;
  v_def    text;
  v_src    text;
  v_census text;
  v_probe  text;
  v_tmp    boolean;
  v_all    boolean[];
BEGIN
  FOREACH v_fn IN ARRAY ARRAY['public.get_employer_layoff_filings(text[])', 'public.get_employer_layoff_filings_all(text)'] LOOP
    IF to_regprocedure(v_fn) IS NULL THEN
      RAISE EXCEPTION '% is missing after this file', v_fn;
    END IF;
    v_def := pg_get_functiondef(to_regprocedure(v_fn));
    IF position('public.layoff_site_text(f.site_raw, f.site_city) AS site_text' IN v_def) = 0
       OR position('COALESCE(NULLIF(f.site_raw' IN v_def) > 0 THEN
      RAISE EXCEPTION '% prints a bare street as the site again', v_fn;
    END IF;
    IF NOT (SELECT p.prosecdef AND 'search_path=public' = ANY (p.proconfig) AND 'statement_timeout=5s' = ANY (p.proconfig)
              FROM pg_proc p WHERE p.oid = to_regprocedure(v_fn)) THEN
      RAISE EXCEPTION '% lost SECURITY DEFINER, its pinned search_path or its five-second header', v_fn;
    END IF;
    IF NOT has_function_privilege('anon', v_fn, 'EXECUTE') OR NOT has_function_privilege('authenticated', v_fn, 'EXECUTE') THEN
      RAISE EXCEPTION '% lost its read grant: every card would stop reading filings', v_fn;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_proc p, aclexplode(p.proacl) a WHERE p.oid = to_regprocedure(v_fn) AND a.grantee = 0) THEN
      RAISE EXCEPTION '% is granted to PUBLIC', v_fn;
    END IF;
  END LOOP;
  IF NOT EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public' AND p.proname = 'get_employer_layoff_filings'
       AND 'lf_is_temporary' = ANY (p.proargnames) AND 'lf_workforce' = ANY (p.proargnames) AND 'lf_site' = ANY (p.proargnames)
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public' AND p.proname = 'get_employer_layoff_filings_all'
       AND 'la_is_temporary' = ANY (p.proargnames) AND 'la_workforce' = ANY (p.proargnames) AND 'la_site' = ANY (p.proargnames)
  ) THEN
    RAISE EXCEPTION 'a layoff reader does not return its temporary flag beside its site and workforce columns';
  END IF;
  SELECT p.prosrc INTO v_census FROM pg_proc p WHERE p.oid = to_regprocedure('public.client_callable_census()');
  IF v_census IS NULL
     OR position('public.get_employer_layoff_filings(text[])' IN v_census) = 0
     OR position('public.get_employer_layoff_filings_all(text)' IN v_census) = 0 THEN
    RAISE EXCEPTION 'the census does not name both layoff readers by the signatures they have';
  END IF;

  -- Both bodies, pointed at temporary copies of the two tables they read:
  -- one board matched to a temporary closure notice dated five days ago and a
  -- permanent one dated ten days ago.
  DROP TABLE IF EXISTS pg_temp.fdl_matches, pg_temp.fdl_filings;
  CREATE TEMP TABLE fdl_matches (company_token text, relation text, filing_id text, matched_via text);
  CREATE TEMP TABLE fdl_filings (
    filing_id text, source text, filer_raw text, event_date date, event_basis text, public_date date,
    public_basis text, state text, site_raw text, site_city text, workers int, event_type text,
    effective_date date, pct numeric, headcount int, form text, source_url text, source_name text,
    source_read_at timestamptz, is_workforce_event boolean, status text, is_temporary boolean);
  INSERT INTO pg_temp.fdl_filings VALUES
    ('fdl:tmp',  'state_warn', 'Acme Foods', current_date - 5,  'warn_notice_date', current_date - 4, 'state_posted', 'NY',
     '1 Main St', 'Albany', 120, 'closure', current_date + 20, NULL, NULL, NULL, 'https://dol.ny.gov/warn', 'NY DOL', now(), NULL, 'active', true),
    ('fdl:perm', 'state_warn', 'Acme Foods', current_date - 10, 'warn_notice_date', current_date - 9, 'state_posted', 'NY',
     '2 Side St', 'Troy',   80,  'closure', current_date + 15, NULL, NULL, NULL, 'https://dol.ny.gov/warn', 'NY DOL', now(), NULL, 'active', false);
  INSERT INTO pg_temp.fdl_matches VALUES ('fdl-board', 'filer', 'fdl:tmp', 'alias'), ('fdl-board', 'filer', 'fdl:perm', 'alias');

  SELECT p.prosrc INTO v_src FROM pg_proc p WHERE p.oid = to_regprocedure('public.get_employer_layoff_filings(text[])');
  v_probe := replace(replace(v_src, 'public.layoff_matches', 'pg_temp.fdl_matches'), 'public.layoff_filings', 'pg_temp.fdl_filings');
  IF position('public.layoff_matches' IN v_probe) > 0 OR position('public.layoff_filings' IN v_probe) > 0 THEN
    RAISE EXCEPTION 'the self-check could not point get_employer_layoff_filings at its own copies';
  END IF;
  EXECUTE 'CREATE OR REPLACE FUNCTION pg_temp.fdl_one(p_tokens text[]) RETURNS TABLE (tok text, is_temporary boolean) '
       || 'LANGUAGE sql STABLE AS ' || quote_literal('SELECT x.lf_company_token, x.lf_is_temporary FROM ('
       || rtrim(btrim(v_probe, E' \t\r\n'), ';') || ') x');
  SELECT o.is_temporary INTO v_tmp FROM pg_temp.fdl_one(ARRAY['fdl-board']) o;

  SELECT p.prosrc INTO v_src FROM pg_proc p WHERE p.oid = to_regprocedure('public.get_employer_layoff_filings_all(text)');
  v_probe := replace(replace(v_src, 'public.layoff_matches', 'pg_temp.fdl_matches'), 'public.layoff_filings', 'pg_temp.fdl_filings');
  IF position('public.layoff_matches' IN v_probe) > 0 OR position('public.layoff_filings' IN v_probe) > 0 THEN
    RAISE EXCEPTION 'the self-check could not point get_employer_layoff_filings_all at its own copies';
  END IF;
  EXECUTE 'CREATE OR REPLACE FUNCTION pg_temp.fdl_all(p_token text) RETURNS TABLE (is_temporary boolean, event_date date) '
       || 'LANGUAGE sql STABLE AS ' || quote_literal('SELECT x.la_is_temporary, x.la_event_date FROM ('
       || rtrim(btrim(v_probe, E' \t\r\n'), ';') || ') x');
  SELECT array_agg(o.is_temporary ORDER BY o.event_date DESC) INTO v_all FROM pg_temp.fdl_all('fdl-board') o;

  DROP FUNCTION pg_temp.fdl_one(text[]);
  DROP FUNCTION pg_temp.fdl_all(text);
  DROP TABLE pg_temp.fdl_matches, pg_temp.fdl_filings;

  IF v_tmp IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'get_employer_layoff_filings: a temporary closure notice answered lf_is_temporary %, not TRUE', v_tmp;
  END IF;
  IF v_all IS DISTINCT FROM ARRAY[true, false] THEN
    RAISE EXCEPTION 'get_employer_layoff_filings_all: a temporary and a permanent notice answered %, not {t,f} newest first', v_all;
  END IF;
END
$verify$;

NOTIFY pgrst, 'reload schema';
