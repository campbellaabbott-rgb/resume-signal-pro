// @vitest-environment node
/**
 * ACCOUNTS ROUND 4: THE ACCOUNT LISTS AND CHANGES ITS OWN EMAIL ALERTS
 * (account-settings 2026-12-30.1; audit M10, F5).
 *
 * The email-only job alerts under the member's PROVEN address are read with the
 * rest of the card and changed one at a time. What must hold:
 *  - another address's alert is never listed and never changed (404, the same
 *    answer as no alert); an unproven address lists none and changes none (403);
 *  - a stopped alert is not listed and cannot be changed again;
 *  - nothing in the answer is the address, a token or a hash;
 *  - pause, resume and the rhythm touch confirmed alerts only; rename strips a
 *    link or an address from the name (it is printed in the alert's mail);
 *  - before 20261230130000 the list still shows, without the controls, and a
 *    pause answers 409 not_ready; a failed read is said (jobAlertsFailed);
 *  - fifty alerts are listed (the most the page shows).
 * The database is faked; no mail is sent by any of these actions.
 */
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { FakeDb, loadEdgeHandler, type EdgeHandler } from "../helpers/edge-harness";

const USER_ID = "00000000-0000-4000-8000-0000000c0a41";
const EMAIL = "member@example.com";
const OTHER = "someone@example.com";
const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
const SESSION = `${b64({ alg: "none" })}.${b64({ sub: USER_ID, role: "authenticated", aud: "authenticated", amr: [{ method: "password", timestamp: 1 }] })}.sig`;
const id = (n: number) => `aaaaaaaa-aaaa-4aaa-8aaa-${String(n).padStart(12, "0")}`;

let handler: EdgeHandler;
let db: FakeDb;

beforeAll(async () => {
  const env: Record<string, string> = { SUPABASE_URL: "https://harness.supabase.co", SUPABASE_ANON_KEY: "anon", SUPABASE_SERVICE_ROLE_KEY: "service" };
  const g = globalThis as Record<string, unknown>;
  g.Deno = { env: { get: (k: string) => env[k] }, serve: (h: unknown) => { g.__edgeHandler = h; } };
  g.__r4Settings = () => ({
    from: (t: string) => db.from(t),
    rpc: (n: string, a: Record<string, unknown>) => db.rpc(n, a),
    auth: { getUser: async (token: string) => (token === SESSION ? { data: { user: { id: USER_ID, email: EMAIL, identities: [] } }, error: null } : { data: { user: null }, error: { message: "no" } }) },
  });
  g.fetch = async (u: string) => { throw new Error(`unexpected fetch ${u}`); };
  handler = await loadEdgeHandler("account-settings", {
    "https://esm.sh/@supabase/supabase-js@2": "export function createClient(...a) { return globalThis.__r4Settings(...a); }",
  });
}, 120_000);

const alert = (n: number, extra: Record<string, unknown> = {}) => ({
  id: id(n), email: EMAIL, label: `Alert ${n}`, params: { q: `role ${n}` }, alert_key: `q=role ${n}`, status: "confirmed",
  confirm_token_hash: null, confirm_token_hash_prev: null, ip_hash: "net-hash", created_at: `2026-12-${String(10 + (n % 15)).padStart(2, "0")}T00:00:00Z`,
  confirmed_at: "2026-12-10T01:00:00Z", last_sent_at: "2026-12-29T15:23:00Z", paused_until: null, cadence: "daily", ...extra,
});

beforeEach(() => {
  db = new FakeDb();
  db.rows("account_mailbox_proofs").push({ id: 1, user_id: USER_ID, email: EMAIL });
  db.rows("job_alerts").push(
    alert(1),
    alert(2, { status: "pending", confirm_token_hash: "secret-hash", confirmed_at: null, last_sent_at: null }),
    alert(3, { status: "unsubscribed" }),
    alert(4, { email: OTHER, label: "Their alert" }),
  );
});

