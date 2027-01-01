// BUY A PASS — one Stripe Checkout session for the six-hour Agent Pass.
//
// The pass is a third way to hold ONE entitlement (beside the Agent plan and
// a comp), never a fourteenth one-time SKU. So it does not go through
// create-product-checkout's PRODUCTS table: that flow takes an email from
// the request body, and a pass is bound to a USER (auth.users.id), never to
// an address. This function runs with verify_jwt (the Supabase default) and
// reads the buyer from the VERIFIED token exactly as agent-connect does —
// nothing about identity comes from the body. Applications key to
// agent_mandates.user_id and agent_queue.user_id; an email is a claim.
//
// WHAT IDENTIFIES THE PURCHASE is metadata.product_type, never the amount.
// Freelance Boost bills the same unit_amount (create-product-checkout), so an
// amount match in the webhook would be a live collision, not a hypothetical.
// The one Stripe-side price is the price_data line below, derived from the
// Deno constant; a dashboard Price object would be a second spelling no guard
// reads.
//
// TWO REFUSALS BEFORE STRIPE, both answered as JSON the page renders:
//   alreadySubscribed — an active Agent plan already includes applications,
//     and consumption never draws on a pass while a subscription is live, so
//     a subscriber's pass would buy six hours of raised quota for the full
//     price. The manual-grant guard in checkAgentByEmail is untouched.
//   alreadyLive — an open pass (unactivated or live) after the lazy close.
//     No stacking, no queueing: one open pass per user is a database fact
//     (the partial UNIQUE), and "buy again when the clock ends" costs the
//     buyer nothing.
//
// Its rate bucket is its own name through check_rate_limit, like every other
// checkout; it is NOT one of the budget-enforced front-door functions and
// never asks the cross-function budget (project_rate_budget — naming that
// gate's function even in prose makes the scope guard count this file as an
// enforcer, so it is described here, not spelled).

import Stripe from "https://esm.sh/stripe@18.5.0";
import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { checkAgentByEmail } from "../_shared/agent.ts";
import {
  PASS_APPLICATIONS,
  PASS_PRICE_CENTS,
  PASS_PRODUCT_NAME,
  PASS_PRODUCT_TYPE,
  PASS_SESSION_HOURS,
} from "../_shared/pass.ts";
import { checkoutContextFromRequest, recordCheckoutStart } from "../_shared/checkout-start.ts";
import { checkoutOrigin, euConsentAnswer, euConsentRefusal, policyMetadata, sessionPolicy } from "../_shared/checkout-policy.ts";
import { AGENT_PRODUCTS_ON_SALE } from "../_shared/apply-agent-switch.ts";
import { retiredCheckoutAnswer } from "../_shared/apply-agent-retired.ts";
import { websiteTokenRefusal } from "../_shared/checkout-buyer.ts";

// NO LONGER SOLD (owner decision 2026-10-11, the apply pivot). While
// AGENT_PRODUCTS_ON_SALE is off, every POST is answered 410 with the sentence
// from _shared/apply-agent-retired.ts, BEFORE the token check, the rate bucket
// or Stripe: a signed-out visitor is not sent to sign in to learn it is gone,
// and nothing is counted or charged. The purchase code below is unchanged and
// dormant; its tests run it with the switch stubbed on. A pass bought earlier
// still reads and repairs exactly as before (agent-pass-status and the webhook
// are untouched), so a checkout paid in the minutes around this deploy still
// becomes a pass the owner can honour or refund.

// deploy-stamp: 2026-10-11T13:00Z
// Provable from outside without a purchase: every response, the CORS
// preflight included, carries this in x-fn-build.
// The name and the build sit on separate lines, as in agent-pass-status: the
// pass guard reads a standalone number on any line naming the pass, and an
// October date carries one. 2026-10-09.62 (wave-3 fix round integration)
// sorts after every branch's string, wave3/payments-account's 2026-10-09.1
// included, which a September date could not. 2026-10-11.13: retired (wave 4).
const FN_NAME = "create-pass-checkout";
// 2026-10-11.14: apply-agent-switch.ts gained the Apply Assistant's own switch (APPLY_ASSISTANT_ON_SALE); nothing this function does changed. The retirement sentence module's header was corrected too.
// 2026-10-11.15: the retirement sentence's apply-yourself line says what the question marking does (it reads words and can miss an unusually worded question about the buyer) and asks them to read every answer before they send (wave 4 descope, 2026-10-25); nothing this function does changed.
// 2026-10-11.16: the retirement sentence's apply-yourself line says the marking can miss a question about the buyer even when it is plainly worded (the recheck of the descope, 2026-10-25); nothing this function does changed.
// 2026-10-11.17: the retirement sentence's apply-yourself line says that inside ChatGPT the AI reads the application form only for Greenhouse or Recruitee, the server's public-API pair (the second recheck of the descope, 2026-10-25); nothing else changed.
// 2026-11-03.1 (S9-001, fix/audit-rest-abuse): a connected app's token is refused with the signed-out answer before the auth server is asked.
// 2026-11-12.1 (bug round of 2026-11-08, part A, payments lane, RC-S13-063, through the shared buyer-record module): the record can carry the buyer's network key; this function still answers retired and hands it no address.
// 2026-12-27: re-stamped for the copy audit's shared changes (Terms version 2026-12-27
// accepted beside 2026-07-10; seller named, mail footer with the contact address).
const FN_BUILD = `${FN_NAME}.2026-12-27.1`;

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "x-fn-build": FN_BUILD,
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...cors } });

