// @vitest-environment node
/**
 * A STALLED STATS CACHE AND A MINUTE-LONG SCAN EACH MAIL THE OWNER
 * (bug round of 2026-11-19, lane ops-alerts, S10-040; scan-heartbeat
 * 2026-11-21.1).
 *
 * WHAT WAS WRONG. Two of the heartbeat's degraded states set the status and
 * pushed no failed check: the stats_cache row older than four hours (or
 * missing), and a run that took longer than 60 s. The owner's mail is decided
 * on the failed checks alone (watch.ts decideHeartbeatMail: a degraded run
 * with none is "no unannounced check"), so both were written to the row as
 * 'degraded' and mailed to nobody. The stall is the one that matters to a job
 * seeker: while stats_cache is stale the Ghost Job Index publishes old
 * figures and the board's date coverage goes unjudged.
 *
 * WHAT HOLDS NOW, by running the shipped handler under the cron's key with
 * the clock and the network faked and job_board_meta kept between runs as
 * production keeps it:
 *   - a stats_cache row past its 240-minute bound, or none at all, is the
 *     failed job_board_stats_cache check and the owner gets one alert naming
 *     it; a fresh row passes it, and the run stays healthy and silent;
 *   - a run over 60 s on which every check passed is the failed run_latency
 *     check and the owner gets one alert naming it; 59 s is healthy;
 *   - a slow full run is carried by the off-hour runs, like an hourly check,
 *     so a slow hour mails one alert and no recovery at :10, and the next
 *     full run that is quick sends the one recovery note.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { loadEdgeHandler, type EdgeHandler } from "./helpers/edge-harness";
import { ProxyDb, type Answer, type Query } from "./helpers/proxy-db";
import { decideHeartbeatMail, HOURLY_VERDICT_KEY, hourlyVerdictOf, RUN_LATENCY_MS, runLatencyCheck } from "../../supabase/functions/scan-heartbeat/watch";

vi.setConfig({ testTimeout: 90_000, hookTimeout: 120_000 });

const SERVICE = "service_role_key_for_the_harness_0123456789abcdef";
const CRON_KEY = "c".repeat(64);
const PING = "https://hc-ping.example/heartbeat-check";
const env: Record<string, string | undefined> = {
  SUPABASE_URL: "https://h.supabase.co", SUPABASE_SERVICE_ROLE_KEY: SERVICE, SUPABASE_ANON_KEY: "anon",
  LOVABLE_API_KEY: "lov", RESEND_API_KEY: "re_x", ADMIN_API_KEY: "admin_key_for_the_harness_0123456789", HEARTBEAT_SECRET: "hb",
  STRIPE_SECRET_KEY: "sk_test_x", ADMIN_EMAIL: "owner@example.com", HC_HEARTBEAT_PING_URL: PING,
};

type Call = { url: string; body: unknown };
const fetched: Call[] = [];
let pending: Promise<unknown>[] = [];
let handler: EdgeHandler;
/** job_board_meta as production keeps it between runs. */
let meta: Record<string, unknown>;
/** The stats_cache row's age in minutes; null = no row. */
let statsCacheAgeMin: number | null;
/** How long the run takes: the clock moves this far when it reaches its last check. */
let runTakesMs: number;
let moved: boolean;

const okJson = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });
const FULL_REPORT = { atsScoreEstimate: 71, reportMeta: { reportId: "R1" }, partialResults: false, reportCompleteness: 92 };
const RULES_REPORT = { atsScoreEstimate: 64, reportMeta: { reportId: "R2" }, partialResults: true, partialReason: "rule_based", reportCompleteness: 64, heartbeatNoModel: true };

