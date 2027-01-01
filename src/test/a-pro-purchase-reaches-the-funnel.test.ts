// @vitest-environment node
//
// Node, not jsdom: the webhook is bundled with esbuild, which refuses jsdom's
// TextEncoder. The Pro button's half is a-pro-checkout-start-reaches-the-funnel.
/**
 * A PRO PURCHASE REACHES THE FUNNEL (bug round of 2026-11-19, payments-webhook
 * lane: S14X-152).
 *
 * WHAT WAS WRONG. The owner's conversion funnel (conversion_funnel) heard of
 * a purchase only from the Full Analysis's success page, after the analysis
 * finished in the tab that paid. A Pro subscription (whose return is
 * /account), and any buyer who closed the tab, never reached
 * purchase_completed: the funnel showed Pro buyers never finishing.
 *
 * NOW. stripe-webhook writes the funnel's purchase_completed for every paid
 * live session, beside product_conversion, under the same visitor and naming
 * the same Checkout session, so the page's own event is the same purchase
 * whichever lands first (the writer's session rule, 20261112140517).
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { FakeDb, loadEdgeHandler, type EdgeHandler } from "./helpers/edge-harness";

// ---------------------------------------------------------------------------
// 1. The webhook writes purchase_completed for a paid session.
// ---------------------------------------------------------------------------
describe("the webhook tells the funnel a paid session was bought", () => {
  let handler: EdgeHandler;
  const pending: Promise<unknown>[] = [];
  const db = new FakeDb({ used_stripe_sessions: ["session_id"] });
  let events: Array<Record<string, unknown>> = [];
  let realFetch: typeof fetch;

  beforeAll(async () => {
    const g = globalThis as Record<string, unknown>;
    realFetch = g.fetch as typeof fetch;
    const env: Record<string, string> = {
      STRIPE_WEBHOOK_SECRET: "whsec_harness", STRIPE_SECRET_KEY: "sk_test_harness", SUPABASE_URL: "https://harness.supabase.co",
      SUPABASE_SERVICE_ROLE_KEY: "service_harness", SUPABASE_ANON_KEY: "anon_harness", RESEND_API_KEY: "re_harness",
    };
    g.Deno = { env: { get: (k: string) => env[k] } };
    g.EdgeRuntime = { waitUntil: (p: Promise<unknown>) => { pending.push(Promise.resolve(p).catch(() => undefined)); } };
    g.__funnelDb = db;
    g.__funnelSubs = {};
    handler = await loadEdgeHandler("stripe-webhook", {
      "https://deno.land/std@0.190.0/http/server.ts": "export function serve(h) { globalThis.__edgeHandler = h; }",
      "https://esm.sh/stripe@18.5.0": `export default class Stripe { constructor() {
        this.webhooks = { constructEventAsync: async (body) => JSON.parse(body) };
        this.checkout = { sessions: { list: async () => ({ data: [], has_more: false }), listLineItems: async () => ({ data: [] }) } };
        this.customers = { retrieve: async (id) => ({ id, email: "buyer@example.com" }), list: async () => ({ data: [], has_more: false }) };
        this.subscriptions = {
          list: async () => ({ data: [], has_more: false }), search: async () => ({ data: [], has_more: false }),
          retrieve: async (id) => globalThis.__funnelSubs[id] ?? { id, status: "canceled", items: { data: [] }, metadata: {} },
        };
        this.invoices = { createPreview: async () => ({ amount_due: 4500 }) };
      } }`,
      "https://esm.sh/@supabase/supabase-js@2": "export const createClient = () => globalThis.__funnelDb; export class SupabaseClient {}",
      "https://esm.sh/resend@2.0.0": `export class Resend { constructor() { this.emails = { send: async () => ({ data: { id: "re_1" }, error: null }) }; } }`,
    });
  }, 120_000);

  beforeEach(() => {
    db.tables = {};
    events = [];
    (globalThis as Record<string, unknown>).fetch = async () => new Response(JSON.stringify({ success: true }), { status: 200 });
    db.rpcs = {
      log_webhook_event: () => ({ data: null, error: null }),
      check_rate_limit: () => ({ data: true, error: null }),
      mail_door_take: () => ({ data: true, error: null }),
      track_ab_event_optimized: (a) => { events.push(a); return { data: { success: true, status: "recorded" }, error: null }; },
      record_affiliate_conversion: () => ({ data: false, error: null }),
    };
  });
  afterEach(() => { (globalThis as Record<string, unknown>).fetch = realFetch; });

  async function deliver(object: Record<string, unknown>, livemode = true) {
    const res = await handler(new Request("https://harness.supabase.co/functions/v1/stripe-webhook", {
      method: "POST",
      headers: { "content-type": "application/json", "stripe-signature": "t=1,v1=harness" },
      body: JSON.stringify({ id: `evt_${String(object.id)}`, type: "checkout.session.completed", livemode, data: { object } }),
    }));
    while (pending.length) await pending.shift();
    return res.status;
  }
  const funnel = () => events.filter((e) => e.p_test_name === "conversion_funnel");
  const product = () => events.filter((e) => e.p_test_name === "product_conversion");

  it("a paid Pro subscription reaches purchase_completed under its checkout's visitor, naming its session", async () => {
    (globalThis as Record<string, unknown>).__funnelSubs = {
      sub_funnel: { id: "sub_funnel", customer: "cus_f", status: "active", items: { data: [{ price: { unit_amount: 4500 } }] }, metadata: {} },
    };
    db.rows("checkout_starts").push({ stripe_session_id: "cs_live_pro_funnel", visitor_id: "visitor-funnel-0001", product_type: "pro_subscription", product_id: null });
    expect(await deliver({
      id: "cs_live_pro_funnel", payment_status: "paid", status: "complete", amount_total: 4500, currency: "usd", mode: "subscription",
      subscription: "sub_funnel", customer: "cus_f", customer_details: { email: "buyer@example.com" }, metadata: { product_type: "pro_subscription" },
    })).toBe(200);

    expect(funnel()).toEqual([expect.objectContaining({
      p_test_name: "conversion_funnel", p_variant: "purchase_completed", p_event_type: "conversion", p_visitor_id: "visitor-funnel-0001",
      p_metadata: expect.objectContaining({ source: "stripe-webhook", productId: "pro", stripeSessionId: "cs_live_pro_funnel" }),
    })]);
    expect(product()).toHaveLength(1);
  });

  it("a paid one-off reaches it too; a test-mode or unpaid session does not", async () => {
    db.rows("checkout_starts").push({ stripe_session_id: "cs_live_fa_funnel", visitor_id: "visitor-funnel-0002", product_type: "full_analysis", product_id: "fullAnalysis" });
    const paid = { id: "cs_live_fa_funnel", payment_status: "paid", status: "complete", amount_total: 500, currency: "usd", mode: "payment",
      customer_details: { email: "buyer@example.com" }, metadata: { product_type: "full_analysis" } };
    await deliver(paid);
    await deliver({ ...paid, id: "cs_test_fa_funnel", livemode: false }, false);
    await deliver({ ...paid, id: "cs_live_unpaid_funnel", payment_status: "unpaid" });

    expect(funnel().map((e) => (e.p_metadata as Record<string, unknown>).stripeSessionId)).toEqual(["cs_live_fa_funnel"]);
    expect(funnel()[0]).toMatchObject({ p_visitor_id: "visitor-funnel-0002", p_metadata: { productId: "fullAnalysis" } });
  });
});
