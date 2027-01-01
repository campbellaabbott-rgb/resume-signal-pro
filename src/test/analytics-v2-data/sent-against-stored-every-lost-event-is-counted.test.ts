/**
 * SENT AGAINST STORED (analytics round 2): every batch says how many event
 * ids it carries, the writer tallies what it was sent, kept and refused, and
 * analytics_capture answers loss % on that basis. Driven end to end: the
 * page's queue (core.ts) → track-event (handler + validate) → the v2
 * migration in PGlite, with one clock the test moves.
 *
 * Every number analytics_capture answers is checked against the count this
 * file made by hand from what it sent.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { freshDb, one, rows } from "./db";
import { makeHandler, META_RETRY_MS, MinuteLimiter, noMetaYet, REFUSAL_FLUSH_MS, type RpcResult } from "../../../supabase/functions/track-event/handler";
import { declaredSent, MAX_BODY_CHARS } from "../../../supabase/functions/track-event/validate";
import { __queueForTests, __resetForTests, __setTransportForTests, drain, track, type Transport } from "@/lib/analytics/core";
import { resetConsentMemory, setConsentRegion } from "@/lib/consent";

let db: PGlite;
let clock = Date.now();
const VID = "11111111-2222-4333-8444-555555555555";
const SID = "21111111-2222-4333-8444-555555555555";
const uuid = () => crypto.randomUUID();

/** The service role's call, by named arguments, as PostgREST makes it. */
async function rpc(fn: string, args: Record<string, unknown>): Promise<RpcResult> {
  const keys = Object.keys(args);
  const cast = (v: unknown) => (v !== null && typeof v === "object" ? "::jsonb" : typeof v === "number" ? "::integer" : "::text");
  const sql = `SELECT public.${fn}(${keys.map((k, i) => `${k} => $${i + 1}${cast(args[k])}`).join(", ")}) AS x`;
  try {
    const r = await db.query<{ x: unknown }>(sql, keys.map((k) => (args[k] !== null && typeof args[k] === "object" ? JSON.stringify(args[k]) : args[k])));
    return { data: r.rows[0]?.x ?? null, error: null };
  } catch (e) {
    return { data: null, error: { message: (e as Error).message } };
  }
}

const calls: string[] = [];
const handler = (cap = 100_000, through: typeof rpc = rpc) => makeHandler({
  rpc: async (fn, args) => { calls.push(fn); return through(fn, args); },
  userOf: async () => null,
  bucketOf: async (a) => `h:${a}`,
  now: () => clock,
}, new MinuteLimiter(cap));
let h = handler();
const post = (text: string, hh = h) => hh(new Request("https://x.test/functions/v1/track-event", { method: "POST", body: text, headers: { "cf-connecting-ip": "64.1.2.3", "user-agent": "Mozilla/5.0 Chrome/131.0" } }));
const ev = (name = "click", extra: Record<string, unknown> = {}) => ({ id: uuid(), name, at: clock - 1000, route: "/jobs", ...extra });
const body = (events: unknown[], ctx: Record<string, unknown> = {}) =>
  JSON.stringify({ v: 1, ctx: { visitorId: VID, sessionId: SID, consent: "automatic", sentAt: clock, ...ctx }, events });
const toServer: Transport = async (url, b) => (await post(b)).status;

const capture = (from: string, to: string) => one<Record<string, any>>(db, "SELECT public.analytics_capture($1::timestamptz, $2::timestamptz) AS x", [from, to]);
const hourRange = () => {
  const h0 = Math.floor(Date.now() / 3_600_000) * 3_600_000;
  return { from: new Date(h0 - 3_600_000).toISOString(), to: new Date(h0 + 2 * 3_600_000).toISOString() };
};

beforeAll(async () => { db = await freshDb(); }, 60_000);
afterAll(async () => { await db?.close(); });
beforeEach(() => {
  localStorage.clear();
  resetConsentMemory();
  setConsentRegion("automatic");
  __resetForTests();
  __setTransportForTests(toServer, true);
});