/**
 * The caller's address as the platform saw it: cf-connecting-ip, else the
 * LAST x-forwarded-for hop (the one the nearest proxy appended — the first
 * hop is whatever the caller wrote).
 */
function callerAddress(headers: Headers): string {
  const cf = headers.get("cf-connecting-ip")?.trim();
  if (cf) return cf;
  const hops = String(headers.get("x-forwarded-for") ?? "").split(",").map((h) => h.trim()).filter(Boolean);
  return hops.at(-1) || "unknown";
}

// deno-lint-ignore no-explicit-any
type ServiceClient = SupabaseClient<any, any, any>;

/**
 * THE SHARED LAZY CLOSE, in PostgREST's vocabulary. The SQL readers close a
 * pass whose clock or shelf has run out in one statement; PostgREST cannot
 * express the coalesce, so it is two idempotent updates: an activated pass
 * whose session ended, and an unactivated one whose shelf expired. After
 * this, "closed_at IS NULL" means genuinely open.
 */
async function lazyClosePasses(service: ServiceClient, userId: string): Promise<void> {
  const now = new Date().toISOString();
  await service.from("agent_passes")
    .update({ closed_at: now, close_reason: "session_ended" })
    .eq("user_id", userId).is("closed_at", null).not("activated_at", "is", null).lte("expires_at", now);
  await service.from("agent_passes")
    .update({ closed_at: now, close_reason: "shelf_expired" })
    .eq("user_id", userId).is("closed_at", null).is("activated_at", null).lte("shelf_expires_at", now);
}

