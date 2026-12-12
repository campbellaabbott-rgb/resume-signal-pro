// @vitest-environment node
/**
 * A CLAIM OR AN ORDER ROW THE DATABASE COULD NOT WRITE ASKS STRIPE TO SEND
 * AGAIN (bug round of 2026-11-19, payments-webhook lane: S10-074, S11-066).
 *
 * WHAT WAS WRONG (stripe-webhook).
 *   S10-074  a claim insert that failed for any reason but a duplicate key (a
 *            timeout, a dropped connection) was answered "already
 *            processed", and the event 200: nobody held the sale, Stripe never
 *            sent it again, and only reconcile-stripe's next-day orphan scan
 *            saw the paid session. A delivery that threw was answered 200 too.
 *   S11-066  when the order row (product_deliveries) could not be written,
 *            delivery went on without it: every later write named a row that
 *            did not exist, the retry sweep had nothing to finish, and the
 *            claim kept reconcile-stripe from looking again.
 *
 * NOW. Either write failing answers 500, and the order row's failure gives
 * the claim back first, so Stripe's redelivery claims and records the sale
 * afresh. A duplicate key on the claim (another deliverer holds the sale) is
 * still 200. Run on the shipped webhook with Stripe, the database and mail
 * faked.
 */
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { FakeDb, loadEdgeHandler, type EdgeHandler } from "./helpers/edge-harness";

const STUBS: Record<string, string> = {
  "https://deno.land/std@0.190.0/http/server.ts": "export function serve(h) { globalThis.__edgeHandler = h; }",
  "https://esm.sh/stripe@18.5.0": `export default class Stripe { constructor() {
    this.webhooks = { constructEventAsync: async (body) => JSON.parse(body) };
    this.checkout = { sessions: { retrieve: async (id) => ({ id }), list: async () => ({ data: [], has_more: false }), listLineItems: async () => ({ data: [] }) } };
    this.customers = { retrieve: async (id) => ({ id, email: "buyer@example.com" }), list: async () => ({ data: [], has_more: false }) };
    this.subscriptions = { list: async () => ({ data: [], has_more: false }), search: async () => ({ data: [], has_more: false }), retrieve: async (id) => ({ id, status: "canceled", items: { data: [] }, metadata: {} }) };
    this.invoices = { retrieve: async () => null };
    this.invoicePayments = { list: async () => ({ data: [] }) };
    this.charges = { list: async () => ({ data: [] }), retrieve: async () => null };
  } }`,
  "https://esm.sh/@supabase/supabase-js@2": "export const createClient = () => globalThis.__claimDb; export class SupabaseClient {}",
  "https://esm.sh/resend@2.0.0": `export class Resend { constructor() { this.emails = { send: async () => ({ data: { id: "re_1" }, error: null }) }; } }`,
};

let handler: EdgeHandler;
const pending: Promise<unknown>[] = [];
const db = new FakeDb({ used_stripe_sessions: ["session_id"] });
let credited: Array<Record<string, unknown>> = [];
let conversions: Array<Record<string, unknown>> = [];

beforeAll(async () => {
  const g = globalThis as Record<string, unknown>;
  const env: Record<string, string> = {
    STRIPE_WEBHOOK_SECRET: "whsec_harness", STRIPE_SECRET_KEY: "sk_test_harness", SUPABASE_URL: "https://harness.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "service_harness", SUPABASE_ANON_KEY: "anon_harness", RESEND_API_KEY: "re_harness", ADMIN_EMAIL: "owner@example.com",
  };
  g.Deno = { env: { get: (k: string) => env[k] } };
  g.EdgeRuntime = { waitUntil: (p: Promise<unknown>) => { pending.push(Promise.resolve(p).catch(() => undefined)); } };
  g.__claimDb = db;
  g.fetch = async () => new Response(JSON.stringify({ success: true, id: "re_x" }), { status: 200 });
  handler = await loadEdgeHandler("stripe-webhook", STUBS);
}, 120_000);

beforeEach(() => {
  db.tables = {};
  db.writes = [];
  db.faults = [];
  credited = [];
  conversions = [];
  db.rpcs = {
    log_webhook_event: () => ({ data: null, error: null }),
    check_rate_limit: () => ({ data: true, error: null }),
    mail_door_take: () => ({ data: true, error: null }),
    add_scan_credits: (a) => { credited.push(a); return { data: null, error: null }; },
    save_purchased_content: () => ({ data: null, error: null }),
    track_ab_event_optimized: (a) => { conversions.push(a); return { data: { success: true }, error: null }; },
    record_affiliate_conversion: () => ({ data: false, error: null }),
  };
});