describe("the page counts what it sends", () => {
  it("every batch carries ctx.sent = its event ids, first in ctx, and a declared count is read from the head of a body too large to parse", async () => {
    const bodies: string[] = [];
    __setTransportForTests(async (_u, b) => { bodies.push(b); return 202; }, true);
    for (let i = 0; i < 3; i++) track("click", { el: `button:${i}` });
    await drain();
    const sent = JSON.parse(bodies[0]);
    expect(sent.ctx.sent).toBe(sent.events.length);
    expect(Object.keys(sent.ctx)[0]).toBe("sent");
    expect(declaredSent(bodies[0])).toBe(3);
    expect(declaredSent(`{"v":1,"ctx":{"sent":40,` + "x".repeat(MAX_BODY_CHARS))).toBe(40);
    expect(declaredSent("not json")).toBeNull();
  });

  it("a batch refused for good (400) is reported as track_send_refused once a later send is stored, never on a refusal", async () => {
    const statuses = [400, 400, 202, 202];
    const bodies: string[] = [];
    __setTransportForTests(async (_u, b) => { bodies.push(b); return statuses.shift() ?? 202; }, true);
    track("click", { el: "a" });
    await drain();
    track("click", { el: "b" });
    await drain();
    // Two refusals in a row: no report yet (a refused report would loop).
    expect(__queueForTests().some((e) => e.name === "track_send_refused")).toBe(false);
    track("click", { el: "c" });
    await drain();
    const reported = bodies.map((b) => JSON.parse(b)).flatMap((b) => b.events).filter((e: { name: string }) => e.name === "track_send_refused");
    expect(reported).toHaveLength(1);
    expect(reported[0].props).toEqual({ events: 2, batches: 2, by_status: { "400": 2 } });
  });
});

