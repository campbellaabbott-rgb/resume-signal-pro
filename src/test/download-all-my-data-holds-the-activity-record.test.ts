// @vitest-environment node
/**
 * DOWNLOAD ALL MY DATA HOLDS THE ACTIVITY RECORD (accounts-tools round 2, H2
 * and M1, 2026-12-29).
 *
 * WHAT WAS WRONG. The file held none of the events 20261227100000 records
 * (page views, clicks, searches, Check fits, saves), though Privacy says they
 * are joined to the account and they are the largest thing held about a
 * member. It also left out eight tables that name the account or its proven
 * address: the plan cache rows, the renewal consents, job alerts, mail sent to
 * the address, the tracker's closure reads, agent-key mints and password
 * clears. And a server table that failed inside serverRecords was never
 * counted, so the card said "ready" for a file missing it.
 *
 * WHAT HOLDS NOW, against the shipped get-account-data with the database faked:
 *   - activityEvents: the account's events and its browsers' anonymous ones,
 *     never another account's event on the same browser or a stranger's;
 *   - past ACTIVITY_EXPORT_CAP (10,000) the file holds the newest and says so
 *     in activityEventsCapped, and the card says so too;
 *   - activityBrowsers: the browsers joined to the account;
 *   - the eight tables, by user id and, only for a proven address, by address,
 *     with no confirm-token or network hash;
 *   - a failed activity read is named {error}, and exportGaps counts it.
 * The card's half: src/test/the-delete-card-names-the-activity-record.test.tsx.
 */
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { FakeDb, loadEdgeHandler, type EdgeHandler } from "./helpers/edge-harness";
import { exportActivityCapped, exportGaps } from "@/lib/account-export";

const USER_ID = "00000000-0000-4000-8000-0000000a0e01";
const OTHER_ID = "00000000-0000-4000-8000-0000000a0e02";
const EMAIL = "activity@example.com";
const MY_BROWSER = "00000000-0000-4000-8000-0000000b0001";
const STRANGER_BROWSER = "00000000-0000-4000-8000-0000000b0002";
const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
const SESSION = `${b64({ alg: "none" })}.${b64({ sub: USER_ID, role: "authenticated", aud: "authenticated", amr: [{ method: "password", timestamp: 1 }] })}.sig`;

let handler: EdgeHandler;
let db: FakeDb;

beforeAll(async () => {
  const env: Record<string, string> = { SUPABASE_URL: "https://harness.supabase.co", SUPABASE_ANON_KEY: "anon", SUPABASE_SERVICE_ROLE_KEY: "service" };
  const g = globalThis as Record<string, unknown>;
  g.Deno = { env: { get: (k: string) => env[k] }, serve: (h: unknown) => { g.__edgeHandler = h; } };
  g.__exportActivity = () => ({
    // A page is the slice of the fake table the range names, as PostgREST answers.
    from: (t: string) => {
      const q = db.from(t) as unknown as Record<string, unknown> & PromiseLike<{ data: unknown; error: unknown }>;
      q.range = (a: number, b: number) => ({
        then: (ok: (v: unknown) => unknown, no?: (e: unknown) => unknown) => Promise.resolve(q).then(
          (r) => ({ ...r, data: Array.isArray(r.data) ? r.data.slice(a, b + 1) : r.data }),
        ).then(ok, no),
      });
      return q;
    },
    rpc: (n: string, a: Record<string, unknown>) => db.rpc(n, a),
    auth: {
      getUser: async (token: string) => (token === SESSION
        ? { data: { user: { id: USER_ID, email: EMAIL, identities: [] } }, error: null }
        : { data: { user: null }, error: { message: "no" } }),
      admin: { signOut: async () => ({ error: null }), updateUserById: async () => ({ error: null }) },
    },
  });
  handler = await loadEdgeHandler("get-account-data", {
    "https://esm.sh/@supabase/supabase-js@2": "export function createClient(...a) { return globalThis.__exportActivity(...a); }",
  });
}, 120_000);

