// deploy-stamp: 2026-10-09T14:00Z
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { isScheduledCaller } from "../_shared/email-cron.ts";
import { adminKeyAccepted, adminKeyRefusal } from "../_shared/admin-key.ts";
// The apply agent's switch (wave 4): its worker's state is read only while it is on.
import { APPLY_AGENT_ON } from "../_shared/apply-agent-switch.ts";
// THE BATTERY BELOW IS NOT CANDIDATE DEMAND. Its four filter probes call the
// board's `list` action, which logs a search event unconditionally — so a
// literal {salaryFloor: 100000} probe has been landing in the demand log on
// every heartbeat run since the check shipped. See _shared/search-caller.ts.
import { searchCallerHeader } from "../_shared/search-caller.ts";
import { boardTailChecks, dbFailureCheck } from "./board-tail.ts";
import { AI_PROBE_MS, aiProbeAbortedText, aiProbeCheck, ceilingRefusalCheck, cronAnswersCheck, CRON_ERROR_WINDOW_MIN, CRON_REFUSAL_WINDOW_MIN, E2E_ABORT_MS, e2eAbortedText, FACETS_STALE_MIN, HEARTBEAT_PING_ENV, HOURLY, HOURLY_VERDICT_KEY, carriedFailures, carriedText, hourlyVerdictOf, isAbort, isFullRun, worse, mailWatchCheck, NO_MODEL_FIELD, ALERT_STATE_KEY, decideHeartbeatMail, heartbeatMailWords, type HeartbeatMailDecision, noModelScanCheck, pingDeadMan, RUN_BUDGET_MS, runBudgetText, runLatencyCheck, SCAN_PATH_CHECK } from "./watch.ts";
import { aiUsageLine } from "./ai-usage.ts";
import { type PendingRevision, selfPostQueueCheck, type WaitingPost } from "./self-post-queue.ts";
import { isServiceRoleCaller } from "../_shared/service-caller.ts";

// Declare EdgeRuntime for background tasks
declare const EdgeRuntime: { waitUntil: (promise: Promise<unknown>) => void };

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-admin-key, x-email-cron',
  'Access-Control-Expose-Headers': 'x-fn-build',
  // BUILD_VERSION below, as the other functions carry it.
  'x-fn-build': 'scan-heartbeat.2026-12-31.1',
};

// Test resume for heartbeat checks
const TEST_RESUME = `John Smith
Software Engineer | john.smith@email.com | (555) 123-4567

PROFESSIONAL SUMMARY
Experienced software engineer with 5+ years developing scalable web applications.

EXPERIENCE
Senior Software Engineer, Tech Corp - 2020-Present
- Developed microservices architecture serving 1M+ daily users
- Led team of 4 engineers to deliver features 20% faster
- Reduced API latency by 40% through optimization

Software Engineer, StartupXYZ - 2018-2020
- Built React frontend with 95% test coverage
- Implemented CI/CD pipeline reducing deploy time by 60%

EDUCATION
BS Computer Science, State University, 2018

SKILLS
JavaScript, TypeScript, React, Node.js, Python, AWS, Docker, PostgreSQL`;

/** The test résumé with this run's own reference line, so no run is a report-cache hit. */
function heartbeatResume(): string {
  return `${TEST_RESUME}\n\nREFERENCE\nHeartbeat run ${new Date().toISOString()} ${crypto.randomUUID().slice(0, 8)}`;
}

// Thresholds for health determination
const HEALTHY_RESPONSE_TIME_MS = 30000; // 30s
// The degraded bar (60 s) is watch.ts RUN_LATENCY_MS: a run over it is the failed run_latency check.
// Check 6b (S11-028): half or more of an hour's visitor scans on the
// rule-based fallback fails it; under four scans an hour it is not judged.
const FALLBACK_RATE_ALARM = 0.5;
const FALLBACK_RATE_MIN_SCANS = 4;
const AI_MODEL = 'google/gemini-2.5-flash';

interface HealthCheckResult {
  name: string;
  passed: boolean;
  responseTimeMs?: number;
  error?: string;
  /** The status a failed hourly check gave the run, when it is not 'degraded' (watch.ts hourlyVerdictOf). */
  severity?: 'degraded' | 'unhealthy' | 'down';
}

// Analytics RPCs that aggregate over the whole ~570k-row postings table are slow
// while the sweeps write to it (measured 2026-07-26: the status action awaiting
// two of them took 17-19s). The heartbeat awaited six, one after another, which
// is how a run of entirely-passing checks reached 83s and then degraded ITSELF
// on a "High latency" rule — an alert about nothing, which is how alerting dies.
//
// Two of the six (ghost stats, date coverage) can't finish inside their own 20s
// statement_timeout at all, so they now come from the cron-built stats_cache
// instead. The remaining four are fired concurrently and bounded by this helper:
// a stat that can't be computed in time yields no data, and its check is
// recorded in `skipped` — reported as unmeasured, never as passing.
/**
 * A DEADLINE MISS AND AN EMPTY ANSWER MUST NOT LOOK THE SAME.
 *
 * This resolved `{ data: null }` for a timeout, for a rejection AND for a
 * genuinely empty result — so every consumer's `if (row)` guard skipped in
 * silence and the check simply VANISHED from the payload. No entry in `checks`,
 * no entry in `skipped`. The surrounding try/catch could not help: this never
 * throws, by construction.
 *
 * That is the same shape as the semantic tier returning [] on a deadline, and it
 * matters more here — this endpoint IS the monitoring. A check that disappears
 * reads exactly like a check that passed.
 *
 * `timedOut` distinguishes them. Callers record a skip with a reason rather than
 * dropping the check.
 */
async function rpcWithin<T>(
  p: PromiseLike<{ data: T | null }>,
  ms = 6_000,
): Promise<{ data: T | null; timedOut?: boolean; failed?: boolean }> {
  return await Promise.race([
    Promise.resolve(p).then((r) => r as { data: T | null }, () => ({ data: null, failed: true })),
    new Promise<{ data: null; timedOut: true }>((res) => setTimeout(() => res({ data: null, timedOut: true }), ms)),
  ]);
}

/** Reason string for a check whose RPC never answered, or "" when it did. */
function unanswered(r: { timedOut?: boolean; failed?: boolean }, fn: string, ms: number): string {
  if (r.timedOut) return `${fn} exceeded its ${ms}ms deadline — check not evaluated`;
  if (r.failed) return `${fn} failed — check not evaluated`;
  return "";
}

/**
 * WHICH BUNDLE ANSWERED — the one thing this endpoint could not say.
 *
 * Added 2026-08-07 after a deploy where the frontend half of a commit went
 * live and this function's half did not. The symptom was a heartbeat still
 * reporting `healthy` under a stalled stats cache, and distinguishing "the fix
 * did not deploy" from "the fix has a bug" took six probes and a read of every
 * assignment to overallStatus — because the response carried nothing that
 * identified the code behind it.
 *
 * Every other function here carries this marker for exactly that reason. The
 * health endpoint was the one without it, which is the wrong one to omit: it
 * is the endpoint you consult when you already suspect something is wrong.
 *
 * BUMP ON EVERY DEPLOY of this function.
 */
const BUILD_VERSION = "2026-12-31.1"; // 12-31.1 (self-post R7): fails self_post_queue_age when anything has waited in the owner's self-post queue for more than 48 h (hourly; unreadable or unmigrated tables skip).  12-27.1 (fix/1227-admin-lockout): a wrong x-admin-key counts toward the admin lockout, and a locked address is a 429 (_shared/admin-key.ts adminKeyRefusal).  11-21.1 (bug round of 2026-11-19, ops-alerts lane): a stalled or missing stats_cache is the failed job_board_stats_cache check and a run over 60 s the failed run_latency check (a slow full run carried by the off-hour runs, like an hourly check), so neither degraded state goes unmailed for want of a named check (S10-040); a missing mail_watch_run stamp fails mail_watch_alive instead of skipping it (BA1031-W4).  11-12.1 (bug round of 2026-11-08, part A, ops-alerts lane): a down state is reminded every two hours and its easing is said, the alert cooldown ends with the incident, a Stripe credential failure reads down, and a stale accuracy reading reads unmeasured.  11-09.2 (cost audit 2026-11-08, heartbeat lane; owner decision 2026-11-08; review 2026-11-15, .2 over the lane tip's 11-09.1): a full run stores its failed hourly checks (job_board_meta heartbeat_hourly_verdict) and the off-hour runs of the next 70 minutes report them again as failed, marked carried, at the severity they gave the run, so an hourly-only failure no longer reads healthy five runs in six, mails a false recovery and resets the alert cooldown; the facets cache is judged against 90 minutes (its rebuild is gated at 40); the full end-to-end scan, the four filter-contract probes, vendor-health, get_storage_footprint and get_stale_board_count run on the first run of each UTC hour (and on every run started by hand); the other five runs skip them as 'runs hourly' and ask free-keyword-scan for its rule-based report with no model call (scan_path); the AI probe passes on any reply that holds a choice, so a thinking model that spent its 100 tokens thinking no longer reads as degraded, and it prints an [AI-USAGE] line; the 10-minute cron, the healthchecks.io ping and job-board status run every time.  11-03.1 (audit-rest money, S13-069): the run keeps its own clock: the AI probe gives up at 30 s, the end-to-end scan starts with the checks, the checks get 115 s in all (what is left is a failed run_budget check), and the alert is decided before the row is written, so a slow gateway or database can no longer take the run past the isolate's cut with no row and no alert.  10-11.30: free scans the hourly ceiling refused in the last hour are counted, and more than ten fail scan_ceiling_refused (S12-142's alarm).  10-11.29: the apply worker's offline alarm is read only while the apply agent is switched on (S12-171): with the agent retired, an active mandate left behind rang "worker offline" every six hours.  10-11.28: the cron check reads cron_http_answers and fails on repeated 5xx (S12-157); the end-to-end scan waits past the scanner's own clock and an abort on ours is degraded (S12-159); each run pings its own healthchecks.io check (HC_HEARTBEAT_PING_URL), and a mail-watch whose run stamp is 45 minutes old fails mail_watch_alive (S12-065).  10-09.7: carries both .6 and .3 (wave-3 fix round integration).  10-09.6: fails job_board_refresh_head (3h), job_board_filter_audit (12h) and job_board_pass_end (a pass-end tail that started and never finished, S11-001) and job_board_db_failures (S11-023).  10-09.3: a partial e2e report, a refused (429) e2e scan and a visitor fallback rate of half or more fail their checks (S11-028).  10-09.1: a paid order that never arrived mails the owner, naming it, newest first (decided after the delivery read, not before); a cron call refused (401/403) in the last hour fails cron_http_refusals.  10-08.1: answers only its cron, the service role and the owner's key; the e2e scan is uncached; alerts stamp only after a send that worked; vendor drift skips when unevaluated; delivery reads email_logs too


// ─────────────────────────────────────────────────────────────────────────────
// LAYOFF FEEDS: A FILING THE CARD PRINTS IS ONLY AS GOOD AS THE READ BEHIND IT.
//
// The layoff-filings poller reads SEC EDGAR hourly and the state WARN feeds
// nightly, and two SQL crons (the matcher, the partition writer) run daily.
// Each run leaves a row in layoff_read_log. Nothing on a card says "live";
// every line prints the filing's own date and OUR read time -- and that read
// time only stays honest while the crons keep running. A poller that dies
// leaves every card printing "read 3 days ago" with nobody told.
//
// So this check reads the TABLES (never the function's log lines) and asks:
//   liveness      every kind has an ok=true run inside its bound -- the
//                 EDGAR read inside LAYOFF_STALE_HOURS.edgar, the nightly and
//                 daily kinds inside LAYOFF_STALE_HOURS.warn (twice the
//                 nightly cadence; the same bound after which a card stops
//                 printing a relative age). The one-time backfill kind is not
//                 required to recur.
//   completeness  the latest full-text audit found nothing the Atom feed had
//                 missed (Atom >= FTS; FTS < Atom is expected -- the index
//                 runs ~97.7% -- so only the other direction alerts).
//   plausibility  no row is dated after today; every SEC row carries its
//                 Item 2.05 section; every 8-K/A names what it amends or is
//                 flagged unresolved; both partition arms exist; a sufficient
//                 arm's S(30) sits inside [0.02, 0.98] and a sufficient filed
//                 arm spans at least LAYOFF_MIN_ARM_EMPLOYERS employers.
//
// THE SKIP PATH: when the tables are not there yet (the migration has not
// applied) or hold nothing at all (the poller has never run), the check is
// recorded as skipped WITH THAT REASON -- never as passing, never absent.
// The bounds mirror src/config/layoffs.ts; the cross-runtime guard reads
// them from this file by regex and fails on drift.
// ─────────────────────────────────────────────────────────────────────────────
const LAYOFF_STALE_HOURS = { edgar: 6, warn: 48 } as const;
const LAYOFF_MIN_ARM_EMPLOYERS = 10;
/** The read-log kinds that must recur, each with the hours inside which it needs an ok run. */
const LAYOFF_LIVE_KINDS: Record<string, number> = {
  edgar_atom: LAYOFF_STALE_HOURS.edgar,
  edgar_fts_audit: LAYOFF_STALE_HOURS.warn,
  warn: LAYOFF_STALE_HOURS.warn,
  matcher: LAYOFF_STALE_HOURS.warn,
  partition: LAYOFF_STALE_HOURS.warn,
  // The board-name mirror the matcher compares against, written daily at 05:00 UTC by the layoff-filings
  // function; a failed run prunes nothing, so the names go stale silently unless this watches it.
  mirror: LAYOFF_STALE_HOURS.warn,
};
/** A published share of roles still advertised at day 30 outside this band is an instrument reading, not a market one. */
const LAYOFF_S30_PLAUSIBLE: readonly [number, number] = [0.02, 0.98];

interface LayoffReadRow { kind: string; read_at: string; ok: boolean; new_rows: number | null }
interface LayoffPartitionRow { arm: string; sufficient_30: boolean | null; still_open_30: number | string | null; employers_n: number | null; computed_at: string | null }
interface LayoffFeedInput {
  /** layoff_read_log rows inside the widest bound, any order. */
  readLog: LayoffReadRow[];
  /** count(*) of layoff_filings. */
  filingsTotal: number;
  /** count(*) of layoff_filings where event_date > current_date. */
  futureDated: number;
  /** count(*) of sec_8k_205 rows with section_text NULL. */
  secWithoutSection: number;
  /** count(*) of form 8-K/A rows with amends_adsh NULL and amend_unresolved false. */
  amendmentsUnresolved: number;
  /** every row of job_board_layoff_partition. */
  partition: LayoffPartitionRow[];
}
interface LayoffFeedVerdict { skip?: string; passed: boolean; error?: string; summary: string }

/**
 * The whole check as a pure function of what the tables hold and the clock,
 * so a test can hand it fixtures -- an empty table, a dead poller, a
 * partition arm printing 1.0 -- and watch it skip or fail without a database.
 */
