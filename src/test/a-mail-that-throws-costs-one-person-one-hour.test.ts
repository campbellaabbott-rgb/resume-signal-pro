// @vitest-environment node
/**
 * A MAIL CALL THAT THROWS COSTS NOBODY ELSE THEIR ALERT (debug round 2026-12-20).
 *
 * The mail provider's SDK returns { error } for a refusal it can read, but
 * THROWS when the network fails or a 5xx answers with a page instead of JSON.
 * The job alert run and the monthly pulse only handled the first: one throw
 * ended the run with a 500, and every row it had claimed (up to 25 alerts, up
 * to 200 pulses) kept a last_sent_at of now, so those people were recorded as
 * mailed and silently missed that window. A sign-up that threw kept its
 * confirm stamp too, so asking again answered "check your inbox" with nothing
 * in it.
 */
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { FakeDb, loadEdgeHandler, type EdgeHandler } from "./helpers/edge-harness";
import { SELLER_SET_STUB } from "./helpers/seller-set";

const SERVICE = "service_role_key_for_the_harness_0123456789abcdef";
const PREV = "2026-12-18T14:23:00.000Z";
const NOW = "2026-12-20T14:23:00.000Z";
const sent: string[] = [];
const throwsFor = new Set<string>();
const db = new FakeDb();
let alerts: EdgeHandler, pulse: EdgeHandler;

beforeAll(async () => {
  const g = globalThis as Record<string, unknown>;
  const env: Record<string, string> = { SUPABASE_URL: "https://harness.supabase.co", SUPABASE_SERVICE_ROLE_KEY: SERVICE, SUPABASE_ANON_KEY: "anon", RESEND_API_KEY: "re_harness" };
  g.__throwSent = sent;
  g.__throwFor = throwsFor;
  g.__fakeSupabase = db;
  g.Deno = { env: { get: (k: string) => env[k] }, serve: (fn: unknown) => { g.__edgeHandler = fn; } };
  g.fetch = async (url: string, init: { body: string }) => {
    if (!String(url).endsWith("/functions/v1/job-board")) throw new Error(`unexpected fetch ${url}`);
    const b = JSON.parse(init.body);
    const jobs = [{ id: "greenhouse:acme:1", company: "Acme", title: "Nurse", location: "Leeds", applyUrl: "https://acme.example/1", postedAt: null }];
    return new Response(JSON.stringify(b.countOnly ? { total: 1, newSince: b.newSince } : { jobs, newSince: b.newSince }), { status: 200 });
  };
  const stubs = {
    ...SELLER_SET_STUB,
    "https://esm.sh/@supabase/supabase-js@2": "export const createClient = () => globalThis.__fakeSupabase;",
    "https://esm.sh/resend@2.0.0": "export class Resend { constructor() { this.emails = { send: async (m) => { const to = Array.isArray(m.to) ? m.to[0] : m.to; if (globalThis.__throwFor.has(to)) throw new TypeError('fetch failed'); globalThis.__throwSent.push(to); return { data: { id: 'em' }, error: null }; } }; } }",
  };
  // The sign-up's counts read .gte, which the shared fake does not carry.
  const q = Object.getPrototypeOf(db.from("job_alerts")) as { gte?: unknown; preds: unknown };
  q.gte ??= function (this: { preds: Array<(r: Record<string, unknown>) => boolean> }, col: string, val: unknown) { this.preds.push((r) => r[col] != null && String(r[col]) >= String(val)); return this; };
  alerts = await loadEdgeHandler("job-alerts", stubs);
  pulse = await loadEdgeHandler("send-market-pulse", stubs);
}, 90_000);
afterEach(() => { sent.length = 0; throwsFor.clear(); db.tables = {}; db.writes = []; db.rpcs = {}; db.faults = []; });

const post = (h: EdgeHandler, body: unknown) => h(new Request("https://harness.supabase.co/functions/v1/x", {
  method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${SERVICE}` }, body: JSON.stringify(body),
}));
const people = ["one", "two", "three"].map((n, i) => ({ id: `5e7a0c1d-6666-4666-8666-66666666666${i}`, email: `${n}@example.com` }));

function claimAlerts() {
  let first = true;
  db.rpcs.job_alert_prune_sent = () => ({ data: 0, error: null });
  db.rpcs.job_alert_claim_batch = () => {
    const rows = first ? people.map((p) => ({ ja_id: p.id, ja_email: p.email, ja_params: { q: "nurse" }, ja_label: "nurse jobs", ja_locale: "en", ja_prev_sent_at: PREV, ja_confirmed_at: PREV })) : [];
    first = false;
    return { data: rows, error: null };
  };
  for (const p of people) db.rows("job_alerts").push({ id: p.id, email: p.email, status: "confirmed", last_sent_at: NOW, last_attempted_at: NOW });
}

describe("the job alert run", () => {
  it("gives a thrown send back and mails everyone after it", async () => {
    claimAlerts();
    throwsFor.add("one@example.com");
    const res = await post(alerts, { action: "send" });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, sent: 2, givenBack: 1 });
    expect(sent).toEqual(["two@example.com", "three@example.com"]);
    expect(db.rows("job_alerts").map((r) => r.last_sent_at)).toEqual([PREV, NOW, NOW]);
  });

  it("a sign-up whose confirmation threw says so, and may be asked again at once", async () => {
    throwsFor.add("new@example.com");
    const res = await post(alerts, { action: "subscribe", email: "new@example.com", params: { q: "nurse" }, label: "nurse jobs" });
    expect(res.status).toBe(503);
    expect(db.rows("job_alerts")).toHaveLength(1);
    expect(db.rows("job_alerts")[0].confirm_sent_at).toBeNull();
  });
});

describe("the monthly pulse", () => {
  it("gives a thrown send back and mails everyone after it", async () => {
    db.rpcs.market_pulse_claim_batch = () => ({ data: people.map((p) => ({ cl_email: p.email, cl_industry: "technology", cl_last_score: null, cl_confirmed_at: PREV, cl_prev_sent_at: PREV })), error: null });
    db.rpcs.get_user_score_trend = () => ({ data: [], error: null });
    for (const p of people) db.rows("market_pulse_subscribers").push({ email: p.email, industry: "technology", locale: null, last_sent_at: NOW });
    throwsFor.add("one@example.com");
    const res = await post(pulse, { action: "send" });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ success: true, sent: 2 });
    expect(sent).toEqual(["two@example.com", "three@example.com"]);
    expect(db.rows("market_pulse_subscribers").map((r) => r.last_sent_at)).toEqual([PREV, NOW, NOW]);
  });

  it("a sign-up whose confirmation threw takes its request back", async () => {
    let undone = 0;
    db.rpcs.mail_door_take = () => ({ data: true, error: null });
    db.rpcs.market_pulse_request_confirm = () => ({ data: [{ pc_send: true, pc_reason: "send" }], error: null });
    db.rpcs.market_pulse_confirm_unsent = () => { undone++; return { data: null, error: null }; };
    throwsFor.add("new@example.com");
    const res = await post(pulse, { action: "subscribe", email: "new@example.com", industry: "technology", consent: true });
    expect(res.status).toBe(502);
    expect(undone).toBe(1);
  });
});