describe("the writer's tally and analytics_capture", () => {
  it("loss % = lost ÷ sent, every part counted from what was sent", async () => {
    const { from, to } = hourRange();
    const before = await capture(from, to);
    expect(before.sent_total).toBe(0);
    expect(before.loss_pct).toBeNull(); // nothing sent: not judged

    // 1. The page: 5 events, one declared batch, all kept.
    __setTransportForTests(toServer, true);
    for (let i = 0; i < 5; i++) track("click", { el: `button:${i}` });
    await drain();
    // 2. A declared batch of 3 with one invalid event (validation drops it).
    expect((await post(body([ev(), ev(), { id: "nope", name: "click" }], { sent: 3 }))).status).toBe(200);
    // 3. A declared count that does not match the batch: 5 declared, 3 arrived.
    expect((await post(body([ev(), ev(), ev()], { sent: 5 }))).status).toBe(200);
    // 4. An older page: no count; it counts as what arrived (2).
    expect((await post(body([ev(), ev()])))).toBeTruthy();
    // 5. The same 2 events again (a resend after a lost answer): duplicates, stored the first time.
    const again = [ev(), ev()];
    await post(body(again, { sent: 2 }));
    await post(body(again, { sent: 2 }));
    // 6. Refused for good before the writer: not JSON (declares 4), then too many events (declares 51), 10 s apart so both are written.
    clock += REFUSAL_FLUSH_MS + 1;
    expect((await post(`{"v":1,"ctx":{"sent":4,"consent":"automatic"},"events":[ broken`)).status).toBe(400);
    clock += REFUSAL_FLUSH_MS + 1;
    expect((await post(body(Array.from({ length: 51 }, () => ev()), { sent: 51 }))).status).toBe(413);
    // 7. The minute limit: retried by the page, so listed and not a loss.
    clock += REFUSAL_FLUSH_MS + 1;
    const tight = handler(1);
    expect((await post(body([ev(), ev()], { sent: 2 }), tight)).status).toBe(429);
    // 8. A page whose full queue pushed 7 events out unsent says so.
    clock += REFUSAL_FLUSH_MS + 1;
    expect((await post(body([ev("track_queue_dropped", { props: { dropped: 7 } })], { sent: 1 }))).status).toBe(200);

    const c = await capture(from, to);
    // Arrived at the writer: batches 1 (page) + 1 + 1 + 1 (old) + 2 (resend) + 1 (dropped report) = 7.
    expect(c.arrived.batches - before.arrived.batches).toBe(7);
    expect(c.arrived.declared_batches - before.arrived.declared_batches).toBe(6);
    // sent: 5 + 3 + 5 + 2 (old page: as arrived) + 2 + 2 + 1 = 20.
    expect(c.arrived.sent).toBe(20);
    expect(c.arrived.invalid).toBe(1);
    expect(c.arrived.sent_gap).toBe(2);
    expect(c.arrived.recorded).toBe(5 + 2 + 3 + 2 + 2 + 1);
    expect(c.arrived.duplicate).toBe(2);
    expect(c.refused).toEqual(expect.arrayContaining([
      { reason: "not_json", batches: 1, events: 4, final: true },
      { reason: "too_many", batches: 1, events: 51, final: true },
      { reason: "minute_limit", batches: 1, events: 2, final: false },
    ]));
    expect(c.refused_final).toEqual({ batches: 2, events: 55 });
    expect(c.refused_retried).toEqual({ batches: 1, events: 2 });
    expect(c.client.queue_dropped).toBe(7);
    // sent_total = 20 (arrived) − 0 (hour cap) + 55 (refused for good) + 7 (queue) = 82; stored = 15 + 2 = 17.
    expect(c.sent_total).toBe(82);
    expect(c.stored).toBe(17);
    expect(c.lost).toBe(65);
    expect(c.lost_by).toEqual({ invalid: 1, sent_gap: 2, refused: 55, queue_dropped: 7 });
    expect(c.lost).toBe(Object.values(c.lost_by as Record<string, number>).reduce((a, b) => a + b, 0));
    expect(Number(c.loss_pct)).toBeCloseTo((65 * 100) / 82, 3);
    expect(c.lag.events).toBeGreaterThanOrEqual(15);
    expect(c.last_received_at).not.toBeNull();
    expect(String(c.basis)).toMatch(/hourly tally/);
  });

  it("the hour cap's refusals are taken out of sent (the page sends them again)", async () => {
    const { from, to } = hourRange();
    const a = await capture(from, to);
    // A bucket already at the cap: the writer answers limited.
    const capped = makeHandler({ rpc: (fn, args) => rpc(fn, fn === "analytics_ingest" ? { ...args, p_hour_cap: 1 } : args), userOf: async () => null, bucketOf: async () => "capped", now: () => clock }, new MinuteLimiter(100_000));
    await post(body([ev(), ev()], { sent: 2 }), capped);
    expect((await post(body([ev(), ev(), ev()], { sent: 3 }), capped)).status).toBe(429);
    const b = await capture(from, to);
    expect(b.arrived.limited - a.arrived.limited).toBe(5);
    expect(b.arrived.sent - a.arrived.sent).toBe(5);
    expect(b.sent_total - a.sent_total).toBe(0);
    expect(b.lost - a.lost).toBe(0);
  });

  it("a forged count can neither hide a loss nor add one past a batch's bound (round 2 review)", async () => {
    const { from, to } = hourRange();
    const a = await capture(from, to);
    // Declares 0 while sending 3: counted as the 3 that arrived, so sent_gap never goes negative.
    expect((await post(body([ev(), ev(), ev()], { sent: 0 }))).status).toBe(200);
    // Declares 1000 while sending 1: over MAX_EVENTS, not believed (an older page's basis: what arrived).
    expect((await post(body([ev()], { sent: 1000 }))).status).toBe(200);
    const b = await capture(from, to);
    expect(b.arrived.sent - a.arrived.sent).toBe(4);
    expect(b.arrived.sent_gap - a.arrived.sent_gap).toBe(0);
    expect(b.lost - a.lost).toBe(0);
    expect(declaredSent(`{"v":1,"ctx":{"sent":9999,` + "x".repeat(MAX_BODY_CHARS))).toBeNull();
  });

  it("a range with no hours answers zeros and no loss %, never a 0% that was never measured", async () => {
    const c = await capture("2020-01-01T00:00:00Z", "2020-01-02T00:00:00Z");
    expect(c).toMatchObject({ hours: 0, sent_total: 0, stored: 0, lost: 0, loss_pct: null, refused: [], first_hour: null });
    expect(c.lag.events).toBe(0);
    expect(c.lag.median_s).toBeNull();
  });

  it("freshness carries the refusals of the last 24 hours (round 1's open item)", async () => {
    const f = await one<Record<string, any>>(db, "SELECT public.analytics_freshness() AS x");
    expect(f.refused_24h.batches).toBeGreaterThanOrEqual(3);
    expect(f.ingest_24h.sent).toBeGreaterThan(0);
  });
});

