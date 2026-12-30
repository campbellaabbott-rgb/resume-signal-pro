// @vitest-environment node
/**
 * ACCOUNTS ROUND 4, THE NO-ACCOUNT EMAIL ALERT (job-alerts 2026-12-30.1).
 *
 *  - M8: a resent confirmation overwrote the first mail's token, so the first
 *    link (the one that did arrive) said "not valid". Both links now confirm,
 *    and a database without confirm_token_hash_prev still resends.
 *  - L17: a second tab's sign-up of the same search hit the unique index and
 *    answered 503 "Something went wrong"; it now answers "check your inbox".
 *  - Every filter: alert.ts can keep every filter the board can send, keyed and
 *    linked; behind JOB_ALERT_ALL_FILTERS_ON, which is OFF, so a stored alert
 *    is still kept and mailed with the first six only.
 * Mail goes to a stub that records it; nothing is sent.
 */
import { createHmac, randomUUID } from "node:crypto";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { FakeDb, loadEdgeHandler, type EdgeHandler } from "../helpers/edge-harness";
import { SELLER_SET_STUB } from "../helpers/seller-set";
import { alertBoardFilters, alertBoardUrl, alertKey, normaliseAlertParams } from "../../../supabase/functions/job-alerts/alert";
import { JOB_ALERT_ALL_FILTERS_ON } from "../../../supabase/functions/job-alerts/all-filters-switch";

const SERVICE = "service_role_key_for_the_harness_0123456789abcdef";
const mails: Array<{ to: string; html: string }> = [];
const boardBodies: Array<Record<string, unknown>> = [];
const db = new FakeDb();
let alerts: EdgeHandler;

beforeAll(async () => {
  const g = globalThis as Record<string, unknown>;
  const env: Record<string, string> = { SUPABASE_URL: "https://harness.supabase.co", SUPABASE_SERVICE_ROLE_KEY: SERVICE, SUPABASE_ANON_KEY: "anon", RESEND_API_KEY: "re_harness" };
  g.__r4Mails = mails;
  g.__fakeSupabase = db;
  g.Deno = { env: { get: (k: string) => env[k] }, serve: (fn: unknown) => { g.__edgeHandler = fn; } };
  g.fetch = async (url: string, init: { body: string }) => {
    if (!String(url).endsWith("/functions/v1/job-board")) throw new Error(`unexpected fetch ${url}`);
    const b = JSON.parse(init.body);
    boardBodies.push(b);
    const jobs = [{ id: "greenhouse:acme:1", company: "Acme", title: "Nurse", location: "Leeds", applyUrl: "https://acme.example/1", postedAt: null }];
    return new Response(JSON.stringify(b.countOnly ? { total: 1, newSince: b.newSince } : { jobs, newSince: b.newSince }), { status: 200 });
  };
  const stubs = {
    ...SELLER_SET_STUB,
    "https://esm.sh/@supabase/supabase-js@2": "export const createClient = () => globalThis.__fakeSupabase;",
    "https://esm.sh/resend@2.0.0": "export class Resend { constructor() { this.emails = { send: async (m) => { if (globalThis.__r4Refuse) { globalThis.__r4Refuse = false; return { data: null, error: { message: 'refused' } }; } globalThis.__r4Mails.push({ to: Array.isArray(m.to) ? m.to[0] : m.to, html: m.html }); return { data: { id: 'em' }, error: null }; } }; } }",
  };
  const q = Object.getPrototypeOf(db.from("job_alerts")) as { gte?: unknown };
  q.gte ??= function (this: { preds: Array<(r: Record<string, unknown>) => boolean> }, col: string, val: unknown) { this.preds.push((r) => r[col] != null && String(r[col]) >= String(val)); return this; };
  // The table's own column defaults (20261208100000): a uuid id, pending, created now.
  const proto = q as unknown as { insert: (p: unknown) => unknown };
  const insert = proto.insert;
  proto.insert = function (this: { table: string }, payload: unknown) {
    const withDefaults = this.table === "job_alerts" && payload && typeof payload === "object" && !Array.isArray(payload)
      ? { id: randomUUID(), status: "pending", created_at: new Date().toISOString(), ...(payload as object) }
      : payload;
    return insert.call(this, withDefaults);
  };
  alerts = await loadEdgeHandler("job-alerts", stubs);
}, 90_000);
afterEach(() => { mails.length = 0; boardBodies.length = 0; db.tables = {}; db.writes = []; db.rpcs = {}; db.faults = []; });