function evaluateLayoffFeeds(input: LayoffFeedInput, nowMs: number): LayoffFeedVerdict {
  if (input.readLog.length === 0 && input.filingsTotal === 0) {
    return { skip: 'layoff tables are empty — the poller has never run (deploy layoff-filings and run the backfill)', passed: true, summary: 'empty' };
  }
  const problems: string[] = [];

  // liveness: the newest ok=true run per kind, against that kind's bound.
  const newestOk: Record<string, number> = {};
  for (const r of input.readLog) {
    if (r.ok !== true) continue;
    const t = Date.parse(r.read_at);
    if (!Number.isFinite(t)) continue;
    if (!(r.kind in newestOk) || t > newestOk[r.kind]) newestOk[r.kind] = t;
  }
  const ages: string[] = [];
  for (const [kind, hours] of Object.entries(LAYOFF_LIVE_KINDS)) {
    const t = newestOk[kind];
    if (t === undefined) { problems.push(`${kind}: no ok run recorded`); ages.push(`${kind}=never`); continue; }
    const ageH = (nowMs - t) / 3_600_000;
    ages.push(`${kind}=${ageH.toFixed(1)}h`);
    if (ageH > hours) problems.push(`${kind}: last ok run ${ageH.toFixed(1)}h ago (bound ${hours}h)`);
  }

  // completeness: the newest full-text audit, ok or not, must not have found accessions the Atom feed missed.
  let newestAudit: LayoffReadRow | null = null;
  for (const r of input.readLog) {
    if (r.kind !== 'edgar_fts_audit' || r.ok !== true) continue;
    if (!newestAudit || Date.parse(r.read_at) > Date.parse(newestAudit.read_at)) newestAudit = r;
  }
  if (newestAudit && typeof newestAudit.new_rows === 'number' && newestAudit.new_rows > 0) {
    problems.push(`the full-text audit found ${newestAudit.new_rows} Item 2.05 accession(s) the Atom feed missed`);
  }

  // plausibility
  if (input.futureDated > 0) problems.push(`${input.futureDated} filing(s) dated after today`);
  if (input.secWithoutSection > 0) problems.push(`${input.secWithoutSection} SEC row(s) without their Item 2.05 section`);
  if (input.amendmentsUnresolved > 0) problems.push(`${input.amendmentsUnresolved} 8-K/A row(s) name no original and are not flagged unresolved`);
  const arms = new Set(input.partition.map((p) => p.arm));
  if (!arms.has('filed') || !arms.has('control')) problems.push(`partition holds ${input.partition.length} arm(s); both filed and control must always be written`);
  for (const p of input.partition) {
    if (p.sufficient_30 !== true) continue;
    const s30 = p.still_open_30 === null ? NaN : Number(p.still_open_30);
    if (!Number.isFinite(s30) || s30 < LAYOFF_S30_PLAUSIBLE[0] || s30 > LAYOFF_S30_PLAUSIBLE[1]) {
      problems.push(`${p.arm} arm is sufficient with S(30)=${p.still_open_30} outside [${LAYOFF_S30_PLAUSIBLE[0]}, ${LAYOFF_S30_PLAUSIBLE[1]}] — a windowed board is being published as a share`);
    }
    if (p.arm === 'filed' && (typeof p.employers_n !== 'number' || p.employers_n < LAYOFF_MIN_ARM_EMPLOYERS)) {
      problems.push(`filed arm is sufficient on ${p.employers_n ?? 'no'} employer(s); the floor is ${LAYOFF_MIN_ARM_EMPLOYERS}`);
    }
  }

  const summary = `filings=${input.filingsTotal} ${ages.join(' ')}`;
  return problems.length === 0
    ? { passed: true, summary }
    : { passed: false, error: `layoff feeds: ${problems.join('; ')} [${summary}]`, summary };
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  const startTime = Date.now();
  const checks: HealthCheckResult[] = [];
  let overallStatus = 'healthy';
  let errorMessage: string | null = null;

  // A check that cannot be evaluated must SAY SO, not disappear. Several checks
  // sit inside `try { ... } catch {}` around a stats RPC, and when that RPC
  // errored the check silently vanished from the payload — on 2026-07-26 four
  // checks (including the filter contract) were absent from a response that
  // read "15 checks, all passing", which is the most flattering possible way to
  // report that we had stopped looking. Absence is indistinguishable from
  // health to every consumer of this endpoint.
  //
  // So unevaluated checks are recorded here and surfaced as `skipped`. They
  // deliberately do NOT fail the run — a transient stats hiccup is not an
  // outage, and crying wolf is what this whole pass is fixing — but they are
  // never again invisible.
  const skipped: Array<{ name: string; reason: string }> = [];
  const skip = (name: string, reason: string) => { skipped.push({ name, reason }); };

  // Initialize Supabase
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  
  if (!supabaseUrl || !supabaseServiceKey) {
    return new Response(
      JSON.stringify({ error: 'Supabase not configured' }),
      { status: 503, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }

  const supabase = createClient(supabaseUrl, supabaseServiceKey);

  // WHO MAY RUN THIS (register L10-10). Every run makes a model call, a full
  // end-to-end scan with the limiter bypass, whole-table counts, the slow
  // job-board status and list probes, and (on a stall) a service-role refresh
  // kick, and it can email the owner -- and it answered anyone. Now: the cron
  // (x-email-cron, the vault key 20261008123000 makes its job send), our own
  // service role, or the owner's ADMIN_API_KEY (the /scan-metrics button).
  // Everyone else is a 401 before any check runs.
  const refused = await adminKeyRefusal(req.headers, req.headers.get('x-admin-key') ?? '');
  if (refused) return new Response(JSON.stringify({ error: refused.error }), { status: refused.status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  const byOwner = adminKeyAccepted(req.headers.get('x-admin-key') ?? '');
  if (!byOwner && !(await isScheduledCaller(req.headers, supabase, supabaseServiceKey))) {
    return new Response(
      JSON.stringify({ error: 'The heartbeat runs for its scheduler and the owner only.' }),
      { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }

  // THE HOURLY TIER (cost audit 2026-11-08, Do first #1; watch.ts isFullRun).
  // The cron's first run of each UTC hour, or any run started by hand, runs
  // every check; the cron's other five runs of the hour leave out the costly
  // ones (the full scan's model calls, the four filter probes, vendor-health,
  // the two whole-table storage reads) and say so with a skip.
  const byCron = !byOwner && !isServiceRoleCaller(req.headers, supabaseServiceKey);
  const fullRun = isFullRun(new Date(startTime), byCron);

  // WHAT THE HOUR FOUND (watch.ts carriedFailures). An off-hour run reads the
  // last full run's failed hourly checks beside its own checks, so a skipped
  // check that was failing still fails the run.
  let verdictTimer: ReturnType<typeof setTimeout> | undefined;
  const hourVerdictP: Promise<unknown> | null = fullRun ? null : Promise.race([
    Promise.resolve(supabase.from('job_board_meta').select('v').eq('k', HOURLY_VERDICT_KEY).maybeSingle())
      .then((r) => (r as { data?: { v?: unknown } | null })?.data?.v ?? null, () => null),
    new Promise<null>((res) => { verdictTimer = setTimeout(() => res(null), 5_000); }),
  ]).finally(() => clearTimeout(verdictTimer));

  // THE CHECKS RUN ON A BUDGET (S13-069; watch.ts RUN_BUDGET_MS). The check
  // phase below keeps its verdict in names of its own that shadow the run's
  // (its body is not re-indented, so the checks read exactly as they did);
  // the run copies that verdict out when the phase finishes or the budget is
  // spent. A phase still running after the cut cannot change a row already
  // written or an alert already decided.
  type PhaseVerdict = { overallStatus: string; errorMessage: string | null; checks: HealthCheckResult[]; skipped: Array<{ name: string; reason: string }> };
  let readPhase: () => PhaseVerdict = () => ({ overallStatus: 'healthy', errorMessage: null, checks: [], skipped: [] });
  let phaseCopied = false;

  try {
    const checkPhase = (async () => {
    let overallStatus = 'healthy';
    let errorMessage: string | null = null;
    const checks: HealthCheckResult[] = [];
    const skipped: Array<{ name: string; reason: string }> = [];
    const skip = (name: string, reason: string) => { skipped.push({ name, reason }); };
    readPhase = () => ({ overallStatus, errorMessage, checks: [...checks], skipped: [...skipped] });

    // THE END-TO-END SCAN STARTS FIRST (S13-069). It is the longest wait of
    // the run (up to E2E_ABORT_MS), and run after every other check it took
    // a slow day past the isolate's cut. It runs beside the checks now and is
    // read in its own place, Check 6, so the checks keep their order.
    // Off the hour it asks for the rule-based report (NO_MODEL_FIELD), which
    // the scanner honours only with the heartbeat's secret: without one the
    // scanner is not called at all, so an off-hour run never makes a model call.
    const e2eStart = Date.now();
    const heartbeatSecret = Deno.env.get('HEARTBEAT_SECRET');
    const e2eScan: Promise<Response> | null = !fullRun && !heartbeatSecret ? null : (() => {
      const anonKey = Deno.env.get('SUPABASE_ANON_KEY') || '';
      const controller = new AbortController();
      // Past the scanner's own 85 s model clock and its report (S12-159).
      const timeoutId = setTimeout(() => controller.abort(), E2E_ABORT_MS);
      const call = fetch(`${supabaseUrl}/functions/v1/free-keyword-scan`, {
        method: 'POST',
        headers: {
          'apikey': anonKey,
          'Authorization': `Bearer ${anonKey}`,
          'Content-Type': 'application/json',
          ...(heartbeatSecret ? { 'x-heartbeat-secret': heartbeatSecret } : {}),
        },
        // A LINE NO EARLIER RUN HAD (register L10-21). The constant résumé hit
        // free-keyword-scan's 7-day report cache, which answers before any
        // AI work or scan_metrics write, so ~177 heartbeats in a row recorded
        // no completion while e2e_scan read green. The run's own reference
        // makes every scan a cache miss. free-keyword-scan types the run
        // 'heartbeat' (the secret wins over synthetic; synthetic covers an
        // unset secret) and counts neither in "scanned today", the owner's
        // note, the detection logs nor the cache.
        body: JSON.stringify({ resumeText: heartbeatResume(), synthetic: true, ...(fullRun ? {} : { [NO_MODEL_FIELD]: true }) }),
        signal: controller.signal,
      });
      call.then(() => clearTimeout(timeoutId), () => clearTimeout(timeoutId));
      return call;
    })();
    // Read at Check 6; a failure is never left unhandled meanwhile.
    e2eScan?.catch(() => {});

    // Check 1: Database connectivity
    const dbStart = Date.now();
    try {
      const { error } = await supabase.from('daily_scan_stats').select('date').limit(1);
      checks.push({
        name: 'database',
        passed: !error,
        responseTimeMs: Date.now() - dbStart,
        error: error?.message
      });
      if (error) {
        overallStatus = 'degraded';
        errorMessage = `Database: ${error.message}`;
      }
    } catch (e) {
      checks.push({
        name: 'database',
        passed: false,
        responseTimeMs: Date.now() - dbStart,
        error: e instanceof Error ? e.message : 'Unknown error'
      });
      overallStatus = 'down';
      errorMessage = `Database: ${e instanceof Error ? e.message : 'Unknown'}`;
    }

    // Check 2: AI Gateway availability with actual scan
    const aiStart = Date.now();
    try {
      const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
      if (!LOVABLE_API_KEY) {
        throw new Error('LOVABLE_API_KEY not configured');
      }

      // Make a lightweight AI call to verify gateway is responsive. On a
      // clock of its own (S13-069): it had none, so a gateway that held the
      // connection held the whole run past the isolate's cut.
      const aiController = new AbortController();
      const aiTimeoutId = setTimeout(() => aiController.abort(), AI_PROBE_MS);
      const aiResponse = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
        signal: aiController.signal,
        method: "POST",
        headers: {
          "Authorization": `Bearer ${LOVABLE_API_KEY}`,
          "Content-Type": "application/json",
        },
        // A one-line question (it was 500 characters of the test résumé):
        // the probe asks whether the gateway and the model answer, not what
        // they say, so its input is a few tokens (cost audit 2026-11-08).
        body: JSON.stringify({
          model: AI_MODEL,
          messages: [
            { role: "user", content: "Reply with the single word OK." }
          ],
          max_tokens: 100,
          temperature: 0
        }),
      }).finally(() => clearTimeout(aiTimeoutId));

      const aiTime = Date.now() - aiStart;

      if (!aiResponse.ok) {
        const errorBody = await aiResponse.text();
        throw new Error(`AI Gateway error ${aiResponse.status}: ${errorBody.substring(0, 100)}`);
      }

      const aiResult = await aiResponse.json();
      // Token counts only, never the reply (Do first #11).
      console.log(aiUsageLine('scan-heartbeat', AI_MODEL, aiResult));
      // ANY CHOICE IS AN ANSWER (watch.ts aiProbeCheck): an empty reply is a
      // thinking model that spent the cap thinking, not a gateway that failed.
      const verdict = aiProbeCheck(aiResult);

      checks.push({
        name: 'ai_gateway',
        passed: verdict.passed,
        responseTimeMs: aiTime,
        error: verdict.error
      });

      if (!verdict.passed) {
        overallStatus = 'degraded';
        errorMessage = errorMessage || `AI Gateway: ${verdict.error}`;
      }
    } catch (e) {
      const aiTime = Date.now() - aiStart;
      // OUR clock ran out, not the gateway: slow, not proven down (S13-069,
      // as S12-159 reads the end-to-end scan's abort).
      const aborted = isAbort(e);
      checks.push({
        name: 'ai_gateway',
        passed: false,
        responseTimeMs: aiTime,
        error: aborted ? aiProbeAbortedText(aiTime) : e instanceof Error ? e.message : 'Unknown error'
      });
      if (aborted) {
        if (overallStatus !== 'down') overallStatus = 'degraded';
        errorMessage = errorMessage || `AI Gateway: no answer within ${Math.round(AI_PROBE_MS / 1000)} s`;
      } else {
        overallStatus = 'down';
        errorMessage = errorMessage || `AI Gateway: ${e instanceof Error ? e.message : 'Unknown'}`;
      }
    }

    // Check 2b: the Stripe key still opens Stripe (register L13-67). A rolled
    // or missing STRIPE_SECRET_KEY fails every checkout while every other
    // check stays green, and nothing here looked. A 200 from the balance
    // endpoint is the only pass; a missing key, 401, 402 or 403 fails; a 5xx
    // or a timeout is Stripe's trouble, not ours, and is recorded as a skip.
    const stripeStart = Date.now();
    try {
      const stripeKey = Deno.env.get('STRIPE_SECRET_KEY') ?? '';
      if (!stripeKey) {
        checks.push({ name: 'stripe_credentials', passed: false, responseTimeMs: 0, error: 'STRIPE_SECRET_KEY is not set — every checkout fails' });
      } else {
        const ac = new AbortController();
        const to = setTimeout(() => ac.abort(), 8000);
        let sr: Response;
        try {
          sr = await fetch('https://api.stripe.com/v1/balance', { headers: { Authorization: `Bearer ${stripeKey}` }, signal: ac.signal });
        } finally { clearTimeout(to); }
        await sr.body?.cancel().catch(() => {});
        if (sr.status >= 500) {
          skip('stripe_credentials', `Stripe answered HTTP ${sr.status} — credentials not evaluated`);
        } else {
          const ok = sr.status === 200;
          checks.push({
            name: 'stripe_credentials',
            passed: ok,
            responseTimeMs: Date.now() - stripeStart,
            error: ok ? undefined : `Stripe refused the secret key (HTTP ${sr.status}) — checkout is failing`,
          });
        }
      }
      // DOWN, NOT DEGRADED (S14X-045): a refused or missing key fails every
      // checkout, which is an outage of the thing people pay for. As down it
      // escalates past any cooldown and is reminded every two hours.
      const stripeCheck = checks.find((c) => c.name === 'stripe_credentials');
      if (stripeCheck && !stripeCheck.passed) {
        stripeCheck.severity = 'down';
        overallStatus = 'down';
        errorMessage = errorMessage || `Stripe: ${stripeCheck.error}`;
      }
    } catch (e) {
      skip('stripe_credentials', `Stripe did not answer (${e instanceof Error ? e.message : 'unreachable'}) — credentials not evaluated`);
    }

    // Check 2c: what the crons' calls were answered (S8-051, S12-157). A cron
    // run reads 'succeeded' whatever its function answered. A 401/403 in the
    // last hour is a key or a gate; repeated 5xx in the last three hours is a
    // job failing every run. 404s and timeouts are counted, not failed on
    // (watch.ts says why).
    try {
      const { data, error } = await supabase.rpc('cron_http_answers', { p_minutes: CRON_REFUSAL_WINDOW_MIN, p_error_minutes: CRON_ERROR_WINDOW_MIN }).maybeSingle();
      const r = data as Parameters<typeof cronAnswersCheck>[0];
      const verdict = error ? null : cronAnswersCheck(r);
      if (error || !r) {
        skip('cron_http_answers', `reader unavailable (${error?.message?.slice(0, 80) ?? 'no row'}) — cron answers not evaluated`);
      } else if (!verdict) {
        skip('cron_http_answers', 'pg_net keeps no answers here — cron answers not evaluated');
      } else {
        checks.push({ name: 'cron_http_answers', passed: verdict.passed, responseTimeMs: 0, error: verdict.error });
        if (!verdict.passed) {
          if (overallStatus === 'healthy') overallStatus = 'degraded';
          errorMessage = errorMessage || `Cron: ${verdict.error!.slice(0, 160)}`;
        }
      }
    } catch (e) {
      skip('cron_http_answers', `reader threw (${e instanceof Error ? e.message.slice(0, 80) : 'unknown'}) — cron answers not evaluated`);
    }

    // Check 2d: the other half of the dead-man pair (S12-065). mail-watch
    // alarms when this heartbeat's cron stops; this alarms when mail-watch's
    // run stamp is older than three of its 15-minute runs.
    // A missing stamp fails too (BA1031-W4, watch.ts mailWatchCheck): only an
    // unreadable job_board_meta leaves it unevaluated.
    try {
      const { data, error } = await supabase.from('job_board_meta').select('updated_at').eq('k', 'mail_watch_run').maybeSingle();
      if (error) skip('mail_watch_alive', `job_board_meta unreadable (${error.message?.slice(0, 80) ?? 'error'}) — mail-watch not evaluated`);
      else {
        const verdict = mailWatchCheck((data as { updated_at?: string } | null)?.updated_at);
        checks.push({ name: 'mail_watch_alive', passed: verdict.passed, responseTimeMs: 0, error: verdict.error });
        if (!verdict.passed) {
          if (overallStatus === 'healthy') overallStatus = 'degraded';
          errorMessage = errorMessage || `Mail watch: ${verdict.error!.slice(0, 120)}`;
        }
      }
    } catch (e) {
      skip('mail_watch_alive', `stamp read threw (${e instanceof Error ? e.message.slice(0, 80) : 'unknown'}) — mail-watch not evaluated`);
    }

    // Check 2e: the free scanner's hourly ceiling (S12-142): visitors served
    // the rule-based report because the strangers' hour ran out.
    try {
      const { count, error } = await supabase.from('scan_metrics')
        .select('id', { count: 'exact', head: true })
        .gte('created_at', new Date(Date.now() - 3600_000).toISOString())
        .not('metadata->>ceilingRefused', 'is', null);
      const verdict = error ? null : ceilingRefusalCheck(count);
      if (error || !verdict) skip('scan_ceiling_refused', `scan_metrics unreadable (${error?.message?.slice(0, 80) ?? 'no count'}) — the ceiling not evaluated`);
      else {
        checks.push({ name: 'scan_ceiling_refused', passed: verdict.passed, responseTimeMs: 0, error: verdict.error });
        if (!verdict.passed) {
          if (overallStatus === 'healthy') overallStatus = 'degraded';
          errorMessage = errorMessage || `Scan ceiling: ${verdict.error!.slice(0, 140)}`;
        }
      }
    } catch (e) {
      skip('scan_ceiling_refused', `count threw (${e instanceof Error ? e.message.slice(0, 80) : 'unknown'}) — the ceiling not evaluated`);
    }

    // Check 3: Cache system
    const cacheStart = Date.now();
    try {
      const { error } = await supabase.rpc('get_cached_response', {
        p_cache_key: 'heartbeat_test_key',
        p_function_name: 'scan-heartbeat'
      });
      
      checks.push({
        name: 'cache_system',
        passed: !error,
        responseTimeMs: Date.now() - cacheStart,
        error: error?.message
      });
      
      if (error) {
        // Cache error is not critical
        if (overallStatus === 'healthy') overallStatus = 'degraded';
      }
    } catch (e) {
      checks.push({
        name: 'cache_system',
        passed: false,
        responseTimeMs: Date.now() - cacheStart,
        error: e instanceof Error ? e.message : 'Unknown error'
      });
    }

    // Check 4: Metrics logging system
    const metricsStart = Date.now();
    try {
      const { error } = await supabase.from('scan_metrics').select('id').limit(1);
      checks.push({
        name: 'metrics_system',
        passed: !error,
        responseTimeMs: Date.now() - metricsStart,
        error: error?.message
      });
    } catch (e) {
      checks.push({
        name: 'metrics_system',
        passed: false,
        responseTimeMs: Date.now() - metricsStart,
        error: e instanceof Error ? e.message : 'Unknown error'
      });
    }

    // Check 5: job-board refresh liveness. The board serves stale data
    // gracefully, so a wedged refresh pipeline is invisible to every other
    // check — this is what would have caught the 2026-07-12 death loop
    // (WORKER_RESOURCE_LIMIT re-running the same slice for an hour) before
    // a human noticed. The tiered refresh writes refresh_progress on every
    // slice (~every 30-60s while healthy); 45 minutes of silence means the
    // pipeline is down, not merely slow.
    const boardStart = Date.now();
    try {
      // Six of the checks below read whole-table analytics RPCs over the ~570k-row
      // postings table. Awaited one at a time they COST one at a time, and that
      // sum — not any single slow query — is what pushed a run of entirely-passing
      // checks to 77s and tripped the 60s "High latency" rule on itself.
      //
      // They are independent reads, so fire them all HERE, concurrently, and let
      // each check below await the one it needs. The block then costs the slowest
      // RPC (~6s worst case) instead of the sum of all six (~36s), while every
      // check keeps its original position, its original data, and the original
      // overallStatus/errorMessage precedence — this changes WHEN the queries run,
      // never what any check concludes.
      //
      // Each promise is already deadline-bounded and already catches, so a slow or
      // unmigrated RPC resolves to { data: null } and its check skips silently
      // rather than delaying — or failing — anything else.
      //
      // The deadline is deliberately GENEROUS (10s, vs the 2.5s the same queries
      // get on the user-facing status path). A timed-out RPC costs us the check,
      // and a heartbeat that runs fast by quietly checking less is the same lie in
      // the other direction. Concurrency is what buys the patience: ten seconds of
      // overlap is still under a third of the 30s healthy budget, where six
      // sequential 10s waits would be a minute on their own. Running them together
      // is also cheaper for Postgres, not dearer — they all scan the same postings
      // table, so concurrent seq-scans share physical reads instead of repeating them.
      const RPC_MS = 10_000;
      const freshnessP = rpcWithin(supabase.rpc('get_freshness_stats'), RPC_MS);
      // Hourly (cost audit 2026-11-08): the table sizes of the two largest
      // tables and a DISTINCT over ~1M index entries move by the hour, not by
      // ten minutes. Off the hour neither is asked (the RPC is never built, so
      // it never runs), and both checks skip.
      const notAsked = () => Promise.resolve({ data: null });
      const storageP = rpcWithin(fullRun ? supabase.rpc('get_storage_footprint') : notAsked(), RPC_MS);
      const staleBoardsP = rpcWithin(fullRun ? supabase.rpc('get_stale_board_count') : notAsked(), RPC_MS);
      // Read LIVE, unlike the ghost stats below, because this one no longer
      // aggregates: since the rollup precompute it reads a single row and
      // measures 0.27-1.35s (three calls, 2026-08-08) against the 20s that
      // made it unreadable before. The note below about not reading these
      // live is still correct for get_ghost_job_index_stats and no longer
      // correct for this one.
      const dateCovP = rpcWithin(supabase.rpc('get_date_coverage'), RPC_MS);
      const dbSizeP = rpcWithin(supabase.rpc('get_db_size_stats'), RPC_MS);
      // THE PLAN SIZE IS OPERATOR STATE, NOT A CONSTANT. Both disk checks
      // hard-coded 8GB and kept alarming at "90%" for weeks after the disk was
      // widened to 12GB — a monitor crying wolf about a limit that no longer
      // existed. The row is seeded by 20260827220000 and updated by hand when
      // the tier changes; a missing row falls back to 8 so a fresh environment
      // still alarms early rather than never.
      const planDiskP = supabase
        .from('job_board_meta').select('v').eq('k', 'plan_disk_gb').maybeSingle();

      // ghost-index stats and per-vendor date coverage are NOT read live here.
      // Both carry `SET statement_timeout = '20s'` and both exceed it against
      // the ~570k-row postings table, so each call burned the full 20s and then
      // threw — which the surrounding `catch { /* RPC not applied yet */ }`
      // swallowed, deleting the check. That comment was true when written and
      // is not any more: the RPCs exist, they just can't finish. Two aborted
      // 20s queries plus a third (stale-board count) is ~60s of the 82.6s this
      // endpoint was measured taking while reporting everything green.
      //
      // The project already solved this: refresh_stats_cache() precomputes both
      // under cron — its own migration notes the combined compute is ~35s, which
      // is precisely why no request path should be running it — and parks the
      // result in job_board_meta. Reading that row is a single indexed lookup.
      // The heartbeat is a monitor; it should observe the numbers the platform
      // publishes, not recompute them more expensively than the pages do.
      const statsCacheP = supabase
        .from('job_board_meta').select('v, updated_at').eq('k', 'stats_cache').maybeSingle();

      // /pay-transparency is served entirely from this row — the two aggregates
      // behind it (14.9s and 4.8s, measured) are cron-only, so a stalled refresh
      // does not slow the page down, it makes the page publish old numbers with
      // no outward sign. Same class as stats_cache, and until now nothing
      // watched it: the public page could sit on a week-old measurement while
      // this endpoint reported healthy.
      const transparencyCacheP = supabase
        .from('job_board_meta').select('updated_at').eq('k', 'transparency_cache').maybeSingle();
      // The other two cron-built rows real pages serve from, with the same
      // blind spot transparency_cache had until 2026-08-27: nothing watched
      // them. facets feeds the /jobs filter rail every 15 minutes; explore
      // feeds /explore hourly. A stalled refresh does not slow either page —
      // it silently serves older and older numbers.
      const facetsCacheP = supabase
        .from('job_board_meta').select('updated_at').eq('k', 'facets').maybeSingle();
      const exploreCacheP = supabase
        .from('job_board_meta').select('updated_at').eq('k', 'explore_cache').maybeSingle();
      // The three rows the board's pass-end tail writes (S11-001, board-tail.ts).
      // refresh_head by JSON path: only its two stamps, not the 200-employer facet.
      const refreshHeadP = supabase
        .from('job_board_meta').select('refreshedAt:v->>refreshedAt,facetsCarriedAt:v->>facetsCarriedAt').eq('k', 'refresh_head').maybeSingle();
      const filterAuditP = supabase
        .from('job_board_meta').select('updated_at').eq('k', 'filter_audit').maybeSingle();
      const passEndP = supabase
        .from('job_board_meta').select('v').eq('k', 'pass_end').maybeSingle();
      // S11-023: boards our own database keeps failing (board-tail.ts dbFailureCheck).
      const dbStreaksP = supabase
        .from('job_board_meta').select('dbStreaks:v->dbStreaks').eq('k', 'board_failures').maybeSingle();

      const { data: prog, error } = await supabase
        .from('job_board_meta')
        .select('updated_at')
        .eq('k', 'refresh_progress')
        .maybeSingle();
      const ageMin = prog ? Math.round((Date.now() - new Date(prog.updated_at).getTime()) / 60000) : null;
      const stalled = error != null || ageMin === null || ageMin > 45;
      checks.push({
        name: 'job_board_refresh',
        passed: !stalled,
        responseTimeMs: Date.now() - boardStart,
        error: stalled ? (error?.message ?? `no refresh slice for ${ageMin ?? '∞'} min — postings going stale; check job-board function logs for WORKER_RESOURCE_LIMIT`) : undefined,
      });
      if (stalled) {
        if (overallStatus === 'healthy') overallStatus = 'degraded';
        errorMessage = errorMessage || `Job board refresh stalled (${ageMin ?? 'no meta'} min since last slice)`;
        // Self-heal: an independent third recovery path beyond the two refresh
        // crons. On a detected stall, deliver a refresh kick from here. Short
        // timeout — we only need to RESTART a dead pipeline, not await the slice;
        // the slice lock no-ops the kick if a slice/chain is already running, and
        // the refresh self-chains once started. Best-effort; we still alert.
        try {
          const svc = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
          const ac = new AbortController();
          const to = setTimeout(() => ac.abort(), 2500);
          await fetch(`${Deno.env.get('SUPABASE_URL')}/functions/v1/job-board`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${svc}`, apikey: svc },
            body: JSON.stringify({ action: 'refresh' }),
            signal: ac.signal,
          }).catch(() => {});
          clearTimeout(to);
          console.log('[HEARTBEAT] job-board refresh stalled — fired self-heal kick');
        } catch { /* best-effort recovery; the alert above still fires */ }
      }

      // Freshness SLA: the slice check above proves the pipeline is MOVING,
      // but not that the whole catalog is actually fresh. The cold tail is
      // fully re-verified once per rotation; if that rotation hasn't
      // completed within the SLA, cold-tail postings are going stale even
      // though slices keep ticking. This measures freshness directly.
      const { data: rot, error: rotErr } = await supabase
        .from('job_board_meta').select('v, updated_at').eq('k', 'cold_rotation').maybeSingle();
      const rotV = (rot?.v ?? {}) as { completedAt?: string; coldBoards?: number };
      const rotAgeMin = rot ? Math.round((Date.now() - new Date(rotV.completedAt ?? rot.updated_at).getTime()) / 60000) : null;
      // The SLA scales with the catalog. Wall-time-safe slices cap re-verification
      // throughput at ~one 80-board hop/min (measured ~0.95 min/hop in production),
      // so an honestly larger board takes proportionally longer to fully re-verify —
      // that is growth, not staleness. Alert only when the wrap runs well past what
      // the catalog size can explain (a genuine stall: wedged pipeline, mass board
      // death, or a dead cron). Users are separately protected from stale listings
      // by the airtight 30-day read cap and live verify-on-apply, so a longer honest
      // rotation is a freshness nuance, never a stale board.
      const coldBoards = typeof rotV.coldBoards === 'number' && rotV.coldBoards > 0 ? rotV.coldBoards : 8700;
      // THE 0.95 MIN/HOP CONSTANT WAS A HOPE, NOT A MEASUREMENT. At 31.5k cold
      // boards it promised a 375-min wrap and a 525-min SLA — while the
      // measured healthy rotation rate (46 boards/min, the benchmark the
      // fast-lane incident itself established) takes ~685 min. A HEALTHY
      // rotation breached the SLA structurally, so this check sat red for
      // weeks and taught people to ignore it — the same disease as the disk
      // alarm that divided by a plan we are not on.
      //
      // The SLA is anchored on what the LAST rotation measurably took
      // (wrapMin, stamped by the wrap writer since board .41): 1.5x the last
      // real duration flags a genuine slowdown. The old formula remains only
      // as the fallback until one measured duration exists. Two backstops keep
      // measurement from normalizing decay: the floor never drops below the
      // formula's own expectation (a fast board stays held to at least that),
      // and a hard 24h ceiling means no history of slow wraps can ever excuse
      // a rotation slower than daily — the absolute promise the 30-day window
      // and verify-on-apply do not cover on their own.
      // The fallback's per-hop constant is the MEASURED benchmark now, not the
      // 0.95-min hope: 46 cold boards/min was measured twice (the fast-lane
      // incident, and re-confirmed 2026-08-27 at 52.6/min in a pure cold-phase
      // window). With the old constant the no-measurement fallback promised a
      // 525-min SLA against healthy 685-960-min wraps — so any pass that
      // failed to stamp wrapMin (first wrap, or a failed pre-wrap read, which
      // the writer now logs) rearmed the structurally-red alarm this change
      // exists to kill.
      const expectedWrapMin = Math.ceil(coldBoards / 46);
      const lastWrapMin = typeof (rotV as { wrapMin?: number }).wrapMin === 'number' && (rotV as { wrapMin?: number }).wrapMin! > 0
        ? (rotV as { wrapMin?: number }).wrapMin!
        : null;
      const slaBasis = lastWrapMin !== null ? Math.ceil(lastWrapMin * 1.5) : Math.ceil(expectedWrapMin * 1.5);
      // max() keeps the benchmark expectation as a FLOOR: one freakishly fast
      // wrap must not ratchet the SLA down and then alarm on the next normal
      // one. min() keeps the daily ceiling: no history of slow wraps excuses
      // slower-than-daily.
      const COLD_ROTATION_SLA_MIN = Math.min(1440, Math.max(120, Math.ceil(expectedWrapMin * 1.5), slaBasis));
      const rotStale = rotAgeMin !== null && rotAgeMin > COLD_ROTATION_SLA_MIN;
      // AN UNREADABLE ROTATION IS NOT A FRESH ONE. `rotAgeMin` is null whenever
      // the cold_rotation row is missing or the read failed, and `rotStale` was
      // therefore false — so the check reported PASSED on exactly the two states
      // it exists to catch. A monitor that cannot fail is not a monitor: this is
      // the same shape as the alert thresholds that read a 0% success rate as
      // 100%. Unknown is reported as unknown.
      const rotUnknown = !!rotErr || rot === null;
      checks.push({
        name: 'job_board_freshness',
        passed: !rotStale && !rotUnknown,
        responseTimeMs: 0,
        error: rotUnknown
          ? `cold_rotation state unreadable (${rotErr?.message?.slice(0, 120) ?? 'row absent'}) — freshness cannot be evaluated`
          : rotStale ? `cold-tail last fully re-verified ${rotAgeMin} min ago (SLA ${COLD_ROTATION_SLA_MIN}, ${lastWrapMin !== null ? `1.5x the last measured wrap of ${lastWrapMin} min` : 'formula fallback — no measured wrap yet'}) — long-tail postings may be stale; check for failing boards or too-slow rotation` : undefined,
      });
      if (rotUnknown) {
        if (overallStatus === 'healthy') overallStatus = 'degraded';
        errorMessage = errorMessage || 'Job board freshness cannot be evaluated (cold_rotation unreadable)';
      }
      if (rotStale) {
        if (overallStatus === 'healthy') overallStatus = 'degraded';
        errorMessage = errorMessage || `Job board cold-tail freshness behind SLA (${rotAgeMin} min)`;
      }

      // Honest-claim guard: the adaptive rotation SLA above scales with the
      // catalog, so it FOLLOWS slow drift instead of flagging it (rotation
      // slipped 1h→3h across rung 3 with zero alarms). The public claim is
      // fixed — "every feed re-verified within a few hours" — so this check is
      // an ABSOLUTE bound on the measured stamp-age distribution: P95 past 5h
      // means the published claim is about to be false. Skips silently until
      // the freshness-stats migration lands.
      // AN UNWATCHED PUBLIC CLAIM IS AN INCIDENT, NOT A SKIP. This used to skip
      // silently when the RPC returned nothing, on the reasoning that the
      // freshness-stats migration might not have landed yet. That reasoning
      // expired the day the migration landed, and on 2026-08-06 the skip path
      // started firing permanently for a completely different reason — the RPC
      // had grown past its own 20s statement timeout, so it failed on EVERY
      // call. The check vanished from the heartbeat output entirely and nothing
      // was watching the published "re-verified within a few hours" claim. The
      // one thing a monitor must never do quietly is stop monitoring.
      try {
        const fRes = await freshnessP;
        const fWhy = unanswered(fRes, 'get_freshness_stats', RPC_MS);
        if (fWhy) skip('job_board_board_freshness', fWhy);
        const { data: fRows } = fRes;
        const f = Array.isArray(fRows) ? (fRows[0] as { boards?: number; p50_min?: number; p95_min?: number } | undefined) : undefined;
        if (!f || typeof f.p95_min !== 'number') {
          // withDeadline collapses timeout, error and empty into { data: null },
          // so the cause can't be named here — say what IS known, which is that
          // the measurement is missing and the claim is therefore unwatched.
          checks.push({
            name: 'job_board_freshness_claim',
            passed: false,
            responseTimeMs: 0,
            error: 'get_freshness_stats returned no usable measurement (timed out, errored, or empty) — the published freshness promise is currently UNWATCHED; check the job-board-stats-rollup cron',
          });
          if (overallStatus === 'healthy') overallStatus = 'degraded';
          errorMessage = errorMessage || 'Board freshness claim unwatched (get_freshness_stats unavailable)';
        } else if ((f.boards ?? 0) <= 1000) {
          skip('job_board_freshness_claim', `only ${f.boards ?? 0} stamped boards — too thin a sample to judge the published claim`);
        }
        if (f && typeof f.p95_min === 'number' && (f.boards ?? 0) > 1000) {
          // THIS STOPPED BEING A COPY MIRROR ON 2026-09-06, AND SAYING SO IS
          // THE POINT OF THE COMMENT.
          //
          // The history: the copy promised "most feeds re-verified within a few
          // hours", the measured median reached 5.6h, and this check was
          // permanently red about a false sentence. The sentence was then
          // rewritten to "the whole catalog rotates around the clock" and these
          // bounds were set to mirror IT — median at least ~3x/day. That was
          // still a cadence promise, and at a measured p50 of ~3,720 minutes it
          // was false by ~7.75x against this very constant: the monitor was red
          // and the copy asserting the thing the monitor said was untrue.
          //
          // So the copy was retracted rather than re-numbered. Every surface —
          // the nine locales, public/llms.txt, the 17 field landers, llms-full
          // — now says only that the rotation RUNS CONTINUOUSLY and that the
          // live median and P95 re-check ages are published on the Ghost Job
          // Index. No cadence, no completeness, nothing for a measurement to
          // contradict. The claim that remains is "we publish the number", and
          // the branch above (get_freshness_stats unavailable -> UNWATCHED) is
          // what guards it.
          //
          // These bounds therefore guard the OPERATIONAL SLA the rotation is
          // designed to deliver, not a published sentence. They are kept at the
          // design intent rather than lowered to what the fleet currently does,
          // because moving a bound to meet a measurement is how a monitor stops
          // being one. EXPECTED RED at today's p50: job-board .64's throughput
          // work is a ~15-16h lap, still well outside 480m, and the honest
          // reading of this check is "rotation is behind its design target",
          // which it is. It goes green when throughput lands, not before.
          //
          // IF PUBLIC COPY EVER NAMES A CADENCE AGAIN, this becomes a mirror
          // again and moves with it — the claim-drift rule, unchanged.
          const CLAIM_MEDIAN_MIN = 480;  // design SLA: a full rotation several times a day
          const CLAIM_P95_MIN = 1440;    // design SLA: no tail slower than daily
          const claimBreach = f.p95_min > CLAIM_P95_MIN ||
            (typeof f.p50_min === 'number' && f.p50_min > CLAIM_MEDIAN_MIN);
          checks.push({
            name: 'job_board_freshness_claim',
            passed: !claimBreach,
            responseTimeMs: 0,
            error: claimBreach
              ? `measured re-verification median ${Math.round(f.p50_min ?? 0)}m / P95 ${(f.p95_min / 60).toFixed(1)}h — outside the rotation's DESIGN SLA (median bound ${CLAIM_MEDIAN_MIN}m, P95 bound ${CLAIM_P95_MIN}m). Public copy no longer promises a cadence, so this is an operations breach, not a false published claim; raise rotation throughput or fix failing slices`
              : undefined,
          });
          if (claimBreach) {
            if (overallStatus === 'healthy') overallStatus = 'degraded';
            errorMessage = errorMessage || `Board freshness P95 ${(f.p95_min / 60).toFixed(1)}h exceeds the published claim`;
          }
        }
      } catch (e) {
        // Same rule on the throw path: unreachable stats mean the claim is
        // unwatched, and that has to be visible.
        checks.push({
          name: 'job_board_freshness_claim',
          passed: false,
          responseTimeMs: 0,
          error: `get_freshness_stats unavailable (${e instanceof Error ? e.message : 'unknown error'}) — the published freshness promise is currently UNWATCHED`,
        });
        if (overallStatus === 'healthy') overallStatus = 'degraded';
        errorMessage = errorMessage || 'Board freshness claim unwatched (get_freshness_stats unavailable)';
      }

      // Ground-truth accuracy: the daily audit samples ~100 served postings and
      // confirms each live at the vendor source. A dip below threshold means the
      // pipeline is serving dead listings RIGHT NOW — the one failure users feel
      // most and every other check can miss.
      const { data: audit } = await supabase
        .from('job_board_meta').select('v, updated_at').eq('k', 'audit').maybeSingle();
      if (audit) {
        const aV = (audit.v ?? {}) as { accuracyPct?: number | null; live?: number; gone?: number; at?: string; byVendor?: Record<string, { sampled?: number; live?: number; gone?: number; pageCapped?: number; accuracyPct?: number | null }> };
        // The reading's own time when it carries one (NB-34): a row rewritten
        // without a new reading must not make an old figure look current.
        const readingAt = Number.isFinite(Date.parse(String(aV.at ?? ''))) ? Date.parse(String(aV.at)) : new Date(audit.updated_at).getTime();
        const auditAgeH = Math.round((Date.now() - readingAt) / 3600_000);
        // Per-vendor floor: the stratified audit samples every vendor, so one
        // broken vendor can't hide inside a healthy blended number. A vendor
        // with a real sample below 80% is an incident even at 99% overall.
        //
        // "Real sample" means DECIDED probes (live+gone), not drawn ids, and at
        // least MIN_VENDOR_DECIDED of them. The old gate was `sampled >= 5`,
        // which the stratified draw clears with 6 — and at 6, two dead listings
        // read as 66.7% and paged. That fired on 2026-08-06 for workday and the
        // cause was our own probe, not the vendor. The audit now re-draws any
        // vendor that looks low, so a vendor under the floor on a full sample is
        // a real break; one that never got deepened is not evidence yet.
        //
        // Known gap, accepted: a vendor whose ENTIRE corpus is smaller than this
        // can never reach the threshold and so can never page on its own. Every
        // vendor currently on the board carries thousands of postings, and the
        // 97% overall SLA still covers them, so the alternative — a floor that
        // fires on single-digit samples — costs more than it catches.
        const MIN_VENDOR_DECIDED = 20;
        const badVendors = Object.entries(aV.byVendor ?? {})
          .filter(([, b]) => ((b.live ?? 0) + (b.gone ?? 0)) >= MIN_VENDOR_DECIDED && typeof b.accuracyPct === 'number' && b.accuracyPct < 80)
          .map(([v, b]) => `${v} ${b.accuracyPct}% of ${(b.live ?? 0) + (b.gone ?? 0)}`);
        // AN ACCURACY FLOOR THAT CAN NEVER BE REACHED READS AS GREEN, AND THAT
        // IS WORSE THAN NO FLOOR. job-board .64 stopped scoring a posting's
        // absence from a PAGE-CAPPED board as a closure — correctly, it is not
        // evidence of one — which moves those probes out of live+gone and into
        // the undecided bucket. For a vendor whose deep boards dominate its
        // draw (icims, rippling, adp, ukg, usajobs, jazzhr), decided can now sit
        // at the base ~6 forever: it never reaches MIN_VENDOR_DECIDED, never
        // enters badVendors, and a genuine fetcher break on that vendor pages
        // nobody while the page prints its silence as health.
        //
        // So the collapse itself is the alarm. A vendor that is mostly
        // undecidable is not a vendor we are measuring, and the honest thing is
        // to say the measurement is missing rather than to let its absence
        // count as a pass. Deliberately NOT an accuracy failure — the vendor may
        // be perfectly fine — but it is a monitoring failure, which is the
        // thing this function exists to notice.
        const UNDECIDABLE_PCT = 60;   // over this share of a vendor's sample, the floor is unenforceable
        const MIN_VENDOR_SAMPLED = 6; // the stratified base draw; below it there is nothing to judge either way
        const unmeasurableVendors = Object.entries(aV.byVendor ?? {})
          .filter(([, b]) => {
            const sampled = b.sampled ?? 0;
            const decided = (b.live ?? 0) + (b.gone ?? 0);
            if (sampled < MIN_VENDOR_SAMPLED || decided >= MIN_VENDOR_DECIDED) return false;
            return ((sampled - decided) / sampled) * 100 > UNDECIDABLE_PCT;
          })
          .map(([v, b]) => `${v} ${(b.live ?? 0) + (b.gone ?? 0)}/${b.sampled ?? 0} decided${(b.pageCapped ?? 0) > 0 ? ` (${b.pageCapped} page-capped)` : ''}`);
        // STALENESS FIRST (NB-34). The audit is a daily job; a reading older
        // than AUDIT_STALE_H is not a measurement of today's board, so it is
        // not judged against the SLA at all. The check used to lead with a
        // nine-day-old 96.6% as "the board is serving dead listings; check
        // refresh/prune" and never say the audit had stopped writing.
        const AUDIT_STALE_H = 26;
        const auditStale = !(auditAgeH <= AUDIT_STALE_H);
        const lowOverall = !auditStale && typeof aV.accuracyPct === 'number' && aV.accuracyPct < 97;
        const lowAccuracy = lowOverall || (!auditStale && badVendors.length > 0);
        const lastReading = `${typeof aV.accuracyPct === 'number' ? `${aV.accuracyPct}%` : 'no figure'}, ${String(aV.at ?? audit.updated_at ?? 'undated').slice(0, 10)}`;
        checks.push({
          name: 'job_board_accuracy',
          passed: !lowAccuracy && !auditStale,
          responseTimeMs: 0,
          error: auditStale
            ? `ground-truth audit has not written a result in ${auditAgeH}h (it runs daily; stale past ${AUDIT_STALE_H}h): its last reading (${lastReading}) is not a current measurement, so accuracy is unmeasured; check the job-board-audit cron and its function's run`
            : lowAccuracy
            ? (badVendors.length > 0
                ? `ground-truth audit: vendor(s) below the 80% floor — ${badVendors.join(', ')} (overall ${aV.accuracyPct}%) — that vendor is serving dead listings; check its feed/fetcher`
                : `ground-truth audit: only ${aV.accuracyPct}% of sampled postings confirmed live at the source (${aV.live}/${(aV.live ?? 0) + (aV.gone ?? 0)}) — the board is serving dead listings; check refresh/prune`)
            : undefined,
        });
        // Reported as its OWN check, not folded into the accuracy verdict: an
        // unenforceable floor and a breached floor are different faults with
        // different fixes (deepen or re-draw the vendor vs fix its feed), and
        // the 2026-08-06 note above records what it costs to report one breach
        // in another breach's words.
        checks.push({
          name: 'job_board_accuracy_measurable',
          passed: unmeasurableVendors.length === 0,
          responseTimeMs: 0,
          error: unmeasurableVendors.length > 0
            ? `ground-truth audit: the 80% per-vendor floor is UNENFORCEABLE for ${unmeasurableVendors.join(', ')} — most probes were undecidable (page-capped feeds read short of the vendor's advertised total), so this vendor cannot fail the floor no matter how broken it is; deepen its draw or probe its capped boards by detail endpoint`
            : undefined,
        });
        if (unmeasurableVendors.length > 0 && overallStatus === 'healthy') overallStatus = 'degraded';
        if (lowAccuracy || auditStale) {
          if (overallStatus === 'healthy') overallStatus = 'degraded';
          // Name the breach that actually fired. This line read "Board accuracy
          // 97.8% (below 97% SLA)" on 2026-08-06 — self-contradictory, because a
          // per-vendor breach was being reported in the overall-SLA's words, and
          // that summary is what the alert email leads with.
          // A stale reading is named as stale first (NB-34), never as a breach.
          errorMessage = errorMessage || (
            auditStale ? `Board accuracy unmeasured: the daily audit has not written a result in ${auditAgeH}h (last reading ${lastReading})`
              : lowOverall ? `Board accuracy ${aV.accuracyPct}% (below 97% SLA)`
              : badVendors.length > 0 ? `Board accuracy: vendor(s) below the 80% floor — ${badVendors.join(', ')} (overall ${aV.accuracyPct}%)`
              : 'Board accuracy unmeasured');
        }
      }

      // Published-stat plausibility: the Ghost Job Index's headline median once
      // collapsed to 2.8d because it measured OUR discovery age, not the
      // company's stated post date — a user spotted it before we did. With a
      // 30-day cap, a stated-date median outside 4-25d means a basis or
      // ingestion skew; a stated-date coverage collapse means a vendor parser
      // stopped extracting dates. Catch both before the public page does.
      // One read serves both cache-backed checks below. Staleness is treated as
      // absence: the cron refresh is hourly, so a row older than 3h means the
      // numbers no longer describe the board and judging them would be worse
      // than not judging at all — we skip loudly instead of alerting on stale
      // inputs (and the skip reason names the stall, which is the real fault).
      const { data: scRow, error: scErr } = await statsCacheP;
      const scAgeMin = scRow ? Math.round((Date.now() - new Date(scRow.updated_at).getTime()) / 60000) : null;
      const scFresh = scAgeMin !== null && scAgeMin <= 180;
      const statsCache = (scFresh ? (scRow?.v ?? null) : null) as
        | { ghost_stats?: Record<string, unknown>; date_coverage?: Array<Record<string, unknown>> }
        | null;
      const scWhy = scErr
        ? `stats_cache unreadable (${scErr.message?.slice(0, 80) ?? 'error'})`
        : scRow === null || scRow === undefined
        ? 'stats_cache row missing — refresh_stats_cache() has never run'
        : `stats_cache is ${scAgeMin} min old (hourly cron; 180 min bound) — the refresh-stats-cache job looks stalled`;

      // A SKIP THAT NEVER ENDS IS NOT A HICCUP.
      //
      // Skips deliberately do not fail the run — see the note beside `skip`:
      // an hourly job missing a tick or two is normal and crying wolf is worse
      // than silence. That reasoning holds for a transient stall and breaks
      // completely for a permanent one.
      //
      // MEASURED 2026-08-07: stats_cache was 6,163 minutes old — 4.3 days, 34x
      // the bound — because get_ghost_job_index_stats() had begun timing out
      // (57014 at 60s, reproduced live) as the corpus grew past 590k postings.
      // Two checks had therefore been blind for four days while this endpoint
      // reported `healthy`, and the skip reason said "looks stalled" the whole
      // time. Nobody was lied to by a wrong number; they were lied to by a
      // green light over an instrument that had stopped reading.
      //
      // WAS 720 (12 hours = four missed refreshes). Lived through its first
      // real stall 2026-08-12: stats_cache sat dead for SIX HOURS — 17:12 to
      // 01:12 — and this endpoint reported healthy the entire time, because six
      // hours is "still just a hiccup" under a 12-hour bar. The scheduler
      // stalled twice that same day. A watchdog that stays green through a
      // six-hour outage of the thing it watches is a green light over a stopped
      // instrument, which is the exact failure the comment above records.
      //
      // 240, not 180: the freshness bound elsewhere in this endpoint is 180
      // minutes, and a degrade threshold EQUAL to the freshness bound alarms
      // on a cache that is merely at the stale edge — the existing hiccup
      // test (`toBeGreaterThan(180)`) exists precisely to block that. Four
      // hours = three consecutive missed hourly refreshes: past any hiccup,
      // and it would have caught the six-hour stall at hour four instead of
      // never.
      //
      // A NAMED CHECK, NOT A BARE STATUS (bug round of 2026-11-19, S10-040).
      // The stall set 'degraded' and pushed no failed check, and the owner's
      // mail is decided on failed checks only (watch.ts decideHeartbeatMail),
      // so this stall was written to the row and mailed to nobody. It is the
      // job_board_stats_cache check now, read every run: passed under the
      // bound, failed past it or with no row, which the alert names.
      const SC_STALL_DEGRADE_MIN = 240;
      if (scAgeMin === null || scAgeMin > SC_STALL_DEGRADE_MIN) {
        if (overallStatus === 'healthy') overallStatus = 'degraded';
        errorMessage = errorMessage
          ?? `${scWhy} — two board checks have been unevaluated for ${scAgeMin === null ? 'as long as this row has been missing' : `${Math.round(scAgeMin / 60)}h`}`;
        checks.push({
          name: 'job_board_stats_cache',
          passed: false,
          responseTimeMs: 0,
          error: `${scAgeMin === null ? scWhy : `stats_cache is ${scAgeMin} min old (hourly cron; ${SC_STALL_DEGRADE_MIN} min bound) — the refresh-stats-cache job has stalled`}: two board checks (the Ghost Job Index's figures, the date coverage) go unjudged until it is refreshed`,
        });
      } else {
        checks.push({ name: 'job_board_stats_cache', passed: true, responseTimeMs: 0 });
      }

      // The page names its own measurement time now, so a stale cache is
      // honest rather than a lie. It is still a stalled job, and the bound is
      // the same 240 minutes stats_cache uses — four missed hourly ticks, one
      // number for both caches rather than two to keep in step.
      try {
        const tcRes = await transparencyCacheP;
        const tcRow = tcRes.data as { updated_at?: string } | null;
        const tcAgeMin = tcRow?.updated_at
          ? Math.round((Date.now() - new Date(tcRow.updated_at).getTime()) / 60000)
          : null;
        if (tcRes.error) {
          skip('job_board_transparency_cache', tcRes.error.message);
        } else if (tcAgeMin === null) {
          skip('job_board_transparency_cache', 'transparency_cache row missing — refresh_transparency_cache() has never run');
        } else {
          const tcStale = tcAgeMin > SC_STALL_DEGRADE_MIN;
          checks.push({
            name: 'job_board_transparency_cache',
            passed: !tcStale,
            responseTimeMs: 0,
            error: tcStale
              ? `transparency_cache is ${tcAgeMin} min old (hourly cron at :37; ${SC_STALL_DEGRADE_MIN} min bound) — /pay-transparency is publishing a ${Math.round(tcAgeMin / 60)}h-old measurement`
              : undefined,
          });
          if (tcStale) {
            if (overallStatus === 'healthy') overallStatus = 'degraded';
            errorMessage = errorMessage ?? `transparency-cache-hourly looks stalled: ${tcAgeMin} min since the last refresh`;
          }
        }
      } catch (e) {
        skip('job_board_transparency_cache', e instanceof Error ? e.message : 'unreadable transparency_cache');
      }

      // Same skip/degrade contract as transparency_cache, bounds scaled to
      // each cron. Facets: the cron ticks every 15 minutes but rebuilds only
      // a row older than 40 (20261109120000), so a healthy row reaches about
      // 55 minutes; the 90-min bound tolerates two missed rebuilds, as the
      // old 60 tolerated three missed ticks. Explore hourly (the shared
      // 240-min bound).
      for (const [checkName, prom, boundMin, cadence] of [
        ['job_board_facets_cache', facetsCacheP, FACETS_STALE_MIN, 'gated 40-min rebuild'],
        ['job_board_explore_cache', exploreCacheP, SC_STALL_DEGRADE_MIN, 'hourly cron'],
      ] as const) {
        try {
          const res = await prom;
          const row = res.data as { updated_at?: string } | null;
          const ageMin = row?.updated_at
            ? Math.round((Date.now() - new Date(row.updated_at).getTime()) / 60000)
            : null;
          if (res.error) skip(checkName, res.error.message);
          else if (ageMin === null) skip(checkName, `${checkName.replace('job_board_', '')} row missing — its refresh has never run`);
          else {
            const stale = ageMin > boundMin;
            checks.push({
              name: checkName,
              passed: !stale,
              responseTimeMs: 0,
              error: stale ? `${checkName.replace('job_board_', '')} is ${ageMin} min old (${cadence}; ${boundMin} min bound) — the page it feeds is serving stale numbers` : undefined,
            });
            if (stale) {
              if (overallStatus === 'healthy') overallStatus = 'degraded';
              errorMessage = errorMessage ?? `${checkName.replace('job_board_', '')} refresh looks stalled (${ageMin} min)`;
            }
          }
        } catch (e) {
          skip(checkName, e instanceof Error ? e.message : 'unreadable');
        }
      }

      // The pass-end tail's three ages (S11-001): the served counts, the
      // filter audit, and a tail that started and never finished.
      try {
        const [rh, fa, pe] = await Promise.all([refreshHeadP, filterAuditP, passEndP]);
        const readErr = rh.error ?? fa.error ?? pe.error;
        const verdicts = boardTailChecks({
          now: Date.now(),
          refreshedAt: rh.error ? null : (rh.data as { refreshedAt?: string } | null)?.refreshedAt,
          facetsCarriedAt: rh.error ? null : (rh.data as { facetsCarriedAt?: string | null } | null)?.facetsCarriedAt,
          filterAuditAt: fa.error ? null : (fa.data as { updated_at?: string } | null)?.updated_at,
          passEnd: pe.error ? null : ((pe.data as { v?: { startedAt?: unknown; doneAt?: unknown } } | null)?.v ?? null),
        });
        for (const v of verdicts) {
          if (v.skipped) { skip(v.name, readErr ? readErr.message : v.reason); continue; }
          checks.push({ name: v.name, passed: v.passed, responseTimeMs: 0, error: v.error });
          if (!v.passed) {
            if (overallStatus === 'healthy') overallStatus = 'degraded';
            errorMessage = errorMessage ?? v.error ?? null;
          }
        }
      } catch (e) {
        skip('job_board_pass_end', e instanceof Error ? e.message : 'unreadable pass-end rows');
      }
      try {
        const ds = await dbStreaksP;
        if (ds.error) skip('job_board_db_failures', ds.error.message);
        else {
          const v = dbFailureCheck((ds.data as { dbStreaks?: Record<string, unknown> } | null)?.dbStreaks ?? null);
          if (!v.skipped) {
            checks.push({ name: v.name, passed: v.passed, responseTimeMs: 0, error: v.error });
            if (!v.passed) {
              if (overallStatus === 'healthy') overallStatus = 'degraded';
              errorMessage = errorMessage ?? v.error ?? null;
            }
          }
        }
      } catch (e) {
        skip('job_board_db_failures', e instanceof Error ? e.message : 'unreadable board_failures');
      }

      try {
        const g = (statsCache?.ghost_stats ?? null) as
          { median_days_open?: number; posted_coverage_pct?: number } | null;
        if (!g) skip('job_board_stat_plausibility', scWhy);
        if (g && typeof g.median_days_open === 'number') {
          const implausibleMedian = g.median_days_open < 4 || g.median_days_open > 25;
          const coverageCollapse = typeof g.posted_coverage_pct === 'number' && g.posted_coverage_pct < 50;
          checks.push({
            name: 'job_board_stat_plausibility',
            passed: !implausibleMedian && !coverageCollapse,
            responseTimeMs: 0,
            error: implausibleMedian
              ? `Ghost Index median posting age is ${g.median_days_open}d — implausible under the 30-day cap; check the median's date basis and recent ingestion`
              : coverageCollapse ? `only ${g.posted_coverage_pct}% of postings carry a company-stated post date (was ~77%) — a vendor date parser likely regressed` : undefined,
          });
          if (implausibleMedian || coverageCollapse) {
            if (overallStatus === 'healthy') overallStatus = 'degraded';
            errorMessage = errorMessage || `Ghost Index stat plausibility: median ${g.median_days_open}d, stated-date coverage ${g.posted_coverage_pct ?? '?'}%`;
          }
        } else if (g) {
          skip('job_board_stat_plausibility', 'stats_cache holds no median_days_open — get_ghost_job_index_stats returned nothing on the last cron run');
        }
      } catch (e) {
        skip('job_board_stat_plausibility', e instanceof Error ? e.message : 'unreadable stats_cache');
      }

      // Label integrity: the daily audit cross-checks our experience_band and
      // remote labels against each posting's own text. A contradiction rate
      // above 15% means the detector is mislabeling a filterable field — users
      // filter on claims the postings themselves dispute. Requires a MEANINGFUL
      // sample per band: the 300-row audit only lands ~10-15 entry-band rows,
      // and at n=11 one posting swings the rate 9 points — so a band must have
      // ≥30 checked AND ≥5 absolute contradictions before its rate can flag,
      // or the check fires on pure sampling noise (2/11 = 18% is not a signal).
      if (audit) {
        const la = ((audit.v ?? {}) as { labelAudit?: { entryChecked?: number; entryContradicted?: number; remoteChecked?: number; remoteContradicted?: number } }).labelAudit;
        if (la) {
          const MIN_BAND = 30, MIN_HITS = 5, RATE = 0.15;
          const bandBad = (checked?: number, hits?: number) =>
            (checked ?? 0) >= MIN_BAND && (hits ?? 0) >= MIN_HITS && (hits ?? 0) / (checked ?? 1) > RATE;
          const entryBad = bandBad(la.entryChecked, la.entryContradicted);
          const remoteBad = bandBad(la.remoteChecked, la.remoteContradicted);
          const bad = entryBad || remoteBad;
          // Only emit the check when at least one band had a judgeable sample,
          // so a thin-sample day is silent rather than a spurious pass/fail.
          if ((la.entryChecked ?? 0) >= MIN_BAND || (la.remoteChecked ?? 0) >= MIN_BAND) {
            const entryPct = Math.round(100 * (la.entryContradicted ?? 0) / Math.max(la.entryChecked ?? 1, 1));
            const remotePct = Math.round(100 * (la.remoteContradicted ?? 0) / Math.max(la.remoteChecked ?? 1, 1));
            checks.push({
              name: 'job_board_label_integrity',
              passed: !bad,
              responseTimeMs: 0,
              error: bad
                ? `label audit: entry ${entryPct}% (${la.entryContradicted}/${la.entryChecked}) state 3+ years, remote ${remotePct}% (${la.remoteContradicted}/${la.remoteChecked}) state on-site — tighten the detector; demotions only patch sampled rows`
                : undefined,
            });
            if (bad && overallStatus === 'healthy') {
              overallStatus = 'degraded';
              errorMessage = errorMessage || 'Board label integrity: contradiction rate above 15%';
            }
          }
        }
      }

      // One resolution of the plan row for both disk checks. Clamped to a sane
      // range: a fat-fingered 0 or 1200 in the meta row must not disable the
      // one alarm that catches out-of-disk.
      const planDiskGb = (() => {
        let val: number | null = null;
        return async (): Promise<number> => {
          if (val !== null) return val;
          try {
            const { data } = await planDiskP;
            const gb = Number((data?.v as { gb?: number } | null)?.gb);
            val = Number.isFinite(gb) && gb >= 1 && gb <= 512 ? gb : 8;
          } catch { val = 8; }
          return val;
        };
      })();

      // Storage headroom: the scale program pushes the corpus past 300k
      // postings on the plan disk. Alert at 75% database usage — the one
      // failure mode that takes every feature down at once is out-of-disk.
      if (!fullRun) skip('job_board_storage', HOURLY);
      else try {
        const sfRes = await storageP;
        const sfWhy = unanswered(sfRes, 'get_storage_footprint', RPC_MS);
        if (sfWhy) skip('job_board_storage', sfWhy);
        const { data: sf } = sfRes;
        const row = Array.isArray(sf) ? sf[0] : sf;
        if (row && typeof row.db_bytes === 'number') {
          const planGb = await planDiskGb();
          const usedPct = Math.round(100 * row.db_bytes / (planGb * 1024 ** 3));
          const tight = usedPct >= 75;
          checks.push({
            name: 'job_board_storage',
            passed: !tight,
            responseTimeMs: 0,
            error: tight
              ? `database at ${usedPct}% of the ${planGb}GB plan (postings ${Math.round(row.postings_bytes / 1024 ** 2)}MB, closures ${Math.round(row.closures_bytes / 1024 ** 2)}MB) — upgrade the plan or lower the corpus governor before ingest stalls`
              : undefined,
          });
          if (tight && overallStatus === 'healthy') {
            overallStatus = 'degraded';
            errorMessage = errorMessage || `Database storage at ${usedPct}% of plan`;
          }
        }
      } catch (e) {
        skip('job_board_storage', e instanceof Error ? e.message : 'get_storage_footprint unavailable');
      }

      // Per-vendor date-parser canary: a vendor whose stated-date coverage
      // collapses means its date mapping regressed (the Lever evergreen bug
      // was found by hand; this catches the next one).
      //
      // TWO POPULATIONS, TWO QUESTIONS. This check used to exempt bamboohr,
      // rippling, pinpoint and workday outright, reasoning that their feeds
      // carry no dates so a low percentage is expected rather than broken.
      // That is true of the FEED and false of the POSTING: bamboohr and
      // rippling are dated after ingest by the posted-date backfill, from
      // their detail endpoints. So the vendors whose dates depend entirely on
      // that sweep were the only ones nothing watched — and on 2026-08-08
      // bamboohr sat at 23% dated (34,211 undated) and rippling at 19%
      // (10,121) with every check green, because a day of board merges
      // outran a sweep that re-arms weekly.
      //
      // Feed-dated vendors are still judged on percentage: a collapse means a
      // parser regressed. Backfill-dated vendors are judged on BACKLOG SIZE
      // instead, which is the thing that actually goes wrong for them — the
      // sweep falling behind intake. Percentage would be the wrong test there:
      // it is expected to sag right after a merge and to recover, and it says
      // nothing about how many postings are affected.
      //
      // pinpoint stays exempt and that is now a verified fact rather than an
      // assumption: its postings.json was inspected on 2026-08-08 and carries
      // no created/published field of any kind, so its 6,110 undated rows are
      // honest and no sweep can fix them.
      const BACKFILL_DATED = ['bamboohr', 'rippling', 'greenhouse'];
      const FEED_UNDATED = ['pinpoint', 'workday'];
      // Backlog that should trigger the growth re-arm in job-board, with room
      // for it to act before this complains. The sweep re-arms at +5,000 above
      // its post-sweep floor; alarming at 25,000 means several missed re-arms,
      // not one busy afternoon.
      const BACKLOG_ALARM = 25_000;
      //
      // READ FROM THE ROLLUP, NOT FROM stats_cache. This check was wired to
      // stats_cache, and on the very deploy that added the backlog alarm it
      // did not run at all: stats_cache had been frozen for 7,651 minutes
      // (5.3 days) while the rollup behind get_date_coverage was current to
      // the half-hour. So the alarm built to notice the dating sweep falling
      // behind was itself unwatched, for the oldest reason in this codebase —
      // it was reading an instrument that had stopped.
      //
      // The rollup is the same data the sweep's own re-arm reads, which is the
      // point: the alarm and the mechanism it watches now agree on a source.
      // stats_cache stays as the fallback, so a rollup outage degrades to the
      // previous behaviour rather than to nothing.
      try {
        const covRes = await dateCovP;
        const covWhy = unanswered(covRes, 'get_date_coverage', RPC_MS);
        if (covWhy) skip('job_board_date_coverage', covWhy);
        const { data: covLive } = covRes;
        const cov = (Array.isArray(covLive) && covLive.length > 0)
          ? covLive as Array<Record<string, unknown>>
          : (statsCache?.date_coverage ?? null);
        if (!Array.isArray(cov) || cov.length === 0) skip('job_board_date_coverage', cov ? 'date_coverage is empty in both the rollup and stats_cache' : scWhy);
        if (Array.isArray(cov) && cov.length > 0) {
          const rows = cov as Array<{ source: string; total: number; dated: number }>;
          const broken = rows
            .filter((r) => !BACKFILL_DATED.includes(r.source) && !FEED_UNDATED.includes(r.source) && Number(r.total) >= 1000)
            .map((r) => ({ source: r.source, pct: Math.round(100 * Number(r.dated) / Math.max(Number(r.total), 1)) }))
            .filter((r) => r.pct < 50);
          const backlog = rows
            .filter((r) => BACKFILL_DATED.includes(r.source))
            .reduce((n, r) => n + Math.max(0, Number(r.total) - Number(r.dated)), 0);
          const behind = backlog >= BACKLOG_ALARM;
          const reasons = [
            ...broken.map((b) => `${b.source} ${b.pct}%`),
            ...(behind ? [`posted-date backfill ${backlog.toLocaleString()} rows behind`] : []),
          ];
          checks.push({
            name: 'job_board_date_coverage',
            passed: reasons.length === 0,
            responseTimeMs: 0,
            error: reasons.length
              ? `date coverage: ${reasons.join(', ')} — a percentage collapse means that vendor's date mapping regressed; a backfill backlog means postings are served with no stated age at all`
              : undefined,
          });
          if (reasons.length && overallStatus === 'healthy') {
            overallStatus = 'degraded';
            errorMessage = errorMessage || `Vendor date coverage: ${[...broken.map((b) => b.source), ...(behind ? ['backfill backlog'] : [])].join(', ')}`;
          }
        }
      } catch (e) {
        skip('job_board_date_coverage', e instanceof Error ? e.message : 'unreadable stats_cache');
      }

      // Verification ceiling: boards that still hold live postings but weren't
      // re-verified in 24h — a widening count means a cursor/selection gap the
      // 48h sweep is about to start deleting around.
      if (!fullRun) skip('job_board_verification_ceiling', HOURLY);
      else try {
        const staleRes = await staleBoardsP;
        const staleWhy = unanswered(staleRes, 'get_stale_board_count', RPC_MS);
        if (staleWhy) skip('job_board_stale_boards', staleWhy);
        const { data: staleCount } = staleRes;
        if (typeof staleCount === 'number') {
          // Bootstrap guard: right after the verifications table ships, EVERY board
          // is unstamped (~10k) until the rotation stamps them over ~3h — that's
          // day-zero, not a gap. Total-pipeline death is owned by the refresh/
          // freshness checks above, so skipping the near-full-catalog case is safe.
          const bootstrapping = staleCount > 8000;
          const tooMany = !bootstrapping && staleCount > 300; // transient stragglers are normal; a wide gap is not
          checks.push({
            name: 'job_board_verification_ceiling',
            passed: !tooMany,
            responseTimeMs: 0,
            error: tooMany ? `${staleCount} boards with live postings not re-verified in 24h — rotation gap; their postings sweep in 48h` : undefined,
          });
          if (tooMany) {
            if (overallStatus === 'healthy') overallStatus = 'degraded';
            errorMessage = errorMessage || `${staleCount} boards behind the verification ceiling`;
          }
        }
      } catch (e) {
        skip('job_board_verification_ceiling', e instanceof Error ? e.message : 'get_stale_board_count unavailable');
      }

      // THE PUBLISHED FRESHNESS CAP, MEASURED. The board page states a
      // "30-day freshness cap" as a fact about what it serves. It was false:
      // ~20,600 servable postings sat past the cap on 2026-08-24, the oldest
      // dated 2014, because a delete/re-insert loop put them back faster than
      // the sweep removed them. A published promise with no monitor is a
      // promise that goes false quietly — this is the monitor.
      try {
        const cutoff = new Date(Date.now() - 30 * 86_400_000).toISOString();
        const { count: staleCount, error: staleErr } = await supabase
          .from('job_board_postings')
          .select('id', { count: 'exact', head: true })
          .is('missing_since', null)
          .lt('effective_posted', cutoff);
        if (staleErr) throw staleErr;
        // A trickle is the sweep's normal lag between passes; a wall means the
        // cap is not being enforced and the public claim is false.
        const overCap = (staleCount ?? 0) > 2000;
        checks.push({
          name: 'job_board_freshness_cap',
          passed: !overCap,
          responseTimeMs: 0,
          error: overCap
            ? `${staleCount} servable postings are older than the published 30-day freshness cap — the board page states that cap as a fact, so it is currently false; check the aged-out tombstone and the pass-end freshness sweep`
            : undefined,
        });
        if (overCap && overallStatus === 'healthy') {
          overallStatus = 'degraded';
          errorMessage = errorMessage || `${staleCount} postings past the published freshness cap`;
        }
      } catch (e) {
        skip('job_board_freshness_cap', e instanceof Error ? e.message : 'stale-count query failed');
      }

      // Host reachability: feed membership is blind to host rot — 23,347
      // servable postings carry apply URLs on employer-owned hosts, and when
      // one lapses the feed keeps listing jobs behind a button that cannot
      // load (the 233-posting Recruitee vanity-domain incident, as a class).
      // The hourly host sweep publishes an aggregate rollup per full cycle;
      // this reads it. Absent row = the sweep hasn't completed a first cycle
      // yet — skip, don't fail. Present-but-old = the cron is wedged.
      try {
        const { data: reach } = await supabase
          .from('job_board_stats_rollup').select('v, computed_at').eq('k', 'reachability').maybeSingle();
        if (!reach) {
          skip('job_board_host_reachability', 'no reachability rollup yet — host sweep has not completed a cycle');
        } else {
          const rv = (reach.v ?? {}) as { hosts_checked?: number; hosts_failing?: number; postings_on_failing?: number };
          const ageH = Math.round((Date.now() - new Date(reach.computed_at).getTime()) / 3600_000);
          // A full cycle is a few hours; 48h without one means the sweep died.
          const stale = ageH > 48;
          // 500 postings is ~2x the Recruitee incident: one flaky mid-size
          // host stays quiet, a real lapse of any substantial employer pages.
          const rotting = (rv.postings_on_failing ?? 0) >= 500;
          checks.push({
            name: 'job_board_host_reachability',
            passed: !rotting && !stale,
            responseTimeMs: 0,
            error: rotting
              ? `${rv.postings_on_failing} postings sit on ${rv.hosts_failing} apply-URL hosts that failed two consecutive sweeps (of ${rv.hosts_checked} checked) — their apply buttons cannot load; host names are in job_board_meta.host_sweep and the function log`
              : stale ? `host reachability rollup is ${ageH}h old — the hourly host-sweep cron has stopped cycling` : undefined,
          });
          if ((rotting || stale) && overallStatus === 'healthy') {
            overallStatus = 'degraded';
            errorMessage = errorMessage || (rotting ? `${rv.postings_on_failing} postings on unreachable apply hosts` : 'host sweep stopped cycling');
          }
        }
      } catch (e) {
        skip('job_board_host_reachability', e instanceof Error ? e.message : 'reachability rollup unreadable');
      }

      // FILTER CONTRACT: the board's core promise is that a filter is never
      // silently ignored — ask for remote roles in the US and every row you get
      // is remote and in the US, or the board honestly returns nothing. That
      // promise has broken twice in code review (the ranked path once dropped
      // work-mode; the fuzzy tier once dropped every filter and served other
      // companies' jobs on a company lander), and both times nothing alerted:
      // the response looked perfectly healthy, it was the ROWS that lied.
      //
      // So this check reads the rows. Three probes, each asserting the
      // constraint on every returned row, and a typo'd company-scoped query —
      // the exact shape of the fuzzy-tier leak. Cheap (the board's own list
      // path, ~1s) and it fails loudly with the offending row named.
      // Full sweep with every filter: scripts/verify-board-search.mjs.
      // Hourly (cost audit 2026-11-08): four board reads every ten minutes
      // were 576 of the heartbeat's 864 job-board calls a day.
      if (!fullRun) skip('job_board_filter_contract', HOURLY);
      else try {
        const boardUrl = `${supabaseUrl}/functions/v1/job-board`;
        const probe = async (body: Record<string, unknown>) => {
          const r = await fetch(boardUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${supabaseServiceKey}`, ...searchCallerHeader('maintenance') },
            body: JSON.stringify(body),
            // Tight: list queries measure 1-3s, and this check must never be
            // the reason the heartbeat runs long (2026-07-26: a 17s status
            // action pushed a heartbeat run to 70s and aborted another check).
            signal: AbortSignal.timeout(8_000),
          });
          if (!r.ok) return null;
          const j = await r.json();
          return Array.isArray(j?.jobs) ? j.jobs as Array<Record<string, unknown>> : null;
        };

        const violations: string[] = [];
        let probed = 0, unreachable = 0;
        const check = async (label: string, body: Record<string, unknown>, holds: (j: Record<string, unknown>) => boolean) => {
          // Swallow HERE, per probe. A timed-out fetch used to reject out of
          // Promise.all and get caught by this block's outer catch, which
          // deleted the ENTIRE contract check — so the board's core promise
          // went unverified and the payload simply didn't mention it. One slow
          // probe must cost us one probe, never the whole check.
          let jobs: Array<Record<string, unknown>> | null = null;
          try {
            jobs = await probe(body);
          } catch { jobs = null; }
          if (jobs === null) { unreachable++; return; } // transient — the refresh checks own that
          probed++;
          const bad = jobs.find((j) => !holds(j));
          if (bad) violations.push(`${label}: "${String(bad.title ?? '').slice(0, 40)}" @ ${String(bad.company ?? '')}`);
        };

        // In parallel: four independent reads, ~1-3s each, so the whole
        // contract check costs about one probe's wall time.
        await Promise.all([
          check('remote+US', { action: 'list', workMode: 'remote', country: 'US', limit: 15 },
            (j) => j.workMode === 'remote' && (!j.country || j.country === 'US')),
          // The floor compares in APPROXIMATE USD (salary_rank_usd semantics,
          // 2026-07-26): a EUR 95,000 row legitimately clears a $100k floor.
          // This predicate mirrors the migration's FX table — asserting the raw
          // number here would flag the fixed filter as broken (it did, once:
          // this check correctly fired the moment the semantics shipped).
          check('salaryFloor 100k', { action: 'list', salaryFloor: 100000, limit: 15 },
            (j) => {
              const fx: Record<string, number> = { USD: 1, EUR: 1.08, GBP: 1.27, CAD: 0.73, AUD: 0.66, NZD: 0.61, CHF: 1.12, SEK: 0.095, DKK: 0.145, NOK: 0.094, PLN: 0.25, INR: 0.012, SGD: 0.74, JPY: 0.0066, BRL: 0.18, MXN: 0.055, PHP: 0.017 };
              const rate = fx[String(j.salaryCurrency ?? 'USD').toUpperCase()];
              return typeof j.salaryMinAnnual === 'number' && typeof rate === 'number'
                && (j.salaryMinAnnual as number) * rate >= 100000 * 0.999;
            }),
          check('category=healthcare', { action: 'list', category: 'healthcare', limit: 15 },
            (j) => j.category === 'healthcare'),
          // A typo'd query scoped to one employer must never surface another's.
          check('company lander + typo', { action: 'list', companies: ['stripe'], q: 'desinger', limit: 10 },
            (j) => String(j.token ?? '').toLowerCase() === 'stripe'),
        ]);

        if (probed === 0) {
          // Nothing actually got verified. Reporting a pass here would be a
          // clean bill of health issued without an examination.
          skip('job_board_filter_contract', `all ${unreachable} filter probes were unreachable or timed out — the contract went unverified this run`);
        } else {
          checks.push({
            name: 'job_board_filter_contract',
            passed: violations.length === 0,
            responseTimeMs: 0,
            error: violations.length
              ? `filters returned rows that violate them — ${violations.join(' | ')}`
              : undefined,
            ...(violations.length ? { severity: 'unhealthy' as const } : {}),
          });
          // Partial coverage still counts as a real check on what it did read,
          // but say which probes never ran rather than implying full coverage.
          if (unreachable > 0) skip('job_board_filter_contract:partial', `${probed}/${probed + unreachable} probes ran; ${unreachable} timed out`);
        }
        if (violations.length) {
          // A filter serving wrong rows is worse than an outage: the user
          // can't tell, and applies to jobs that don't match what they asked.
          overallStatus = 'unhealthy';
          errorMessage = errorMessage || `Job-board filter contract broken: ${violations[0]}`;
        }
      } catch (e) {
        skip('job_board_filter_contract', e instanceof Error ? e.message : 'board unreachable — the refresh/deploy checks above own that');
      }

      // Vendor circuit breaker: the refresh quarantines a vendor whose feeds
      // go mass-empty (API/shape break) instead of pruning its corpus. That
      // quarantine is safe but means the vendor's zero-feed boards are frozen —
      // a human needs to look at the vendor's API and ship a fetcher fix.
      const { data: vh } = await supabase
        .from('job_board_meta').select('v, updated_at').eq('k', 'vendor_breaker').maybeSingle();
      const vhV = (vh?.v ?? {}) as { quarantined?: string[]; vendors?: Record<string, { a?: number; z?: number }> };
      const quarantined = Array.isArray(vhV.quarantined) ? vhV.quarantined : [];
      if (quarantined.length > 0) {
        const detail = quarantined
          .map((v) => {
            const st = vhV.vendors?.[v];
            const rate = st && st.a ? Math.round(((st.z ?? 0) / st.a) * 100) : null;
            return `${v}${rate !== null ? ` (${rate}% zero feeds)` : ''}`;
          })
          .join(', ');
        checks.push({
          name: 'job_board_vendor_quarantine',
          passed: false,
          responseTimeMs: 0,
          error: `vendor(s) quarantined after mass-empty feeds: ${detail} — prunes suspended for their zero boards; likely a vendor API change, check the fetcher`,
        });
        if (overallStatus === 'healthy') overallStatus = 'degraded';
        errorMessage = errorMessage || `Job-board vendor quarantined: ${quarantined.join(', ')}`;
      } else {
        checks.push({ name: 'job_board_vendor_quarantine', passed: true, responseTimeMs: 0 });
      }

      // Capacity headroom: the corpus is bounded by the free-tier DB (~100k).
      // Warn BEFORE the governor has to evict live postings — a shrinking
      // headroom is the signal to widen the DB tier or trim the board
      // selection, rather than silently shedding real jobs to stay under cap.
      const { data: cap } = await supabase
        .from('job_board_meta').select('v').eq('k', 'capacity').maybeSingle();
      const capV = (cap?.v ?? {}) as { active?: boolean; headroom?: number | null; corpus?: number | null; corpusBefore?: number; evicted?: number; ceiling?: number; basis?: string };
      const headroom = typeof capV.headroom === 'number'
        ? capV.headroom
        : (typeof capV.ceiling === 'number' && typeof capV.corpusBefore === 'number' ? capV.ceiling - capV.corpusBefore : null);
      // An UNMEASURED corpus is a failure, not a pass. The exact count outgrew
      // the statement timeout and `corpusSize ?? 0` published headroom = the
      // whole ceiling, so this check read maximum headroom and went green while
      // the governor was in fact blind. A guard that cannot measure the thing it
      // guards has to say so.
      const capUnmeasured = capV.basis === 'unmeasured' || (capV.active !== true && headroom === null);
      const capTight = capV.active === true || (headroom !== null && headroom < 2000);
      checks.push({
        name: 'job_board_capacity',
        passed: !capTight && !capUnmeasured,
        responseTimeMs: 0,
        error: capUnmeasured
          ? 'corpus size unmeasurable — the capacity governor cannot tell whether the ceiling is near, and eviction is disabled until it can'
          : capTight
          ? (capV.active
              ? `capacity governor active — evicted ${capV.evicted ?? '?'} stalest postings last pass (ceiling ${capV.ceiling ?? '?'}); widen the DB tier or trim board selection`
              : `corpus near cap — headroom ${headroom} below ceiling ${capV.ceiling ?? '?'}`)
          : undefined,
      });
      if (capTight || capUnmeasured) {
        if (overallStatus === 'healthy') overallStatus = 'degraded';
        errorMessage = errorMessage || (capUnmeasured
          ? 'Job board corpus size unmeasurable (capacity governor blind)'
          : `Job board near capacity (${capV.active ? 'governor evicting' : `headroom ${headroom}`})`);
      }

      // Disk headroom: the governor caps ROWS, but nothing watched BYTES on the
      // 8GB plan — approach disk pressure blind and you discover it under load.
      // Warn at 70% so the tier gets widened deliberately. If the size RPC isn't
      // migrated yet, skip silently (not an incident).
      const { data: sizeStats, error: sizeErr } = await dbSizeP as { data: unknown; error?: unknown };
      if (sizeErr || !sizeStats) skip('job_board_disk', 'get_db_size_stats returned nothing within its deadline');
      if (!sizeErr && sizeStats) {
        const sz = sizeStats as { db_bytes?: number; postings_bytes?: number };
        const dbBytes = typeof sz.db_bytes === 'number' ? sz.db_bytes : 0;
        const planGb = await planDiskGb();
        const usedPct = dbBytes > 0 ? Math.round((dbBytes / (planGb * 1024 ** 3)) * 100) : 0;
        const diskTight = usedPct >= 70;
        checks.push({
          name: 'job_board_disk',
          passed: !diskTight,
          responseTimeMs: 0,
          error: diskTight
            ? `database at ${usedPct}% of the ${planGb}GB plan (${(dbBytes / 1e9).toFixed(2)} GB total, postings ${((sz.postings_bytes ?? 0) / 1e9).toFixed(2)} GB) — widen the DB tier before raising the row governor`
            : undefined,
        });
        if (diskTight) {
          if (overallStatus === 'healthy') overallStatus = 'degraded';
          errorMessage = errorMessage || `Database near disk cap (${usedPct}% of ${planGb}GB)`;
        }
      }
    } catch (e) {
      checks.push({
        name: 'job_board_refresh',
        passed: false,
        responseTimeMs: Date.now() - boardStart,
        error: e instanceof Error ? e.message : 'Unknown error'
      });
      if (overallStatus === 'healthy') overallStatus = 'degraded';
    }

    // Check: DEPLOY INTROSPECTION. The meta checks above pass even when the
    // job-board FUNCTION is stale-deployed or failing to boot (the "pushed ≠ live"
    // failure mode — the rung-2 publish took hours to diagnose because nothing
    // confirmed what build was actually live). This calls the function's read-only
    // `status` action so a boot failure, an empty catalog, or a broken deploy shows
    // up within the hour. Concerns kept separate: this verifies the BUILD is live
    // and sane; job_board_refresh above verifies the pipeline is MOVING.
    const deployStart = Date.now();
    try {
      const anonKey = Deno.env.get('SUPABASE_ANON_KEY') || '';
      const controller = new AbortController();
      // 35s, not 15s. Measured 2026-08-06 across seven probes over 4.5 minutes:
      // status answers in 8.5-26s, straddling the old 15s abort, so this check
      // FLAPPED — reporting "job-board status unreachable" about a function that
      // was demonstrably serving audits and job queries the same minute. A
      // deploy check that cries outage on a slow-but-working endpoint trains you
      // to ignore the one alarm whose entire job is answering "did it land?".
      // The underlying latency is fixed separately (the two stats RPCs it awaits
      // are now precomputed); this bound just has to sit clear of the real
      // spread rather than inside it.
      const timeoutId = setTimeout(() => controller.abort(), 35000);
      let resp: Response;
      try {
        resp = await fetch(`${supabaseUrl}/functions/v1/job-board`, {
          method: 'POST',
          headers: { 'apikey': anonKey, 'Authorization': `Bearer ${anonKey}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'status' }),
          signal: controller.signal,
        });
      } finally { clearTimeout(timeoutId); }
      const sBody = await resp.json().catch(() => null) as Record<string, unknown> | null;
      // An older bundle (pre-status-action) answers unknown actions with 400
      // "Unknown action" — that means the new build isn't live yet, a transient
      // deploy state, NOT an incident. Don't page on it; just note it.
      const oldBuild = resp.status === 400 && /unknown action/i.test(String(sBody?.error ?? ''));
      const hasStatus = sBody != null && typeof sBody.catalogSize === 'number';
      let deployBad = false;
      let deployErr: string | undefined;
      if (oldBuild) {
        console.log('[HEARTBEAT] job-board status action not live yet (older bundle) — deploy check unverified, not paging');
      } else if (!resp.ok || !hasStatus) {
        deployBad = true;
        deployErr = `job-board status HTTP ${resp.status}${hasStatus ? '' : ' / malformed response'} — function may be down or failing to boot`;
      } else {
        const catalogSize = sBody.catalogSize as number;
        deployBad = catalogSize <= 0;
        deployErr = deployBad
          ? `deployed job-board has an empty catalog (size ${catalogSize}, build v${sBody.version ?? '?'}) — bad publish`
          : undefined;
        if (!deployBad) {
          console.log(`[HEARTBEAT] job-board build v${sBody.version}, catalog ${catalogSize}, ${sBody.dormantBoards ?? 0} dormant, cold cursor ${(sBody.cursor as { cold?: number } | undefined)?.cold ?? '?'}`);
        }
      }
      checks.push({
        name: 'job_board_deploy',
        passed: !deployBad,
        responseTimeMs: Date.now() - deployStart,
        error: deployErr,
      });
      if (deployBad) {
        if (overallStatus === 'healthy') overallStatus = 'degraded';
        errorMessage = errorMessage || deployErr || 'Job board deploy check failed';
      }
    } catch (e) {
      // Timeout/abort/network error calling status = the function isn't answering.
      checks.push({
        name: 'job_board_deploy',
        passed: false,
        responseTimeMs: Date.now() - deployStart,
        error: e instanceof Error ? `job-board status unreachable: ${e.message}` : 'job-board status unreachable',
      });
      if (overallStatus === 'healthy') overallStatus = 'degraded';
      errorMessage = errorMessage || 'Job board status endpoint unreachable';
    }


    // Check: LAYOFF FEEDS. Reads the layoff tables through the service client
    // (they carry no anon policy) and hands what they hold to
    // evaluateLayoffFeeds. Any table that does not answer -- not migrated,
    // timed out, errored -- records a skip with the reason; an empty table is
    // the poller's own skip path. See the block above for what it asks.
    try {
      const LAYOFF_MS = 6_000;
      const sinceIso = new Date(Date.now() - 2 * LAYOFF_STALE_HOURS.warn * 3_600_000).toISOString();
      const todayIso = new Date().toISOString().slice(0, 10);
      const within = <T,>(p: PromiseLike<T>): Promise<T | { timedOut: true }> =>
        Promise.race([Promise.resolve(p), new Promise<{ timedOut: true }>((res) => setTimeout(() => res({ timedOut: true }), LAYOFF_MS))]);
      const [logR, totalR, futureR, secR, amendR, partR] = await Promise.all([
        within(supabase.from('layoff_read_log').select('kind, read_at, ok, new_rows').gte('read_at', sinceIso).order('read_at', { ascending: false }).limit(600)),
        within(supabase.from('layoff_filings').select('filing_id', { count: 'exact', head: true })),
        within(supabase.from('layoff_filings').select('filing_id', { count: 'exact', head: true }).gt('event_date', todayIso)),
        within(supabase.from('layoff_filings').select('filing_id', { count: 'exact', head: true }).eq('source', 'sec_8k_205').is('section_text', null)),
        within(supabase.from('layoff_filings').select('filing_id', { count: 'exact', head: true }).eq('form', '8-K/A').is('amends_adsh', null).eq('amend_unresolved', false)),
        within(supabase.from('job_board_layoff_partition').select('arm, sufficient_30, still_open_30, employers_n, computed_at')),
      ]);
      const failed = [logR, totalR, futureR, secR, amendR, partR].find((r) => 'timedOut' in r || (r as { error?: { message?: string } | null }).error);
      if (failed) {
        const why = 'timedOut' in failed ? `a layoff table read exceeded its ${LAYOFF_MS}ms deadline` : `layoff tables unreadable: ${(failed as { error?: { message?: string } }).error?.message ?? 'error'}`;
        skip('layoff_feeds', why);
      } else {
        const count = (r: unknown) => (r as { count?: number | null }).count ?? 0;
        const verdict = evaluateLayoffFeeds({
          readLog: ((logR as { data?: LayoffReadRow[] | null }).data ?? []),
          filingsTotal: count(totalR),
          futureDated: count(futureR),
          secWithoutSection: count(secR),
          amendmentsUnresolved: count(amendR),
          partition: ((partR as { data?: LayoffPartitionRow[] | null }).data ?? []),
        }, Date.now());
        if (verdict.skip) {
          skip('layoff_feeds', verdict.skip);
        } else {
          checks.push({ name: 'layoff_feeds', passed: verdict.passed, responseTimeMs: 0, error: verdict.error });
          if (!verdict.passed) {
            if (overallStatus === 'healthy') overallStatus = 'degraded';
            errorMessage = errorMessage || 'Layoff feeds: a read is stale or a stored filing is implausible';
          }
        }
      }
    } catch (e) {
      skip('layoff_feeds', e instanceof Error ? e.message : 'layoff tables unreadable');
    }

    // Check: SELF-POST QUEUE AGE (self-post R7). Anything waiting in the
    // owner's /admin/self-posts queue for more than 48 h fails, so a flagged
    // post never dead-ends unseen (a flagged post never goes live by timeout).
    // Hourly: the threshold is in days. Tables not there yet (the self-post
    // migrations unapplied) or unreadable: a skip with the reason, never a pass.
    if (!fullRun) skip('self_post_queue_age', HOURLY);
    else try {
      const waitingR = await supabase.from('self_posts').select('id, pending_rev').gt('pending_rev', 0).in('status', ['waiting_review', 'live']).limit(500);
      if (waitingR.error) skip('self_post_queue_age', `self_posts unreadable: ${waitingR.error.message ?? 'error'}`);
      else {
        const waiting = (waitingR.data ?? []) as WaitingPost[];
        const revR = waiting.length
          ? await supabase.from('self_post_revisions').select('post_id, rev, created_at').in('post_id', waiting.map((w) => w.id)).limit(5000)
          : { data: [], error: null };
        if (revR.error) skip('self_post_queue_age', `self_post_revisions unreadable: ${revR.error.message ?? 'error'}`);
        else {
          const v = selfPostQueueCheck(waiting, (revR.data ?? []) as PendingRevision[], Date.now());
          checks.push({ name: v.name, passed: v.passed, responseTimeMs: 0, error: v.error });
          if (!v.passed) {
            if (overallStatus === 'healthy') overallStatus = 'degraded';
            errorMessage = errorMessage || 'Self-posts have waited over 48 h for review';
          }
        }
      }
    } catch (e) {
      skip('self_post_queue_age', e instanceof Error ? e.message : 'self-post tables unreadable');
    }

    // Check: VENDOR SCHEMA DRIFT. The normalizer tests lock our parsing to fixed
    // captured payloads — they can't catch a vendor changing its LIVE API, after
    // which that vendor's feeds fetch fine but normalize to zero and the whole
    // vendor silently drains off the board. This asks job-board's vendor-health
    // canary (cached 30 min there) whether any vendor returned raw items that
    // parsed to nothing. Drift pages; a single unreachable vendor is transient
    // and only logged.
    // Hourly (cost audit 2026-11-08); the canary caches 30 minutes there anyway.
    const vendorStart = Date.now();
    if (!fullRun) skip('job_board_vendors', HOURLY);
    else try {
      const anonKey = Deno.env.get('SUPABASE_ANON_KEY') || '';
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 20000);
      let vResp: Response;
      try {
        vResp = await fetch(`${supabaseUrl}/functions/v1/job-board`, {
          method: 'POST',
          headers: { 'apikey': anonKey, 'Authorization': `Bearer ${anonKey}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'vendor-health' }),
          signal: controller.signal,
        });
      } finally { clearTimeout(timeoutId); }
      const vBody = await vResp.json().catch(() => null) as { drifted?: string[]; unreachable?: string[] } | null;
      // UNEVALUATED IS SKIPPED, NEVER PASSED (register L10-15). A 5xx, a 400
      // or a body without the drifted list used to push passed:true -- the
      // canary failing read exactly like no vendor drifting.
      if (!vResp.ok || !Array.isArray(vBody?.drifted)) {
        throw new Error(`vendor-health answered HTTP ${vResp.status}${vResp.ok ? ' without a drifted list' : ''}`);
      }
      const drifted = vBody!.drifted as string[];
      const unreachable = Array.isArray(vBody?.unreachable) ? vBody!.unreachable : [];
      const driftBad = drifted.length > 0;
      checks.push({
        name: 'job_board_vendors',
        passed: !driftBad,
        responseTimeMs: Date.now() - vendorStart,
        error: driftBad
          ? `vendor API drift: ${drifted.join(', ')} returned raw postings that normalized to ZERO — the vendor changed its API shape; update the normalizer`
          : undefined,
      });
      if (driftBad) {
        if (overallStatus === 'healthy') overallStatus = 'degraded';
        errorMessage = errorMessage || `Job board vendor drift: ${drifted.join(', ')}`;
      } else if (unreachable.length > 0) {
        console.log(`[HEARTBEAT] vendor canary: ${unreachable.join(', ')} unreachable this cycle (transient, not paged)`);
      }
    } catch (e) {
      // A failure to reach the canary is not itself a vendor-drift signal, so
      // it does not page -- but it is RECORDED as a skip with its reason, so
      // the check never vanishes from the payload (a timeout used to).
      const why = e instanceof Error ? (e.name === 'AbortError' ? 'vendor-health did not answer within 20s' : e.message) : 'unreachable';
      skip('job_board_vendors', `${why} — drift not evaluated`);
      console.log(`[HEARTBEAT] vendor-health check skipped: ${why}`);
    }

    // Check 6: END-TO-END scan through the real deployed function. The
    // component checks above can all pass while free-keyword-scan itself is
    // crashed or stale-deployed (exactly the July 4 outage) — this is the
    // check that would have caught it. Sends x-heartbeat-secret so the scan
    // function skips per-IP daily limits (see HEARTBEAT_SECRET there); if the
    // secret isn't configured, a 429 counts as alive-but-unverified, not down.
    // The scan started with the checks (S13-069); its answer is read here.
    //
    // OFF THE HOUR (cost audit 2026-11-08) the full scan is skipped as
    // 'runs hourly', and scan_path judges the rule-based report the scanner
    // answered without a model call (watch.ts noModelScanCheck): an outage of
    // the scanner itself is still seen within ten minutes, the model path by
    // the AI probe above, the two together by the hourly full scan.
    if (!fullRun || !e2eScan) {
      skip('e2e_scan', HOURLY);
      if (!e2eScan) {
        skip(SCAN_PATH_CHECK, 'HEARTBEAT_SECRET is not set, so the scanner cannot be asked to skip its model: it is not called off the hour');
      } else {
        try {
          const scanResp = await e2eScan;
          const elapsed = Date.now() - e2eStart;
          const report = scanResp.ok ? await scanResp.json().catch(() => null) : null;
          const errorText = scanResp.ok ? '' : await scanResp.text().catch(() => '');
          const v = noModelScanCheck(scanResp.status, report, errorText);
          checks.push({ name: SCAN_PATH_CHECK, passed: v.passed, responseTimeMs: elapsed, error: v.error });
          if (!v.passed) {
            if (v.severity === 'down') overallStatus = 'down';
            else if (overallStatus !== 'down') overallStatus = 'degraded';
            errorMessage = errorMessage || `Scan path: ${v.error}`;
          }
        } catch (e) {
          // As for the full scan: our clock running out is slow, not down.
          const elapsed = Date.now() - e2eStart;
          const aborted = isAbort(e);
          checks.push({
            name: SCAN_PATH_CHECK,
            passed: false,
            responseTimeMs: elapsed,
            error: aborted ? e2eAbortedText(elapsed) : e instanceof Error ? e.message : 'Unknown error',
          });
          if (aborted) {
            if (overallStatus !== 'down') overallStatus = 'degraded';
            errorMessage = errorMessage || `Scan path: no answer within ${Math.round(E2E_ABORT_MS / 1000)} s`;
          } else {
            overallStatus = 'down';
            errorMessage = errorMessage || `Scan path: ${e instanceof Error ? e.message : 'Unknown'}`;
          }
        }
      }
    } else try {
      const scanResp = await e2eScan;
      const e2eTime = Date.now() - e2eStart;

      if (scanResp.status === 429) {
        // A REFUSAL IS NOT A PASS (S11-028). The limiter answered, so the
        // function is up, but the report path was not exercised this cycle,
        // and with HEARTBEAT_SECRET set the heartbeat should never be refused.
        checks.push({ name: 'e2e_scan', passed: false, responseTimeMs: e2eTime, error: 'rate-limited: the report path was not exercised this cycle (is HEARTBEAT_SECRET set on both functions?)' });
        if (overallStatus === 'healthy') overallStatus = 'degraded';
        errorMessage = errorMessage || 'E2E scan: 429, the report path was not verified';
      } else if (!scanResp.ok) {
        const bodyText = (await scanResp.text()).substring(0, 200);
        checks.push({ name: 'e2e_scan', passed: false, responseTimeMs: e2eTime, error: `HTTP ${scanResp.status}: ${bodyText}`, severity: 'down' });
        overallStatus = 'down';
        errorMessage = errorMessage || `E2E scan: HTTP ${scanResp.status}`;
      } else {
        const scanJson = await scanResp.json();
        const fromCache = scanJson?.cachedReport === true;
        const anatomyOk = !fromCache && typeof scanJson.atsScoreEstimate === 'number' && !!scanJson.reportMeta?.reportId;
        // A PARTIAL REPORT IS NOT A WORKING SCAN (S11-028). free-keyword-scan
        // sets reportMeta and a numeric score on its rule-based fallback too,
        // so tool calling could break (a 400 on the schema, unparsed
        // tool_calls, the 85 s clock) and every visitor get "Partial results"
        // while this check read green. A thin model reply (completeness under
        // 70) is partial as well.
        const partial = scanJson?.partialResults === true;
        const completeness = typeof scanJson?.reportCompleteness === 'number' ? scanJson.reportCompleteness : null;
        const thin = completeness !== null && completeness < 70;
        const e2eOk = anatomyOk && !partial && !thin;
        checks.push({
          name: 'e2e_scan',
          passed: e2eOk,
          responseTimeMs: e2eTime,
          error: fromCache
            ? 'served from the 7-day report cache — the scan pipeline was not exercised'
            : !anatomyOk ? 'Response missing atsScoreEstimate/reportMeta'
            : partial ? `answered with a partial report (${typeof scanJson.partialReason === 'string' ? scanJson.partialReason : 'no reason given'}): the AI analysis did not complete, so visitors may be getting automated-only reports`
            : thin ? `report completeness ${completeness}% (under 70): the AI analysis left most sections empty`
            : undefined,
        });
        if (!e2eOk) {
          overallStatus = overallStatus === 'down' ? 'down' : 'degraded';
          errorMessage = errorMessage || (anatomyOk ? 'E2E scan: 200 but a partial report' : 'E2E scan: 200 but malformed report');
        }
      }
    } catch (e) {
      // OUR clock ran out, not the scanner: slow, not proven down (S12-159).
      // Anything else that threw (a refused connection, a body that is not
      // JSON) is still down.
      const elapsed = Date.now() - e2eStart;
      const aborted = isAbort(e);
      checks.push({
        name: 'e2e_scan',
        passed: false,
        responseTimeMs: elapsed,
        error: aborted ? e2eAbortedText(elapsed) : e instanceof Error ? e.message : 'Unknown error',
        ...(aborted ? {} : { severity: 'down' as const }),
      });
      if (aborted) {
        overallStatus = overallStatus === 'down' ? 'down' : 'degraded';
        errorMessage = errorMessage || `E2E scan: no answer within ${Math.round(E2E_ABORT_MS / 1000)} s`;
      } else {
        overallStatus = 'down';
        errorMessage = errorMessage || `E2E scan: ${e instanceof Error ? e.message : 'Unknown'}`;
      }
    }

    // Check 6b: HOW MANY VISITORS GOT THE FALLBACK (S11-028). One heartbeat
    // scan an hour can land on a good minute; the visitors' own scans say
    // whether the AI analysis is reaching them. free-keyword-scan writes one
    // detection_telemetry row per visitor scan (never its own probes) with
    // used_fallback when the rule-based report was served. Nothing read it.
    try {
      const since = new Date(Date.now() - 60 * 60_000).toISOString();
      const [all, fell] = await Promise.all([
        supabase.from('detection_telemetry').select('id', { count: 'exact', head: true }).gte('created_at', since),
        supabase.from('detection_telemetry').select('id', { count: 'exact', head: true }).gte('created_at', since).eq('used_fallback', true),
      ]);
      const readErr = all.error ?? fell.error;
      const total = typeof all.count === 'number' ? all.count : null;
      const fallbacks = typeof fell.count === 'number' ? fell.count : null;
      if (readErr || total === null || fallbacks === null) {
        skip('scan_fallback_rate', `detection_telemetry unreadable: ${readErr?.message ?? 'no count returned'}`);
      } else if (total < FALLBACK_RATE_MIN_SCANS) {
        skip('scan_fallback_rate', `${total} visitor scan(s) in the last hour: too few to judge (needs ${FALLBACK_RATE_MIN_SCANS})`);
      } else {
        const ok = fallbacks / total < FALLBACK_RATE_ALARM;
        checks.push({
          name: 'scan_fallback_rate',
          passed: ok,
          error: ok ? undefined : `${fallbacks} of ${total} visitor scans in the last hour got the rule-based fallback report (bar: under ${Math.round(FALLBACK_RATE_ALARM * 100)}%): the AI analysis is failing for visitors`,
        });
        if (!ok) {
          if (overallStatus === 'healthy') overallStatus = 'degraded';
          errorMessage = errorMessage || `Scan fallback rate: ${fallbacks} of ${total} in the last hour`;
        }
      }
    } catch (e) {
      skip('scan_fallback_rate', `detection_telemetry read failed: ${e instanceof Error ? e.message : 'unknown'}`);
    }

    })();

    // THE BUDGET (S13-069). The phase's own failure is the run's fatal error
    // (the catch below) only while the run is waiting on it; after a cut it
    // is caught here and goes nowhere.
    const phaseDone = checkPhase.then(() => false);
    phaseDone.catch(() => {});
    let budgetTimer: ReturnType<typeof setTimeout> | undefined;
    const budgetSpent = await Promise.race([
      phaseDone,
      new Promise<boolean>((res) => { budgetTimer = setTimeout(() => res(true), Math.max(0, RUN_BUDGET_MS - (Date.now() - startTime))); }),
    ]).finally(() => clearTimeout(budgetTimer));
    const phase = readPhase();
    phaseCopied = true;
    overallStatus = phase.overallStatus;
    errorMessage = phase.errorMessage;
    checks.push(...phase.checks);
    skipped.push(...phase.skipped);
    if (budgetSpent) {
      // A failed check, not a skip: the owner hears of a run that could not
      // finish its checks (an alert reads only failed checks).
      checks.push({ name: 'run_budget', passed: false, responseTimeMs: Date.now() - startTime, error: runBudgetText(checks.length) });
      if (overallStatus === 'healthy') overallStatus = 'degraded';
      errorMessage = errorMessage || `Heartbeat: the checks ran past the ${Math.round(RUN_BUDGET_MS / 1000)} s budget`;
    }

    // THE RUN'S OWN LATENCY, A NAMED CHECK (S10-040; watch.ts
    // runLatencyCheck). Over the bar on a run every check called healthy, it
    // is the failed run_latency check, so the owner's mail names it. A full
    // run judges it before its verdict is kept, so the off-hour runs carry a
    // slow full run; an off-hour run judges its own after the carry.
    const judgeLatency = () => {
      if (overallStatus !== 'healthy') return;
      const ms = Date.now() - startTime;
      const slow = runLatencyCheck(ms);
      if (slow) {
        checks.push(slow);
        overallStatus = 'degraded';
        errorMessage = `High latency: ${ms}ms`;
      } else if (ms > HEALTHY_RESPONSE_TIME_MS) {
        // Just log as info, not degraded
        console.log(`[SCAN-HEARTBEAT] Response time elevated: ${ms}ms`);
      }
    };

    // THE HOUR'S VERDICT, KEPT AND CARRIED (watch.ts carriedFailures). A full
    // run stores which hourly checks failed and how badly; an off-hour run
    // reports each again, marked carried, so its status, row, ping and alert
    // state say what the hour found instead of a false recovery.
    if (fullRun) {
      judgeLatency();
      const verdict = hourlyVerdictOf(new Date(startTime), checks);
      EdgeRuntime.waitUntil(Promise.resolve(supabase.from('job_board_meta').upsert(
        { k: HOURLY_VERDICT_KEY, v: verdict, updated_at: new Date().toISOString() }, { onConflict: 'k' },
      )).then(() => {}, (e) => console.error('[SCAN-HEARTBEAT] the hourly verdict was not stored:', e)));
    } else if (hourVerdictP) {
      const carried = carriedFailures(await hourVerdictP, new Date());
      if (carried) {
        const names = new Set(carried.failed.map((f) => f.name));
        for (let i = skipped.length - 1; i >= 0; i--) if (names.has(skipped[i].name) && skipped[i].reason === HOURLY) skipped.splice(i, 1);
        for (const f of carried.failed) {
          checks.push({ name: f.name, passed: false, error: carriedText(carried.from, f.error), severity: f.severity });
          overallStatus = worse(overallStatus, f.severity);
        }
        errorMessage = errorMessage || `Heartbeat: ${[...names].join(', ')} failed at the ${carried.from} full run`;
      }
    }
    if (!fullRun) judgeLatency();

    const totalTime = Date.now() - startTime;

    // Log heartbeat result to database
    const allPassed = checks.every(c => c.passed);
    const checksPassedJson = checks.reduce((acc, c) => {
      acc[c.name] = { passed: c.passed, time_ms: c.responseTimeMs, error: c.error };
      return acc;
    }, {} as Record<string, any>);

    // THE MAIL IS DECIDED FIRST (S13-069): it reads nothing below, and a
    // database slow enough to hold the row or the delivery reads must not
    // hold the owner's mail too. Asked on every run, healthy or not: a
    // reminder while it stays down, a 'no longer down' note, and a single
    // recovery note when an announced incident clears, so the inbox learns
    // how an incident went without anyone re-curling the endpoint.
    EdgeRuntime.waitUntil(sendHeartbeatMail(overallStatus, errorMessage, checks, totalTime));

    await supabase.rpc('log_heartbeat_result', {
      p_function_name: 'free-keyword-scan',
      p_status: overallStatus,
      p_response_time_ms: totalTime,
      p_test_passed: allPassed && overallStatus !== 'down',
      p_error_message: errorMessage,
      p_checks_passed: checksPassedJson,
      // full_run: whether this run carried the hourly checks (the full scan
      // among them), so a day of rows counts the scans the monitor paid for.
      p_metadata: { ai_model: AI_MODEL, test_time: new Date().toISOString(), full_run: fullRun }
    });

    console.log(`[SCAN-HEARTBEAT] ${overallStatus} | Total: ${totalTime}ms | Checks: ${checks.map(c => `${c.name}:${c.passed}`).join(', ')}${skipped.length ? ` | SKIPPED: ${skipped.map(s => s.name).join(', ')}` : ''}`);

    // IS EMAIL ACTUALLY GOING OUT. The worst failure this product has is a paid
    // report that never arrives, and until now nothing anywhere reported it —
    // the delivery log recorded every failure and no surface read it.
    const delivery = await evaluateDelivery(supabase);

    // AND DID THE PRODUCT ITSELF EVER GET MADE. The email check above assumes
    // there was something to send. reconcile-stripe assumes the webhook never
    // ran. Neither sees a generation that failed after the idempotency marker
    // was written, which is the one case where the customer has paid, the
    // system believes it delivered, and the retry has already given up.
    const productDelivery = await evaluateProductDelivery(supabase);

    // READ BEFORE ITS ALERT IS DECIDED (commercial-readiness 2026-10-08, item
    // 2). Both reads above used to run after the platform alert had been
    // decided, so an 'undelivered' verdict reached the JSON and no inbox. A
    // paid order that never arrived is its own alert, naming the order, once
    // per order per day; it does not change the platform status.
    const undeliveredRead = productDelivery.reason === 'undelivered'
      ? await listUndeliveredOrders(supabase)
      : { orders: [], total: 0 };
    const undeliveredOrders = undeliveredRead ? undeliveredRead.orders : null;
    if (undeliveredRead && undeliveredRead.orders.length > 0) {
      EdgeRuntime.waitUntil(sendUndeliveredOrderAlert(undeliveredRead.orders, undeliveredRead.total));
    }

    // The apply worker runs on hardware we do not control — currently a laptop,
    // which macOS sleeps ~11 minutes after you stop touching it unless
    // `pmset -c sleep 0` is set, and an OS update can revert that silently.
    // Deliberately OUTSIDE overallStatus: the scanner and board are fine when
    // the sender is down, and turning this into a platform "down" would page on
    // the wrong thing.
    //
    // The server-side apply agent is switched off (wave 4, owner decision
    // 2026-10-11): its worker is meant to be down, so an active mandate left
    // behind would ring "worker offline" every six hours for a machine nobody
    // should run (S12-171). Read only while the switch is on; the response
    // says why it was not read.
    const senderState: SenderState | { reason: 'switched-off'; shouldAlert: false } | null = APPLY_AGENT_ON
      ? await evaluateSenderState(supabase)
      : { reason: 'switched-off', shouldAlert: false };
    if (APPLY_AGENT_ON && senderState?.shouldAlert) {
      EdgeRuntime.waitUntil(sendSenderOfflineAlert(senderState as SenderState));
    }

    // WHAT CONFIRMATION PAGES ACTUALLY SAID when the worker could not recognise
    // them. Every phrase in CONFIRMED_RE is a guess, and the evidence that would
    // replace a guess with a measurement was landing in a jsonb column nobody
    // reads. Surfaced here because this response is already the thing that gets
    // curled — the wording is useless sitting in a table nobody queries.
    //
    // Carries no user, no posting and no URL: agent_confirmation_gaps strips all
    // three, which is what makes it safe to put in a public response.
    const confirmationGaps = await evaluateConfirmationGaps(supabase);

    // WHY FILLS REFUSED, which is the same question one step earlier in the run
    // and the larger of the two numbers. A confirmation gap costs a review; a
    // fill gap costs the application. Both were landing in `blockers` and only
    // one of them was being read.
    //
    // Same safety terms: the worker decides at the point of failure what may be
    // published, and agent_fill_gaps reads only that — never the free-text
    // sentence beside it.
    const fillGaps = await evaluateFillGaps(supabase);

    // The run finished: tell the watcher outside Supabase (S12-065).
    const deadMan = await pingDeadMan(Deno.env.get(HEARTBEAT_PING_ENV), overallStatus);
    if (deadMan !== 'sent') console.log(`[HEARTBEAT] dead-man ping ${deadMan}${deadMan === 'unset' ? ` (${HEARTBEAT_PING_ENV} is not an https URL: nothing outside Supabase notices if this cron stops)` : ''}`);

    return new Response(
      JSON.stringify({
        status: overallStatus,
        // First field after the verdict, deliberately: when this endpoint says
        // something surprising, "which bundle said it" is the next question.
        buildVersion: BUILD_VERSION,
        // true: the hourly run (or one started by hand), every check; false:
        // an off-hour run, its hourly checks in `skipped` as 'runs hourly'.
        fullRun,
        timestamp: new Date().toISOString(),
        responseTimeMs: totalTime,
        checks,
        skipped,
        errorMessage,
        // Reported every run, alert or not. An alert that has never fired is an
        // assumption; this makes the exact inputs curl-able so the rule can be
        // checked against live data instead of waited on.
        senderState,
        confirmationGaps,
        fillGaps,
        delivery,
        productDelivery,
        // The orders behind an 'undelivered' verdict, by product, state and
        // age, with the session's last 8 characters: no address here (the
        // owner's mail carries the rest). null = the rows could not be read.
        undeliveredOrders: undeliveredOrders === null ? null : undeliveredOrders.map((o) => ({
          ref: o.sessionId.slice(-8), productType: o.productType, status: o.status,
          ageMinutes: Math.round((Date.now() - Date.parse(o.createdAt)) / 60_000), retries: o.retries,
        })),
        // Every standing undelivered row; the list above is the newest 100.
        undeliveredOrdersTotal: undeliveredRead ? undeliveredRead.total : null,
        // sent | unset | failed: whether healthchecks.io heard this run.
        deadMan,
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error) {
    const totalTime = Date.now() - startTime;
    console.error("[SCAN-HEARTBEAT] Fatal error:", error);
    // A check that threw before the phase was copied: what it had found so far.
    if (!phaseCopied) {
      const phase = readPhase();
      checks.push(...phase.checks);
      skipped.push(...phase.skipped);
    }

    // Log failure
    await supabase.rpc('log_heartbeat_result', {
      p_function_name: 'free-keyword-scan',
      p_status: 'down',
      p_response_time_ms: totalTime,
      p_test_passed: false,
      p_error_message: error instanceof Error ? error.message : 'Unknown error',
      p_checks_passed: {},
      p_metadata: {}
    });

    EdgeRuntime.waitUntil(sendHeartbeatMail('down', error instanceof Error ? error.message : 'Unknown', checks, totalTime));
    EdgeRuntime.waitUntil(pingDeadMan(Deno.env.get(HEARTBEAT_PING_ENV), 'down'));

    return new Response(
      JSON.stringify({
        status: 'down',
        timestamp: new Date().toISOString(),
        responseTimeMs: totalTime,
        checks,
        skipped,
        errorMessage: error instanceof Error ? error.message : 'Unknown error'
      }),
      { status: 503, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});

/**
 * IS THE APPLY WORKER ALIVE, AND DOES IT MATTER RIGHT NOW?
 *
 * `agent_sender_online()` is a boolean, and false means two unrelated things:
 * nothing was ever installed, or the thing that was installed died. Alerting on
 * it would page about a machine that never existed, or stay silent when the real
 * one stops. `agent_sender_state()` returns the inputs instead, so the rule
 * lives here in the open and every state is nameable.
 *
 * WHY IT IS GATED ON WORK OUTSTANDING. A sleeping worker with no mandate and no
 * ready packet costs nobody anything — the laptop being shut overnight is normal
 * and emailing about it nightly would train the alert to be ignored, which is
 * worse than not having one. The moment there is a mandate or a ready packet,
 * the same silence means a candidate is not being applied for, and that is the
 * outage worth waking up to.
 */
const SENDER_OFFLINE_SECONDS = Math.max(
  300,
  Number(Deno.env.get("SENDER_OFFLINE_ALERT_SECONDS") ?? "3600") || 3600,
);

interface SenderState {
  everSeen: boolean;
  lastSeen: string | null;
  offlineSeconds: number | null;
  activeMandates: number;
  pendingPackets: number;
  thresholdSeconds: number;
  shouldAlert: boolean;
  reason: string;
}

/**
 * The phrases real confirmation pages used, for the ones we failed to read.
 *
 * `parked` is reported even when zero, deliberately. A field that only appears
 * when something is wrong is indistinguishable from a field that stopped being
 * computed, which is the same trap as an alarm that only records failures.
 *
 * Never throws and never blocks the heartbeat: an absent RPC (migration not yet
 * applied) reports `reason: rpc-missing` rather than turning a healthy platform
 * into a failed check.
 */
async function evaluateConfirmationGaps(
  supabase: { rpc: (fn: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }> },
): Promise<{ reason: string; parked: number; wordings: Array<{ wording: string; occurrences: number }> }> {
  try {
    const { data, error } = await supabase.rpc('agent_confirmation_gaps', { p_days: 30 });
    if (error) return { reason: 'rpc-missing', parked: 0, wordings: [] };
    const rows = Array.isArray(data) ? data as Array<Record<string, unknown>> : [];
    const wordings = rows.slice(0, 10).map((r) => ({
      wording: String(r.wording ?? '').slice(0, 200),
      occurrences: Number(r.occurrences ?? 0),
    }));
    const parked = wordings.reduce((n, w) => n + w.occurrences, 0);
    return {
      // `none-yet` and `unrecognised-wording` are different states and must read
      // differently: the first means nothing has been sent, the second means
      // sends ARE happening and the phrase list is behind them.
      reason: parked === 0 ? 'none-yet' : 'unrecognised-wording',
      parked,
      wordings,
    };
  } catch {
    return { reason: 'rpc-missing', parked: 0, wordings: [] };
  }
}

/**
 * WHY THE AGENT DID NOT FILL A FORM, grouped so it can be acted on.
 *
 * The shape mirrors evaluateConfirmationGaps deliberately — same never-throws
 * rule, same rpc-missing reason so a build deployed ahead of its migration says
 * so rather than reporting a clean run.
 *
 * `blocked` is reported even at zero for the same reason `parked` is: a field
 * that only appears when something is wrong cannot be told apart from a field
 * that has stopped being computed.
 *
 * TOP STAGE IS THE HEADLINE, and it is the number worth watching. When a single
 * stage holds most of the refusals it is one fix — a label pattern, a field map
 * — standing between the agent and every one of them. When they are spread
 * evenly there is no such fix, and knowing that is worth as much.
 */
async function evaluateFillGaps(
  supabase: { rpc: (fn: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }> },
): Promise<{
  reason: string;
  blocked: number;
  topStage: string | null;
  stages: Array<{ stage: string; occurrences: number }>;
  wordings: Array<{ stage: string; source: string; wording: string; occurrences: number }>;
}> {
  const empty = { reason: 'rpc-missing', blocked: 0, topStage: null, stages: [], wordings: [] };
  try {
    const { data, error } = await supabase.rpc('agent_fill_gaps', { p_days: 30 });
    if (error) return empty;
    const rows = (Array.isArray(data) ? data as Array<Record<string, unknown>> : []).map((r) => ({
      stage: String(r.stage ?? 'unstamped'),
      source: String(r.source ?? 'unknown'),
      wording: String(r.wording ?? '').slice(0, 200),
      occurrences: Number(r.occurrences ?? 0),
    }));
    const blocked = rows.reduce((n, r) => n + r.occurrences, 0);

    // Rolled up per stage, because the row grain is (stage, vendor, wording)
    // and "question-unanswerable, 40 times across 12 different labels" is the
    // sentence that decides what to build next.
    const byStage = new Map<string, number>();
    for (const r of rows) byStage.set(r.stage, (byStage.get(r.stage) ?? 0) + r.occurrences);
    const stages = [...byStage.entries()]
      .map(([stage, occurrences]) => ({ stage, occurrences }))
      .sort((a, b) => b.occurrences - a.occurrences);

    return {
      // Three states, three words. `none-yet` means nothing has been attempted;
      // `clean` would be a lie in that case, and it is the lie that matters —
      // an agent that has never run looks exactly like one that never fails.
      reason: blocked === 0 ? 'none-yet' : 'fills-refused',
      blocked,
      topStage: stages[0]?.stage ?? null,
      stages: stages.slice(0, 10),
      // Only the rows that carry evidence. A stage with no wording is already
      // counted above, and repeating it here as an empty string reads like a
      // vendor whose forms ask blank questions.
      wordings: rows.filter((r) => r.wording.length > 0).slice(0, 10),
    };
  } catch {
    return empty;
  }
}

/**
 * EMAIL DELIVERY, WHICH NOTHING WAS WATCHING.
 *
 * Same never-throws, rpc-missing-is-a-reason shape as the two gap evaluators.
 *
 * `sent` and `failed` are reported even at zero, because a field that only
 * appears when something is wrong cannot be told apart from a field that
 * stopped being computed — the same rule the other two follow.
 *
 * `failRate` is the number worth alerting on eventually, but it is NOT wired to
 * overallStatus here. A first version that pages on it would fire on the first
 * bounced address from a typo, and an alert that cries wolf gets muted, which
 * is worse than the silence this replaces. Report it, watch it, then choose a
 * threshold from real numbers rather than from a guess.
 */
async function evaluateDelivery(
  supabase: { rpc: (fn: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }> },
): Promise<{
  reason: string; sent: number; failed: number; stuck: number; failRate: number | null;
  byStatus: Array<{ status: string; n: number }>; lastSentAt: string | null;
  paidMail: { sent: number; failed: number } | null;
}> {
  const empty = { reason: 'rpc-missing', sent: 0, failed: 0, stuck: 0, failRate: null, byStatus: [], lastSentAt: null, paidMail: null };
  try {
    // THE PAID MAIL IS LOGGED ELSEWHERE (register L10-08). email_delivery_health
    // reads email_send_log, which only the auth hook and the queue write; the
    // paid-report mailers (send-product-email, send-analysis-email) log to
    // email_logs through log_email_send. This check exists for the paid report
    // that never arrives, so it reads both: email_logs as COUNTS only (the
    // reader's recipient sample is never copied into this public response).
    const paidMail = await (async () => {
      try {
        const { data: pm, error: pmErr } = await supabase.rpc('get_email_health', { p_hours_back: 24 });
        if (pmErr) return null;
        const row = (Array.isArray(pm) ? pm[0] : pm) as Record<string, unknown> | null | undefined;
        if (!row) return { sent: 0, failed: 0 };
        return { sent: Number(row.successful_emails ?? 0) || 0, failed: Number(row.failed_emails ?? 0) || 0 };
      } catch {
        return null;
      }
    })();
    const { data, error } = await supabase.rpc('email_delivery_health', { p_hours: 24 });
    if (error) return { ...empty, paidMail };
    const rows = (Array.isArray(data) ? data as Array<Record<string, unknown>> : []).map((r) => ({
      status: String(r.status ?? 'unknown'),
      n: Number(r.n ?? 0),
      stuck: Number(r.stuck ?? 0),
      last_at: r.last_at ? String(r.last_at) : null,
    }));
    const of = (s: string) => rows.find((r) => r.status === s)?.n ?? 0;
    const sent = of('sent') + (paidMail?.sent ?? 0);
    // Everything that means the person did not get it. `suppressed` is
    // deliberately NOT counted as a failure: it is the system correctly
    // refusing to mail someone who unsubscribed or hard-bounced before.
    const failed = of('failed') + of('bounced') + of('dlq') + (paidMail?.failed ?? 0);
    // NEITHER SENT NOR FAILED, which is how a stranded email stayed invisible.
    // Measured 2026-08-06: one row pending since 2026-07-03 — thirty-four days
    // — counted by nothing, so a log of nothing but stuck sends read as 'clean'.
    const stuck = rows.reduce((a, r) => a + r.stuck, 0);
    const total = sent + failed;
    return {
      // Four states now. `idle` matters: no email in 24h is normal on a quiet
      // day and catastrophic on a busy one, and only a human knows which — so it
      // must not read as healthy OR as broken. `stalled` is the state that used
      // to hide inside `clean`, and it is checked BEFORE clean deliberately: a
      // run with zero failures and a stranded queue is not a clean run.
      reason: (total + stuck) === 0 ? 'idle'
            : failed > 0 ? 'failures'
            : stuck > 0 ? 'stalled'
            : 'clean',
      sent,
      failed,
      stuck,
      failRate: total > 0 ? Math.round((failed / total) * 1000) / 10 : null,
      byStatus: rows.map(({ status, n }) => ({ status, n })).slice(0, 10),
      lastSentAt: rows.find((r) => r.status === 'sent')?.last_at ?? null,
      paidMail,
    };
  } catch {
    return empty;
  }
}

/**
 * PAID PRODUCTS THAT NEVER ARRIVED.
 *
 * Distinct from the email check above and from reconcile-stripe, and the
 * distinction is the point: reconcile-stripe finds sessions with no delivery
 * marker, but the webhook writes that marker BEFORE generating. So everything
 * that breaks after the marker — a failed generation, an exhausted retry, a row
 * stranded in `generating` because the webhook died mid-flight — is invisible to
 * the money sweep, and retry-failed-deliveries gives up without telling anyone.
 *
 * This is the surface for the half of the failure space nothing was watching.
 */
async function evaluateProductDelivery(
  supabase: { rpc: (fn: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }> },
): Promise<{
  reason: string; delivered: number; failed: number; exhausted: number; stuck: number;
  byStatus: Array<{ status: string; n: number }>;
}> {
  const empty = { reason: 'rpc-missing', delivered: 0, failed: 0, exhausted: 0, stuck: 0, byStatus: [] };
  try {
    const { data, error } = await supabase.rpc('product_delivery_health', { p_hours: 24 });
    if (error) return empty;
    const rows = (Array.isArray(data) ? data as Array<Record<string, unknown>> : []).map((r) => ({
      status: String(r.status ?? 'unknown'),
      n: Number(r.n ?? 0),
      exhausted: Number(r.exhausted ?? 0),
      stuck: Number(r.stuck ?? 0),
    }));
    const of = (s: string) => rows.find((r) => r.status === s)?.n ?? 0;
    // Both terminal-good states. `content_generated` means the product exists;
    // whether its email landed is the OTHER check's business, and conflating
    // them would let a delivery failure hide behind a successful generation.
    const delivered = of('delivered') + of('content_generated');
    const failed = of('generation_failed');
    const exhausted = rows.reduce((a, r) => a + r.exhausted, 0);
    // Stranded in a state that is transient by design and terminal by accident.
    const stuck = rows.reduce((a, r) => a + r.stuck, 0);
    return {
      // `idle` for the same reason as the email check: no purchases in 24h is a
      // quiet Tuesday or a broken checkout, and only a human knows which.
      reason: (delivered + failed + stuck) === 0 ? 'idle'
            : (failed + stuck) === 0 ? 'clean'
            : 'undelivered',
      delivered, failed, exhausted, stuck,
      byStatus: rows.map(({ status, n }) => ({ status, n })).slice(0, 10),
    };
  } catch {
    return empty;
  }
}

/**
 * THE ORDERS BEHIND AN 'undelivered' VERDICT, NAMED.
 *
 * The same rows product_delivery_health counts as failed or stuck: a
 * generation that failed (at any age), and a payment or a generation that has
 * not moved for two hours. Read with the service role; only the owner's mail
 * carries the buyer's address. null when the table could not be read.
 * NEWEST FIRST, the age test in the query (review 2026-10-10): the oldest 100
 * were read and then aged, and nothing ages a failed row out, so once 100
 * stood no newer order was ever named. `total` counts every standing row.
 */
const UNDELIVERED_STUCK_MS = 2 * 60 * 60_000;
const UNDELIVERED_LIST_MAX = 100;
interface UndeliveredOrder {
  id: string; sessionId: string; productType: string; status: string; createdAt: string;
  retries: string; email: string | null; error: string | null;
}
async function listUndeliveredOrders(
  // deno-lint-ignore no-explicit-any
  supabase: { from: (t: string) => any },
): Promise<{ orders: UndeliveredOrder[]; total: number } | null> {
  try {
    const now = Date.now();
    const cutoff = new Date(now - UNDELIVERED_STUCK_MS).toISOString();
    const { data, error, count } = await supabase.from('product_deliveries')
      .select('id, stripe_session_id, product_type, status, created_at, retry_count, max_retries, customer_email, generation_error, last_retry_error', { count: 'exact' })
      .in('status', ['payment_received', 'generating', 'generation_failed'])
      .or(`status.eq.generation_failed,created_at.lt.${cutoff}`)
      .order('created_at', { ascending: false })
      .limit(UNDELIVERED_LIST_MAX);
    if (error) return null;
    const orders = ((data ?? []) as Array<Record<string, unknown>>)
      .filter((r) => r.status === 'generation_failed' || now - Date.parse(String(r.created_at)) >= UNDELIVERED_STUCK_MS)
      .map((r) => ({
        id: String(r.id),
        sessionId: String(r.stripe_session_id ?? ''),
        productType: String(r.product_type ?? 'unknown'),
        status: String(r.status),
        createdAt: String(r.created_at),
        retries: `${Number(r.retry_count ?? 0)}/${Number(r.max_retries ?? 0)}`,
        email: r.customer_email ? String(r.customer_email) : null,
        error: (r.last_retry_error ?? r.generation_error) ? String(r.last_retry_error ?? r.generation_error) : null,
      }));
    return { orders, total: Math.max(typeof count === 'number' ? count : 0, orders.length) };
  } catch {
    return null;
  }
}

const escapeAlertHtml = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[c] as string));

/**
 * ONE MAIL PER UNDELIVERED ORDER PER DAY, TO THE OWNER, NAMING IT.
 *
 * An order is news when it has not been announced in 24 hours; the mail lists
 * every order still undelivered, the new ones marked. The announced stamps are
 * written only after Resend accepted the mail, so a refused alert is tried
 * again on the next run (the L10-05 rule). A two-an-hour backstop bounds a
 * state that cannot be read.
 */
const UNDELIVERED_REMIND_MS = 24 * 60 * 60_000;
async function sendUndeliveredOrderAlert(orders: UndeliveredOrder[], total: number): Promise<void> {
  try {
    const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY");
    const ADMIN_EMAIL = Deno.env.get("ADMIN_EMAIL") || "resumeboostersupp@gmail.com";
    if (!RESEND_API_KEY) {
      console.error(`[SCAN-HEARTBEAT] ${orders.length} paid order(s) undelivered and RESEND_API_KEY is not set: nobody can be told`);
      return;
    }
    const client = createClient(Deno.env.get("SUPABASE_URL") ?? '', Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? '');
    let alerted: Record<string, string> = {};
    try {
      const { data: st } = await client.from('job_board_meta').select('v').eq('k', 'undelivered_alert_state').maybeSingle();
      const v = (st?.v ?? {}) as { alerted?: Record<string, string> };
      if (v.alerted && typeof v.alerted === 'object') alerted = v.alerted;
    } catch { /* unread state: every order is news; the backstop bounds it */ }
    const now = Date.now();
    const isNews = (o: UndeliveredOrder) => {
      const at = Date.parse(alerted[o.id] ?? '');
      return !Number.isFinite(at) || now - at >= UNDELIVERED_REMIND_MS;
    };
    const news = orders.filter(isNews);
    if (news.length === 0) return;
    try {
      const { data: allowed } = await client.rpc('check_rate_limit', {
        p_function: 'alert:undelivered', p_ip: 'global', p_max_requests: 2, p_window_minutes: 60,
      });
      if (allowed === false) {
        console.log('[SCAN-HEARTBEAT] undelivered-order alert held by its 2/hour backstop');
        return;
      }
    } catch { /* send */ }

    const rows = orders.map((o) => `<tr>
        <td style="padding:4px 8px">${isNews(o) ? '<b>new</b>' : ''}</td>
        <td style="padding:4px 8px">${escapeAlertHtml(o.productType)}</td>
        <td style="padding:4px 8px">${escapeAlertHtml(o.status)}</td>
        <td style="padding:4px 8px">${Math.round((now - Date.parse(o.createdAt)) / 60_000)} min</td>
        <td style="padding:4px 8px">${escapeAlertHtml(o.retries)}</td>
        <td style="padding:4px 8px;font-family:monospace">${escapeAlertHtml(o.sessionId)}</td>
        <td style="padding:4px 8px">${escapeAlertHtml(o.email ?? '')}</td>
        <td style="padding:4px 8px">${escapeAlertHtml((o.error ?? '').slice(0, 160))}</td>
      </tr>`).join('');
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { "Authorization": `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: "Resume Booster Alerts <onboarding@resend.dev>",
        to: [ADMIN_EMAIL],
        subject: `Paid order${news.length === 1 ? '' : 's'} not delivered: ${news.length} new (${news.map((o) => o.productType).join(', ').slice(0, 100)})`,
        html: `<div style="font-family:Helvetica,Arial,sans-serif;font-size:13px;color:#111">
          <p>${total} paid order${total === 1 ? ' has' : 's have'} not been delivered: a generation that failed, or a payment or generation that has not moved for two hours. The retry sweep runs on its own schedule; the session id finds each one in Stripe.</p>
          ${total > orders.length ? `<p>The newest ${orders.length} are listed below.</p>` : ''}
          <table style="border-collapse:collapse"><tr><th></th><th align="left">product</th><th align="left">state</th><th align="left">age</th><th align="left">retries</th><th align="left">session</th><th align="left">buyer</th><th align="left">last error</th></tr>${rows}</table>
          <p>Each order is mailed once a day while it stays undelivered.</p>
        </div>`,
      }),
    });
    if (!res.ok) {
      console.error(`[SCAN-HEARTBEAT] undelivered-order alert REFUSED by Resend: HTTP ${res.status}; nothing is marked announced, the next run tries again`);
      return;
    }
    const stamp = new Date(now).toISOString();
    const next: Record<string, string> = {};
    for (const o of orders) next[o.id] = isNews(o) ? stamp : alerted[o.id];
    await client.from('job_board_meta').upsert(
      { k: 'undelivered_alert_state', v: { alerted: next }, updated_at: stamp },
      { onConflict: 'k' },
    );
  } catch (e) {
    console.error('[SCAN-HEARTBEAT] undelivered-order alert failed:', e);
  }
}

async function evaluateSenderState(
  // PromiseLike, not Promise: rpc() returns a PostgrestFilterBuilder, which is
  // thenable but has no catch/finally. `ReturnType<typeof createClient>` does
  // not work either — it infers different generics than the call site. Deno's
  // check catches both; tsconfig.app.json does not cover edge functions.
  supabase: { rpc: (fn: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }> },
): Promise<SenderState | null> {
  try {
    const { data, error } = await supabase.rpc('agent_sender_state');
    if (error) {
      // Distinguishable on purpose: before the migration lands this reads
      // `rpc-missing` rather than silently looking like a healthy sender.
      console.error('[SCAN-HEARTBEAT] agent_sender_state failed:', error);
      return {
        everSeen: false, lastSeen: null, offlineSeconds: null,
        activeMandates: 0, pendingPackets: 0,
        thresholdSeconds: SENDER_OFFLINE_SECONDS,
        shouldAlert: false, reason: 'rpc-missing',
      };
    }
    const row = (Array.isArray(data) ? data[0] : data) as {
      ever_seen?: boolean; last_seen?: string | null; offline_seconds?: number | null;
      active_mandates?: number; pending_packets?: number;
    } | undefined;
    if (!row) return null;

    const everSeen = row.ever_seen === true;
    const offlineSeconds = typeof row.offline_seconds === 'number' ? row.offline_seconds : null;
    const activeMandates = row.active_mandates ?? 0;
    const pendingPackets = row.pending_packets ?? 0;
    const workOutstanding = activeMandates > 0 || pendingPackets > 0;
    const isOffline = everSeen && offlineSeconds !== null && offlineSeconds > SENDER_OFFLINE_SECONDS;

    const reason = !everSeen ? 'never-installed'
      : !isOffline ? 'online'
      : !workOutstanding ? 'offline-nothing-at-stake'
      : 'offline-with-work-outstanding';

    return {
      everSeen,
      lastSeen: row.last_seen ?? null,
      offlineSeconds,
      activeMandates,
      pendingPackets,
      thresholdSeconds: SENDER_OFFLINE_SECONDS,
      shouldAlert: reason === 'offline-with-work-outstanding',
      reason,
    };
  } catch (e) {
    console.error('[SCAN-HEARTBEAT] sender state check threw:', e);
    return null;
  }
}

async function sendSenderOfflineAlert(state: SenderState): Promise<void> {
  try {
    const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY");
    const ADMIN_EMAIL = Deno.env.get("ADMIN_EMAIL") || "resumeboostersupp@gmail.com";
    if (!RESEND_API_KEY) return;

    // Same durable dedupe as the heartbeat alert. 1 per 6 hours: this fires on a
    // 10-minute schedule, and an outage that lasts a weekend must not send 200
    // emails. NB `alert:*` is deliberately outside the cross-function request
    // budget (migration 20260803170000), so alerting can never spend the budget
    // that résumé upload and checkout depend on.
    try {
      const supabaseUrl = Deno.env.get("SUPABASE_URL");
      const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
      if (supabaseUrl && serviceKey) {
        const dedupeClient = createClient(supabaseUrl, serviceKey);
        const { data: allowed } = await dedupeClient.rpc('check_rate_limit', {
          p_function: 'alert:sender-offline',
          p_ip: 'global',
          p_max_requests: 1,
          p_window_minutes: 360,
        });
        if (allowed === false) {
          console.log('[SCAN-HEARTBEAT] Sender-offline alert suppressed (1 per 6h)');
          return;
        }
      }
    } catch (_e) { /* dedupe is best-effort — never swallow a real alert */ }

    const mins = state.offlineSeconds === null ? '?' : Math.round(state.offlineSeconds / 60).toString();
    const sentRes = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { "Authorization": `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: "Resume Booster Alerts <onboarding@resend.dev>",
        to: [ADMIN_EMAIL],
        subject: `🔴 Apply worker offline ${mins}m — ${state.activeMandates} mandate(s) waiting`,
        html: `
          <h2>The apply worker has stopped</h2>
          <p>No heartbeat for <strong>${mins} minutes</strong> (last seen
             ${state.lastSeen ?? 'unknown'}). Applications are not going out.</p>
          <ul>
            <li>Active mandates: <strong>${state.activeMandates}</strong></li>
            <li>Packets ready to send: <strong>${state.pendingPackets}</strong></li>
          </ul>
          <p>Most likely cause, if it runs on the Mac: the machine slept. Check
             <code>pmset -g custom</code> shows <code>sleep 0</code> under AC Power —
             a macOS update can revert it. Lid open, on the power adapter.</p>
          <p>You will not get another of these for 6 hours.</p>
        `,
      }),
    });
    // A refusal is not "sent" (register L10-05): the response was discarded.
    if (!sentRes.ok) {
      console.error(`[SCAN-HEARTBEAT] Sender-offline alert REFUSED by Resend: HTTP ${sentRes.status} ${(await sentRes.text().catch(() => '')).slice(0, 200)}`);
      return;
    }
    console.log(`[SCAN-HEARTBEAT] Sender-offline alert sent (${mins}m, ${state.activeMandates} mandates)`);
  } catch (e) {
    console.error('[SCAN-HEARTBEAT] Failed to send sender-offline alert:', e);
  }
}

// THE OWNER'S HEARTBEAT MAIL (watch.ts decideHeartbeatMail says which, and
// why). Every run, healthy or not, asks once: an alert while something fails,
// a reminder while it stays down or stays the same for a day, a 'no longer
// down' note, and one recovery note when an announced incident clears. The
// state lives in job_board_meta so it survives isolates. Every read and write
// is best-effort: a failed read of the state must never swallow a real alert,
// so on any error an unhealthy run falls through to the backstop and sends.
async function sendHeartbeatMail(
  status: string,
  errorMessage: string | null,
  checks: HealthCheckResult[],
  responseTime: number
): Promise<void> {
  try {
    const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY");
    // Fallback must be a real inbox: the old admin@resumebooster.com default
    // was a dead letter on a domain we don't even use (.com, site is .work).
    const ADMIN_EMAIL = Deno.env.get("ADMIN_EMAIL") || "resumeboostersupp@gmail.com";
    const failedChecks = checks.filter(c => !c.passed);
    const failedNames = failedChecks.map((c) => c.name);
    const nowMs = Date.now();

    // Written only AFTER Resend accepted the mail (register L10-05). It was
    // written before the backstop (which could then return) and before the
    // send (whose Response was discarded), so a refused alert -- a 429, a
    // 5xx, a 403 if ADMIN_EMAIL stops matching the Resend account -- marked
    // every failing check announced and silenced it for a day.
    let stampAfterSend: (() => PromiseLike<unknown>) | null = null;
    let decision: HeartbeatMailDecision | null = null;
    try {
      const supabaseUrl = Deno.env.get("SUPABASE_URL");
      const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
      if (supabaseUrl && serviceKey) {
        // Its own client: passing the outer client fails deno check on
        // generics (see evaluateSenderState's note).
        const stateClient = createClient(supabaseUrl, serviceKey);
        const { data: st, error: stErr } = await stateClient
          .from('job_board_meta').select('v').eq('k', ALERT_STATE_KEY).maybeSingle();
        if (!stErr) {
          decision = decideHeartbeatMail((st as { v?: unknown } | null)?.v ?? null, status, failedNames, nowMs);
          const next = decision.next;
          const writeState = next
            ? () => stateClient.from('job_board_meta').upsert(
              { k: ALERT_STATE_KEY, v: next, updated_at: new Date().toISOString() },
              { onConflict: 'k' },
            )
            : null;
          // With no key nothing can be sent, so nothing is stamped announced;
          // a healthy run still clears the state, as it always has.
          if (!RESEND_API_KEY) { if (status === 'healthy' && writeState) await writeState(); return; }
          if (decision.kind) stampAfterSend = writeState;
          else if (writeState) await writeState();
          if (!decision.kind) {
            if (status !== 'healthy') console.log(`[SCAN-HEARTBEAT] Alert suppressed: ${decision.reason} (${status}|${[...failedNames].sort().join(',')})`);
            return;
          }
        }
      }
    } catch (_e) { /* fall through: an unhealthy run still reaches the backstop and sends */ }

    if (!RESEND_API_KEY) return;
    // A state that could not be read: a healthy run sends nothing (there is
    // nothing to say it recovered from), an unhealthy one alerts.
    if (!decision) {
      if (status === 'healthy') return;
      decision = { kind: 'alert', next: null, prevStatus: 'unknown', reason: 'the alert state could not be read' };
    }

    // The rate cap survives as a BACKSTOP for a flapping set: at most 2
    // alerts an hour, no matter what. The recovery note is outside it, and
    // follows only an alert that went out, so it is bounded by it too.
    if (decision.kind !== 'recovered') {
      try {
        const supabaseUrl = Deno.env.get("SUPABASE_URL");
        const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
        if (supabaseUrl && serviceKey) {
          const dedupeClient = createClient(supabaseUrl, serviceKey);
          const { data: allowed } = await dedupeClient.rpc('check_rate_limit', {
            p_function: 'alert:heartbeat',
            p_ip: 'global',
            p_max_requests: 2,
            p_window_minutes: 60,
          });
          if (allowed === false) {
            console.log('[SCAN-HEARTBEAT] Alert suppressed (2/hour global cap)');
            return;
          }
        }
      } catch (_e) { /* fall through and send */ }
    }

    const words = heartbeatMailWords(decision, status, failedNames);
    const html = decision.kind === 'recovered'
      ? `<h2>Heartbeat recovered</h2><p>The failing state that was reported has cleared: all checks pass as of ${new Date(nowMs).toISOString()}.</p>`
      : `
          <h2>${words.lead}</h2>
          <p><strong>Status:</strong> ${status.toUpperCase()}${decision.prevStatus !== 'unknown' && decision.prevStatus !== status ? ` (was ${decision.prevStatus})` : ''}</p>
          <p><strong>Time:</strong> ${new Date(nowMs).toISOString()}</p>
          <p><strong>Response Time:</strong> ${responseTime}ms</p>
          ${errorMessage ? `<p><strong>Error:</strong> ${errorMessage}</p>` : ''}
          
          <h3>Check Results:</h3>
          <ul>
            ${checks.map(c => `
              <li>
                ${c.passed ? '✅' : '❌'} <strong>${c.name}</strong>: 
                ${c.responseTimeMs}ms 
                ${c.error ? `- ${c.error}` : ''}
              </li>
            `).join('')}
          </ul>
          
          ${failedChecks.length > 0 ? `
            <h3>Failed Checks:</h3>
            <ul>
              ${failedChecks.map(c => `<li>${c.name}: ${c.error}</li>`).join('')}
            </ul>
          ` : ''}
          <p>While it stays down, a reminder goes every 2 hours; the same degraded set is reminded once a day.</p>
        `;

    const mailRes = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${RESEND_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: "Resume Booster Alerts <onboarding@resend.dev>",
        to: [ADMIN_EMAIL],
        subject: words.subject,
        html,
      }),
    });
    if (!mailRes.ok) {
      console.error(`[SCAN-HEARTBEAT] ${decision.kind} mail REFUSED by Resend: HTTP ${mailRes.status} ${(await mailRes.text().catch(() => '')).slice(0, 200)}; nothing is marked, so the next run tries again`);
      return;
    }
    if (stampAfterSend) {
      try { await stampAfterSend(); } catch (e) { console.error('[SCAN-HEARTBEAT] alert state write failed after a sent mail:', e); }
    }
    console.log(`[SCAN-HEARTBEAT] ${decision.kind} mail sent for status: ${status} (${decision.reason})`);
  } catch (e) {
    console.error("[SCAN-HEARTBEAT] Failed to send the heartbeat mail:", e);
  }
}
