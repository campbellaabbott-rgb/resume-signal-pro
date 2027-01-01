-- lovable-cron-fallback-reviewed: check-error-spikes keeps its existing every-15-minute schedule unchanged; reviewed 2026-11-19 by the project owner, who approved widening its gate so that an error wave with no visitor id also posts; this file changes only the condition in front of the call.
-- reviewed: 2026-11-19 by the project owner, who approves this schedule as written.
-- job: check-error-spikes (every 15 minutes since 20261008128000, gated since 20261113121000).
-- schedule: '7-59/15 * * * *', UNCHANGED. This file changes only the job's command.
-- why sub-hourly: check-error-spikes reads a 15-minute window, so the job runs
--   once a window and no quarter hour goes unread.
-- load: lower than today on each post today's gate already sends (the
--   function now reads its one-hour summary only when a mail goes out or the
--   owner asks); a quiet quarter hour still posts nothing, after two more
--   counts over the same 15-minute created_at range; a quarter hour holding an
--   error wave (10 rows of one error, or 3 crash, circuit-breaker or
--   paid-function rows) now posts once where today's gate drops it; at most
--   96 posts a day, as before.
-- new standing sub-hourly jobs: none.
--
-- AN ERROR WAVE WITH NO VISITOR ID STILL REACHES THE OWNER (bug sweep of
-- 2026-11-18, OPS-M1 and OPS-2; the owner's yes of 2026-11-19).
--
-- 20261113121000 put a condition in front of check-error-spikes' call: post
-- only when some visitor has five or more errors in the last 15 minutes, the
-- condition detect_user_error_spikes needs. But most of the error rows the
-- browser writes name no visitor: every crash (CRASH_*, client-crash-report),
-- every edge-function failure the error parser reports, a circuit breaker
-- opening, the checkout's and the paid pages' failures. Such rows could never
-- spike, and since that gate they could not even reach the function. A wave
-- of crashes on the scan page, or three failures of a paid analysis, was
-- silent.
--
-- check-error-spikes .2026-11-21.1 now also reads the window's rows with the
-- service role and groups them by error type and code; a group with 10 rows
-- (3 for a crash, a circuit breaker opening or a paid function's row) and
-- more than three times its own 24-hour average is a wave, and mails. This
-- file widens the gate to match, as a necessary condition of either alarm:
--   (a visitor with 5 or more rows
--    OR one error type and code with 10 or more rows
--    OR one error type and code with 3 or more crash, circuit-breaker or
--       paid-function rows), each in the last 15 minutes,
-- leaving out the spike_detection row the function writes about itself. The
-- paid functions are the ones check-error-spikes lists in PAID_FUNCTIONS.
--
-- HOW. The job's command is read from the scheduler's own row, and the old
-- per-visitor condition is replaced by the wider one, in place: the URL, the
-- headers and the key reference, the body, the statement_timeout and the key
-- row's EXISTS are kept exactly as the job holds them, so this file restates
-- nothing the job carries, and the reader that lists the key names a job's
-- command needs (20261103120000) answers what it answered before. A command
-- that was never gated (20261113121000 not applied) gets the wider condition
-- in the one place 20261113121000 would have put its own, and a
-- statement_timeout in front. The schedule stays '7-59/15 * * * *'.
--
-- ORDER: any. The gate reads only public.error_telemetry's created_at,
-- visitor_id, error_type, error_code and function_name, which date from
-- 20251221232853. Before the function's new build serves, a wave's post finds
-- no visitor spike and mails nothing; before this file applies, the new build
-- mails every visitor spike exactly as today. No function is created, no
-- grant changes, and nothing new is stored: the gate only counts error rows
-- that are already there.
--
-- Guarded: a database without pg_cron, or without the job, is told so and left
-- alone; a job already carrying the wider gate is left alone. A command that
-- holds the old condition other than once, or no place to put the new one,
-- RAISES rather than guess. Self-verifying: the first block raises unless the
-- new command, with the wider condition put back to the old one, is the job's
-- old command character for character; the closing block raises if the
-- per-visitor-only condition remains, unless the wider one is in the command
-- exactly once ANDed with the key row's EXISTS, the command opens with its
-- statement_timeout, it still posts to its function with its key header, and
-- the job is active on its old schedule.

DO $$
DECLARE
  v_id    bigint;
  v_cmd   text;
  v_new   text;
  v_hits  integer;
  v_old   constant text := $old$EXISTS (SELECT 1 FROM public.error_telemetry e WHERE e.created_at > now() - interval '15 minutes' AND e.visitor_id IS NOT NULL GROUP BY e.visitor_id HAVING count(*) >= 5)$old$;
  v_gate  constant text := $gate$(EXISTS (SELECT 1 FROM public.error_telemetry v WHERE v.created_at > now() - interval '15 minutes' AND v.visitor_id IS NOT NULL GROUP BY v.visitor_id HAVING count(*) >= 5) OR EXISTS (SELECT 1 FROM public.error_telemetry w WHERE w.created_at > now() - interval '15 minutes' AND w.error_type <> 'spike_detection' GROUP BY w.error_type, w.error_code HAVING count(*) >= 10) OR EXISTS (SELECT 1 FROM public.error_telemetry c WHERE c.created_at > now() - interval '15 minutes' AND c.error_type <> 'spike_detection' AND (left(c.error_code, 6) = 'CRASH_' OR c.error_code = 'CIRCUIT_BREAKER_OPEN' OR c.function_name IN ('analyze-resume', 'create-agent-checkout', 'create-checkout', 'create-pass-checkout', 'create-product-checkout', 'create-scan-pack-checkout', 'create-subscription-checkout', 'generate-apply-package', 'generate-ats-defense', 'generate-career-path', 'generate-career-snapshot', 'generate-graduate-gameplan', 'generate-interview-coach', 'generate-keyword-fix', 'generate-premium-package', 'generate-premium-package-stream', 'import-freelance-profile', 'recover-purchase', 'verify-product-purchase', 'verify-scan-pack-purchase')) GROUP BY c.error_type, c.error_code HAVING count(*) >= 3))$gate$;
  v_limit constant text := $lim$SET statement_timeout = '30s'; $lim$;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'cron') THEN
    RAISE NOTICE 'pg_cron is not installed here; check-error-spikes is not gated';
    RETURN;
  END IF;
  SELECT j.jobid, j.command INTO v_id, v_cmd FROM cron.job j WHERE j.jobname = 'check-error-spikes';
  IF v_id IS NULL THEN
    RAISE NOTICE 'check-error-spikes is not scheduled here; nothing to gate';
    RETURN;
  END IF;
  IF position(v_gate IN v_cmd) > 0 THEN
    RAISE NOTICE 'check-error-spikes already carries the wider gate';
    RETURN;
  END IF;

  v_hits := (length(v_cmd) - length(replace(v_cmd, v_old, ''))) / length(v_old);
  IF v_hits = 1 THEN
    -- Gated by 20261113121000: the old condition is replaced in place.
    IF position(v_old || ' AND EXISTS' IN v_cmd) = 0 THEN
      RAISE EXCEPTION 'check-error-spikes holds its per-visitor gate but not ANDed with its key row; its command was changed since 20261113121000';
    END IF;
    v_new := replace(v_cmd, v_old, v_gate);
    IF replace(v_new, v_gate, v_old) <> v_cmd THEN
      RAISE EXCEPTION 'check-error-spikes: the widened command is not the old one with its gate replaced';
    END IF;
  ELSIF v_hits = 0 THEN
    -- Never gated: the wider condition goes where 20261113121000 put its own.
    SELECT count(*) INTO v_hits FROM regexp_matches(v_cmd, '\)\s*WHERE\s+EXISTS\s*\(', 'g');
    IF v_hits <> 1 THEN
      RAISE EXCEPTION 'check-error-spikes holds % ") WHERE EXISTS (" where one was expected; its command was changed since 20261008128000', v_hits;
    END IF;
    v_new := regexp_replace(v_cmd, '(\)\s*WHERE\s+)(EXISTS\s*\()', '\1' || v_gate || ' AND \2');
    IF replace(v_new, v_gate || ' AND ', '') <> v_cmd THEN
      RAISE EXCEPTION 'check-error-spikes: the gated command is not the old one with the gate inserted';
    END IF;
  ELSE
    RAISE EXCEPTION 'check-error-spikes holds its per-visitor gate % times where one was expected', v_hits;
  END IF;

  v_new := CASE WHEN v_new ~* '^\s*SET\s+statement_timeout' THEN v_new ELSE v_limit || v_new END;
  PERFORM cron.alter_job(job_id := v_id, command := v_new);
END $$;

DO $verify$
DECLARE
  r       record;
  v_old   constant text := $old$EXISTS (SELECT 1 FROM public.error_telemetry e WHERE e.created_at > now() - interval '15 minutes' AND e.visitor_id IS NOT NULL GROUP BY e.visitor_id HAVING count(*) >= 5)$old$;
  v_gate  constant text := $gate$(EXISTS (SELECT 1 FROM public.error_telemetry v WHERE v.created_at > now() - interval '15 minutes' AND v.visitor_id IS NOT NULL GROUP BY v.visitor_id HAVING count(*) >= 5) OR EXISTS (SELECT 1 FROM public.error_telemetry w WHERE w.created_at > now() - interval '15 minutes' AND w.error_type <> 'spike_detection' GROUP BY w.error_type, w.error_code HAVING count(*) >= 10) OR EXISTS (SELECT 1 FROM public.error_telemetry c WHERE c.created_at > now() - interval '15 minutes' AND c.error_type <> 'spike_detection' AND (left(c.error_code, 6) = 'CRASH_' OR c.error_code = 'CIRCUIT_BREAKER_OPEN' OR c.function_name IN ('analyze-resume', 'create-agent-checkout', 'create-checkout', 'create-pass-checkout', 'create-product-checkout', 'create-scan-pack-checkout', 'create-subscription-checkout', 'generate-apply-package', 'generate-ats-defense', 'generate-career-path', 'generate-career-snapshot', 'generate-graduate-gameplan', 'generate-interview-coach', 'generate-keyword-fix', 'generate-premium-package', 'generate-premium-package-stream', 'import-freelance-profile', 'recover-purchase', 'verify-product-purchase', 'verify-scan-pack-purchase')) GROUP BY c.error_type, c.error_code HAVING count(*) >= 3))$gate$;
  v_bare  text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'cron') THEN
    RETURN;
  END IF;
  SELECT j.schedule, j.command, j.active INTO r FROM cron.job j WHERE j.jobname = 'check-error-spikes';
  IF r.command IS NULL THEN
    RETURN;
  END IF;
  IF position(v_old IN r.command) > 0 THEN
    RAISE EXCEPTION 'check-error-spikes still posts only for a visitor with five errors: an error wave with no visitor id cannot reach the owner';
  END IF;
  IF (length(r.command) - length(replace(r.command, v_gate, ''))) / length(v_gate) <> 1
     OR position(v_gate || ' AND EXISTS' IN r.command) = 0 THEN
    RAISE EXCEPTION 'check-error-spikes does not carry its wider gate exactly once, ANDed with its key row';
  END IF;
  IF r.command !~* '^\s*SET\s+statement_timeout' THEN
    RAISE EXCEPTION 'check-error-spikes does not open with its own statement_timeout';
  END IF;
  v_bare := replace(r.command, v_gate || ' AND ', '');
  IF position('x-alerts-cron' IN v_bare) = 0 OR position('alerts_cron_key' IN v_bare) = 0
     OR position('/functions/v1/check-error-spikes''' IN v_bare) = 0 THEN
    RAISE EXCEPTION 'check-error-spikes lost its function, its key header or its key row';
  END IF;
  IF r.schedule <> '7-59/15 * * * *' OR NOT r.active THEN
    RAISE EXCEPTION 'check-error-spikes is no longer active every 15 minutes at :07 (%, %)', r.schedule, r.active;
  END IF;
END
$verify$;
