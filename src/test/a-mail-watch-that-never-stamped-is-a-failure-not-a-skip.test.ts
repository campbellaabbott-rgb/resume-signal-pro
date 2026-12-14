// @vitest-environment node
/**
 * A MAIL-WATCH THAT NEVER STAMPED IS A FAILURE, NOT A SKIP
 * (bug round of 2026-11-19, lane ops-alerts, BA1031-W4; scan-heartbeat
 * 2026-11-21.1).
 *
 * WHAT WAS WRONG. The heartbeat and mail-watch watch each other: mail-watch
 * alarms when the heartbeat's cron stops, and the heartbeat fails
 * mail_watch_alive when mail-watch's run stamp (job_board_meta
 * mail_watch_run) is older than 45 minutes. A missing stamp was no verdict at
 * all: mailWatchCheck answered null and the heartbeat recorded a skip,
 * "mail-watch has not run here yet". That held only before mail-watch was
 * deployed. A mail-watch that never writes its stamp (a renamed key, a write
 * that fails every run, a cron aimed at the wrong function) was skipped
 * forever, and the alarms on paid mail that stopped, bounced or never left
 * went silent with nothing said to anyone. Latent today: production's
 * mail-watch stamps on every run.
 *
 * WHAT HOLDS NOW, on the rule and on the shipped handler under the cron's key
 * with the clock, the network and the database faked:
 *   - no stamp, or a stamp with no readable time, fails mail_watch_alive;
 *   - that failure degrades the run and the owner gets one alert naming it;
 *   - a fresh stamp still passes, a stale one still fails, and a
 *     job_board_meta that cannot be read is still a skip (not evaluated).
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { loadEdgeHandler, type EdgeHandler } from "./helpers/edge-harness";
import { ProxyDb, type Answer, type Query } from "./helpers/proxy-db";
import { HOURLY_VERDICT_KEY, MAIL_WATCH_STALE_MIN, mailWatchCheck } from "../../supabase/functions/scan-heartbeat/watch";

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
let meta: Record<string, unknown>;
/** What job_board_meta answers for mail_watch_run: a stamp's age in minutes, no row, a row with no time, or a read error. */
let stamp: { ageMin: number } | "none" | "no-time" | "unreadable";

const okJson = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });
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
    if (u.endsWith("/functions/v1/free-keyword-scan")) return okJson(RULES_REPORT);
    if (u.endsWith("/functions/v1/job-board")) {
      if (body?.action === "status") return okJson({ catalogSize: 100, version: "t" });
      return okJson({ jobs: [], total: 0 });
    }
    return okJson({});
  };
  handler = await loadEdgeHandler("scan-heartbeat", {
    "https://deno.land/std@0.168.0/http/server.ts": "export function serve(h) { globalThis.__edgeHandler = h; }",
    "https://esm.sh/@supabase/supabase-js@2": "export function createClient() { return globalThis.__hbMailWatchDb; }",
  });
});

const keyOf = (q: Query) => q.calls.find((c) => c[0] === "eq" && c[1][0] === "k")?.[1][1] as string | undefined;
beforeEach(() => {
  meta = {};
  stamp = { ageMin: 10 };
  const db = new ProxyDb();
  db.answer = (q: Query): Answer | undefined => {
    if (q.rpc === "email_cron_key_matches") return { data: (q.calls[0][1][0] as { p_key: string }).p_key === CRON_KEY, error: null };
    if (q.rpc === "check_rate_limit") return { data: true, error: null };
    if (q.rpc === "get_freshness_stats") return { data: [{ boards: 500, p50_min: 100, p95_min: 200 }], error: null };
    if (q.table === "job_board_meta") {
      const up = q.calls.find((c) => c[0] === "upsert");
      if (up) {
        const row = up[1][0] as { k: string; v: unknown };
        meta[row.k] = row.v;
        return { data: null, error: null };
      }
      const k = keyOf(q);
      if (k === "mail_watch_run") {
        if (stamp === "none") return { data: null, error: null };
        if (stamp === "no-time") return { data: { updated_at: "not a time" }, error: null };
        if (stamp === "unreadable") return { data: null, error: { message: "permission denied for table job_board_meta" } };
        return { data: { updated_at: new Date(Date.now() - stamp.ageMin * 60_000).toISOString() }, error: null };
      }
      if (k === "heartbeat_alert_state" || k === HOURLY_VERDICT_KEY) return { data: k in meta ? { v: meta[k] } : null, error: null };
      if (k === "capacity") return { data: { v: { active: false, headroom: 50000, basis: "measured" } }, error: null };
      return { data: { updated_at: new Date().toISOString() }, error: null };
    }
    return undefined;
  };
  (globalThis as Record<string, unknown>).__hbMailWatchDb = db;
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

type Out = { status: string; checks: Array<{ name: string; passed: boolean; error?: string }>; skipped: Array<{ name: string; reason: string }> };
type Run = Out & { mails: string[] };

/** An off-hour run of the cron (no hourly checks), with everything it left in the background settled. */
async function run(at = "2026-11-21T10:20:03Z"): Promise<Run> {
  fetched.length = 0;
  vi.useRealTimers();
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(at) });
  const res = await handler(new Request("https://h.supabase.co/functions/v1/scan-heartbeat", {
    method: "POST", headers: { "content-type": "application/json", "x-email-cron": CRON_KEY }, body: "{}",
  }));
  expect(res.status).toBe(200);
  const j = await res.json() as Out;
  for (let i = 0; i < 3; i++) { const p = pending; pending = []; await Promise.allSettled(p); }
  const mails = fetched.filter((f) => f.url.includes("api.resend.com")).map((f) => String((f.body as { subject?: string })?.subject));
  return { ...j, mails };
}
const mw = (r: Run) => r.checks.find((c) => c.name === "mail_watch_alive");
const mwSkip = (r: Run) => r.skipped.find((s) => s.name === "mail_watch_alive");