type OpenPass = {
  activated_at: string | null;
  expires_at: string | null;
  shelf_expires_at: string;
  applications_total: number;
  applications_used: number;
  session_hours: number;
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);

  // Retired: see the note above. The body is read off a clone only for the
  // page's language; identity is never read from it.
  if (!AGENT_PRODUCTS_ON_SALE) {
    const asked = await req.clone().json().catch(() => ({}));
    const answer = retiredCheckoutAnswer("agent_pass", {
      body: asked,
      acceptLanguage: req.headers.get("accept-language"),
      origin: checkoutOrigin(req.headers.get("origin"), (k: string) => Deno.env.get(k)),
    });
    console.log("[CREATE-PASS-CHECKOUT] refused: no longer sold");
    return json(answer.body, answer.status);
  }

  // The buyer, from the VERIFIED token — the anon-key client validates the
  // JWT; the body is never consulted for identity.
  // S9-001: a token the auth server signed for a connected app (client_id,
  // role mcp_client) is not the person on the website, though /user answers for it.
  if (websiteTokenRefusal(req.headers)) {
    return json({ error: "Sign in to buy a pass — it is bound to your account, not an address." }, 401);
  }
  const authClient = createClient(
    Deno.env.get("SUPABASE_URL") ?? "",
    Deno.env.get("SUPABASE_ANON_KEY") ?? "",
    { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } },
  );
  const { data: userData, error: userErr } = await authClient.auth.getUser();
  const user = userData?.user;
  if (userErr || !user?.id || !user.email) {
    return json({ error: "Sign in to buy a pass — it is bound to your account, not an address." }, 401);
  }

  const service = createClient(
    Deno.env.get("SUPABASE_URL") ?? "",
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
    { auth: { persistSession: false } },
  );

  // Own bucket, own name. Not budget-enforced: see the header.
  const { data: allowed } = await service.rpc("check_rate_limit", {
    p_function: "create-pass-checkout",
    p_ip: callerAddress(req.headers),
    p_max_requests: 30,
    p_window_minutes: 60,
  });
  if (allowed === false) return json({ error: "Too many requests. Please try again later." }, 429);

  try {
    const stripeKey = Deno.env.get("STRIPE_SECRET_KEY");
    if (!stripeKey) throw new Error("STRIPE_SECRET_KEY is not set");
    const stripe = new Stripe(stripeKey, { apiVersion: "2025-12-15.clover" });

    // Refusal one: an active Agent plan already includes applications.
    const existing = await checkAgentByEmail(stripe, service, user.email);
    if (existing.active) {
      return json({
        alreadySubscribed: true,
        error: "Your Agent plan already includes applications — a pass would add nothing you do not already have.",
      });
    }

    // Refusal two: an open pass. Lazy-close first, so a pass whose clock ran
    // out yesterday never blocks today's purchase.
    await lazyClosePasses(service, user.id);
    const { data: openRow } = await service.from("agent_passes")
      .select("activated_at, expires_at, shelf_expires_at, applications_total, applications_used, session_hours")
      .eq("user_id", user.id).is("closed_at", null).maybeSingle();
    const open = openRow as OpenPass | null;
    if (open) {
      const applicationsLeft = Math.max(0, Number(open.applications_total) - Number(open.applications_used));
      const live = open.activated_at !== null;
      const endsAt = live ? open.expires_at : null;
      const hoursLeft = live && endsAt
        ? Math.max(0, (Date.parse(endsAt) - Date.now()) / 3_600_000)
        : Number(open.session_hours);
      const hoursText = live ? `${hoursLeft.toFixed(1)} hours` : `all ${open.session_hours} hours`;
      return json({
        alreadyLive: true,
        state: live ? "live" : "unactivated",
        hoursLeft: Number(hoursLeft.toFixed(2)),
        applicationsLeft,
        endsAt,
        shelfExpiresAt: open.shelf_expires_at,
        error: live
          ? `You already have a pass running — ${hoursText} and ${applicationsLeft} applications left. Buy another when the clock ends.`
          : `You already hold a pass that has not started — ${hoursText} and ${applicationsLeft} applications are waiting for your agent's first call. Buy another when it ends.`,
      });
    }

    // The Terms shown, the referral (recorded at $0: the pass earns no
    // commission), the EU/UK waiver while that switch is on. Read off a clone:
    // identity is still only the verified token above.
    const body = await req.clone().json().catch(() => ({}));
    const env = (k: string) => Deno.env.get(k);
    const consentMissing = euConsentRefusal(env, "payment", body);
    if (consentMissing) return json(euConsentAnswer(consentMissing), 400);
    const policy = policyMetadata(body, env);
    // Only our own hosts get the buyer back (S8-060).
    const origin = checkoutOrigin(req.headers.get("origin"), env);
    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      customer_email: user.email,
      // The buyer's id rides in BOTH places Stripe carries it, so the webhook
      // can bind the pass to the account whichever one it reads.
      client_reference_id: user.id,
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: "usd",
            unit_amount: PASS_PRICE_CENTS,
            product_data: {
              name: PASS_PRODUCT_NAME,
              description:
                `${PASS_SESSION_HOURS} hours with your own AI agent on the board and up to ${PASS_APPLICATIONS} applications requested through it. ` +
                "The clock starts at your agent's first call, not at purchase. Never renews.",
            },
          },
        },
      ],
      metadata: {
        product_type: PASS_PRODUCT_TYPE,
        product_name: PASS_PRODUCT_NAME,
        user_id: user.id,
        customer_email: user.email,
        ...policy,
      },
      // The post-purchase page repairs a late webhook from this session id
      // (agent-pass-status), then hands the buyer the connect block for their
      // host. The placeholder is Stripe's, verbatim.
      success_url: `${origin}/agents/pass?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/agents?pass=cancelled`,
      allow_promotion_codes: true,
      // The receipt to the account's address; tax only with the EU/UK switch on.
      ...sessionPolicy({ mode: "payment", env, receiptEmail: user.email }),
    });

    // The start is on record before the browser has the url, so no
    // navigation can race it; keyed on the session id, so a second checkout
    // is a second row. Never blocks the purchase. The analytics context is
    // read off a clone of the body by the shared reader -- the buyer is
    // still the verified token above, and nothing here is identity.
    await recordCheckoutStart(service, {
      stripeSessionId: session.id,
      checkoutFunction: "create-pass-checkout",
      productType: PASS_PRODUCT_TYPE,
      productId: null,
      amountCents: session.amount_total,
      currency: session.currency,
      mode: session.mode,
      context: await checkoutContextFromRequest(req),
      metadata: { planCents: PASS_PRICE_CENTS, termsVersion: policy.terms_version || null, referral: !!policy.referral_code, withdrawalWaiver: policy.withdrawal_waiver ?? null },
    });

    console.log(`[CREATE-PASS-CHECKOUT] Session ${session.id} created for user ${user.id}`);
    return json({ url: session.url, sessionId: session.id });
  } catch (error) {
    console.error("[CREATE-PASS-CHECKOUT] Error:", error instanceof Error ? error.message : error);
    return json({ error: "Failed to create checkout. Please try again." }, 500);
  }
});
