// @vitest-environment node
//
// Node, not jsdom: the webhook is bundled with esbuild and its SQL runs in
// pglite.
/**
 * A REFUND TAKES BACK ONLY WHAT THAT PAYMENT BOUGHT (bug round of 2026-11-19,
 * payments-webhook lane: S9-026, S9-027).
 *
 * WHAT WAS WRONG (payment_revoke, 20261008131000).
 *   S9-027  a refunded scan pack took least(bought, pool) out of the pool,
 *           never reading what that pack had spent: a buyer who spent pack A
 *           to the last credit lost pack B's credits when A was refunded.
 *   S9-026  a refunded subscription payment revoked every grant the account
 *           minted since it, with no end and of either plan: refunding month
 *           1 took back month 2's grants, and the $99 plan's refund took the
 *           $45 plan's.
 *
 * Held on the shipped stripe-webhook, Stripe faked, calling the real
 * payment_revoke of 20261121120000 in pglite (its own self-checks run here
 * too), and on the function's catalogue.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { PGlite } from "@electric-sql/pglite";
import { loadEdgeHandler, type EdgeHandler } from "./helpers/edge-harness";
import { agentDb } from "./helpers/agent-db";
import { PgSupabase } from "./helpers/pglite-supabase";

vi.setConfig({ testTimeout: 60_000, hookTimeout: 240_000 });

const MIG = (f: string) => readFileSync(resolve(__dirname, "../../supabase/migrations", f), "utf8");
const MEMBER = "00000000-0000-4000-8000-00000000f901";

const STAND_INS = `
  CREATE TABLE public.pro_subscribers (
    email text PRIMARY KEY, stripe_customer_id text, status text NOT NULL DEFAULT 'inactive',
    current_period_end timestamptz, updated_at timestamptz NOT NULL DEFAULT now());
  CREATE TABLE public.pro_grants (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), email text NOT NULL, product_id text NOT NULL,
    product_type text, product_name text, credits integer, resume_session_id text, job_title text,
    job_company text, language text, consumed_at timestamptz, created_at timestamptz NOT NULL DEFAULT now());
  CREATE TABLE public.user_scan_credits (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), email text NOT NULL UNIQUE,
    credits_remaining integer NOT NULL DEFAULT 0, total_credits_purchased integer NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
  CREATE TABLE public.used_stripe_sessions (
    session_id text PRIMARY KEY, used_at timestamptz NOT NULL DEFAULT now(), ip_address text, product_type text);
  CREATE TABLE public.product_deliveries (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), stripe_session_id text, product_type text,
    status text NOT NULL DEFAULT 'payment_received', next_retry_at timestamptz, metadata jsonb,
    created_at timestamptz NOT NULL DEFAULT now());
  CREATE TABLE public.scan_credit_session_grants (
    session_hash text PRIMARY KEY, email text NOT NULL, product_type text NOT NULL DEFAULT '',
    credits_bought integer NOT NULL, credits_used integer NOT NULL DEFAULT 0, claimed_by uuid,
    created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
  INSERT INTO auth.users (id, email) VALUES ('${MEMBER}', 'member@example.com');
  ALTER TABLE public.agent_passes ADD COLUMN activated_via text;
`;

type World = {
  sessions: Record<string, Record<string, unknown>>;
  charges: Record<string, Record<string, unknown>>;
  invoices: Record<string, Record<string, unknown>>;
  subs: Record<string, Record<string, unknown>>;
};

const STRIPE_STUB = `
export default class Stripe {
  constructor() {
    const w = () => globalThis.__onlyThatStripe;
    this.webhooks = { constructEventAsync: async (body) => JSON.parse(body) };
    this.checkout = { sessions: { list: async ({ payment_intent }) => ({ data: payment_intent ? Object.values(w().sessions).filter((s) => s.payment_intent === payment_intent) : [] }) } };
    this.charges = { retrieve: async (id) => { const c = w().charges[id]; if (!c) throw new Error("No such charge"); return c; } };
    this.invoicePayments = { list: async () => ({ data: [] }) };
    this.invoices = { retrieve: async (id) => w().invoices[id] };
    this.subscriptions = {
      retrieve: async (id) => w().subs[id],
      cancel: async (id) => { w().subs[id].status = "canceled"; return w().subs[id]; },
    };
    this.customers = { list: async () => ({ data: [], has_more: false }), retrieve: async () => ({ deleted: true }) };
  }
}`;

const ENV: Record<string, string> = {
  STRIPE_WEBHOOK_SECRET: "whsec_harness",
  STRIPE_SECRET_KEY: "sk_test_harness",
  SUPABASE_URL: "https://harness.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "service_harness",
  SUPABASE_ANON_KEY: "anon_harness",
};

let db: PGlite;
let webhook: EdgeHandler;
let world: World;

beforeAll(async () => {
  db = await agentDb({ seed: STAND_INS });
  await db.exec(MIG("20261008130000_a_plan_is_read_by_the_account_that_bought_it_by_one_rule.sql"));
  await db.exec(MIG("20261008131000_a_refunded_payment_takes_back_what_it_bought.sql"));
  await db.exec(MIG("20261121120000_a_refund_takes_back_only_what_that_payment_bought.sql"));
  const client = new PgSupabase(db);
  const g = globalThis as Record<string, unknown>;
  g.Deno = { env: { get: (k: string) => ENV[k] }, serve: (h: unknown) => { g.__edgeHandler = h; } };
  g.EdgeRuntime = { waitUntil: (p: Promise<unknown>) => { void Promise.resolve(p).catch(() => undefined); } };
  g.fetch = async () => new Response("{}", { status: 200 });
  g.__onlyThatClient = client;
  webhook = await loadEdgeHandler("stripe-webhook", {
    "https://deno.land/std@0.190.0/http/server.ts": "export function serve(h) { globalThis.__edgeHandler = h; }",
    "https://esm.sh/stripe@18.5.0": STRIPE_STUB,
    "https://esm.sh/@supabase/supabase-js@2": "export const createClient = () => globalThis.__onlyThatClient; export class SupabaseClient {}",
    "https://esm.sh/resend@2.0.0": "export class Resend { constructor() { this.emails = { send: async () => ({ data: null, error: null }) }; } }",
  });
}, 240_000);

afterAll(async () => { await db?.close(); });

beforeEach(() => {
  world = { sessions: {}, charges: {}, invoices: {}, subs: {} };
  (globalThis as Record<string, unknown>).__onlyThatStripe = world;
});

let seq = 0;
const deliver = async (type: string, object: Record<string, unknown>) => {
  const res = await webhook(new Request("https://harness.supabase.co/functions/v1/stripe-webhook", {
    method: "POST",
    headers: { "stripe-signature": "t=1,v1=harness", "content-type": "application/json" },
    body: JSON.stringify({ id: `evt_only_${++seq}`, type, data: { object } }),
  }));
  return res.status;
};
const one = async <T = Record<string, unknown>>(sql: string): Promise<T> => (await db.query<T>(sql)).rows[0];
const pool = async (email: string) =>
  (await one<{ credits_remaining: number }>(`SELECT credits_remaining FROM public.user_scan_credits WHERE email = '${email}'`)).credits_remaining;
const hashOf = (session: string) => `encode(sha256(convert_to('${session}', 'UTF8')), 'hex')`;

/** A scan pack bought on `session` for `email`: its claim, its delivery row and, when it has one, its own grant row. */
async function pack(session: string, email: string, bought: number, used: number | null) {
  await db.exec(`
    INSERT INTO public.used_stripe_sessions (session_id, product_type) VALUES ('${session}', 'scan_pack');
    INSERT INTO public.product_deliveries (stripe_session_id, product_type, status, metadata)
      VALUES ('${session}', 'scan_pack', 'delivered', '{"credits": ${bought}}');
    ${used === null ? "" : `INSERT INTO public.scan_credit_session_grants (session_hash, email, product_type, credits_bought, credits_used)
      VALUES (${hashOf(session)}, '${email}', 'scan_pack', ${bought}, ${used});`}`);
  world.sessions[session] = {
    id: session, payment_intent: `pi_${session}`, metadata: { product_type: "scan_pack", credits: String(bought) },
    customer_details: { email },
  };
}
const refundOf = (session: string, amount = 500) => ({
  id: `ch_${session}`, payment_intent: `pi_${session}`, amount, amount_refunded: amount, refunded: true, currency: "usd", created: 1_790_000_000,
});