beforeAll(async () => {
  const g = globalThis as Record<string, unknown>;
  g.Deno = { env: { get: (k: string) => env[k] } };
  g.EdgeRuntime = { waitUntil: (p: Promise<unknown>) => { pending.push(p); } };
  g.fetch = async (url: string, init?: { body?: string }) => {
    const u = String(url);
    let body: Record<string, unknown> | null = null;
    try { body = init?.body ? JSON.parse(init.body) : null; } catch { body = null; }
    fetched.push({ url: u, body: body ?? init?.body ?? null });
    if (u.startsWith(PING)) return new Response("OK", { status: 200 });
    if (u.includes("api.resend.com")) return okJson({ id: "em" });
    if (u.includes("api.stripe.com")) return okJson({ object: "balance" });
    if (u.includes("ai.gateway.lovable.dev")) return okJson({ choices: [{ message: { content: "OK" }, finish_reason: "stop" }] });
    if (u.endsWith("/functions/v1/free-keyword-scan")) return okJson(body?.heartbeatNoModel === true ? RULES_REPORT : FULL_REPORT);
    if (u.endsWith("/functions/v1/job-board")) {
      if (body?.action === "vendor-health") return okJson({ drifted: [], unreachable: [] });
      if (body?.action === "status") return okJson({ catalogSize: 100, version: "t" });
      return okJson({ jobs: [], total: 0 });
    }
    return okJson({});
  };
  handler = await loadEdgeHandler("scan-heartbeat", {
    "https://deno.land/std@0.168.0/http/server.ts": "export function serve(h) { globalThis.__edgeHandler = h; }",
    "https://esm.sh/@supabase/supabase-js@2": "export function createClient() { return globalThis.__hbStallDb; }",
  });
});

const keyOf = (q: Query) => q.calls.find((c) => c[0] === "eq" && c[1][0] === "k")?.[1][1] as string | undefined;
beforeEach(() => {
  meta = {};
  statsCacheAgeMin = 20;
  runTakesMs = 0;
  moved = false;
  const db = new ProxyDb();
  db.answer = (q: Query): Answer | undefined => {
    if (q.rpc === "email_cron_key_matches") return { data: (q.calls[0][1][0] as { p_key: string }).p_key === CRON_KEY, error: null };
    if (q.rpc === "check_rate_limit") return { data: true, error: null };
    if (q.rpc === "get_storage_footprint") return { data: [{ db_bytes: 1024 ** 3, postings_bytes: 1, closures_bytes: 1 }], error: null };
    if (q.rpc === "get_stale_board_count") return { data: 12, error: null };
    if (q.rpc === "get_freshness_stats") return { data: [{ boards: 500, p50_min: 100, p95_min: 200 }], error: null };
    // The phase's last check: the run "has taken" runTakesMs when it gets here,
    // after the run's budget timer was set on the real clock.
    if (q.table === "detection_telemetry" && runTakesMs > 0 && !moved) { moved = true; vi.setSystemTime(Date.now() + runTakesMs); }
    if (q.table === "job_board_meta") {
      const up = q.calls.find((c) => c[0] === "upsert");
      if (up) {
        const row = up[1][0] as { k: string; v: unknown };
        meta[row.k] = row.v;
        return { data: null, error: null };
      }
      const k = keyOf(q);
      if (k === "heartbeat_alert_state" || k === HOURLY_VERDICT_KEY) return { data: k in meta ? { v: meta[k] } : null, error: null };
      if (k === "capacity") return { data: { v: { active: false, headroom: 50000, basis: "measured" } }, error: null };
      if (k === "stats_cache") {
        return statsCacheAgeMin === null ? { data: null, error: null }
          : { data: { v: {}, updated_at: new Date(Date.now() - statsCacheAgeMin * 60_000).toISOString() }, error: null };
      }
      return { data: { updated_at: new Date().toISOString() }, error: null };
    }
    return undefined;
  };
  (globalThis as Record<string, unknown>).__hbStallDb = db;
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(async () => {
  await Promise.allSettled(pending);
  pending = [];
  fetched.length = 0;
  vi.useRealTimers();
  vi.restoreAllMocks();
});

type Out = { status: string; fullRun: boolean; responseTimeMs: number; errorMessage: string | null; checks: Array<{ name: string; passed: boolean; error?: string }> };
type Run = Out & { at: string; mails: string[] };

/** A run of the cron at `at` (UTC), with everything it left in the background settled. */
async function runAt(at: string): Promise<Run> {
  fetched.length = 0;
  moved = false;
  vi.useRealTimers();
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(at) });
  const res = await handler(new Request("https://h.supabase.co/functions/v1/scan-heartbeat", {
    method: "POST", headers: { "content-type": "application/json", "x-email-cron": CRON_KEY }, body: "{}",
  }));
  expect(res.status).toBe(200);
  const j = await res.json() as Out;
  for (let i = 0; i < 3; i++) { const p = pending; pending = []; await Promise.allSettled(p); }
  const mails = fetched.filter((f) => f.url.includes("api.resend.com")).map((f) => String((f.body as { subject?: string })?.subject));
  return { ...j, at, mails };
}
const failing = (r: Run) => r.checks.filter((c) => !c.passed).map((c) => c.name).sort();
const check = (r: Run, name: string) => r.checks.find((c) => c.name === name);

