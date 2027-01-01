// @vitest-environment node
/**
 * A RÉSUMÉ LOOKUP THAT FAILED IS NOT A MISSING RÉSUMÉ (bug round of
 * 2026-11-19, payments-webhook lane: S10-075).
 *
 * WHAT WAS WRONG. resumeSessionForCheckout (_shared/checkout-resume-ref.ts)
 * answered null both when a purchase kept no résumé and when the read of
 * checkout_resume_refs errored or threw (a statement timeout, a dropped
 * connection). Both deliverers took null to mean "no résumé": the webhook
 * claimed the sale, closed it as having none and answered Stripe 200, and the
 * retry sweep never reads the reference again; the success page's verifier
 * told the buyer who had just paid that nothing could be made.
 *
 * NOW. A failed read is its own answer. For a sale made from the résumé, the
 * webhook answers 500 before it claims anything, so Stripe's redelivery reads
 * the reference again; verify-product-purchase answers a retryable 503,
 * which the page shows as "busy" with Try again. A sale that needs no résumé
 * (a scan pack) is delivered as before, and a session that names its own
 * résumé in metadata still uses it.
 */
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { FakeDb, loadEdgeHandler, type EdgeHandler } from "./helpers/edge-harness";
import {
  CHECKOUT_RESUME_TABLE,
  resumeRefUnreadable,
  resumeSessionForCheckout,
} from "../../supabase/functions/_shared/checkout-resume-ref";

const TEMP_ID = "0f1e2d3c-4b5a-4968-8776-655443322110";
const READ_TIMEOUT = { code: "57014", message: "canceling statement due to statement timeout" };

