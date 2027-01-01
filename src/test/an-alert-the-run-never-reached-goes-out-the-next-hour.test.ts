// @vitest-environment node
/**
 * AN ALERT THE RUN NEVER REACHED GOES OUT THE NEXT HOUR (debug round 2026-12-20).
 *
 * A run stops at its time budget and hands back the alerts it had claimed but
 * not started. It restored last_sent_at only; the claim's last_attempted_at of
 * "now" stayed, and the claim passes over an alert tried in the last 6 hours.
 * The hourly schedule exists to drain exactly these leftovers, so each one
 * waited 6 hours (its day's mail arriving in the night) instead of one.
 */
import { afterEach, beforeAll, expect, it, vi } from "vitest";
import { FakeDb, loadEdgeHandler, type EdgeHandler } from "./helpers/edge-harness";
import { SELLER_SET_STUB } from "./helpers/seller-set";

const SERVICE = "service_role_key_for_the_harness_0123456789abcdef";
const PREV = "2026-12-18T14:23:00.000Z";
const CLAIMED = "2026-12-20T14:23:00.000Z";
const db = new FakeDb();
const sent: string[] = [];
let run: EdgeHandler;
let clock = 0;

beforeAll(async () => {
  const g = globalThis as Record<string, unknown>;
  const env: Record<string, string> = { SUPABASE_URL: "https://harness.supabase.co", SUPABASE_SERVICE_ROLE_KEY: SERVICE, SUPABASE_ANON_KEY: "anon", RESEND_API_KEY: "re_harness" };
  g.__reachSent = sent;
  g.__fakeSupabase = db;
  g.Deno = { env: { get: (k: string) => env[k] }, serve: (fn: unknown) => { g.__edgeHandler = fn; } };
  g.fetch = async (_url: string, init: { body: string }) => {
    const b = JSON.parse(init.body);
    const jobs = [{ id: "greenhouse:acme:1", company: "Acme", title: "Nurse", location: "Leeds", applyUrl: "https://acme.example/1", postedAt: null }];
    if (!b.countOnly) clock += 101_000; // the first alert spends the run's whole budget
    return new Response(JSON.stringify(b.countOnly ? { total: 1, newSince: b.newSince } : { jobs, newSince: b.newSince }), { status: 200 });
  };
  run = await loadEdgeHandler("job-alerts", {
    ...SELLER_SET_STUB,
    "https://esm.sh/@supabase/supabase-js@2": "export const createClient = () => globalThis.__fakeSupabase;",
    "https://esm.sh/resend@2.0.0": "export class Resend { constructor() { this.emails = { send: async (m) => { globalThis.__reachSent.push(m.to); return { data: { id: 'em' }, error: null }; } }; } }",
  });
}, 90_000);
afterEach(() => { vi.restoreAllMocks(); });

it("the alerts left over are due at once; the one that was worked keeps its stamps", async () => {
  const start = Date.parse(CLAIMED);
  vi.spyOn(Date, "now").mockImplementation(() => start + clock);
  const ids = [0, 1, 2].map((i) => `5e7a0c1d-6666-4666-8666-66666666666${i}`);
  for (const id of ids) db.rows("job_alerts").push({ id, status: "confirmed", last_sent_at: CLAIMED, last_attempted_at: CLAIMED });
  db.rpcs.job_alert_prune_sent = () => ({ data: 0, error: null });
  db.rpcs.job_alert_claim_batch = () => ({ data: ids.map((id, i) => ({ ja_id: id, ja_email: `p${i}@example.com`, ja_params: { q: "nurse" }, ja_label: "nurse jobs", ja_locale: "en", ja_prev_sent_at: PREV, ja_confirmed_at: PREV })), error: null });
  const res = await run(new Request("https://harness.supabase.co/functions/v1/job-alerts", {
    method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${SERVICE}` }, body: JSON.stringify({ action: "send" }),
  }));
  expect(await res.json()).toMatchObject({ ok: true, sent: 1, givenBack: 2 });
  expect(db.rows("job_alerts").map((r) => [r.last_sent_at, r.last_attempted_at])).toEqual([[CLAIMED, CLAIMED], [PREV, null], [PREV, null]]);
});