const post = async (body: unknown) => {
  const res = await alerts(new Request("https://harness.supabase.co/functions/v1/job-alerts", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }));
  return { status: res.status, json: await res.json() as Record<string, unknown>, build: res.headers.get("x-fn-build") };
};
const tokenOf = (html: string) => {
  const hash = /alerts\/confirm#([^"]+)"/.exec(html)![1].replace(/&amp;/g, "&");
  const p = new URLSearchParams(hash);
  return { id: p.get("id")!, token: p.get("token")! };
};
const subscribe = () => post({ action: "subscribe", email: "me@example.com", params: { q: "nurse" }, label: "nurse jobs" });
/** Ages the pending row so the resend rule (10 minutes) lets a second mail go. */
const age = () => {
  const r = db.rows("job_alerts")[0];
  r.created_at = new Date(Date.now() - 12 * 60_000).toISOString();
  r.confirm_sent_at = new Date(Date.now() - 11 * 60_000).toISOString();
};

describe("a resent confirmation keeps the first mail's link working (M8)", () => {
  it("the first link confirms after a second was sent", async () => {
    expect((await subscribe()).status).toBe(200);
    const first = tokenOf(mails[0].html);
    age();
    expect((await subscribe()).status).toBe(200);
    expect(mails).toHaveLength(2);
    const second = tokenOf(mails[1].html);
    expect(second.token).not.toBe(first.token);
    const r = await post({ action: "confirm", id: first.id, token: first.token });
    expect(r.status).toBe(200);
    expect(r.json.confirmed).toBe(true);
    const row = db.rows("job_alerts")[0];
    expect(row.status).toBe("confirmed");
    expect(row.confirm_token_hash).toBeNull();
    expect(row.confirm_token_hash_prev).toBeNull();
    expect(r.build).toBe("job-alerts.2026-12-30.1");
  });

  it("a resend Resend refused never displaces the delivered link; another alert's token confirms nothing (review L4)", async () => {
    await subscribe();
    const first = tokenOf(mails[0].html);
    age();
    (globalThis as Record<string, unknown>).__r4Refuse = true;
    expect((await subscribe()).status).toBe(503);
    expect(db.rows("job_alerts")[0].confirm_sent_at).toBeNull();
    expect((await subscribe()).status).toBe(200);
    expect(mails).toHaveLength(2);
    await post({ action: "subscribe", email: "me@example.com", params: { q: "welder" }, label: "welder jobs" });
    const other = tokenOf(mails[2].html);
    expect(other.id).not.toBe(first.id);
    expect((await post({ action: "confirm", id: first.id, token: other.token })).status).toBe(400);
    expect((await post({ action: "confirm", id: first.id, token: first.token })).json.confirmed).toBe(true);
  });

  it("the newest link confirms too, and a made-up token still does not", async () => {
    await subscribe();
    age();
    await subscribe();
    const second = tokenOf(mails[1].html);
    expect((await post({ action: "confirm", id: second.id, token: "0".repeat(48) })).status).toBe(400);
    expect((await post({ action: "confirm", id: second.id, token: second.token })).json.confirmed).toBe(true);
  });

  it("a database without the new column (PGRST204, 42703) still resends and confirms with the newest link", async () => {
    await subscribe();
    age();
    db.faults.push({ table: "job_alerts", op: "update", error: { code: "PGRST204", message: "Could not find the 'confirm_token_hash_prev' column of 'job_alerts'" } });
    expect((await subscribe()).status).toBe(200);
    expect(mails).toHaveLength(2);
    const second = tokenOf(mails[1].html);
    db.faults.push({ table: "job_alerts", op: "select", error: { code: "42703", message: "column job_alerts.confirm_token_hash_prev does not exist" } });
    expect((await post({ action: "confirm", id: second.id, token: second.token })).json.confirmed).toBe(true);
  });

  it("a stop from the mail's link clears both tokens", async () => {
    await subscribe();
    age();
    await subscribe();
    const row = db.rows("job_alerts")[0];
    expect(row.confirm_token_hash_prev).toBeTruthy();
    const token = createHmac("sha256", `job-alerts:${SERVICE}`).update(String(row.id).toLowerCase()).digest().subarray(0, 16).toString("hex");
    const r = await post({ action: "unsubscribe", id: row.id, token });
    expect(r.json).toEqual({ unsubscribed: true });
    expect(row.status).toBe("unsubscribed");
    expect(row.confirm_token_hash).toBeNull();
    expect(row.confirm_token_hash_prev).toBeNull();
  });
});

