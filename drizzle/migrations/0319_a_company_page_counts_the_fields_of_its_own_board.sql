-- lovable-cron-fallback-reviewed: no cron; this file schedules no job and changes none: it rewrites one reader (get_company_intel) from the catalogue to add three keys about the board's own rows, with its grants restated as they were (reviewed 2026-12-31, feat/1230-get-found-r12).
--
-- A COMPANY PAGE COUNTS THE FIELDS OF ITS OWN BOARD (get-found round 12).
--
-- WHAT WAS MISSING. get_company_intel reads every posting of the employer's
-- hiring system: on a Workday, Oracle or UKG tenant that is every career site
-- of the tenant (employer_segment, 20261012101000; one site at a time only when
-- the tenant hosts another employer, 20261012135000). It answers the top three
-- fields and countries of that whole read, and no total. So the baked company
-- page (get-found round 11) could name "N open roles in <top field>" only on a
-- board that is its own hiring system (a token with no "~"): on a sub-site the
-- top field may be another site's. On round 1's 41 captured live company pages
-- 3 passed that gate.
--
-- WHAT THIS ADDS. Three keys, from the same `posts` rows the reader already
-- holds (open, dated inside the board's 30-day window, from the board's own
-- systems), filtered to the board itself (company_token = p_token):
--   board_open        the board's own open roles (the sum of open_by_source);
--   board_categories  its top three named fields ('other' left out), as
--                     categories is shaped: [{category, n}], largest first;
--   board_countries   its top three countries, as countries is shaped.
-- Every other key, and every figure in it, is unchanged. A board with no rows
-- answers board_open 0 and two empty lists.
--
-- AN OLD READER STAYS RIGHT. The bake feature-detects the keys: an answer
-- without board_categories and board_open reads as before (the field title on
-- own-system boards only). React reads none of the new keys.
--
-- HOW. Rewritten FROM THE CATALOGUE like 20261012137000: the live body must
-- carry 20261012137000's own_site CTE, exactly one `  by_source AS (` CTE and
-- the one closing line this file extends, or the file refuses rather than
-- overwrite a body it does not know. Signature, return type, security,
-- volatility, settings (search_path and the 15-second timeout), owner and
-- grants are compared before and after the rewrite in the same block. A body
-- that already answers board_categories is left alone, so the file is safe to
-- run twice. The grants are then restated as 20261012137000 wrote them: no
-- role gains anything.
--
-- Self-verifying (end-state block): the three keys are in the body and in a
-- made-up token's answer, the reader is still a STABLE definer returning jsonb
-- with both settings, it still asks the hosting-tenant helper once, and anon,
-- authenticated and service_role execute it while PUBLIC holds nothing.

SET LOCAL statement_timeout = '2min';

DO $mig$
DECLARE
  v_fn    text := 'public.get_company_intel(text)';
  v_cte   text := E'  by_source AS (';
  v_close text := E'    ''open_by_source'', by_source.v\n  )\n  FROM prof, sal, cats, countries, trend, by_source;';
  v_head  text := 'own_site AS MATERIALIZED (';
  v_board text := E'  board_posts AS MATERIALIZED (\n'
    || E'    SELECT b.category, b.country FROM posts b WHERE b.company_token = p_token\n'
    || E'  ),\n'
    || E'  board_total AS (\n'
    || E'    SELECT count(*)::int AS n FROM board_posts\n'
    || E'  ),\n'
    || E'  board_cats AS (\n'
    || E'    SELECT COALESCE(jsonb_agg(jsonb_build_object(''category'', category, ''n'', n) ORDER BY n DESC, category), ''[]''::jsonb) AS v\n'
    || E'    FROM (\n'
    || E'      SELECT category, count(*)::int AS n FROM board_posts\n'
    || E'      WHERE category IS NOT NULL AND category <> '''' AND category <> ''other''\n'
    || E'      GROUP BY category ORDER BY n DESC, category LIMIT 3\n'
    || E'    ) c\n'
    || E'  ),\n'
    || E'  board_countries AS (\n'
    || E'    SELECT COALESCE(jsonb_agg(jsonb_build_object(''country'', country, ''n'', n) ORDER BY n DESC, country), ''[]''::jsonb) AS v\n'
    || E'    FROM (\n'
    || E'      SELECT country, count(*)::int AS n FROM board_posts\n'
    || E'      WHERE country IS NOT NULL AND country <> ''''\n'
    || E'      GROUP BY country ORDER BY n DESC, country LIMIT 3\n'
    || E'    ) c\n'
    || E'  ),\n';
  v_closed text := E'    ''open_by_source'', by_source.v,\n'
    || E'    ''board_open'', board_total.n,\n'
    || E'    ''board_categories'', board_cats.v,\n'
    || E'    ''board_countries'', board_countries.v\n'
    || E'  )\n'
    || E'  FROM prof, sal, cats, countries, trend, by_source, board_total, board_cats, board_countries;';
  v_def   text;
  v_new   text;
  v_pre   text;
  v_post  text;
  n_cte   int;
  n_close int;
