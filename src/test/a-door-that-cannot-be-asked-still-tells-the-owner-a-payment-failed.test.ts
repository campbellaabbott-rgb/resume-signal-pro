// @vitest-environment node
/**
 * A DOOR THAT CANNOT BE ASKED STILL TELLS THE OWNER A PAYMENT FAILED (bug
 * round of 2026-11-19, payments-webhook lane: AR-02).
 *
 * WHAT WAS WRONG. A decline's mail to the owner passes two doors
 * (mail_door_take): once per payment, then ten an hour (S13-059). When
 * either door answered an error or threw (the database busy at the moment a
 * card was declined), sendFailureAlertBackground sent nothing: the owner
 * never heard of that decline, though the row was recorded. The other doors
 * in the webhook (recordDeclineOnce, sessionDoor) already treat a door that
 * cannot be asked as go-ahead.
 *
 * NOW. Only a real answer holds the mail back: the payment's door saying it
 * was mailed already, or the hour's ceiling saying ten went out. An error or
 * a throw from either sends the mail. Run on the shipped webhook with Stripe,
 * Resend and the database faked.
 */
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { FakeDb, loadEdgeHandler, type EdgeHandler } from "./helpers/edge-harness";

const STUBS: Record<string, string> = {
  "https://deno.land/std@0.190.0/http/server.ts": "export function serve(h) { globalThis.__edgeHandler = h; }",
  "https://esm.sh/stripe@18.5.0": `export default class Stripe { constructor() {
    this.webhooks = { constructEventAsync: async (body) => JSON.parse(body) };
    this.checkout = { sessions: { list: async () => ({ data: [] }) } };
    this.customers = { retrieve: async () => ({ id: "cus_1", email: "buyer@example.com" }), list: async () => ({ data: [] }) };
    this.subscriptions = { list: async () => ({ data: [] }) };
    this.charges = { list: async () => ({ data: [] }) };
  } }`,
  "https://esm.sh/@supabase/supabase-js@2": "export const createClient = () => globalThis.__doorDb; export class SupabaseClient {}",
  "https://esm.sh/resend@2.0.0": `export class Resend { constructor() { this.emails = { send: async (m) => {
    globalThis.__doorMail.push(m);
    return { data: { id: "re_1" }, error: null };
  } }; } }`,
};

let handler: EdgeHandler;
const pending: Promise<unknown>[] = [];
const mail: Array<{ subject: string }> = [];
const db = new FakeDb({ used_stripe_sessions: ["session_id"] });

/** mail_door_take as 20261004100000 counts it. */
const countingDoor: FakeDb["rpcs"][string] = (a) => {
  const rows = db.rows("mail_door_counts");
  const row = rows.find((r) => r.door === a.p_door && r.bucket === a.p_bucket);
  if (!row) { rows.push({ door: a.p_door, bucket: a.p_bucket, hits: 1 }); return { data: true, error: null }; }
  if (Number(row.hits) >= Number(a.p_max)) return { data: false, error: null };
  row.hits = Number(row.hits) + 1;
  return { data: true, error: null };
};
/** A door that answers like countingDoor, except the named one, which fails as `how`. */
const failing = (door: string, how: "error" | "throw"): FakeDb["rpcs"][string] => (a) => {
  if (a.p_door === door) {
    if (how === "throw") throw new Error("socket closed");
    return { data: null, error: { message: "canceling statement due to statement timeout" } };
  }
  return countingDoor(a);
};

beforeAll(async () => {
  const g = globalThis as Record<string, unknown>;
  const env: Record<string, string> = {
    STRIPE_WEBHOOK_SECRET: "whsec_harness", STRIPE_SECRET_KEY: "sk_test_harness", SUPABASE_URL: "https://harness.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "service_harness", SUPABASE_ANON_KEY: "anon_harness", RESEND_API_KEY: "re_harness", ADMIN_EMAIL: "owner@example.com",
  };
  g.Deno = { env: { get: (k: string) => env[k] } };
  g.EdgeRuntime = { waitUntil: (p: Promise<unknown>) => { pending.push(Promise.resolve(p).catch(() => undefined)); } };
  g.__doorDb = db;
  g.__doorMail = mail;
  g.fetch = async () => new Response(JSON.stringify({ success: true, data: {} }), { status: 200 });
  handler = await loadEdgeHandler("stripe-webhook", STUBS);
}, 120_000);

beforeEach(() => {
  db.tables = {};
  db.writes = [];
  mail.length = 0;
  db.rpcs = {
    mail_door_take: countingDoor,
    log_webhook_event: () => ({ data: null, error: null }),
    check_rate_limit: () => ({ data: true, error: null }),
  };
});

async function deliver(type: string, object: Record<string, unknown>) {
  const res = await handler(new Request("https://harness.supabase.co/functions/v1/stripe-webhook", {
    method: "POST",
    headers: { "content-type": "application/json", "stripe-signature": "t=1,v1=harness" },
    body: JSON.stringify({ id: `evt_${type}_${String(object.id)}`, type, data: { object } }),
  }));
  while (pending.length) await pending.shift();
  return res.status;
}
const declined = (pi: string) => ({
  id: pi, amount: 500, currency: "usd", receipt_email: "buyer@example.com",
  last_payment_error: { code: "card_declined", message: "Your card was declined.", decline_code: "generic_decline" },
});
const failureMails = () => mail.filter((m) => /Payment Failed/.test(m.subject));

describe("a door that cannot be asked sends the notice (AR-02)", () => {
  it("the payment's door answering an error still mails the owner once", async () => {
    db.rpcs.mail_door_take = failing("owner-alert:payment-failed", "error");
    expect(await deliver("payment_intent.payment_failed", declined("pi_door_error_1"))).toBe(200);
    expect(failureMails()).toHaveLength(1);
    expect(db.rows("payment_failures")).toHaveLength(1);
  });

  it("the payment's door throwing still mails the owner once", async () => {
    db.rpcs.mail_door_take = failing("owner-alert:payment-failed", "throw");
    await deliver("payment_intent.payment_failed", declined("pi_door_throw_2"));
    expect(failureMails()).toHaveLength(1);
  });

  it("the hour's ceiling answering an error still mails the owner once", async () => {
    db.rpcs.mail_door_take = failing("owner-alert:payment-failed:hour", "error");
    await deliver("payment_intent.payment_failed", declined("pi_hour_error_3"));
    expect(failureMails()).toHaveLength(1);
  });

  it("the hour's ceiling throwing still mails the owner once", async () => {
    db.rpcs.mail_door_take = failing("owner-alert:payment-failed:hour", "throw");
    await deliver("payment_intent.payment_failed", declined("pi_hour_throw_4"));
    expect(failureMails()).toHaveLength(1);
  });
});

describe("a real answer still holds the mail back", () => {
  it("a real repeat of a payment already mailed sends none", async () => {
    await deliver("payment_intent.payment_failed", declined("pi_repeat_5"));
    mail.length = 0;
    await deliver("payment_intent.payment_failed", declined("pi_repeat_5"));
    expect(failureMails()).toEqual([]);
  });

  it("a full hour's ceiling sends none", async () => {
    db.rows("mail_door_counts").push({ door: "owner-alert:payment-failed:hour", bucket: "all", hits: 10 });
    await deliver("payment_intent.payment_failed", declined("pi_full_hour_6"));
    expect(failureMails()).toEqual([]);
    expect(db.rows("payment_failures")).toHaveLength(1);
  });
});