describe("two tabs sign up for the same search at once (L17)", () => {
  it("the one the unique index refused answers check your inbox, and mails nothing", async () => {
    db.faults.push({ table: "job_alerts", op: "insert", error: { code: "23505", message: "duplicate key value violates unique constraint \"job_alerts_one_live_per_search\"" } });
    const r = await subscribe();
    expect(r.status).toBe(200);
    expect(r.json).toEqual({ ok: true, check: "inbox" });
    expect(mails).toEqual([]);
  });
});

describe("every filter the board can send (JOB_ALERT_ALL_FILTERS_ON)", () => {
  const raw = {
    q: "nurse", category: "healthcare", includeUncategorised: true, country: "US,CA", workMode: "hybrid,onsite", location: "Austin",
    experience: "mid,senior", maxYears: 5, salaryFloor: 60000, salaryCeiling: 90000, payBasis: "salaried", hasStatedPay: true,
    includeUnstatedPay: true, employmentType: "full_time", department: "ICU", vendor: "workday", excludeAgencies: true, maxAgeDays: 7,
    junk: "x", salaryFloorNeg: -1,
  };

  it("is off: an alert keeps the first six only, as before", () => {
    expect(JOB_ALERT_ALL_FILTERS_ON).toBe(false);
    expect(normaliseAlertParams(raw)).toEqual({ q: "nurse", category: "healthcare", location: "Austin" });
    expect(normaliseAlertParams({ ...raw, country: "us", workMode: "remote" })).toEqual({ q: "nurse", category: "healthcare", country: "US", workMode: "remote", location: "Austin" });
  });

  it("on, every filter is kept in the board's shape, keyed apart, and opens the same search", () => {
    const p = normaliseAlertParams(raw, true);
    expect(p).toEqual({
      q: "nurse", category: "healthcare", country: "US,CA", workMode: "hybrid,onsite", location: "Austin",
      experience: "mid,senior", maxYears: 5, salaryFloor: 60000, salaryCeiling: 90000, payBasis: "salaried", hasStatedPay: true,
      includeUnstatedPay: true, employmentType: "full_time", department: "ICU", vendor: "workday", excludeAgencies: true, maxAgeDays: 7,
      includeUncategorised: true,
    });
    expect(alertKey(p)).not.toBe(alertKey(normaliseAlertParams(raw)));
    expect(alertKey(normaliseAlertParams({ q: "nurse" }, true))).toBe(alertKey(normaliseAlertParams({ q: "nurse" })));
    const url = new URL(alertBoardUrl(p));
    expect(url.pathname).toBe("/jobs");
    expect(Object.fromEntries(url.searchParams)).toMatchObject({ salaryFloor: "60000", etype: "full_time", noAgencies: "1", fresh: "7", inclUncat: "1", maxYears: "5", category: "healthcare" });
    // A field alone with a pay floor is not the field's lander, which would drop the floor.
    expect(alertBoardUrl(normaliseAlertParams({ category: "healthcare", salaryFloor: 50000 }, true))).toContain("/jobs?");
    expect(alertBoardFilters(p)).toMatchObject({ salaryFloor: 60000, employmentType: "full_time", excludeAgencies: true, maxAgeDays: 7 });
  });

  it("on, values the board would refuse are dropped, not stored", () => {
    expect(normaliseAlertParams({ maxYears: 0, salaryFloor: "abc", payBasis: "weekly", experience: "SENIOR;drop", maxAgeDays: 400, remote: true }, true))
      .toEqual({ workMode: "remote" });
  });

  it("off, the send asks the board for the six it keeps, whatever the row holds", async () => {
    db.rpcs.job_alert_prune_sent = () => ({ data: 0, error: null });
    let first = true;
    db.rpcs.job_alert_claim_batch = () => {
      const rows = first ? [{ ja_id: "5e7a0c1d-6666-4666-8666-666666666661", ja_email: "me@example.com", ja_params: raw, ja_label: "nurse jobs", ja_locale: "en", ja_prev_sent_at: "2026-12-28T00:00:00Z", ja_confirmed_at: "2026-12-20T00:00:00Z" }] : [];
      first = false;
      return { data: rows, error: null };
    };
    const res = await alerts(new Request("https://harness.supabase.co/functions/v1/job-alerts", {
      method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${SERVICE}` }, body: JSON.stringify({ action: "send" }),
    }));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, sent: 1 });
    const count = boardBodies.find((b) => b.countOnly);
    expect(count).toBeDefined();
    expect(count).not.toHaveProperty("salaryFloor");
    expect(count).toMatchObject({ q: "nurse", category: "healthcare", location: "Austin" });
  });
});
