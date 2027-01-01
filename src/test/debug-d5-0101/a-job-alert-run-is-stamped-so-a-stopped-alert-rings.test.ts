// @vitest-environment node
/**
 * A JOB-ALERT RUN IS STAMPED, SO ALERTS THAT STOP RING (full debug D5, mail).
 *
 * mail-watch R11 rings for a scheduled mail class whose run stamp
 * (job_board_meta mail_run:<class>) is older than its cadence plus 2 hours, or
 * which composed mail and sent none on two runs in a row. The saved-search
 * digest, the market pulse and the agent digest each write that stamp. The
 * email-only job alerts, the largest of the classes and the one anyone can
 * join, wrote none, and their mails write no send-log row either. So a job
 * switched off, or an hour in which the provider refused every alert (the run
 * still answers 200), rang nothing at all.
 *
 * Now every send run ends with mail_run:job_alerts = {at, due, sent,
 * givenBack, refused, everyHours: 1}: due the mails composed, refused those
 * the provider would not take, givenBack every claim handed back.
 */
import { afterEach, beforeAll, expect, it } from "vitest";
import { FakeDb, loadEdgeHandler, type EdgeHandler } from "../helpers/edge-harness";
import { SELLER_SET_STUB } from "../helpers/seller-set";

const SERVICE = "service_role_key_for_the_harness_0123456789abcdef";
const PREV = "2026-12-29T14:23:00.000Z";
const db = new FakeDb();
const sent: string[] = [];
const refuse = new Set<string>();
let run: EdgeHandler;

beforeAll(async () => {
  const g = globalThis as Record<string, unknown>;
  const env: Record<string, string> = { SUPABASE_URL: "https://harness.supabase.co", SUPABASE_SERVICE_ROLE_KEY: SERVICE, SUPABASE_ANON_KEY: "anon", RESEND_API_KEY: "re_harness" };
  g.__d5Sent = sent;
  g.__d5Refuse = refuse;
  g.__fakeSupabase = db;
  g.Deno = { env: { get: (k: string) => env[k] }, serve: (fn: unknown) => { g.__edgeHandler = fn; } };
  g.fetch = async (url: string, init: { body: string }) => {
    if (!String(url).endsWith("/functions/v1/job-board")) throw new Error(`unexpected fetch ${url}`);
    const b = JSON.parse(init.body);
    const jobs = [{ id: "greenhouse:acme:1", company: "Acme", title: "Nurse", location: "Leeds", applyUrl: "https://acme.example/1", postedAt: null }];
    return new Response(JSON.stringify(b.countOnly ? { total: 1, newSince: b.newSince } : { jobs, newSince: b.newSince }), { status: 200 });
  };
  run = await loadEdgeHandler("job-alerts", {
    ...SELLER_SET_STUB,
    "https://esm.sh/@supabase/supabase-js@2": "export const createClient = () => globalThis.__fakeSupabase;",
    "https://esm.sh/resend@2.0.0": "export class Resend { constructor() { this.emails = { send: async (m) => { const to = Array.isArray(m.to) ? m.to[0] : m.to; if (globalThis.__d5Refuse.has(to)) return { data: null, error: { message: 'refused' } }; globalThis.__d5Sent.push(to); return { data: { id: 'em' }, error: null }; } }; } }",
  });
}, 90_000);
afterEach(() => { sent.length = 0; refuse.clear(); db.tables = {}; db.writes = []; db.rpcs = {}; db.faults = []; });

const send = () => run(new Request("https://harness.supabase.co/functions/v1/job-alerts", {
  method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${SERVICE}` }, body: JSON.stringify({ action: "send" }),
}));
const stamp = () => db.rows("job_board_meta").find((r) => r.k === "mail_run:job_alerts")?.v as Record<string, unknown> | undefined;

function claimOnce(emails: string[]) {
  const ids = emails.map((_, i) => `5e7a0c1d-7777-4777-8777-77777777777${i}`);
  for (const id of ids) db.rows("job_alerts").push({ id, status: "confirmed", last_sent_at: "now", last_attempted_at: "now" });
  let given = false;
  db.rpcs.job_alert_prune_sent = () => ({ data: 0, error: null });
  db.rpcs.job_alert_claim_batch = () => {
    if (given) return { data: [], error: null };
    given = true;
    return { data: ids.map((id, i) => ({ ja_id: id, ja_email: emails[i], ja_params: { q: "nurse" }, ja_label: "nurse jobs", ja_locale: "en", ja_prev_sent_at: PREV, ja_confirmed_at: PREV })), error: null };
  };
}

it("a run with one alert sent and one refused stamps both, hourly", async () => {
  claimOnce(["sent@example.com", "refused@example.com"]);
  refuse.add("refused@example.com");
  const res = await send();
  expect(res.status).toBe(200);
  expect(await res.json()).toMatchObject({ ok: true, sent: 1, givenBack: 1 });
  expect(sent).toEqual(["sent@example.com"]);
  const v = stamp();
  expect(v).toMatchObject({ due: 2, sent: 1, refused: 1, givenBack: 1, everyHours: 1 });
  expect(Date.parse(String(v?.at))).toBeGreaterThan(Date.now() - 60_000);
});

it("a run the provider refused whole is stamped as mail due and none sent, the shape R11 rings for on its second run", async () => {
  claimOnce(["a@example.com", "b@example.com"]);
  refuse.add("a@example.com");
  refuse.add("b@example.com");
  const res = await send();
  expect(res.status).toBe(200);
  expect(stamp()).toMatchObject({ due: 2, sent: 0, refused: 2, givenBack: 2 });
});

it("a run with nothing due is stamped too, so a job that stops running is late, not unknown", async () => {
  db.rpcs.job_alert_prune_sent = () => ({ data: 0, error: null });
  db.rpcs.job_alert_claim_batch = () => ({ data: [], error: null });
  const res = await send();
  expect(res.status).toBe(200);
  expect(stamp()).toMatchObject({ due: 0, sent: 0, refused: 0, givenBack: 0, everyHours: 1 });
});

it("a claim that fails at once writes no stamp: that run did not happen", async () => {
  db.rpcs.job_alert_prune_sent = () => ({ data: 0, error: null });
  db.rpcs.job_alert_claim_batch = () => ({ data: null, error: { message: "boom" } });
  const res = await send();
  expect(res.status).toBe(500);
  expect(stamp()).toBeUndefined();
});

it("a stamp the database refuses never fails the run or changes what was sent", async () => {
  claimOnce(["sent@example.com"]);
  db.faults.push({ table: "job_board_meta", op: "upsert", error: { message: "statement timeout" } });
  const res = await send();
  expect(res.status).toBe(200);
  expect(await res.json()).toMatchObject({ ok: true, sent: 1 });
  expect(sent).toEqual(["sent@example.com"]);
  expect(stamp()).toBeUndefined();
});