BEGIN
  IF to_regprocedure(v_fn) IS NULL THEN
    RAISE EXCEPTION '% does not exist: this file rewrites a live reader and creates none', v_fn;
  END IF;
  v_def := pg_get_functiondef(v_fn::regprocedure);
  IF position('''board_categories''' IN v_def) > 0 THEN
    RAISE NOTICE '% already answers the board''s own fields (a re-run)', v_fn;
    RETURN;
  END IF;
  IF position(v_head IN v_def) = 0 THEN
    RAISE EXCEPTION '%: the live body has no own_site CTE: apply 20261012137000 first', v_fn;
  END IF;
  n_cte := (length(v_def) - length(replace(v_def, v_cte, ''))) / length(v_cte);
  n_close := (length(v_def) - length(replace(v_def, v_close, ''))) / length(v_close);
  IF n_cte <> 1 OR n_close <> 1 THEN
    RAISE EXCEPTION '%: expected the 20261012137000 body (one by_source CTE and one closing select), found % and %; it drifted -- read pg_get_functiondef and fold this change in rather than overwrite it',
      v_fn, n_cte, n_close;
  END IF;

  SELECT concat_ws(' | ', p.prorettype::regtype::text, pg_get_function_arguments(p.oid),
                   'definer=' || p.prosecdef::text, 'volatile=' || p.provolatile::text,
                   'parallel=' || p.proparallel::text, 'strict=' || p.proisstrict::text,
                   'config=' || COALESCE(array_to_string(p.proconfig, ','), ''),
                   'owner=' || p.proowner::regrole::text, 'acl=' || COALESCE(p.proacl::text, ''))
    INTO v_pre
    FROM pg_proc p WHERE p.oid = v_fn::regprocedure;

  v_new := replace(replace(v_def, v_cte, v_board || v_cte), v_close, v_closed);
  EXECUTE v_new;

  SELECT concat_ws(' | ', p.prorettype::regtype::text, pg_get_function_arguments(p.oid),
                   'definer=' || p.prosecdef::text, 'volatile=' || p.provolatile::text,
                   'parallel=' || p.proparallel::text, 'strict=' || p.proisstrict::text,
                   'config=' || COALESCE(array_to_string(p.proconfig, ','), ''),
                   'owner=' || p.proowner::regrole::text, 'acl=' || COALESCE(p.proacl::text, ''))
    INTO v_post
    FROM pg_proc p WHERE p.oid = v_fn::regprocedure;
  IF v_post IS DISTINCT FROM v_pre THEN
    RAISE EXCEPTION '%: the rewrite moved an attribute (before: %; after: %)', v_fn, v_pre, v_post;
  END IF;
END
$mig$;

REVOKE ALL ON FUNCTION public.get_company_intel(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_company_intel(text) TO anon, authenticated, service_role;

DO $verify$
DECLARE
  v_fn   text := 'public.get_company_intel(text)';
  v_call text := 'workday_site_is_own_employer(';
  v_def  text;
  v_j    jsonb;
  n_call int;
  k      text;
BEGIN
  v_def := pg_get_functiondef(v_fn::regprocedure);
  FOREACH k IN ARRAY ARRAY['''board_open''', '''board_categories''', '''board_countries''', 'board_posts AS MATERIALIZED ('] LOOP
    IF position(k IN v_def) = 0 THEN
      RAISE EXCEPTION 'self-check 20261231030000: get_company_intel does not carry % in its body', k;
    END IF;
  END LOOP;
  n_call := (length(v_def) - length(replace(v_def, v_call, ''))) / length(v_call);
  IF n_call <> 1 OR position('own_site AS MATERIALIZED (' IN v_def) = 0 THEN
    RAISE EXCEPTION 'self-check 20261231030000: get_company_intel calls the hosting-tenant helper % time(s), not once in its own_site CTE', n_call;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_proc p
                  WHERE p.oid = v_fn::regprocedure AND p.prosecdef AND p.provolatile = 's'
                    AND p.prorettype = 'jsonb'::regtype) THEN
    RAISE EXCEPTION 'self-check 20261231030000: get_company_intel is no longer a STABLE definer returning jsonb';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_proc p
                  WHERE p.oid = v_fn::regprocedure
                    AND 'search_path=public' = ANY (COALESCE(p.proconfig, ARRAY[]::text[]))
                    AND 'statement_timeout=15s' = ANY (COALESCE(p.proconfig, ARRAY[]::text[]))) THEN
    RAISE EXCEPTION 'self-check 20261231030000: get_company_intel lost a setting: want search_path=public and statement_timeout=15s, found %',
      (SELECT COALESCE(array_to_string(p.proconfig, ','), 'none') FROM pg_proc p WHERE p.oid = v_fn::regprocedure);
  END IF;
  IF NOT has_function_privilege('anon', v_fn::regprocedure, 'EXECUTE')
     OR NOT has_function_privilege('authenticated', v_fn::regprocedure, 'EXECUTE')
     OR NOT has_function_privilege('service_role', v_fn::regprocedure, 'EXECUTE') THEN
    RAISE EXCEPTION 'self-check 20261231030000: get_company_intel lost a grant (anon, authenticated and service_role execute it): the company page calls it as anon';
  END IF;
  IF has_function_privilege('public', v_fn::regprocedure, 'EXECUTE')
     OR EXISTS (SELECT 1 FROM pg_proc p, LATERAL aclexplode(p.proacl) a
              WHERE p.oid = v_fn::regprocedure AND a.grantee = 0) THEN
    RAISE EXCEPTION 'self-check 20261231030000: PUBLIC holds a privilege on get_company_intel';
  END IF;
  -- Behaviour: a made-up token answers the three keys, empty.
  v_j := public.get_company_intel('20261231030000-self-check~wd1~Careers');
  IF v_j->'board_open' IS DISTINCT FROM '0'::jsonb
     OR v_j->'board_categories' IS DISTINCT FROM '[]'::jsonb
     OR v_j->'board_countries' IS DISTINCT FROM '[]'::jsonb
     OR NOT (v_j ? 'open_by_source') OR NOT (v_j ? 'categories') THEN
    RAISE EXCEPTION 'self-check 20261231030000: a made-up token answered %', v_j;
  END IF;
END
$verify$;