describe("a stats_cache that stopped refreshing", () => {
  it("past its 240-minute bound is the failed job_board_stats_cache check, and the owner is mailed once, naming it", async () => {
    statsCacheAgeMin = 300;
    const r = await runAt("2026-11-21T10:20:03Z");
    expect(r.status).toBe("degraded");
    expect(failing(r), "the stall degraded the run with no failed check to name").toEqual(["job_board_stats_cache"]);
    expect(check(r, "job_board_stats_cache")?.error).toMatch(/^stats_cache is 300 min old \(hourly cron; 240 min bound\)/);
    expect(r.mails, "a degraded run with no named check mails nobody").toEqual(["🟡 Heartbeat DEGRADED: stats_cache"]);
    // The same stall ten minutes on is the same incident: no second alert.
    statsCacheAgeMin = 310;
    const next = await runAt("2026-11-21T10:30:03Z");
    expect(failing(next)).toEqual(["job_board_stats_cache"]);
    expect(next.mails).toEqual([]);
  });

  it("with no row at all fails the same check, saying the refresh has never run", async () => {
    statsCacheAgeMin = null;
    const r = await runAt("2026-11-21T10:20:03Z");
    expect(failing(r)).toEqual(["job_board_stats_cache"]);
    expect(check(r, "job_board_stats_cache")?.error).toMatch(/^stats_cache row missing — refresh_stats_cache\(\) has never run/);
    expect(r.mails).toEqual(["🟡 Heartbeat DEGRADED: stats_cache"]);
  });

  it("positive control: a row 20 minutes old, or 200 (stale for its two checks, short of the stall), passes and mails nothing", async () => {
    for (const age of [20, 200]) {
      statsCacheAgeMin = age;
      meta = {};
      const r = await runAt("2026-11-21T10:20:03Z");
      expect(check(r, "job_board_stats_cache"), `at ${age} min`).toEqual({ name: "job_board_stats_cache", passed: true, responseTimeMs: 0 });
      expect(r.status, `at ${age} min`).toBe("healthy");
      expect(r.mails, `at ${age} min`).toEqual([]);
    }
  });
});