const ask = async (body: Record<string, unknown>, token = SESSION) => {
  const res = await handler(new Request("https://harness.supabase.co/functions/v1/account-settings", { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(body) }));
  return { status: res.status, json: await res.json() as Record<string, unknown>, build: res.headers.get("x-fn-build") };
};
const row = (n: number) => db.rows("job_alerts").find((r) => r.id === id(n))!;

describe("read", () => {
  it("lists the live alerts of the proven address only, with no address, token or hash", async () => {
    const r = await ask({ action: "read" });
    expect(r.status).toBe(200);
    expect(r.build).toBe("account-settings.2026-12-30.1");
    const list = r.json.jobAlerts as Array<Record<string, unknown>>;
    expect(list.map((a) => a.id).sort()).toEqual([id(1), id(2)]);
    expect(list.find((a) => a.id === id(2))).toMatchObject({ state: "pending", label: "Alert 2", confirmedAt: null });
    expect(list.find((a) => a.id === id(1))).toMatchObject({ state: "confirmed", cadence: "daily", pausedUntil: null, params: { q: "role 1" } });
    const text = JSON.stringify(r.json);
    for (const leak of [EMAIL, OTHER, "secret-hash", "net-hash", "alert_key", "Their alert"]) expect(text).not.toContain(leak);
    expect(r.json.jobAlertControls).toBe(true);
    expect(r.json.jobAlertsFailed).toBe(false);
    // The market pulse half is as it was.
    expect(r.json.mail).toEqual({ marketPulse: [] });
  });

  it("an unproven address lists no alerts and says nothing failed", async () => {
    db.tables.account_mailbox_proofs = [];
    const r = await ask({ action: "read" });
    expect(r.json.jobAlerts).toBeNull();
    expect(r.json.jobAlertsFailed).toBe(false);
  });

  it("before 20261230130000 the list still shows, without pause or rhythm", async () => {
    db.faults.push({ table: "job_alerts", op: "select", error: { code: "42703", message: "column job_alerts.paused_until does not exist" } });
    const r = await ask({ action: "read" });
    expect((r.json.jobAlerts as unknown[]).length).toBe(2);
    expect(r.json.jobAlertControls).toBe(false);
  });

  it("a failed read is said, and the rest of the card still reads", async () => {
    db.faults.push({ table: "job_alerts", op: "select", error: { code: "500", message: "down" } });
    const r = await ask({ action: "read" });
    expect(r.status).toBe(200);
    expect(r.json.jobAlerts).toBeNull();
    expect(r.json.jobAlertsFailed).toBe(true);
    expect(Array.isArray(r.json.connectors)).toBe(true);
  });

  it("a paused-until in the past reads as not paused; fifty alerts are all listed", async () => {
    db.tables.job_alerts = Array.from({ length: 50 }, (_, i) => alert(i + 10, { paused_until: i === 0 ? "2020-01-01T00:00:00Z" : null }));
    const r = await ask({ action: "read" });
    const list = r.json.jobAlerts as Array<Record<string, unknown>>;
    expect(list).toHaveLength(50);
    expect(list.every((a) => a.pausedUntil === null)).toBe(true);
  });
});