describe("a refunded scan pack takes back only what that pack left unspent (S9-027)", () => {
  it("refunding a pack spent to the last credit leaves the other pack's credits whole", async () => {
    await db.exec(`INSERT INTO public.user_scan_credits (email, credits_remaining, total_credits_purchased) VALUES ('two-packs@example.com', 10, 20)`);
    await pack("cs_live_pack_a", "two-packs@example.com", 10, 10);
    await pack("cs_live_pack_b", "two-packs@example.com", 10, 0);

    expect(await deliver("charge.refunded", refundOf("cs_live_pack_a"))).toBe(200);

    expect(await pool("two-packs@example.com")).toBe(10);
    expect(await one(`SELECT credits_clawed FROM public.payment_revocations WHERE payment_intent_id = 'pi_cs_live_pack_a'`)).toEqual({ credits_clawed: 0 });
    // Pack A is spent out and closed; pack B still spends.
    expect(await one(`SELECT credits_used FROM public.scan_credit_session_grants WHERE session_hash = ${hashOf("cs_live_pack_b")}`)).toEqual({ credits_used: 0 });
  });

  it("refunding a part-spent pack takes what it left, and nothing another pack still holds", async () => {
    await db.exec(`INSERT INTO public.user_scan_credits (email, credits_remaining, total_credits_purchased) VALUES ('part-spent@example.com', 16, 20)`);
    await pack("cs_live_pack_c", "part-spent@example.com", 10, 4);
    await pack("cs_live_pack_d", "part-spent@example.com", 10, 0);

    expect(await deliver("charge.refunded", refundOf("cs_live_pack_c"))).toBe(200);

    expect(await pool("part-spent@example.com")).toBe(10);
    expect(await one(`SELECT credits_clawed FROM public.payment_revocations WHERE payment_intent_id = 'pi_cs_live_pack_c'`)).toEqual({ credits_clawed: 6 });
  });

  it("a pool spent below what the other pack holds gives the other pack the benefit of the doubt", async () => {
    // 20 bought, 8 spent from the pool by a signed-in account (no pack row
    // counts those): which pack paid for them is not known, so pack E can be
    // shown to hold only what is left beyond pack F's ten.
    await db.exec(`INSERT INTO public.user_scan_credits (email, credits_remaining, total_credits_purchased) VALUES ('unattributed@example.com', 12, 20)`);
    await pack("cs_live_pack_e", "unattributed@example.com", 10, 0);
    await pack("cs_live_pack_f", "unattributed@example.com", 10, 0);

    expect(await deliver("charge.refunded", refundOf("cs_live_pack_e"))).toBe(200);

    expect(await pool("unattributed@example.com")).toBe(10);
  });

  it("a pack with no row of its own takes nothing, and the receipt says nothing proved it unspent", async () => {
    await db.exec(`INSERT INTO public.user_scan_credits (email, credits_remaining, total_credits_purchased) VALUES ('no-row@example.com', 10, 10)`);
    await pack("cs_live_pack_g", "no-row@example.com", 10, null);

    const r = await one<{ receipt: Record<string, unknown> }>(`
      SELECT public.payment_revoke('pi_cs_live_pack_g', 'refunded', 'evt_direct', 'cs_live_pack_g', 'scan_pack', 'no-row@example.com', NULL, 10, NULL, now()) AS receipt`);

    expect(await pool("no-row@example.com")).toBe(10);
    expect(r.receipt).toMatchObject({ credits_clawed: 0, credits_unproven: true, claim_revoked: true });
  });
});

