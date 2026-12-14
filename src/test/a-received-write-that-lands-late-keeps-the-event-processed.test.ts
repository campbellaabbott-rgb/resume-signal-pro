// @vitest-environment node
/**
 * A 'RECEIVED' WRITE THAT LANDS LATE KEEPS THE EVENT PROCESSED (bug round of
 * 2026-11-19, payments-webhook lane: S11-080).
 *
 * WHAT WAS WRONG. stripe-webhook logs each event twice through
 * log_webhook_event: 'received' (processed false, with the payload) as it
 * starts and 'completed' (processed true, no payload) as it ends. The received
 * write went out in the background and raced the completion; the function's
 * conflict arm (20251223224123) wrote whatever landed last and never the
 * payload. A received write landing second marked a finished event
 * unprocessed, and a completion landing first left the event with no payload.
 * A redelivery's received write did the same to an event finished earlier.
 *
 * NOW. The webhook waits for the received write before it does the work, and
 * the database keeps processed and the first payload whatever order two
 * writes arrive in (20261207121000, run here in pglite with its self-checks).
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { PGlite } from "@electric-sql/pglite";
import { agentDb } from "./helpers/agent-db";
import { FakeDb, loadEdgeHandler, type EdgeHandler } from "./helpers/edge-harness";

vi.setConfig({ testTimeout: 60_000, hookTimeout: 240_000 });

const MIG = (f: string) => readFileSync(resolve(__dirname, "../../supabase/migrations", f), "utf8");

describe("the database keeps a finished event finished (20261207121000)", () => {
  let db: PGlite;
  beforeAll(async () => {
    db = await agentDb({
      seed: `
        CREATE TABLE public.webhook_events (
          id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
          created_at timestamptz NOT NULL DEFAULT now(),
          event_type text NOT NULL, event_id text NOT NULL UNIQUE, payload jsonb,
          processed boolean DEFAULT false, processing_error text, processing_time_ms integer);
        ALTER TABLE public.webhook_events ENABLE ROW LEVEL SECURITY;
        CREATE POLICY "Service role only" ON public.webhook_events FOR ALL USING (false) WITH CHECK (false);`,
    });
    await db.exec(MIG("20261207121000_a_received_write_that_lands_late_cannot_unprocess_a_webhook_event.sql"));
  }, 240_000);
  afterAll(async () => { await db?.close(); });

  const log = (id: string, payload: string | null, processed: boolean, error: string | null = null, ms: number | null = null) =>
    db.query(`SELECT public.log_webhook_event('charge.refunded', $1, $2::jsonb, $3, $4, $5)`, [id, payload, processed, error, ms]);
  const row = async (id: string) =>
    (await db.query<{ processed: boolean; payload: { id?: string } | null; processing_error: string | null; processing_time_ms: number | null }>(
      `SELECT processed, payload, processing_error, processing_time_ms FROM public.webhook_events WHERE event_id = $1`, [id])).rows[0];

  it("a received write landing after the completion keeps processed true and adds its payload", async () => {
    await log("evt_late_1", null, true, null, 12);
    await log("evt_late_1", '{"id":"ch_1"}', false);
    expect(await row("evt_late_1")).toEqual({ processed: true, payload: { id: "ch_1" }, processing_error: null, processing_time_ms: 12 });
  });

  it("a redelivery's received write changes nothing an earlier delivery finished", async () => {
    await log("evt_again_2", '{"id":"ch_first"}', false);
    await log("evt_again_2", null, true, "payment_revoke: connection reset", 40);
    await log("evt_again_2", '{"id":"ch_second"}', false);
    expect(await row("evt_again_2")).toEqual({
      processed: true, payload: { id: "ch_first" }, processing_error: "payment_revoke: connection reset", processing_time_ms: 40,
    });
  });

  it("a later completion still records its own error and time", async () => {
    await log("evt_redone_3", '{"id":"ch_3"}', false);
    await log("evt_redone_3", null, true, "first try failed", 5);
    await log("evt_redone_3", null, true, null, 9);
    expect(await row("evt_redone_3")).toMatchObject({ processed: true, processing_error: null, processing_time_ms: 9 });
  });

  it("one signature, not a definer, and only the service can run it", async () => {
    const r = (await db.query<{ n: number; definer: boolean; client: boolean; service: boolean }>(`
      SELECT count(*) OVER ()::int AS n, p.prosecdef AS definer,
             has_function_privilege('anon', p.oid, 'EXECUTE') OR has_function_privilege('authenticated', p.oid, 'EXECUTE') AS client,
             has_function_privilege('service_role', p.oid, 'EXECUTE') AS service
        FROM pg_proc p JOIN pg_namespace ns ON ns.oid = p.pronamespace
       WHERE ns.nspname = 'public' AND p.proname = 'log_webhook_event'`)).rows;
    expect(r).toEqual([{ n: 1, definer: false, client: false, service: true }]);
  });
});

describe("the webhook writes 'received' before it does the work", () => {
  let handler: EdgeHandler;
  const pending: Promise<unknown>[] = [];
  const fake = new FakeDb({ used_stripe_sessions: ["session_id"] });
  let order: string[] = [];

  beforeAll(async () => {
    const g = globalThis as Record<string, unknown>;
    const env: Record<string, string> = {
      STRIPE_WEBHOOK_SECRET: "whsec_harness", STRIPE_SECRET_KEY: "sk_test_harness", SUPABASE_URL: "https://harness.supabase.co",
      SUPABASE_SERVICE_ROLE_KEY: "service_harness", SUPABASE_ANON_KEY: "anon_harness",
    };
    g.Deno = { env: { get: (k: string) => env[k] } };
    g.EdgeRuntime = { waitUntil: (p: Promise<unknown>) => { pending.push(Promise.resolve(p).catch(() => undefined)); } };
    g.__lateDb = fake;
    g.fetch = async () => new Response(JSON.stringify({ success: true }), { status: 200 });
    handler = await loadEdgeHandler("stripe-webhook", {
      "https://deno.land/std@0.190.0/http/server.ts": "export function serve(h) { globalThis.__edgeHandler = h; }",
      "https://esm.sh/stripe@18.5.0": `export default class Stripe { constructor() {
        this.webhooks = { constructEventAsync: async (body) => JSON.parse(body) };
        this.checkout = { sessions: { list: async () => ({ data: [], has_more: false }), listLineItems: async () => ({ data: [] }) } };
        this.customers = { list: async () => ({ data: [], has_more: false }) };
        this.subscriptions = { list: async () => ({ data: [], has_more: false }), search: async () => ({ data: [], has_more: false }) };
      } }`,
      "https://esm.sh/@supabase/supabase-js@2": "export const createClient = () => globalThis.__lateDb; export class SupabaseClient {}",
      "https://esm.sh/resend@2.0.0": `export class Resend { constructor() { this.emails = { send: async () => ({ data: { id: "re_1" }, error: null }) }; } }`,
    });
  }, 120_000);

  beforeEach(() => {
    fake.tables = {};
    fake.writes = [];
    order = [];
    fake.rpcs = {
      // The received write is slow, as a cold connection is.
      log_webhook_event: async (a) => {
        if (a.p_processed === false) {
          await new Promise((r) => setTimeout(r, 30));
          order.push("received");
        } else {
          order.push("completed");
        }
        return { data: null, error: null };
      },
      check_rate_limit: () => ({ data: true, error: null }),
      mail_door_take: () => ({ data: true, error: null }),
      track_ab_event_optimized: () => ({ data: { success: true }, error: null }),
      add_scan_credits: () => { order.push("credited"); return { data: null, error: null }; },
      save_purchased_content: () => ({ data: null, error: null }),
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

  it("the received row is written before the sale is delivered, and the completion after", async () => {
    expect(await deliver(pack("cs_live_late_1"))).toBe(200);
    expect(order).toEqual(["received", "credited", "completed"]);
  });

  it("a received write that fails, or throws, never stops the sale", async () => {
    fake.rpcs.log_webhook_event = (a) => (a.p_processed === false ? { data: null, error: { message: "connection reset" } } : { data: null, error: null });
    expect(await deliver(pack("cs_live_late_2"))).toBe(200);
    fake.rpcs.log_webhook_event = (a) => { if (a.p_processed === false) throw new Error("socket closed"); return { data: null, error: null }; };
    expect(await deliver(pack("cs_live_late_3"))).toBe(200);
    expect(order).toEqual(["credited", "credited"]);
    expect(fake.rows("product_deliveries")).toHaveLength(2);
  });
});
