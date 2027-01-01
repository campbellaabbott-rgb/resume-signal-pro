-- lovable-cron-fallback-reviewed: no sub-hourly cron; this file schedules one hourly job, degree-req-backfill at minute 53, that reads the stored descriptions of up to 25,000 postings a run until every posting has been read once and then unschedules itself (reviewed 2026-12-30, feat/1230-no-degree-r2).
--
-- A POSTING SAYS WHETHER IT NEEDS A DEGREE, IN ITS OWN WORDS (no-degree filter,
-- round 2 of 5; owner 2026-12-29: "Let's do number 3 do 5 rounds").
--
-- WHAT THIS ADDS
--   job_board_postings.degree_req       'no_degree' (the posting says no degree
--                                       is needed: "no degree required", "high
--                                       school diploma or GED", a degree that is
--                                       only preferred, or experience that
--                                       substitutes), 'degree' (it requires one),
--                                       or NULL (it says nothing, says both, is a
--                                       licensed-programme job such as RN, or has
--                                       not been read yet). Three states: NULL is
--                                       never read as either answer.
--   job_board_postings.degree_req_line  the employer's own sentence that decided
--                                       it (at most 300 characters), for the
--                                       posting page's "This employer says: ..."
--                                       (round 4). NULL whenever degree_req is.
--   classify_degree_req(text)           the rule set nd-v5, IMMUTABLE: round 1's
--                                       nd-v4 (~/.config/resumebooster/no-degree-
--                                       1229/rules.md, tools/score.py) plus: a
--                                       whole-line read of "No degree? No
--                                       problem."; curly apostrophes read as
--                                       plain ones; an RN/LPN/therapist licence
--                                       marks a licensed-programme job (never
--                                       no_degree); a substitute counts only in
--                                       the degree's own clause, before an
--                                       experience requirement joined to it; a
--                                       sentence also ends before a digit; more
--                                       required headings ("Education
--                                       Requirements") end a "Preferred" one;
--                                       and/plus/with in any case joins a pair. Each pattern is score.py's own
--                                       source with \b written \y, emitted by
--                                       tools/gen_sql.py, so it is not a hand
--                                       copy; src/test/no-degree-1230 holds this
--                                       SQL to the Python reference on all 286
--                                       training postings, row by row. Written
--                                       for English: another language mostly
--                                       reads as NULL, and a stray English word
--                                       ("Bachelor") can read as 'degree', which
--                                       never shows a posting as no-degree.
--                                       Only the description is read, never the
--                                       title or the industry.
--   two BEFORE triggers                 on INSERT (when a description is given)
--                                       and on UPDATE OF description (when it
--                                       changes). They set the two columns on the
--                                       row being written, so no extra write and
--                                       no writer's code changes (job-board and
--                                       _shared stay at 0 bytes). The ingest
--                                       never rewrites a stored description
--                                       (20261109150000), so a row is read once
--                                       when it arrives and again only when its
--                                       text changes.
--   backfill_degree_req()               reads the rows stored before this file,
--                                       in primary-key order from a cursor kept
--                                       in job_board_meta k = 'degree_req_backfill'
--                                       (public, counts only), and stops once the
--                                       cursor passes the last id.
--   cron degree-req-backfill            hourly at minute 53 (no other job starts
--                                       then), unscheduled by the function when
--                                       the pass is done.
--
-- COST, MEASURED IN PGLITE (a proxy; wasm, on a loaded 2026-12-30 laptop):
--   the 286 training postings at full length (4,366 characters on average)
--   read in 374 ms, about 1.3 ms a posting; a 12,000-character posting (the
--   stored cap) made only of degree sentences, the worst shape, reads in about
--   75 ms. A 250-row ingest insert took 492 ms with the trigger and 29 ms
--   without it, about 1.9 ms a row. One backfill run over 25,000 full-length
--   postings stopped at its 45-second read budget after 22,000 rows and wrote
--   the 11,999 with an answer (about half) in about 2 s more, 47 s in all. At
--   that pace the ~802k postings take about 37 hourly runs, a day and a half.
--
-- LOCKS. The read phase takes no row lock. The write phase locks its rows with
-- FOR NO KEY UPDATE SKIP LOCKED, so the backfill never waits on the ingest and
-- the two cannot deadlock; an ingest patch of one of those rows waits for the
-- write phase to commit (seconds), and foreign-key checks against the rows do
-- not wait at all (NO KEY); a row the ingest holds is put on a retry list in the cursor
-- row and read again at the start of the next run (past 5,000 held rows the
-- cursor steps back to the last one kept). A row whose description
-- changed between the two phases is left alone (its md5 no longer matches): the
-- trigger has already read the new text. The ALTER TABLE and CREATE TRIGGER
-- statements come last, each under a two-second lock_timeout tried five times,
-- so this file can never queue the ingest behind it for longer than that. The
-- columns are added with no default (a catalogue change, no rewrite) and the
-- CHECK is NOT VALID (no scan; every new value is checked). The classifier
-- reads any error of its own as silent, so a posting the reader cannot read is
-- still stored: the ingest's insert never fails because of this file.
--
-- NO INDEX. Round 3's search adds "AND p.degree_req = 'no_degree'" (or, with
-- "include postings that don't say", "AND p.degree_req IS DISTINCT FROM
-- 'degree'") beside the query's own title, place and recency predicates, which
-- already pick the rows; about a third of postings will match, too many for an
-- index to help, and an index on the column would make every backfill write a
-- non-HOT update of a 13 GB table.
--
-- NOTHING IS CLIENT-CALLABLE. Every function here is revoked from PUBLIC, anon
-- and authenticated; the trigger function is SECURITY DEFINER so a writer needs
-- no grant on the classifier. The columns are public like the rest of the row
-- (job_board_postings_public_read).
--
-- Re-runnable: CREATE OR REPLACE, IF NOT EXISTS, objects created only when
-- absent, the cursor row ON CONFLICT DO NOTHING. Self-verifying below.

