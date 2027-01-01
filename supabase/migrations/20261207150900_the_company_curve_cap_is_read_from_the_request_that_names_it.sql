-- lovable-cron-fallback-reviewed: no cron; this file schedules nothing (reviewed 2026-11-21 in the bug fix lane data-pages).
--
-- THE COMPANY CURVE'S CAP IS READ FROM THE REQUEST THAT NAMES IT (S10-036,
-- the half round B left: 20261113101000 closed the field curve to strangers).
--
-- get_company_fill_curve(text[]) is a SECURITY DEFINER read over the closure
-- ledger with a 25-second header, granted to anon because every board page
-- calls it, and it took any number of boards: verify 2026-11-19 line 937
-- timed an anon call for 16 boards at 8.1 s, and nothing stopped one asking
-- for thousands on the pooled connections the board and the scans share. The
-- pages ask for 12 and then 24 a call (src/lib/board-curve-memo.ts), Account
-- for at most 50, Explore for at most 60 (the 60 rows it reads), the Ghost
-- Index for its 20 leaders, the home page for 5.
--
-- public.fill_curve_tokens_within_cap(p_tokens, p_role, p_query) is the rule
-- the curve's token list passes through (the next file re-issues the curve
-- with it). It hands p_tokens back unchanged, and refuses with 22023 (which
-- PostgREST answers as a 400) when all three hold:
--   * more than sixty boards were asked for;
--   * the request runs as anon or authenticated (p_role, the request's role
--     setting, which a definer function does not change): the service role
--     the agent functions use and the database's own jobs are not held to it;
--   * the request itself names get_company_fill_curve (p_query, the
--     statement the client sent). get_actively_hiring_companies, which anon
--     may call and which hands the curve up to 200 boards of its own choosing
--     (20261112197000), names only itself, so it keeps working.
-- The role and the statement are passed in by the caller rather than read
-- here, so the rule can be checked with any role and statement, by a self-
-- check that cannot switch role (the staged runner refuses a role switch
-- inside its definer function).
--
-- SECURITY INVOKER, pinned search_path, revoked from PUBLIC, anon and
-- authenticated: the curve calls it as its owner. The last block calls it
-- the way each caller would and raises unless each answer is the rule's.
-- Safe to run twice.

CREATE OR REPLACE FUNCTION public.fill_curve_tokens_within_cap(p_tokens text[], p_role text, p_query text)
RETURNS text[]
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF COALESCE(cardinality(p_tokens), 0) > 60
     AND COALESCE(p_role, '') IN ('anon', 'authenticated')
     AND position('get_company_fill_curve' IN COALESCE(p_query, '')) > 0 THEN
    RAISE EXCEPTION 'get_company_fill_curve answers at most 60 boards a call; this call asked for %', cardinality(p_tokens)
      USING ERRCODE = '22023',
            HINT = 'Ask in batches of 60 or fewer; the board asks 12, then 24 at a time.';
  END IF;
  RETURN p_tokens;
END
$$;

COMMENT ON FUNCTION public.fill_curve_tokens_within_cap(text[], text, text) IS
  'The token list get_company_fill_curve reads, passed through unchanged, or a 22023 refusal when a '
  'request running as anon or authenticated names get_company_fill_curve itself and asks for more than '
  'sixty boards (S10-036, 20261207150900). p_role is the request''s role setting and p_query the '
  'statement the client sent; the curve passes current_setting(''role'', true) and current_query(). '
  'The service role, the database''s own jobs, and a definer reader that hands the curve boards of its '
  'own choosing (get_actively_hiring_companies, up to 200) are not held to the cap. Called by the '
  'curve as its owner; owner and service_role only.';

REVOKE ALL ON FUNCTION public.fill_curve_tokens_within_cap(text[], text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fill_curve_tokens_within_cap(text[], text, text) TO service_role;

DO $verify$
DECLARE
  f      regprocedure := to_regprocedure('public.fill_curve_tokens_within_cap(text[],text,text)');
  v_61   text[] := ARRAY(SELECT 'fdc-' || g FROM generate_series(1, 61) g);
  v_60   text[] := ARRAY(SELECT 'fdc-' || g FROM generate_series(1, 60) g);
  v_page text := 'WITH pgrst_source AS (SELECT pgrst_call.* FROM "public"."get_company_fill_curve"("p_tokens" := $1) pgrst_call) SELECT 1';
  v_list text := 'WITH pgrst_source AS (SELECT pgrst_call.* FROM "public"."get_actively_hiring_companies"("p_limit" := $1) pgrst_call) SELECT 1';
  v_role text;
  v_refused boolean;
BEGIN
  IF f IS NULL THEN
    RAISE EXCEPTION 'fill_curve_tokens_within_cap is missing after this file';
  END IF;
  IF (SELECT p.prosecdef FROM pg_proc p WHERE p.oid = f) THEN
    RAISE EXCEPTION 'fill_curve_tokens_within_cap is SECURITY DEFINER; it needs no rights of its own';
  END IF;
  IF has_function_privilege('anon', f, 'EXECUTE') OR has_function_privilege('authenticated', f, 'EXECUTE')
     OR EXISTS (SELECT 1 FROM pg_proc p, aclexplode(p.proacl) a WHERE p.oid = f AND a.grantee = 0) THEN
    RAISE EXCEPTION 'fill_curve_tokens_within_cap is callable by PUBLIC, anon or authenticated';
  END IF;
  -- A page's request for 61 boards, as anon and as a signed-in reader, is refused.
  FOREACH v_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    v_refused := false;
    BEGIN
      PERFORM public.fill_curve_tokens_within_cap(v_61, v_role, v_page);
    EXCEPTION WHEN invalid_parameter_value THEN
      v_refused := true;
    END;
    IF NOT v_refused THEN
      RAISE EXCEPTION 'fill_curve_tokens_within_cap let % ask the curve for 61 boards', v_role;
    END IF;
  END LOOP;
  -- Sixty, the service role, the database itself, and the actively-hiring
  -- list's own 200 pass through unchanged.
  IF public.fill_curve_tokens_within_cap(v_60, 'anon', v_page) IS DISTINCT FROM v_60
     OR public.fill_curve_tokens_within_cap(v_61, 'service_role', v_page) IS DISTINCT FROM v_61
     OR public.fill_curve_tokens_within_cap(v_61, 'none', v_page) IS DISTINCT FROM v_61
     OR public.fill_curve_tokens_within_cap(v_61, 'anon', v_list) IS DISTINCT FROM v_61
     OR public.fill_curve_tokens_within_cap(NULL, 'anon', v_page) IS NOT NULL THEN
    RAISE EXCEPTION 'fill_curve_tokens_within_cap changed or refused a token list the rule passes';
  END IF;
END
$verify$;