describe("the shared reference tells a failed read from a purchase with no résumé", () => {
  it("an errored read is unreadable, a read that found nothing is null", async () => {
    const db = new FakeDb();
    db.faults.push({ table: CHECKOUT_RESUME_TABLE, op: "select", error: READ_TIMEOUT });
    const failed = await resumeSessionForCheckout(db, "cs_live_timeout", {});
    expect(resumeRefUnreadable(failed)).toBe(true);
    expect(failed).toMatchObject({ unreadable: true, error: expect.stringContaining("statement timeout") });

    expect(await resumeSessionForCheckout(db, "cs_live_nothing_kept", {})).toBeNull();
  });

  it("a read that threw is unreadable too", async () => {
    const broken = { from: () => { throw new Error("socket closed"); } };
    expect(resumeRefUnreadable(await resumeSessionForCheckout(broken, "cs_live_thrown", null))).toBe(true);
  });

  it("a session that names its own résumé uses it whatever the read did", async () => {
    const db = new FakeDb();
    db.faults.push({ table: CHECKOUT_RESUME_TABLE, op: "select", error: READ_TIMEOUT });
    expect(await resumeSessionForCheckout(db, "cs_live_named", { session_id: TEMP_ID })).toBe(TEMP_ID);
  });

  it("an id that is no Checkout session is never read, so never unreadable", async () => {
    const broken = { from: () => { throw new Error("must not be read"); } };
    expect(await resumeSessionForCheckout(broken, "pro_7d1f", {})).toBeNull();
    expect(resumeRefUnreadable(null)).toBe(false);
    expect(resumeRefUnreadable(TEMP_ID)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// stripe-webhook, run.
// ---------------------------------------------------------------------------
describe("the webhook asks Stripe to send again when the résumé reference could not be read", () => {
  let handler: EdgeHandler;
  const pending: Promise<unknown>[] = [];
  const db = new FakeDb({ used_stripe_sessions: ["session_id"] });
  let resumesRead: unknown[] = [];

  beforeAll(async () => {
    const g = globalThis as Record<string, unknown>;
    const env: Record<string, string> = {
      STRIPE_WEBHOOK_SECRET: "whsec_harness", STRIPE_SECRET_KEY: "sk_test_harness", SUPABASE_URL: "https://harness.supabase.co",
      SUPABASE_SERVICE_ROLE_KEY: "service_harness", SUPABASE_ANON_KEY: "anon_harness", RESEND_API_KEY: "re_harness", LOVABLE_API_KEY: "lov_harness",
    };
    g.Deno = { env: { get: (k: string) => env[k] } };
    g.EdgeRuntime = { waitUntil: (p: Promise<unknown>) => { pending.push(Promise.resolve(p).catch(() => undefined)); } };
    g.__refWebhookDb = db;
    g.fetch = async () => new Response(JSON.stringify({ success: true }), { status: 200 });
    handler = await loadEdgeHandler("stripe-webhook", {
      "https://deno.land/std@0.190.0/http/server.ts": "export function serve(h) { globalThis.__edgeHandler = h; }",
      "https://esm.sh/stripe@18.5.0": `export default class Stripe { constructor() {
        this.webhooks = { constructEventAsync: async (body) => JSON.parse(body) };
        this.checkout = { sessions: { retrieve: async (id) => ({ id }), list: async () => ({ data: [], has_more: false }), listLineItems: async () => ({ data: [] }) } };
        this.customers = { list: async () => ({ data: [], has_more: false }) };
        this.subscriptions = { list: async () => ({ data: [], has_more: false }), search: async () => ({ data: [], has_more: false }) };
      } }`,
      "https://esm.sh/@supabase/supabase-js@2": "export const createClient = () => globalThis.__refWebhookDb; export class SupabaseClient {}",
      "https://esm.sh/resend@2.0.0": `export class Resend { constructor() { this.emails = { send: async () => ({ data: { id: "re_1" }, error: null }) }; } }`,
    });
  }, 120_000);

  beforeEach(() => {
    db.tables = {};
    db.writes = [];
    db.faults = [];
    resumesRead = [];
    db.rpcs = {
      log_webhook_event: () => ({ data: null, error: null }),
      check_rate_limit: () => ({ data: true, error: null }),
      mail_door_take: () => ({ data: true, error: null }),
      track_ab_event_optimized: () => ({ data: { success: true }, error: null }),
      add_scan_credits: () => ({ data: null, error: null }),
      save_purchased_content: () => ({ data: null, error: null }),
      get_temp_resume: (a) => { resumesRead.push(a.p_session_id); return { data: [{ resume_text: "A".repeat(400), job_description_text: "Senior engineer" }], error: null }; },
      take_delivery_lease: () => ({ data: null, error: null }),
    };
  });

  const paid = (id: string, productType: string) => ({
    id, payment_status: "paid", status: "complete", amount_total: 400, currency: "usd", mode: "payment", customer_email: null,
    customer_details: { email: "buyer@example.com" }, metadata: { product_type: productType, product_name: "A product", credits: "10" },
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

  it("a cover letter whose reference read timed out is answered 500 and left unclaimed; the redelivery reads it and makes it", async () => {
    db.rows(CHECKOUT_RESUME_TABLE).push({ stripe_session_id: "cs_live_cover_1", resume_session_id: TEMP_ID });
    db.faults.push({ table: CHECKOUT_RESUME_TABLE, op: "select", error: READ_TIMEOUT });

    expect(await deliver(paid("cs_live_cover_1", "cover_letter"))).toBe(500);
    expect(db.rows("used_stripe_sessions")).toEqual([]);
    expect(db.rows("product_deliveries")).toEqual([]);

    expect(await deliver(paid("cs_live_cover_1", "cover_letter"))).toBe(200);
    expect(db.rows("used_stripe_sessions")).toHaveLength(1);
    expect(db.rows("product_deliveries")[0]).toMatchObject({ stripe_session_id: "cs_live_cover_1", metadata: { resume_session_id: TEMP_ID } });
    expect(resumesRead).toEqual([TEMP_ID]);
  });

  it("a scan pack, which needs no résumé, is delivered whatever the reference read did", async () => {
    db.faults.push({ table: CHECKOUT_RESUME_TABLE, op: "select", error: READ_TIMEOUT });
    expect(await deliver(paid("cs_live_pack_2", "scan_pack"))).toBe(200);
    expect(db.rows("used_stripe_sessions")).toHaveLength(1);
    expect(db.rows("product_deliveries")).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------
// verify-product-purchase, run.
// ---------------------------------------------------------------------------
describe("the success page's verifier answers try again, never no résumé", () => {
  let verify: EdgeHandler;
  const fake = new FakeDb({ used_stripe_sessions: ["session_id"] });

  beforeAll(async () => {
    const g = globalThis as Record<string, unknown>;
    const env: Record<string, string> = {
      STRIPE_SECRET_KEY: "sk_test_harness", SUPABASE_URL: "https://harness.supabase.co",
      SUPABASE_SERVICE_ROLE_KEY: "service_harness", SUPABASE_ANON_KEY: "anon_harness", LOVABLE_API_KEY: "lov_harness",
    };
    g.Deno = { env: { get: (k: string) => env[k] } };
    g.__refVerifyDb = fake;
    verify = await loadEdgeHandler("verify-product-purchase", {
      "https://deno.land/std@0.190.0/http/server.ts": "export function serve(h) { globalThis.__edgeHandler = h; }",
      "https://esm.sh/stripe@18.5.0": "export default class Stripe { constructor() { this.checkout = { sessions: { retrieve: async () => globalThis.__refVerifySession } }; } }",
      "https://esm.sh/@supabase/supabase-js@2": "export const createClient = () => globalThis.__refVerifyDb;",
    });
  }, 120_000);

  beforeEach(() => {
    fake.tables = {};
    fake.faults = [];
    fake.rpcs = { check_rate_limit: () => ({ data: true, error: null }) };
  });

  const post = async (sessionId: string) => verify(new Request("https://harness.supabase.co/functions/v1/verify-product-purchase", {
    method: "POST",
    headers: { "content-type": "application/json", "cf-connecting-ip": "198.51.100.72" },
    body: JSON.stringify({ sessionId }),
  }));

  it("a cover letter whose reference read timed out is a retryable 503, and nothing is claimed", async () => {
    (globalThis as Record<string, unknown>).__refVerifySession = {
      id: "cs_live_verify_cover", payment_status: "paid", mode: "payment", amount_total: 400,
      metadata: { product_type: "cover_letter" }, customer_details: { email: "buyer@example.com" },
    };
    fake.faults.push({ table: CHECKOUT_RESUME_TABLE, op: "select", error: READ_TIMEOUT });

    const res = await post("cs_live_verify_cover");

    expect(res.status).toBe(503);
    expect(res.headers.get("retry-after")).toBe("5");
    expect(await res.json()).toMatchObject({ retryable: true });
    expect(fake.rows("used_stripe_sessions")).toEqual([]);
  });
});