describe("the rule", () => {
  const now = Date.parse("2026-11-21T10:20:00Z");
  it("no stamp fails, saying mail-watch has never written it", () => {
    for (const v of [undefined, null, ""]) {
      const c = mailWatchCheck(v, now);
      expect(c, JSON.stringify(v)).toMatchObject({ passed: false });
      expect(c.error, JSON.stringify(v)).toMatch(/^mail-watch has never written its run stamp \(job_board_meta mail_watch_run\)/);
    }
  });

  it("a stamp with no readable time fails, quoting what it holds", () => {
    const c = mailWatchCheck("not a time", now);
    expect(c.passed).toBe(false);
    expect(c.error).toMatch(/^mail-watch's run stamp holds no readable time \(not a time\)/);
  });

  it("positive control: a stamp inside the bound passes, one past it fails with its age", () => {
    expect(mailWatchCheck(new Date(now - MAIL_WATCH_STALE_MIN * 60_000).toISOString(), now)).toEqual({ passed: true });
    expect(mailWatchCheck(new Date(now - 70 * 60_000).toISOString(), now).error).toMatch(/^mail-watch last ran 70 min ago/);
  });
});

describe("the shipped scan-heartbeat", () => {
  it("a missing stamp fails mail_watch_alive, degrades the run and mails the owner once, naming it", async () => {
    stamp = "none";
    const r = await run();
    expect(mwSkip(r), "a mail-watch that never stamps was skipped, so nothing ever rang").toBeUndefined();
    expect(mw(r)).toMatchObject({ passed: false });
    expect(mw(r)?.error).toMatch(/never written its run stamp/);
    expect(r.status).toBe("degraded");
    expect(r.checks.filter((c) => !c.passed).map((c) => c.name)).toEqual(["mail_watch_alive"]);
    expect(r.mails).toEqual(["🟡 Heartbeat DEGRADED: mail_watch_alive"]);
    const next = await run("2026-11-21T10:30:03Z");
    expect(mw(next)?.passed).toBe(false);
    expect(next.mails, "the same incident is not mailed twice in ten minutes").toEqual([]);
  });

  it("a stamp with no readable time fails it too", async () => {
    stamp = "no-time";
    const r = await run();
    expect(mwSkip(r)).toBeUndefined();
    expect(mw(r)?.passed).toBe(false);
    expect(r.mails).toEqual(["🟡 Heartbeat DEGRADED: mail_watch_alive"]);
  });

  it("positive controls: a fresh stamp passes silently, and an unreadable job_board_meta is still a skip, not a verdict", async () => {
    stamp = { ageMin: 10 };
    const fresh = await run();
    expect(mw(fresh)?.passed).toBe(true);
    expect(fresh.status).toBe("healthy");
    expect(fresh.mails).toEqual([]);
    stamp = "unreadable";
    const blind = await run("2026-11-21T10:30:03Z");
    expect(mw(blind)).toBeUndefined();
    expect(mwSkip(blind)?.reason).toMatch(/^job_board_meta unreadable \(permission denied for table job_board_meta\) — mail-watch not evaluated/);
    // And the missing stamp the same run would have failed on is the one case that changed.
    stamp = "none";
    expect(mw(await run("2026-11-21T10:40:03Z"))?.passed).toBe(false);
  });
});