describe("a refunded subscription payment takes back only its own period's grants, of its own plan (S9-026)", () => {
  const MONTH1 = Date.parse("2026-09-01T00:00:00Z") / 1000;
  const MONTH2 = Date.parse("2026-10-01T00:00:00Z") / 1000;
  const MONTH3 = Date.parse("2026-11-01T00:00:00Z") / 1000;
  const iso = (s: number) => new Date(s * 1000).toISOString();

  async function grant(email: string, at: number, tier: "pro" | "agent" | null): Promise<string> {
    return (await one<{ id: string }>(`
      INSERT INTO public.pro_grants (email, product_id, product_type, created_at, funded_tier)
      VALUES ('${email}', 'fullAnalysis', 'full_analysis', '${iso(at)}', ${tier ? `'${tier}'` : "NULL"}) RETURNING id`)).id;
  }
  const revoked = async (id: string) =>
    (await one<{ r: boolean }>(`SELECT revoked_at IS NOT NULL AS r FROM public.pro_grants WHERE id = '${id}'`)).r;

  function subscriptionRefund(tag: string, email: string, period: [number, number], unitAmount: number) {
    world.subs[`sub_${tag}`] = { id: `sub_${tag}`, status: "active", metadata: {}, items: { data: [{ price: { unit_amount: unitAmount } }] } };
    world.invoices[`in_${tag}`] = {
      id: `in_${tag}`, customer: `cus_${tag}`, customer_email: email, billing_reason: "subscription_cycle",
      parent: { subscription_details: { subscription: `sub_${tag}` } },
      lines: { data: [{ period: { start: period[0], end: period[1] } }] },
    };
    return {
      id: `ch_${tag}`, payment_intent: `pi_${tag}`, amount: unitAmount, amount_refunded: unitAmount, refunded: true,
      currency: "usd", created: period[0] + 60, invoice: `in_${tag}`, billing_details: { email },
    };
  }

  it("refunding month 1 revokes month 1's grant and leaves month 2's", async () => {
    const m1 = await grant("months@example.com", MONTH1 + 86400, null);
    const m2 = await grant("months@example.com", MONTH2 + 86400, null);

    expect(await deliver("charge.refunded", subscriptionRefund("months", "months@example.com", [MONTH1, MONTH2], 4500))).toBe(200);

    expect(await revoked(m1)).toBe(true);
    expect(await revoked(m2)).toBe(false);
    expect(await one(`SELECT grants_revoked FROM public.payment_revocations WHERE payment_intent_id = 'pi_months'`)).toEqual({ grants_revoked: 1 });
  });

  it("refunding the $99 plan's month leaves the grants the Pro plan funded in it", async () => {
    const byPro = await grant("both-plans@example.com", MONTH2 + 86400, "pro");
    const byAgent = await grant("both-plans@example.com", MONTH2 + 2 * 86400, "agent");
    const unknown = await grant("both-plans@example.com", MONTH2 + 3 * 86400, null);

    expect(await deliver("charge.refunded", subscriptionRefund("agentplan", "both-plans@example.com", [MONTH2, MONTH3], 9900))).toBe(200);

    expect(await revoked(byPro)).toBe(false);
    expect(await revoked(byAgent)).toBe(true);
    // A grant minted before the tier was stamped is read as either plan's, as before.
    expect(await revoked(unknown)).toBe(true);
  });

  it("a grant is stamped with the plan the account held when it was minted", async () => {
    await db.exec(`
      ALTER TABLE public.pro_subscribers ADD COLUMN IF NOT EXISTS user_id uuid;
      INSERT INTO public.pro_subscribers (email, status, current_period_end, user_id)
        VALUES ('member@example.com', 'active', now() + interval '20 days', '${MEMBER}')
        ON CONFLICT (email) DO UPDATE SET status = 'active', user_id = '${MEMBER}';`);
    const row = await one<{ funded_tier: string | null }>(`
      INSERT INTO public.pro_grants (email, user_id, product_id, product_type)
      VALUES ('member@example.com', '${MEMBER}', 'fullAnalysis', 'full_analysis') RETURNING funded_tier`);
    expect(row.funded_tier).toBe("pro");
  });
});