const at = (i: number) => new Date(Date.UTC(2026, 11, 28, 12) - i * 60_000).toISOString();
const ev = (id: string, i: number, extra: Record<string, unknown>) => ({ event_id: id, at: at(i), name: "page_view", route: "/jobs", props: {}, ...extra });

beforeEach(() => {
  db = new FakeDb();
  db.rpcs.scan_credit_balance = () => ({ data: 0, error: null });
  db.rows("analytics_visitors").push(
    { visitor_id: MY_BROWSER, user_id: USER_ID, device: "mobile", browser: "Safari" },
    { visitor_id: STRANGER_BROWSER, user_id: null, device: "desktop" },
  );
  db.rows("analytics_events").push(
    ev("e-mine", 1, { user_id: USER_ID, visitor_id: MY_BROWSER, name: "board_search", props: { q: "nurse", kind: "search" } }),
    ev("e-before-sign-in", 5, { user_id: null, visitor_id: MY_BROWSER }),
    ev("e-other-account", 2, { user_id: OTHER_ID, visitor_id: MY_BROWSER }),
    ev("e-stranger", 3, { user_id: null, visitor_id: STRANGER_BROWSER }),
    ev("e-no-browser", 4, { user_id: USER_ID, visitor_id: null }),
  );
  db.rows("pro_subscribers").push({ email: EMAIL, user_id: null, status: "inactive", stripe_customer_id: null }, { email: "x@example.com", user_id: USER_ID, status: "canceled", stripe_customer_id: "cus_1" });
  db.rows("agent_subscribers").push({ email: "a@example.com", user_id: USER_ID, status: "inactive" });
  db.rows("pro_auto_renew_consents").push({ stripe_session_id: "cs_test_consent01", user_id: USER_ID, price_cents: 4500 });
  db.rows("job_alerts").push({ id: "ja-1", email: EMAIL, label: "Nurse in Austin", status: "confirmed", confirm_token_hash: "SECRET-HASH", ip_hash: "NET-HASH" });
  db.rows("email_send_log").push({ id: "m-1", template_name: "job-alert", recipient_email: EMAIL, status: "sent", created_at: at(1) });
  db.rows("lifecycle_reads").push({ user_id: USER_ID, day: "2026-12-28", job_id: "j-1" });
  db.rows("api_key_agent_mints").push({ id: 7, user_id: USER_ID, via: "oauth", paying: false, mint_net: "NET-H", created_at: at(9) });
  db.rows("account_password_clears").push({ session_id: "s-1", user_id: USER_ID, cleared_at: at(9) });
});

const exportAs = async () => {
  const res = await handler(new Request("https://harness.supabase.co/functions/v1/get-account-data", {
    method: "POST", headers: { authorization: `Bearer ${SESSION}`, "content-type": "application/json" }, body: JSON.stringify({ action: "export" }),
  }));
  const text = await res.text();
  return { status: res.status, text, s: (JSON.parse(text) as { serverRecords: Record<string, any> }).serverRecords };
};
const idsOf = (rows: unknown, key = "event_id") => (Array.isArray(rows) ? rows.map((r) => (r as Record<string, string>)[key]) : rows);