describe("job_alert", () => {
  it("pauses, resumes and sets the rhythm of a confirmed alert", async () => {
    const before = Date.now();
    const p = await ask({ action: "job_alert", id: id(1), op: "pause", days: 14 });
    expect(p.status).toBe(200);
    expect(Date.parse(String(row(1).paused_until)) - before).toBeGreaterThanOrEqual(14 * 86_400_000 - 1000);
    expect((p.json.alert as Record<string, unknown>).pausedUntil).toBe(row(1).paused_until);
    expect((await ask({ action: "job_alert", id: id(1), op: "resume" })).status).toBe(200);
    expect(row(1).paused_until).toBeNull();
    expect((await ask({ action: "job_alert", id: id(1), op: "cadence", cadence: "weekly" })).status).toBe(200);
    expect(row(1).cadence).toBe("weekly");
  });

  it("refuses an odd pause or rhythm, and does not pause a pending alert", async () => {
    expect((await ask({ action: "job_alert", id: id(1), op: "pause", days: 365 })).status).toBe(400);
    expect((await ask({ action: "job_alert", id: id(1), op: "cadence", cadence: "hourly" })).status).toBe(400);
    expect((await ask({ action: "job_alert", id: id(2), op: "pause", days: 7 })).status).toBe(404);
    expect(row(2).paused_until).toBeNull();
  });

  it("renames, without a link or an address in the name, and refuses an empty one", async () => {
    const r = await ask({ action: "job_alert", id: id(2), op: "rename", label: "Night shifts see evil.example/x or mail me@evil.example" });
    expect(r.status).toBe(200);
    expect(String(row(2).label)).not.toMatch(/evil\.example/);
    expect(String(row(2).label)).toMatch(/^Night shifts/);
    expect((await ask({ action: "job_alert", id: id(2), op: "rename", label: "   " })).status).toBe(400);
  });

  it("stops one as its mail's link does, and a stopped one cannot be changed or listed again", async () => {
    const r = await ask({ action: "job_alert", id: id(2), op: "stop" });
    expect(r.status).toBe(200);
    expect(r.json.stopped).toBe(true);
    expect(row(2)).toMatchObject({ status: "unsubscribed", confirm_token_hash: null, confirm_token_hash_prev: null });
    expect(row(2).unsubscribed_at).toBeTruthy();
    expect((await ask({ action: "job_alert", id: id(2), op: "rename", label: "x" })).status).toBe(404);
    expect(((await ask({ action: "read" })).json.jobAlerts as Array<{ id: string }>).map((a) => a.id)).toEqual([id(1)]);
  });

  it("another address's alert and a stopped alert answer 404 and stay as they were", async () => {
    for (const op of [{ op: "stop" }, { op: "rename", label: "mine now" }, { op: "pause", days: 7 }]) {
      expect((await ask({ action: "job_alert", id: id(4), ...op })).status).toBe(404);
      expect((await ask({ action: "job_alert", id: id(3), ...op })).status).toBe(404);
    }
    expect(row(4)).toMatchObject({ status: "confirmed", label: "Their alert", paused_until: null });
    expect(db.writes.filter((w) => w.table === "job_alerts")).toEqual([]);
  });

  it("an unproven address changes nothing (403), a bad id or op is 400, a connector token is refused", async () => {
    expect((await ask({ action: "job_alert", id: "nope", op: "stop" })).status).toBe(400);
    expect((await ask({ action: "job_alert", id: id(1), op: "delete-everything" })).status).toBe(400);
    expect((await ask({ action: "job_alert", id: id(1), op: "stop" }, "not-a-session")).status).toBe(401);
    db.tables.account_mailbox_proofs = [];
    const r = await ask({ action: "job_alert", id: id(1), op: "stop" });
    expect(r.status).toBe(403);
    expect(r.json.code).toBe("address_unproven");
    expect(row(1).status).toBe("confirmed");
  });

  it("before 20261230130000 a pause is 409 not_ready, and a rename still lands", async () => {
    db.faults.push({ table: "job_alerts", op: "update", error: { code: "42703", message: "column job_alerts.paused_until does not exist" } });
    const p = await ask({ action: "job_alert", id: id(1), op: "pause", days: 7 });
    expect(p.status).toBe(409);
    expect(p.json.code).toBe("not_ready");
    db.faults.push({ table: "job_alerts", op: "update", error: { code: "42703", message: "column job_alerts.cadence does not exist" } });
    const r = await ask({ action: "job_alert", id: id(1), op: "rename", label: "Renamed" });
    expect(r.status).toBe(200);
    expect(row(1).label).toBe("Renamed");
  });
});