SET LOCAL statement_timeout = '120s';

-- regexp_instr, which the classifier uses for match positions, is Postgres 15 or later.
DO $v$
BEGIN
  IF current_setting('server_version_num')::integer < 150000 THEN
    RAISE EXCEPTION 'classify_degree_req needs Postgres 15 or later (regexp_instr); this is %', version();
  END IF;
END
$v$;

-- ── the classifier (generated by tools/gen_sql.py from score5.py) ───────────
CREATE OR REPLACE FUNCTION public.classify_degree_req(p_text text, OUT state text, OUT reason text, OUT line text)
LANGUAGE plpgsql
IMMUTABLE
SET search_path = pg_catalog
AS $fn$
DECLARE
  re_deg          constant text := $re$(?:\ybachelor'?s?\y|\ybachelors\y|\ybaccalaureate\y|\ymaster'?s?\s+(?:degree|in\y|of\s+(?:science|arts|business|education))|\ymaster'?s\y(?!\s+(?:electrician|plumber|technician|stylist|barber|of\s+ceremon))|\yassociate'?s?\s+(?:degree|of\s+(?:arts|science|applied))|\yassociate'?s?\s+(?:or|/)\s+bachelor|\ydoctoral\y|\ydoctorate\y|\yph\.?\s?d\y|\yb\.?s\.?n\y|\yadn\y|\ymsn\y|\ymba\y|\ym\.ed\y|\y(?:b|m)\.\s?[as]\.(?=\s*(?:/|degree|in\y|or\y|,))|\y(?:bs|ba|ms|ma)\y(?=\s*(?:/\s*(?:bs|ba|ms|ma)\y|degree|in\s+(?:computer|business|data|accounting|finance|engineering|nursing|math|statistics|economics|a\s+related|related|education|marketing|psychology|science|information|early|human|social|communications?)))|\y(?:college|university|4[- ]year|four[- ]year|2[- ]year|two[- ]year|undergraduate|graduate|post-?graduate|advanced|technical|relevant|related|accredited|nursing|culinary)\s+degree|\ydegree\s+(?:in|from)\y|\ya\s+degree\y|\ydegree\s+(?:is\s+)?required)$re$;
  re_hs           constant text := $re$(?:high[- ]school\s+(?:diploma|degree|education|graduate|equivalen)|\yh\.?\s?s\.?\s+(?:diploma|degree)|\yg\.?e\.?d\.?\y|\yhiset\y|secondary\s+school\s+(?:diploma|education)|high[- ]school\s+or\s+(?:ged|equivalent|higher))$re$;
  re_no_deg       constant text := $re$(?:\yno\s+(?:college\s+|university\s+|4[- ]year\s+|four[- ]year\s+)?degree\s+(?:is\s+)?(?:required|needed|necessary)|\ydegree\s+(?:is\s+)?not\s+(?:required|necessary|needed|a\s+requirement)|\y(?:don'?t|do\s+not)\s+need\s+(?:a\s+)?(?:college\s+)?degree|\ywithout\s+a\s+(?:college\s+|four[- ]year\s+|4[- ]year\s+|bachelor'?s\s+|university\s+)?degree|\yno\s+(?:college\s+)?degree\s*[?,!.–—-]*\s*(?:or\s+)?no\s+problem|\ydegree\s+(?:is\s+)?optional)$re$;
  re_subst        constant text := $re$(?:\yor\s+(?:an?\s+)?(?:equivalent|comparable|relevant|related|commensurate)\s+(?:(?:relevant|work|professional|practical|industry|job)\s+)*experience|\yor\s+(?:an?\s+|the\s+)?equivalent\s+combination|\ycombination\s+of\s+(?:relevant\s+)?(?:education|training)\s+(?:and|&|or)\s+(?:relevant\s+)?experience|\yor\s+(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|twelve)\+?\s*(?:\(\d+\)\s*)?(?:or\s+more\s+)?\+?\s*years?\y[^.;|]{0,60}?experience|\yin\s+lieu\s+of\y|\y(?:and/or|or)\s+equivalent\s+(?:\w+\s+){0,2}experience\y|\yexperience\s+(?:may|can|will)\s+(?:be\s+)?substitut|\yor\s+(?:the\s+)?equivalent\s+(?:in\s+)?(?:experience|work\s+history))$re$;
  re_subst_global constant text := $re$(?:\yin\s+lieu\s+of\s+(?:a|the|an)\s+(?:\w+'?s?\s+)?degree|\ysubstitut\w*\s+(?:for|in\s+lieu\s+of)\s+(?:a|the|an)\s+(?:\w+'?s?\s+)?degree|\ymay\s+be\s+substituted\s+(?:for|in\s+lieu\s+of)\s+(?:a|the)?\s*(?:\w+\s+)?(?:degree|education)|\yequivalent\s+(?:years\s+of\s+)?(?:work\s+)?experience\s+(?:may|can|will)\s+be\s+(?:substituted|accepted|considered)|^\s*alternatively,?\s+(?:a\s+minimum\s+of\s+)?(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|twelve)\+?\s*(?:-\s*(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|twelve))?\+?\s*years?\y[^.]{0,60}experience|\ywithout\s+a\s+(?:\w+'?s?\s+)?degree\s*:\s*(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|twelve))$re$;
  re_wish         constant text := $re$\y(?:preferred|preferably|a\s+plus|is\s+a\s+bonus|nice[- ]to[- ]have|desired|desirable|ideally|an\s+advantage|advantageous|helpful|beneficial|welcome|recommended|encouraged)\y$re$;
  re_not_req      constant text := $re$\y(?:but\s+)?not\s+(?:required|mandatory|a\s+requirement|necessary)\y$re$;
  re_req_word     constant text := $re$\y(?:required|requires?|must|mandatory)\y$re$;
  re_offtopic     constant text := $re$(?:tuition|scholarship|student\s+loan|debt[- ]free|guild|earn\s+(?:a|your)\s+(?:\w+'?s?\s+)?degree|pursue\s+(?:a|your)\s+(?:\w+'?s?\s+)?degree|degree\s+programs?\y|continuing\s+education|equal\s+(?:employment\s+)?opportunity|without\s+regard|veteran|compensation|salary|base\s+pay|pay\s+(?:range|rate|scale)|starting\s+(?:pay|wage)|hourly\s+(?:rate|range)|factors|\y\d{2,3}[- ]degrees?\y|degree\s+of\y|high\s+degree|degrees?\s+(?:fahrenheit|celsius|[fc]\y)|high[- ]school\s+students|our\s+(?:founders|team)\s+(?:have|hold))$re$;
  re_program      constant text := $re$(?:graduat\w*\s+(?:of|from)\s+(?:an?\s+)?(?:accredited\s+|approved\s+|state[- ]approved\s+)*(?:school\s+of\s+nursing|nursing|rn|lpn|lvn|physical\s+therap|occupational\s+therap|respiratory)|(?:completion|graduation)\s+(?:of|from)\s+(?:an?\s+)?(?:accredited\s+|approved\s+)*(?:rn|nursing|lpn|lvn)\s+(?:program|school)|\ynursing\s+(?:program|school)\y|\y(?:rn|lpn|lvn|registered\s+nurse|licensed\s+(?:practical|vocational)\s+nurse|nurse|nursing)\s+licen[cs](?:e|ure)\y|\ylicen[cs](?:e|ed|ure)\s+(?:as\s+an?\s+)?(?:registered|licensed\s+(?:practical|vocational))\s+nurse\y|\ylicensed\s+(?:rn|lpn|lvn)\y|\y(?:physical|occupational|respiratory)\s+therap\w*\s+licen[cs])$re$;
  re_enroll       constant text := $re$(?:currently\s+(?:enrolled|pursuing)|working\s+toward|pursuing\s+(?:a|or\s+have)\s+|enrolled\s+in|completed\s+or\s+expected|expected\s+by)$re$;
  re_wish_head    constant text := $re$^\W*(?:additional\s+)?(?:preferred|desired|bonus|nice[- ]to[- ]have(?:\(s\))?|recommended|extra\s+credit|plus(?:es)?|what\s+would\s+be\s+nice\s+to\s+have)(?:\s+(?:qualifications?|skills|experience|requirements|points|education))?\W*$$re$;
  re_need_head    constant text := $re$^\W*(?:(?:required|minimum|basic|essential)\s+(?:qualifications?|skills|experience|requirements|education)|requirements|qualifications|education(?:\s+(?:and|&)\s+experience)?|what\s+you(?:'ll)?\s+(?:need|bring)|who\s+you\s+are|minimum\s+education)\W*$$re$;
  re_joined_exp   constant text := $re$\y(?:and|with|plus|&)\s+(?:at\s+least\s+|a\s+minimum\s+of\s+|minimum\s+(?:of\s+)?)?(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|twelve)\+?\s*(?:\(\d+\)\s*)?(?:-\s*(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|twelve)\s*)?\+?\s*(?:or\s+more\s+)?years?\y$re$;
  re_need_head2   constant text := $re$\y(?:requirements?|required|qualifications?|must[- ]haves?|minimum)\y$re$;
  re_prefilter    constant text := $re$degree|lieu|substitut|alternativ|equivalen|bachelor|baccalaureate|master|associate|doctor|ph\.?\s?d|\yb\.?s\.?n\y|\yadn\y|\ymsn\y|\ymba\y|\ym\.ed\y|\y[bm]\.\s?[as]\.|\y(?:bs|ba|ms|ma)\y|graduat|completion|nursing|licen[cs]|licensed|high[- ]school|diploma|\yg\.?e\.?d|\yhiset\y|secondary\s+school$re$;
  t        text;
  ln       text;
  s        text;
  head     text := '';
  parts    text[];
  k        integer;
  ms       integer;
  j        integer;
  tail     text;
  me       integer;
  hst      integer;
  hen      integer;
  clause   text;
  lead     text;
  gap      text;
  wished   boolean;
  program  boolean := false;
  subst_global text;
  no_kind  text[] := '{}';
  no_line  text[] := '{}';
  req_line text[] := '{}';
  hs_kind  text[] := '{}';
  hs_line  text[] := '{}';
  explicit_first text;
BEGIN
  -- nd-v5: typographic apostrophes and no-break spaces read as plain ones.
  t := translate(coalesce(p_text, ''), E'\u2019\u2018\u00a0', E'\'\' ');
  IF t !~* re_prefilter THEN
    state := 'silent'; reason := 'silent'; RETURN;
  END IF;

  FOR ln IN SELECT x FROM regexp_split_to_table(t, E'\n+') AS x LOOP
    ln := btrim(ln, E' \t-*\u2022\u00b7');
    CONTINUE WHEN ln = '';
    IF length(ln) <= 45 AND (ln ~* re_wish_head OR ln ~* re_need_head
                             OR (ln ~* re_need_head2 AND ln !~* re_prefilter AND ln !~* re_wish)) THEN
      head := ln; CONTINUE;
    END IF;
    CONTINUE WHEN ln !~* re_prefilter;
    SELECT coalesce(array_agg(q.y ORDER BY q.o), '{}') INTO parts
      FROM (SELECT regexp_replace(z.x, '^\s+|\s+$', '', 'g') AS y, z.o
              FROM regexp_split_to_table(ln, '(?<=[.!?;])\s+(?=[A-Z(0-9])') WITH ORDINALITY AS z(x, o)) q
     WHERE q.y <> '';
    -- The whole-line read (nd-v5): a line of several sentences that says "no degree" only across a break.
    IF cardinality(parts) > 1 AND ln ~* re_no_deg
       AND NOT EXISTS (SELECT 1 FROM unnest(parts) p WHERE p ~* re_no_deg)
       AND NOT (ln ~* re_offtopic AND ln !~* re_req_word) THEN
      no_kind := no_kind || 'explicit'::text; no_line := no_line || ln;
    END IF;
    FOR k IN 1 .. coalesce(cardinality(parts), 0) LOOP
      s := parts[k];
      CONTINUE WHEN s ~* re_offtopic AND s !~* re_req_word;
      IF s ~* re_subst_global THEN
        subst_global := s; CONTINUE;
      END IF;
      IF s ~* re_no_deg THEN
        no_kind := no_kind || 'explicit'::text; no_line := no_line || s; CONTINUE;
      END IF;
      ms := regexp_instr(s, re_deg, 1, 1, 0, 'i');
      IF s ~* re_program THEN
        program := true;
        CONTINUE WHEN ms = 0 OR s ~* 'diploma';
      END IF;
      IF ms > 0 THEN
        CONTINUE WHEN s ~* re_enroll;
        tail := substr(s, ms);
        j := regexp_instr(tail, re_joined_exp, 1, 1, 0, 'i');
        IF j > 0 THEN tail := substr(tail, 1, j - 1); END IF;  -- the degree's own clause
        IF tail ~* re_subst THEN
          no_kind := no_kind || 'substitutes'::text; no_line := no_line || s; CONTINUE;
        END IF;
        me := regexp_instr(s, re_deg, 1, 1, 1, 'i');
        clause := regexp_replace(substr(s, ms, 160), re_not_req, ' ', 'gi');
        lead := right(substr(s, 1, ms - 1), 40);
        wished := clause ~* re_wish OR lead ~* re_wish OR (head ~* re_wish_head AND s !~* re_req_word);
        IF substr(s, ms, 160) ~* re_not_req OR (wished AND split_part(clause, ',', 1) !~* re_req_word) THEN
          no_kind := no_kind || 'preferred'::text; no_line := no_line || s; CONTINUE;
        END IF;
        hst := regexp_instr(s, re_hs, 1, 1, 0, 'i');
        IF hst > 0 THEN
          hen := regexp_instr(s, re_hs, 1, 1, 1, 'i');
          gap := substr(s, least(hen, me), greatest(greatest(hst, ms) - least(hen, me), 0));
          IF length(gap) <= 60 AND gap !~* '\y(?:and|plus|with)\y' AND s !~* re_req_word THEN
            hs_kind := hs_kind || 'hs-or-degree list'::text; hs_line := hs_line || s; CONTINUE;
          END IF;
        END IF;
        req_line := req_line || s; CONTINUE;
      END IF;
      IF s ~* re_hs THEN
        hs_kind := hs_kind || 'hs'::text; hs_line := hs_line || s;
      END IF;
    END LOOP;
  END LOOP;

  SELECT no_line[i] INTO explicit_first
    FROM generate_subscripts(no_kind, 1) i WHERE no_kind[i] = 'explicit' ORDER BY i LIMIT 1;

  IF cardinality(req_line) > 0 AND (explicit_first IS NOT NULL OR subst_global IS NOT NULL) THEN
    IF EXISTS (SELECT 1 FROM unnest(req_line) r WHERE r ~* re_req_word) THEN
      state := 'silent'; reason := 'conflict'; RETURN;
    END IF;
    state := 'no_degree';
    reason := CASE WHEN subst_global IS NOT NULL THEN 'substitutes elsewhere' ELSE 'explicit' END;
    line := left(coalesce(subst_global, explicit_first), 300); RETURN;
  END IF;
  IF cardinality(req_line) > 0 THEN
    state := 'degree';
    reason := CASE WHEN cardinality(no_kind) = 0 THEN 'stated' ELSE 'required beats preferred' END;
    line := left(req_line[1], 300); RETURN;
  END IF;
  IF program AND explicit_first IS NULL THEN
    state := 'silent'; reason := 'licensed programme'; RETURN;
  END IF;
  IF cardinality(no_kind) > 0 THEN
    state := 'no_degree'; reason := no_kind[1]; line := left(no_line[1], 300); RETURN;
  END IF;
  IF subst_global IS NOT NULL THEN
    state := 'no_degree'; reason := 'substitutes elsewhere'; line := left(subst_global, 300); RETURN;
  END IF;
  IF cardinality(hs_kind) > 0 THEN
    state := 'no_degree'; reason := hs_kind[1]; line := left(hs_line[1], 300); RETURN;
  END IF;
  state := 'silent'; reason := 'silent';
EXCEPTION WHEN OTHERS THEN
  -- The hot insert path must never fail because of this reader: any error reads as silent.
  -- (query_canceled is not caught by OTHERS, so a statement timeout still stops the caller.)
  state := 'silent'; reason := 'error ' || SQLSTATE; line := NULL;
END;
$fn$;

COMMENT ON FUNCTION public.classify_degree_req(text) IS
  'No-degree rule set nd-v5 (20261230150000): reads a posting description and '
  'returns state no_degree | degree | silent, the reason, and the deciding '
  'sentence. Written for English. Ported from round 1''s score.py with \b as \y; held '
  'to it row by row by src/test/no-degree-1230. Not callable by clients.';

REVOKE ALL ON FUNCTION public.classify_degree_req(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.classify_degree_req(text) TO service_role;

-- ── the trigger function ────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.job_board_postings_read_degree()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  c record;
BEGIN
  SELECT x.state, x.line INTO c FROM public.classify_degree_req(NEW.description) x;
  IF c.state IN ('no_degree', 'degree') THEN
    NEW.degree_req := c.state;
    NEW.degree_req_line := c.line;
  ELSE
    NEW.degree_req := NULL;
    NEW.degree_req_line := NULL;
  END IF;
  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.job_board_postings_read_degree() IS
  'BEFORE INSERT / BEFORE UPDATE OF description on job_board_postings '
  '(20261230150000): sets degree_req and degree_req_line from '
  'classify_degree_req(NEW.description) on the row being written. Not callable '
  'by clients.';

REVOKE ALL ON FUNCTION public.job_board_postings_read_degree() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.job_board_postings_read_degree() TO service_role;

-- ── the backfill ────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.backfill_degree_req(p_rows integer DEFAULT 25000, p_read_seconds integer DEFAULT 45)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
-- Definer like every reader of the corpus (the key-wall rule); only service_role may call it.
SECURITY DEFINER
SET search_path = public, pg_catalog
SET statement_timeout = '150s'
AS $$
DECLARE
  k_key     constant text := 'degree_req_backfill';
  k_version constant text := 'nd-v5';
  k_chunk   constant integer := 500;
  k_retry_cap constant integer := 5000;
  st        jsonb;
  v_after   text;
  v_last    text;
  v_n       integer;
  v_read    integer := 0;
  v_written integer := 0;
  v_locked  integer := 0;
  v_moved   integer := 0;
  v_retry   text[];
  v_started timestamptz := clock_timestamp();
  ids  text[] := '{}';
  sts  text[] := '{}';
  lns  text[] := '{}';
  hs   text[] := '{}';
  c_ids text[]; c_sts text[]; c_lns text[]; c_hs text[];
  v_done boolean := false;
BEGIN
  -- One run at a time: a second caller (the owner by hand while the cron runs)
  -- returns at once instead of waiting.
  BEGIN
    SELECT m.v INTO st FROM public.job_board_meta m WHERE m.k = k_key FOR UPDATE NOWAIT;
  EXCEPTION WHEN lock_not_available THEN
    RETURN jsonb_build_object('busy', true);
  END;
  IF st IS NULL THEN
    INSERT INTO public.job_board_meta AS m (k, v) VALUES (k_key, jsonb_build_object('version', k_version, 'after', '', 'done', false))
    ON CONFLICT (k) DO NOTHING;
    SELECT m.v INTO st FROM public.job_board_meta m WHERE m.k = k_key FOR UPDATE;
  END IF;
  IF st->>'version' IS DISTINCT FROM k_version THEN
    -- A new rule version reads every row again from the start.
    st := jsonb_build_object('version', k_version, 'after', '', 'done', false);
  END IF;

  IF coalesce((st->>'done')::boolean, false) THEN
    BEGIN
      PERFORM cron.unschedule(j.jobid) FROM cron.job j WHERE j.jobname = 'degree-req-backfill';
    EXCEPTION WHEN OTHERS THEN NULL;  -- no pg_cron here, or not this role's job
    END;
    RETURN st;
  END IF;

  v_after := coalesce(st->>'after', '');
  v_retry := ARRAY(SELECT jsonb_array_elements_text(coalesce(st->'retry', '[]'::jsonb)));

  -- READ PHASE: no row is locked. The retry list first, then the cursor walk.
  IF cardinality(v_retry) > 0 THEN
    SELECT coalesce(array_agg(b.id), '{}'), coalesce(array_agg(b.st), '{}'), coalesce(array_agg(b.ln), '{}'), coalesce(array_agg(b.h), '{}')
      INTO c_ids, c_sts, c_lns, c_hs
      FROM (SELECT p.id,
                   CASE WHEN x.state IN ('no_degree', 'degree') THEN x.state END AS st,
                   CASE WHEN x.state IN ('no_degree', 'degree') THEN x.line END AS ln,
                   md5(coalesce(p.description, '')) AS h,
                   p.degree_req AS cur, p.degree_req_line AS cur_line
              FROM public.job_board_postings p
              CROSS JOIN LATERAL public.classify_degree_req(p.description) x
             WHERE p.id = ANY (v_retry)) b
     WHERE b.st IS DISTINCT FROM b.cur OR b.ln IS DISTINCT FROM b.cur_line;
    ids := ids || c_ids; sts := sts || c_sts; lns := lns || c_lns; hs := hs || c_hs;
    v_read := v_read + cardinality(v_retry);
  END IF;

  LOOP
    EXIT WHEN v_read >= p_rows OR clock_timestamp() - v_started > make_interval(secs => p_read_seconds);
    SELECT count(*), max(b.id),
           coalesce(array_agg(b.id) FILTER (WHERE b.chg), '{}'), coalesce(array_agg(b.st) FILTER (WHERE b.chg), '{}'),
           coalesce(array_agg(b.ln) FILTER (WHERE b.chg), '{}'), coalesce(array_agg(b.h) FILTER (WHERE b.chg), '{}')
      INTO v_n, v_last, c_ids, c_sts, c_lns, c_hs
      FROM (SELECT r.id, r.st, r.ln, r.h,
                   (r.st IS DISTINCT FROM r.cur OR r.ln IS DISTINCT FROM r.cur_line) AS chg
              FROM (SELECT p.id,
                           CASE WHEN x.state IN ('no_degree', 'degree') THEN x.state END AS st,
                           CASE WHEN x.state IN ('no_degree', 'degree') THEN x.line END AS ln,
                           md5(coalesce(p.description, '')) AS h,
                           p.degree_req AS cur, p.degree_req_line AS cur_line
                      FROM (SELECT q.id, q.description, q.degree_req, q.degree_req_line
                              FROM public.job_board_postings q
                             WHERE q.id > v_after
                             ORDER BY q.id
                             LIMIT least(k_chunk, p_rows - v_read)) p
                      CROSS JOIN LATERAL public.classify_degree_req(p.description) x) r) b;
    IF v_n = 0 THEN
      v_done := true;
      EXIT;
    END IF;
    ids := ids || c_ids; sts := sts || c_sts; lns := lns || c_lns; hs := hs || c_hs;
    v_read := v_read + v_n;
    v_after := v_last;
  END LOOP;

  -- WRITE PHASE: only rows whose answer changed, only rows nobody else holds,
  -- only rows whose text is still the text that was read.
  WITH w AS (
    SELECT u.id, u.st, u.ln, u.h FROM unnest(ids, sts, lns, hs) AS u(id, st, ln, h)
  ), got AS (
    SELECT p.id FROM public.job_board_postings p
     WHERE p.id = ANY (ids)
     ORDER BY p.id
     FOR NO KEY UPDATE OF p SKIP LOCKED
  ), upd AS (
    UPDATE public.job_board_postings p
       SET degree_req = w.st, degree_req_line = w.ln
      FROM w JOIN got ON got.id = w.id
     WHERE p.id = w.id
       AND md5(coalesce(p.description, '')) = w.h
    RETURNING p.id
  )
  SELECT (SELECT count(*) FROM upd),
         (SELECT count(*) FROM w WHERE w.id NOT IN (SELECT got.id FROM got)),
         ARRAY(SELECT w.id FROM w WHERE w.id NOT IN (SELECT got.id FROM got) ORDER BY w.id LIMIT k_retry_cap)
    INTO v_written, v_locked, v_retry;
  v_moved := cardinality(ids) - v_written - v_locked;
  -- More held rows than the retry list keeps: walk again from the last one kept, so none is skipped for good.
  IF v_locked > k_retry_cap THEN
    v_after := v_retry[k_retry_cap];
    v_done := false;
  END IF;

  st := st || jsonb_build_object(
    'version', k_version,
    'after', v_after,
    'done', v_done AND v_locked = 0,
    'retry', to_jsonb(v_retry),
    'runs', coalesce((st->>'runs')::integer, 0) + 1,
    'read', coalesce((st->>'read')::bigint, 0) + v_read,
    'written', coalesce((st->>'written')::bigint, 0) + v_written,
    'held_by_another_writer', coalesce((st->>'held_by_another_writer')::bigint, 0) + v_locked,
    'text_changed_meanwhile', coalesce((st->>'text_changed_meanwhile')::bigint, 0) + v_moved,
    'last_run', jsonb_build_object('at', now(), 'read', v_read, 'written', v_written, 'held', v_locked,
                                   'ms', round(extract(epoch FROM clock_timestamp() - v_started) * 1000)));
  IF v_done AND v_locked = 0 THEN
    st := st || jsonb_build_object('finished_at', now());
  END IF;
  UPDATE public.job_board_meta m SET v = st, updated_at = now() WHERE m.k = k_key;
  RETURN st;
END;
$$;

COMMENT ON FUNCTION public.backfill_degree_req(integer, integer) IS
  'Reads degree_req for postings stored before 20261230150000, in primary-key '
  'order from the cursor in job_board_meta k = degree_req_backfill: up to '
  'p_rows rows or p_read_seconds of reading with no lock, then one UPDATE of '
  'the rows whose answer changed (FOR NO KEY UPDATE SKIP LOCKED; a held row is '
  'retried next run; a row whose text changed meanwhile is left to the '
  'trigger). Unschedules degree-req-backfill once the pass is done. Run by the '
  'hourly cron; the owner may call it by hand to finish sooner (a second '
  'concurrent call returns busy). Not callable by clients.';

REVOKE ALL ON FUNCTION public.backfill_degree_req(integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.backfill_degree_req(integer, integer) TO service_role;

INSERT INTO public.job_board_meta AS m (k, v)
VALUES ('degree_req_backfill', jsonb_build_object('version', 'nd-v5', 'after', '', 'done', false))
ON CONFLICT (k) DO NOTHING;

-- ── the columns and the triggers, last, under a bounded lock wait ───────────
DO $$
DECLARE
  tries integer := 0;
BEGIN
  LOOP
    EXIT WHEN EXISTS (SELECT 1 FROM pg_attribute a
                       WHERE a.attrelid = 'public.job_board_postings'::regclass AND a.attname = 'degree_req_line' AND NOT a.attisdropped)
          AND EXISTS (SELECT 1 FROM pg_constraint c
                       WHERE c.conrelid = 'public.job_board_postings'::regclass AND c.conname = 'job_board_postings_degree_req_check')
          AND EXISTS (SELECT 1 FROM pg_trigger t
                       WHERE t.tgrelid = 'public.job_board_postings'::regclass AND t.tgname = 'job_board_postings_degree_on_insert')
          AND EXISTS (SELECT 1 FROM pg_trigger t
                       WHERE t.tgrelid = 'public.job_board_postings'::regclass AND t.tgname = 'job_board_postings_degree_on_new_text');
    tries := tries + 1;
    BEGIN
      SET LOCAL lock_timeout = '2s';
      ALTER TABLE public.job_board_postings
        ADD COLUMN IF NOT EXISTS degree_req text,
        ADD COLUMN IF NOT EXISTS degree_req_line text;
      IF NOT EXISTS (SELECT 1 FROM pg_constraint c
                      WHERE c.conrelid = 'public.job_board_postings'::regclass AND c.conname = 'job_board_postings_degree_req_check') THEN
        ALTER TABLE public.job_board_postings
          ADD CONSTRAINT job_board_postings_degree_req_check
          CHECK (degree_req IS NULL OR degree_req IN ('no_degree', 'degree')) NOT VALID;
      END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_trigger t
                      WHERE t.tgrelid = 'public.job_board_postings'::regclass AND t.tgname = 'job_board_postings_degree_on_insert') THEN
        CREATE TRIGGER job_board_postings_degree_on_insert
          BEFORE INSERT ON public.job_board_postings
          FOR EACH ROW
          WHEN (NEW.description IS NOT NULL)
          EXECUTE FUNCTION public.job_board_postings_read_degree();
      END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_trigger t
                      WHERE t.tgrelid = 'public.job_board_postings'::regclass AND t.tgname = 'job_board_postings_degree_on_new_text') THEN
        CREATE TRIGGER job_board_postings_degree_on_new_text
          BEFORE UPDATE OF description ON public.job_board_postings
          FOR EACH ROW
          WHEN (NEW.description IS DISTINCT FROM OLD.description)
          EXECUTE FUNCTION public.job_board_postings_read_degree();
      END IF;
    EXCEPTION WHEN lock_not_available THEN
      IF tries >= 5 THEN
        RAISE EXCEPTION 'could not take the lock on job_board_postings in five two-second tries; nothing was changed, apply again';
      END IF;
      RAISE NOTICE 'job_board_postings is busy (try %), waiting a second', tries;
      PERFORM pg_sleep(1);
    END;
  END LOOP;
  SET LOCAL lock_timeout TO DEFAULT;
END $$;

COMMENT ON COLUMN public.job_board_postings.degree_req IS
  'no_degree | degree | NULL: what the posting''s own description says about a '
  'college degree (classify_degree_req, nd-v5, 20261230150000). NULL = silent, '
  'conflicting, a licensed-programme job, mostly any other language, or not read yet (see '
  'job_board_meta k = degree_req_backfill). Never inferred from the title.';
COMMENT ON COLUMN public.job_board_postings.degree_req_line IS
  'The employer''s own sentence that decided degree_req, at most 300 characters; '
  'NULL whenever degree_req is.';

-- ── the hourly backfill job ─────────────────────────────────────────────────
DO $cron$
BEGIN
  IF to_regnamespace('cron') IS NULL THEN
    RAISE NOTICE 'no pg_cron here: run SELECT public.backfill_degree_req(); until it returns done';
    RETURN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM cron.job j WHERE j.jobname = 'degree-req-backfill')
     AND NOT coalesce((SELECT (m.v->>'done')::boolean AND m.v->>'version' = 'nd-v5'
                         FROM public.job_board_meta m WHERE m.k = 'degree_req_backfill'), false) THEN
    PERFORM cron.schedule('degree-req-backfill', '53 * * * *',
      $cmd$SET statement_timeout = '150s'; SELECT public.backfill_degree_req();$cmd$);
  END IF;
END
$cron$;

-- ── self-check ──────────────────────────────────────────────────────────────
DO $check$
DECLARE
  f regprocedure;
  r record;
BEGIN
  IF (SELECT p.provolatile FROM pg_proc p WHERE p.oid = 'public.classify_degree_req(text)'::regprocedure) <> 'i' THEN
    RAISE EXCEPTION 'self-check: classify_degree_req is not IMMUTABLE';
  END IF;
  FOREACH f IN ARRAY ARRAY['public.classify_degree_req(text)'::regprocedure,
                           'public.job_board_postings_read_degree()'::regprocedure,
                           'public.backfill_degree_req(integer, integer)'::regprocedure] LOOP
    IF has_function_privilege('anon', f, 'EXECUTE') OR has_function_privilege('authenticated', f, 'EXECUTE') THEN
      RAISE EXCEPTION 'self-check: a client role can call %', f;
    END IF;
  END LOOP;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger t
                  WHERE t.tgrelid = 'public.job_board_postings'::regclass AND t.tgname = 'job_board_postings_degree_on_insert'
                    AND t.tgfoid = 'public.job_board_postings_read_degree()'::regprocedure
                    AND pg_get_triggerdef(t.oid) ~ 'BEFORE INSERT ON public\.job_board_postings'
                    AND pg_get_triggerdef(t.oid) ~ 'new\.description IS NOT NULL') THEN
    RAISE EXCEPTION 'self-check: job_board_postings_degree_on_insert is missing or not the BEFORE INSERT trigger';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger t
                  WHERE t.tgrelid = 'public.job_board_postings'::regclass AND t.tgname = 'job_board_postings_degree_on_new_text'
                    AND t.tgfoid = 'public.job_board_postings_read_degree()'::regprocedure
                    AND pg_get_triggerdef(t.oid) ~ 'BEFORE UPDATE OF description ON public\.job_board_postings'
                    AND pg_get_triggerdef(t.oid) ~ 'new\.description IS DISTINCT FROM old\.description') THEN
    RAISE EXCEPTION 'self-check: job_board_postings_degree_on_new_text is missing or not the BEFORE UPDATE OF description trigger';
  END IF;
  -- The rule set answers its own anchors (round 1's adversarial checks among them).
  FOR r IN SELECT * FROM (VALUES
      ('High school diploma or GED required.', 'no_degree'),
      ('No degree? No problem. We train you.', 'no_degree'),
      ('Bachelor''s degree preferred but not required.', 'no_degree'),
      ('Bachelor''s degree in Accounting required.', 'degree'),
      ('Bachelor''s degree or equivalent.', 'degree'),
      ('Must have HS diploma. Associate''s degree required.', 'degree'),
      ('360-degree feedback culture; the warehouse is kept at 34 degrees.', 'silent'),
      ('We offer tuition assistance to earn your bachelor''s degree.', 'silent'),
      ('Graduate of an accredited school of nursing. BSN preferred.', 'silent'),
      ('Currently pursuing a bachelor''s degree in computer science.', 'silent'),
      ('No experience required. Proficient in MS Office.', 'silent'),
      ('Active RN license required. BSN preferred.', 'silent'),
      ('Bachelor''s degree and 3+ years of experience in finance or 5+ years of experience in accounting.', 'degree'),
      ('Bachelor''s degree in Computer Science. 3+ years of experience or equivalent experience with Python.', 'degree'),
      (E'Preferred Qualifications\nCRM experience\nEducation Requirements\nBachelor''s degree in Accounting', 'degree'),
      ('Bachelor''s degree in business or 4 years of related experience.', 'no_degree')) AS v(txt, want) LOOP
    IF (SELECT c.state FROM public.classify_degree_req(r.txt) c) IS DISTINCT FROM r.want THEN
      RAISE EXCEPTION 'self-check: classify_degree_req(%) is not %', r.txt, r.want;
    END IF;
  END LOOP;
END
$check$;

NOTIFY pgrst, 'reload schema';