describe("the revocation is the service's alone, and one of each function remains", () => {
  it("one overload each, neither a definer, and no client role can run either", async () => {
    const rows = (await db.query<{ proname: string; n: number; definer: boolean; client: boolean; service: boolean }>(`
      SELECT p.proname, count(*) OVER (PARTITION BY p.proname)::int AS n, p.prosecdef AS definer,
             has_function_privilege('anon', p.oid, 'EXECUTE') OR has_function_privilege('authenticated', p.oid, 'EXECUTE') AS client,
             has_function_privilege('service_role', p.oid, 'EXECUTE') AS service
        FROM pg_proc p JOIN pg_namespace ns ON ns.oid = p.pronamespace
       WHERE ns.nspname = 'public' AND p.proname IN ('payment_revoke', 'payment_revoke_credits')
       ORDER BY p.proname`)).rows;
    expect(rows).toEqual([
      { proname: "payment_revoke", n: 1, definer: false, client: false, service: true },
      { proname: "payment_revoke_credits", n: 1, definer: false, client: false, service: true },
    ]);
  });

  it("the old two-argument claw-back call still resolves, and with no purchase named takes nothing", async () => {
    await db.exec(`INSERT INTO public.user_scan_credits (email, credits_remaining, total_credits_purchased) VALUES ('old-call@example.com', 7, 10)`);
    expect(await one(`SELECT public.payment_revoke_credits(p_email => 'old-call@example.com', p_credits => 5) AS took`)).toEqual({ took: 0 });
    expect(await pool("old-call@example.com")).toBe(7);
  });
});