describe("the activity record in the file", () => {
  it("holds the account's own events, newest first, and no signed-out event of its browser (round 3, R4-04)", async () => {
    const { status, s } = await exportAs();
    expect(status).toBe(200);
    // e-before-sign-in is a signed-out row of a browser the account used: on a
    // shared computer it may be anyone's, so it is never in this file.
    expect(idsOf(s.activityEvents)).toEqual(["e-mine", "e-no-browser"]);
    expect(idsOf(s.activityBrowsers, "visitor_id")).toEqual([MY_BROWSER]);
    expect(s.activityEventsCapped).toBeUndefined();
  });

  it("an account with no record gets empty lists, not an error", async () => {
    db.rows("analytics_events").length = 0;
    db.rows("analytics_visitors").length = 0;
    const { s } = await exportAs();
    expect(s.activityEvents).toEqual([]);
    expect(s.activityBrowsers).toEqual([]);
  });

  it("past 10,000 events the file holds the newest 10,000 and says so", async () => {
    const rows = db.rows("analytics_events");
    rows.length = 0;
    for (let i = 0; i < 10_050; i++) rows.push(ev(`e-${i}`, i + 10, { user_id: USER_ID, visitor_id: MY_BROWSER }));
    const { s } = await exportAs();
    expect(s.activityEvents).toHaveLength(10_000);
    expect(s.activityEvents[0].event_id).toBe("e-0");
    expect(s.activityEventsCapped).toEqual({ included: 10_000, cap: 10_000, note: expect.stringMatching(/newest 10000 events/) });
    expect(exportActivityCapped({ serverRecords: s })).toBe(10_000);
  }, 60_000);

  it("past the cap, the newest of the account's own are kept, and the browser's signed-out ones never enter", async () => {
    const rows = db.rows("analytics_events");
    rows.length = 0;
    // The browser's signed-out event is the newest of all, and still not the account's.
    rows.push(ev("e-anon-newest", 0, { user_id: null, visitor_id: MY_BROWSER }));
    for (let i = 0; i < 10_050; i++) rows.push(ev(`e-${i}`, i + 10, { user_id: USER_ID, visitor_id: MY_BROWSER }));
    const { s } = await exportAs();
    expect(s.activityEvents).toHaveLength(10_000);
    expect(s.activityEvents[0].event_id).toBe("e-0");
    expect(s.activityEvents[9_999].event_id).toBe("e-9999");
    expect(s.activityEventsCapped).toMatchObject({ included: 10_000, cap: 10_000 });
  }, 60_000);

  it("a failed read is named, never an empty list, and the card's count includes it", async () => {
    db.faults.push({ table: "analytics_events", op: "select", error: { code: "57014", message: "statement timeout" } });
    const { s } = await exportAs();
    expect(s.activityEvents).toEqual({ error: expect.any(String) });
    expect(exportGaps({ scans: [], serverRecords: s })).toBe(1);
  });
});

describe("the tables the file left out", () => {
  it("by user id for any account", async () => {
    const { s } = await exportAs();
    expect(idsOf(s.proSubscriptionRecords, "email")).toEqual(["x@example.com"]);
    expect(idsOf(s.agentSubscriptionRecords, "email")).toEqual(["a@example.com"]);
    expect(idsOf(s.autoRenewConsents, "stripe_session_id")).toEqual(["cs_test_consent01"]);
    expect(s.trackerClosureReads).toEqual([expect.objectContaining({ job_id: "j-1" })]);
    expect(s.agentKeyMints).toEqual([expect.objectContaining({ id: 7, via: "oauth" })]);
    expect(s.passwordClears).toEqual([expect.objectContaining({ user_id: USER_ID })]);
    // Unproven: nothing by the address.
    expect(s.jobAlerts).toEqual([]);
    expect(s.mailSentToYou).toEqual([]);
  });

  it("by the address once it is proven, with no token or network hash", async () => {
    db.rows("account_mailbox_proofs").push({ id: 1, user_id: USER_ID, email: EMAIL, method: "otp", created_at: "2026-10-01T09:00:00Z" });
    const { s, text } = await exportAs();
    expect((idsOf(s.proSubscriptionRecords, "email") as string[]).slice().sort()).toEqual([EMAIL, "x@example.com"]);
    expect(idsOf(s.jobAlerts, "id")).toEqual(["ja-1"]);
    expect(idsOf(s.mailSentToYou, "id")).toEqual(["m-1"]);
    expect(text).not.toContain("SECRET-HASH");
    expect(text).not.toContain("NET-HASH");
  });
});