describe("a heartbeat run that took more than a minute", () => {
  it("is the failed run_latency check when every other check passed, and the owner is mailed naming it; 59 s is healthy", async () => {
    runTakesMs = 59_000;
    const quick = await runAt("2026-11-21T10:20:03Z");
    expect(quick.status).toBe("healthy");
    expect(check(quick, "run_latency")).toBeUndefined();
    expect(quick.mails).toEqual([]);

    meta = {};
    runTakesMs = 61_000;
    const slow = await runAt("2026-11-21T10:30:03Z");
    expect(slow.responseTimeMs).toBeGreaterThan(60_000);
    expect(slow.status).toBe("degraded");
    expect(failing(slow), "the run read degraded with no failed check to name").toEqual(["run_latency"]);
    expect(check(slow, "run_latency")?.error).toMatch(/^the heartbeat run took 61 s, over its 60 s bar/);
    expect(slow.errorMessage).toMatch(/^High latency: 61\d{3}ms$/);
    expect(slow.mails).toEqual(["🟡 Heartbeat DEGRADED: run_latency"]);
  });

  it("on a full run is carried by the off-hour runs: one alert at :00, no recovery at :10, and one recovery when the next full run is quick", async () => {
    runTakesMs = 75_000;
    const top = await runAt("2026-11-21T10:00:04Z");
    expect(top.fullRun).toBe(true);
    expect(failing(top)).toEqual(["run_latency"]);
    expect(top.mails).toEqual(["🟡 Heartbeat DEGRADED: run_latency"]);
    expect(meta[HOURLY_VERDICT_KEY]).toMatchObject({ failed: [{ name: "run_latency", severity: "degraded" }] });

    runTakesMs = 0;
    const offHour = [];
    for (const at of ["2026-11-21T10:10:03Z", "2026-11-21T10:20:03Z", "2026-11-21T10:50:03Z"]) offHour.push(await runAt(at));
    for (const r of offHour) {
      expect(r.fullRun, r.at).toBe(false);
      expect(r.status, `${r.at}: a quick off-hour run read the slow hour healthy`).toBe("degraded");
      expect(failing(r), r.at).toEqual(["run_latency"]);
      expect(check(r, "run_latency")?.error, r.at).toMatch(/^carried from the 10:00 UTC full run \(hourly check, not re-run\): the heartbeat run took 75 s/);
      expect(r.mails, `${r.at} mailed`).toEqual([]);
    }

    const fixed = await runAt("2026-11-21T11:00:04Z");
    expect(fixed.status).toBe("healthy");
    expect(fixed.mails).toEqual(["✅ Heartbeat recovered: all checks passing"]);
    const after = await runAt("2026-11-21T11:10:03Z");
    expect(after.status).toBe("healthy");
    expect(after.mails).toEqual([]);
  });

  it("is not added to a run already degraded for a failure of its own: that failure is what the mail names", async () => {
    statsCacheAgeMin = 300;
    runTakesMs = 61_000;
    const r = await runAt("2026-11-21T10:20:03Z");
    expect(failing(r)).toEqual(["job_board_stats_cache"]);
    expect(r.mails).toEqual(["🟡 Heartbeat DEGRADED: stats_cache"]);
  });
});

describe("the rules the handler reads", () => {
  it("runLatencyCheck fails past the bar and names itself; the mail decision mails it, where a degraded run with no name mails nothing", () => {
    expect(RUN_LATENCY_MS, "the 60 s bar the run was always held to").toBe(60_000);
    expect(runLatencyCheck(RUN_LATENCY_MS)).toBeNull();
    const slow = runLatencyCheck(RUN_LATENCY_MS + 1);
    expect(slow).toMatchObject({ name: "run_latency", passed: false, responseTimeMs: RUN_LATENCY_MS + 1 });
    const now = Date.parse("2026-11-21T10:00:00Z");
    expect(decideHeartbeatMail(null, "degraded", [], now).kind).toBeNull();
    expect(decideHeartbeatMail(null, "degraded", [slow!.name], now).kind).toBe("alert");
    expect(decideHeartbeatMail(null, "degraded", ["job_board_stats_cache"], now).kind).toBe("alert");
  });

  it("the hour's verdict keeps a full run's run_latency beside the hourly checks, and no other every-run check", () => {
    const v = hourlyVerdictOf(new Date("2026-11-21T10:00:04Z"), [
      { name: "run_latency", passed: false, error: "slow" },
      { name: "job_board_stats_cache", passed: false, error: "stale" },
      { name: "e2e_scan", passed: false, error: "partial" },
    ]);
    expect(v.failed.map((f) => f.name)).toEqual(["run_latency", "e2e_scan"]);
  });
});