const pack = (id: string) => ({
  id, payment_status: "paid", status: "complete", amount_total: 500, currency: "usd", mode: "payment", customer_email: null,
  customer_details: { email: "buyer@example.com" }, metadata: { product_type: "scan_pack", product_name: "10 Scans", credits: "10" },
});

async function deliver(object: Record<string, unknown>) {
  const res = await handler(new Request("https://harness.supabase.co/functions/v1/stripe-webhook", {
    method: "POST",
    headers: { "content-type": "application/json", "stripe-signature": "t=1,v1=harness" },
    body: JSON.stringify({ id: `evt_${String(object.id)}`, type: "checkout.session.completed", livemode: true, data: { object } }),
  }));
  while (pending.length) await pending.shift();
  return res.status;
}
const claims = (id: string) => db.rows("used_stripe_sessions").filter((r) => r.session_id === id);
const orders = (id: string) => db.rows("product_deliveries").filter((r) => r.stripe_session_id === id);

describe("a claim the database could not write is not an order someone else holds (S10-074)", () => {
  it("answers 500, records nothing, and the redelivery delivers the sale once", async () => {
    db.faults.push({ table: "used_stripe_sessions", op: "insert", error: { code: "57014", message: "canceling statement due to statement timeout" } });

    expect(await deliver(pack("cs_live_claim_fault_1"))).toBe(500);
    expect(claims("cs_live_claim_fault_1")).toEqual([]);
    expect(orders("cs_live_claim_fault_1")).toEqual([]);
    expect(credited).toEqual([]);
    expect(conversions).toEqual([]);

    expect(await deliver(pack("cs_live_claim_fault_1"))).toBe(200);
    expect(claims("cs_live_claim_fault_1")).toHaveLength(1);
    expect(orders("cs_live_claim_fault_1")).toHaveLength(1);
    expect(credited).toEqual([{ p_email: "buyer@example.com", p_credits: 10 }]);
  });

  it("a duplicate key, another deliverer holding the sale, is still 200 and writes nothing more", async () => {
    db.rows("used_stripe_sessions").push({ session_id: "cs_live_claimed_2", product_type: "scan_pack" });

    expect(await deliver(pack("cs_live_claimed_2"))).toBe(200);
    expect(orders("cs_live_claimed_2")).toEqual([]);
    expect(credited).toEqual([]);
  });

  it("a delivery that throws answers 500", async () => {
    db.rpcs.add_scan_credits = () => { throw new Error("socket hang up"); };
    expect(await deliver(pack("cs_live_throws_3"))).toBe(500);
  });
});

describe("an order row the database could not write gives the claim back (S11-066)", () => {
  it("answers 500 with the claim released, and the redelivery claims, records and credits once", async () => {
    db.faults.push({ table: "product_deliveries", op: "insert", error: { code: "08006", message: "connection failure" } });

    expect(await deliver(pack("cs_live_order_fault_4"))).toBe(500);
    expect(claims("cs_live_order_fault_4")).toEqual([]);
    expect(orders("cs_live_order_fault_4")).toEqual([]);
    expect(credited).toEqual([]);
    expect(conversions).toEqual([]);

    expect(await deliver(pack("cs_live_order_fault_4"))).toBe(200);
    expect(claims("cs_live_order_fault_4")).toHaveLength(1);
    expect(orders("cs_live_order_fault_4")).toHaveLength(1);
    expect(credited).toHaveLength(1);
  });

  it("an order row whose answer was lost but which was written is delivered with, not written twice", async () => {
    // The insert committed; only its answer failed. Its row is the order.
    db.rows("product_deliveries").push({ id: "pd-written-5", stripe_session_id: "cs_live_lost_answer_5", status: "payment_received", created_at: new Date().toISOString() });
    db.faults.push({ table: "product_deliveries", op: "insert", error: { code: "57014", message: "canceling statement due to statement timeout" } });

    expect(await deliver(pack("cs_live_lost_answer_5"))).toBe(200);
    expect(claims("cs_live_lost_answer_5")).toHaveLength(1);
    expect(orders("cs_live_lost_answer_5")).toHaveLength(1);
    expect(orders("cs_live_lost_answer_5")[0]).toMatchObject({ id: "pd-written-5", status: "delivered" });
    expect(credited).toHaveLength(1);
  });
});
