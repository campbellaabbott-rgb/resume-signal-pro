-- lovable-cron-fallback-reviewed: no cron; this file schedules no job and changes none (reviewed 2026-12-27, fix/1227-remote-negated-title).
--
-- A TITLE THAT SAYS NON-REMOTE BEATS A LOCATION THAT SAYS REMOTE (2026-12-27).
--
-- The Remote filter served "Member Guide - Central Monmouth County, New Jersey
-- (NON-REMOTE)" at location "NJ - Remote" (Amynta, Workday) and two Ramstein Air
-- Base postings marked "*NO REMOTE*" at "US - Remote (Any Location)".
-- 20260909213000 kept a row remote whenever a remote word survived the
-- negation anywhere in title + location, and the site label's "Remote" did.
-- detectWorkMode (job-board .120) now lets one field that negates remote and
-- names none of its own outrank a bare "Remote" in another; this repairs the
-- rows already stored, with the same patterns as 20260909213000 (the
-- cross-runtime test holds every copy byte-identical to the TypeScript rule).
-- A live read of 546 distinct postings on 2026-12-27 changed exactly these 5.
-- Idempotent: a repaired row no longer matches. Bounded batches.
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '120s';

DO $repair$
DECLARE
  v_neg constant text := $re$(\m(non|not|no)[[:space:]-]?remote\M)|(\mnot[[:space:]]+(a[[:space:]]+|an[[:space:]]+|fully[[:space:]]+)?remote\M)|(\mnot[[:space:]]+(eligible|available|open|considered)[[:space:]]+(for|to)[[:space:]]+remote\M)|(\mremote[[:space:]]*[:=(–—-][[:space:]]*(no|none)[[:space:]]*(?=$|[).|,;·/]))|(\m(remote|wfh|work[[:space:]]+from[[:space:]]+home|home[[:space:]]?office)[[:space:]]*[:=–—-]?[[:space:]]*(not[[:space:]]+(available|offered|permitted|an[[:space:]]+option)|unavailable)\M)|(\m(non|not|no)[[:space:]-]?(wfh|work[[:space:]]+from[[:space:]]+home|home[[:space:]]?office)\M)|(\mno[[:space:]]+remote[[:space:]]+(work|option|options|opportunity|opportunities)\M)|(\m(keine|kein|nicht)[[:space:]]+(im[[:space:]]+)?home[[:space:]]?office\M)|(\m(non|sans|aucun)[[:space:]-]?t[ée]l[ée]travail\M)|(\mpas[[:space:]]+de[[:space:]]+t[ée]l[ée]travail\M)|(\mt[ée]l[ée]travail[[:space:]]*[:=(–—-][[:space:]]*non[[:space:]]*(?=$|[).|,;·/]))|(\m(no|n[ãa]o)[[:space:]-]?remoto\M)|(\m(sin|no)[[:space:]]+teletrabajo\M)|(\m(geen|niet)[[:space:]]+thuiswerken\M)$re$;
  v_pos constant text := $re$\mremote\M|\mwork from home\M|\mwfh\M|\mt[ée]l[ée]travail\M|\mhome ?office\M|\mremoto\M|\mthuiswerken\M|\mteletrabajo\M$re$;
  v_hyb constant text := $re$\mhybrid\M|\mhybride\M|\mh[íi]brido?\M$re$;
  v_ons constant text := $re$\mon-?site\M|\min-?office\M|\mvor ort\M|\mpresencial\M|\msur site\M$re$;
  v_batch        constant integer := 2000;
  v_max_batches  constant integer := 40;
  v_done    integer;
  v_total   integer := 0;
  v_i       integer;
BEGIN
  FOR v_i IN 1..v_max_batches LOOP
    WITH doomed AS (
      SELECT p.id,
             regexp_replace(coalesce(p.title, '') || ' · ' || coalesce(p.location, ''), v_neg, ' ', 'gi') AS stripped
        FROM public.job_board_postings p
       WHERE p.work_mode = 'remote'
         AND (
              (coalesce(p.title, '') ~* v_neg AND regexp_replace(coalesce(p.title, ''), v_neg, ' ', 'gi') !~* v_pos)
           OR (coalesce(p.location, '') ~* v_neg AND regexp_replace(coalesce(p.location, ''), v_neg, ' ', 'gi') !~* v_pos)
         )
       LIMIT v_batch
         FOR UPDATE SKIP LOCKED
    )
    UPDATE public.job_board_postings t
       SET work_mode = CASE
                         WHEN d.stripped ~* v_hyb THEN 'hybrid'
                         WHEN d.stripped ~* v_ons THEN 'onsite'
                         ELSE NULL
                       END,
           remote = false
      FROM doomed d
     WHERE t.id = d.id;
    GET DIAGNOSTICS v_done = ROW_COUNT;
    v_total := v_total + v_done;
    EXIT WHEN v_done = 0;
  END LOOP;
  RAISE NOTICE 'title-negation repair: % rows taken out of work_mode=remote', v_total;
END
$repair$;

-- Self-check: no remote row is left whose title alone negates remote and names none.
DO $check$
DECLARE
  v_neg constant text := $re$(\m(non|not|no)[[:space:]-]?remote\M)|(\mnot[[:space:]]+(a[[:space:]]+|an[[:space:]]+|fully[[:space:]]+)?remote\M)|(\mnot[[:space:]]+(eligible|available|open|considered)[[:space:]]+(for|to)[[:space:]]+remote\M)|(\mremote[[:space:]]*[:=(–—-][[:space:]]*(no|none)[[:space:]]*(?=$|[).|,;·/]))|(\m(remote|wfh|work[[:space:]]+from[[:space:]]+home|home[[:space:]]?office)[[:space:]]*[:=–—-]?[[:space:]]*(not[[:space:]]+(available|offered|permitted|an[[:space:]]+option)|unavailable)\M)|(\m(non|not|no)[[:space:]-]?(wfh|work[[:space:]]+from[[:space:]]+home|home[[:space:]]?office)\M)|(\mno[[:space:]]+remote[[:space:]]+(work|option|options|opportunity|opportunities)\M)|(\m(keine|kein|nicht)[[:space:]]+(im[[:space:]]+)?home[[:space:]]?office\M)|(\m(non|sans|aucun)[[:space:]-]?t[ée]l[ée]travail\M)|(\mpas[[:space:]]+de[[:space:]]+t[ée]l[ée]travail\M)|(\mt[ée]l[ée]travail[[:space:]]*[:=(–—-][[:space:]]*non[[:space:]]*(?=$|[).|,;·/]))|(\m(no|n[ãa]o)[[:space:]-]?remoto\M)|(\m(sin|no)[[:space:]]+teletrabajo\M)|(\m(geen|niet)[[:space:]]+thuiswerken\M)$re$;
  v_pos constant text := $re$\mremote\M|\mwork from home\M|\mwfh\M|\mt[ée]l[ée]travail\M|\mhome ?office\M|\mremoto\M|\mthuiswerken\M|\mteletrabajo\M$re$;
  v_left integer;
BEGIN
  SELECT count(*) INTO v_left
    FROM (SELECT 1 FROM public.job_board_postings p
           WHERE p.work_mode = 'remote'
             AND coalesce(p.title, '') ~* v_neg
             AND regexp_replace(coalesce(p.title, ''), v_neg, ' ', 'gi') !~* v_pos
           LIMIT 1) x;
  IF v_left > 0 THEN
    RAISE EXCEPTION 'title-negation repair: a remote row whose title negates remote is still on the board (more than 80,000 to repair?): re-run this file';
  END IF;
END
$check$;