describe("deploy order", () => {
  it("there is one writer, it takes p_meta, and a track-event without p_meta still writes through it", async () => {
    const n = await one<number>(db, "SELECT count(*)::int AS x FROM pg_proc p JOIN pg_namespace s ON s.oid = p.pronamespace WHERE s.nspname = 'public' AND p.proname = 'analytics_ingest'");
    expect(n).toBe(1);
    const r = await rpc("analytics_ingest", { p_events: [{ event_id: uuid(), at: new Date().toISOString(), name: "click", visitor_id: VID, session_id: SID }], p_bucket: "old-fn", p_hour_cap: 100 });
    expect(r.error).toBeNull();
    expect(r.data).toMatchObject({ recorded: 1 });
  });

  it("a track-event deployed before the migration: the writer refuses p_meta, the batch is written without it", async () => {
    calls.length = 0;
    const oldDb = async (fn: string, args: Record<string, unknown>): Promise<RpcResult> => {
      if (fn === "analytics_ingest" && "p_meta" in args) return { data: null, error: { message: "Could not find the function public.analytics_ingest(p_bucket, p_events, p_hour_cap, p_meta) in the schema cache" } };
      return rpc(fn, args);
    };
    const hh = handler(100_000, oldDb);
    const res = await post(body([ev()], { sent: 1 }), hh);
    expect(res.status).toBe(200);
    expect(calls.filter((c) => c === "analytics_ingest")).toHaveLength(2);
    // Round 2 review: the isolate remembers, so the next batch is one call, not two.
    expect((await post(body([ev()], { sent: 1 }), hh)).status).toBe(200);
    expect(calls.filter((c) => c === "analytics_ingest")).toHaveLength(3);
    // After META_RETRY_MS it tries p_meta again (the migration may have applied since).
    clock += META_RETRY_MS + 1;
    expect((await post(body([ev()], { sent: 1 }), hh)).status).toBe(200);
    expect(calls.filter((c) => c === "analytics_ingest")).toHaveLength(5);
    expect(noMetaYet("function public.analytics_ingest(jsonb, text, integer, jsonb) does not exist")).toBe(true);
    expect(noMetaYet("canceling statement due to statement timeout")).toBe(false);
  });

  it("a write that fails is tallied as write_failed (retried, not a loss) and answers 500", async () => {
    clock += REFUSAL_FLUSH_MS + 1;
    const hh = handler(100_000, async (fn, args) => (fn === "analytics_ingest" ? { data: null, error: { message: "db down" } } : rpc(fn, args)));
    expect((await post(body([ev(), ev(), ev()], { sent: 3 }), hh)).status).toBe(500);
    const r = await rows<{ reason: string; batches: number; events: number }>(db, "SELECT reason, batches::int, events::int FROM public.analytics_ingest_refusals WHERE reason = 'write_failed'");
    expect(r).toEqual([{ reason: "write_failed", batches: 1, events: 3 }]);
  });

  it("a burst of refusals is one write per reason per 10 s per isolate", async () => {
    clock += REFUSAL_FLUSH_MS + 1;
    calls.length = 0;
    const hh = handler(100_000);
    for (let i = 0; i < 20; i++) await post("garbage", hh);
    expect(calls.filter((c) => c === "analytics_ingest_refused")).toHaveLength(1);
    clock += REFUSAL_FLUSH_MS + 1;
    await post("garbage", hh);
    expect(calls.filter((c) => c === "analytics_ingest_refused")).toHaveLength(2);
    const r = await one<number>(db, "SELECT sum(batches)::int AS x FROM public.analytics_ingest_refusals WHERE reason = 'not_json'");
    expect(r).toBe(1 + 21);
  });

  it("an unknown reason is never stored, and the tables and functions stay the service role's", async () => {
    await rpc("analytics_ingest_refused", { p_reason: "made_up", p_batches: 1, p_events: 1 });
    expect(await one<number>(db, "SELECT count(*)::int AS x FROM public.analytics_ingest_refusals WHERE reason = 'made_up'")).toBe(0);
    for (const t of ["analytics_ingest_refusals", "analytics_ingest_hours"]) {
      expect(await one<boolean>(db, `SELECT has_table_privilege('anon', 'public.${t}', 'SELECT') OR has_table_privilege('authenticated', 'public.${t}', 'INSERT') AS x`)).toBe(false);
    }
    for (const f of ["analytics_capture(timestamptz,timestamptz)", "analytics_ingest_refused(text,integer,integer)"]) {
      expect(await one<boolean>(db, `SELECT has_function_privilege('anon', 'public.${f}', 'EXECUTE') OR has_function_privilege('authenticated', 'public.${f}', 'EXECUTE') AS x`)).toBe(false);
    }
  });
});
