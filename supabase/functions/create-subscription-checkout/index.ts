// deploy-stamp: 2026-10-09T18:00Z
// Creates a Stripe Checkout session for Resume Booster Pro — $45/month: the
// writing tools, the $5 Full Analysis included and no daily cap on scans
// (owner decision 2026-10-17; the list is _shared/pro-perks.ts, which the
// pages read too). Uses inline recurring price_data so no Price object needs
// to exist in the Stripe dashboard.
//
// RENEWS ONLY WITH THE BUYER'S OWN TICK (owner decision 2026-10-17;
// California's automatic renewal law as amended by AB 2863): a body without
// autoRenewConsent is a 400 before Stripe is asked anything, and the consent
// is recorded (wording version, Terms version, time) in
// pro_auto_renew_consents and on the session and the subscription
// (create-subscription-checkout/auto-renew-consent.ts).
//
// SIGNED-IN CALLERS ONLY, for their own address (2026-10-04 completeness
// review). It used to take any address from the body and answer
// {alreadySubscribed: true} when that address paid us -- a subscription
// oracle for strangers that spent unmetered Stripe calls on every guess. The
// double-billing guard needs that lookup, and a lookup may only be answered
// about the caller, so the caller must be known: the page sends a signed-out
// visitor to sign in first (the success page, /account, needs an account
// anyway, and so does cancelling). Rate-limited per network address.
//
// THE GUARD (platform sweep L6-06): a plan that owes money (past_due,
// unpaid...) answers needsPaymentUpdate -- the fix is the card, not a second
// subscription that bills beside the first once Stripe's retry succeeds. A
// new subscription is billed to the Stripe customer the address already has,
// so the portal can see everything it pays for (L6-05).
//
// AND THE PLAN BELONGS TO THE ACCOUNT THAT BOUGHT IT (wave 2, L6-08). The
// buyer's user id rides the session (client_reference_id, metadata) and the
// subscription itself (subscription_data.metadata.user_id); checkProByEmail,
// which the webhook runs on purchase, copies it onto pro_subscribers.user_id,
// and every gate reads the plan by that id (pro_entitlement_rows). An address
// is a claim a password sign-up can make. NO TRIAL is offered here, so the
// one-trial rule of create-agent-checkout has nothing to guard.

import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import Stripe from "https://esm.sh/stripe@18.5.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";
import { accountSubscriptionStanding, PRO_PRICE_CENTS, PRO_PRODUCT_NAME } from "../_shared/pro.ts";
import { manualAgentGrant } from "../_shared/agent.ts";
import { checkoutVerdict, verdictBody } from "../_shared/subscription-standing.ts";
import { signedInUser } from "../_shared/signed-in-email.ts";
import { clientAddressOr } from "../_shared/client-address.ts";
import { checkoutContextOf, recordCheckoutStart } from "../_shared/checkout-start.ts";
import { checkoutLanguageOf, checkoutOrigin, euConsentAnswer, euConsentRefusal, policyMetadata, renewalTerms, sessionPolicy } from "../_shared/checkout-policy.ts";
import { reusableCustomer } from "./customer-ownership.ts";
import { recordCheckoutBuyer, refusedCallerBody, websiteTokenRefusal } from "../_shared/checkout-buyer.ts";
import { PRO_FIRST_MONTH_MARKER, withReferralCommission } from "../_shared/affiliate-commission.ts";
import { autoRenewConsentOf, autoRenewMetadata, autoRenewRefusal, recordAutoRenewConsent } from "./auto-renew-consent.ts";
import { proStripeDescription } from "../_shared/pro-perks.ts";

// Provable from outside without a purchase: every response, the CORS
// preflight included, carries this in x-fn-build.
// 2026-10-11.23 (wave 4 round 2, checkout-catalogue): a buyer in the EU, the
// EEA or the UK is refused while the EU/UK switch is off; the address's
// existing Stripe customer is reused only when this account provably owns it
// (S12-099); Pro's Stripe description says what Pro is since the product line
// (no cut product named); a referral earns the flat first-month commission;
// the account is written to checkout_buyers; the billing address is collected;
// a connected app's token, or one issued for another audience, is refused
// with a 401 (critical-path CP-D).
// Owner decisions 2026-10-17, same build: the automatic-renewal box (400
// without it, recorded with it), a buyer in India refused with the EU, the
// EEA and the UK, and Pro's description read from the one list the pages
// read.
// Homepage switch-over (home-pricing, 2026-10-26.1 on hp/switch-over): that
// list's writing-tools line says "packages", the owner's noun, as the pages
// and the server's allowance do, so Pro's Stripe description says it too.
// 2026-10-27.1 (sales stay on, owner 2026-10-27): Pro is sold whether or not
// the seller's name and address are filled in, as on main.
// 2026-10-31.1 (owner 2026-10-27, on the EU, the EEA, the UK and India: "keep
// selling as today"): nobody is refused for where they are. A buyer there
// subscribes as on main: no time zone, country header or address lookup
// refuses a plan, and the session asks for a billing address only with the
// EU/UK switch on, as sessionPolicy always did.
// 2026-10-31.2 (land/all carries the homepage switch-over): 2026-10-31.1's
// code with the switch-over's "packages" line in Pro's Stripe description;
// neither branch's build, and nothing else changed.
// 2026-11-03.1 (S9-001, fix/audit-rest-abuse): _shared/checkout-buyer.ts and _shared/signed-in-email.ts refuse a connected app's token whatever role it names (the access-token hook gives it role mcp_client).
// 2026-11-10.1 (hotfix lane pro, sweep S14: M-S14-002, M-S14-006): the
// double-billing guard reads the plans of the Stripe customers this account's
// own rows name as well as its address's, so a member whose billing email
// changed in Stripe's portal, or whose sign-in email changed here, is pointed
// to the plan they have instead of sold a second one. Who a new plan is
// billed to is unchanged, and a customer that cannot be read refuses nothing.
// 2026-11-10.2 (cost wave, lane ci-edge, cost audit 2026-11-08 Do first #10): the CORS answer says Access-Control-Max-Age 7200, so a browser asks the preflight once per two hours instead of before every call.
// 2026-11-12.1 (bug round of 2026-11-08, part A, payments lane, S14X-076, S14X-079, RC-S13-063): a Pro checkout page lasts thirty minutes and closes the account's older open one, the Stripe description names the Full Analysis cap, and the buyer's network key is recorded.
// 2026-12-27: re-stamped for the copy audit's shared changes (Terms version 2026-12-27
// accepted beside 2026-07-10; seller named, mail footer with the contact address).
// create-subscription-checkout.2027-01-01.1 (job-board .135 upload room): auto-renew-consent.ts and customer-ownership.ts moved from _shared into this folder, the only function
// importing them; code unchanged. Lovable uploads job-board with the whole of _shared.
const FN_BUILD = "create-subscription-checkout.2027-01-01.1";

/** What Stripe's page and receipts say Pro is: the Pro card's own items (_shared/pro-perks.ts), as sentences. */
export const PRO_STRIPE_DESCRIPTION = proStripeDescription();

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Max-Age": "7200",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Expose-Headers": "x-fn-build",
  "x-fn-build": FN_BUILD,
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

/** A Pro checkout page stays open thirty minutes (Stripe's shortest), not a day (S14X-076). */
const PRO_CHECKOUT_OPEN_SECONDS = 30 * 60;

/**
 * THE ACCOUNT'S EARLIER PRO CHECKOUTS ARE CLOSED BEFORE A NEW ONE (S14X-076).
 * A second tab or a reload left a day-long session open, and paying both sold
 * two plans. Every session this account started in the last day is expired;
 * Stripe refuses one that is no longer open, which is ignored. Best-effort.
 */
// deno-lint-ignore no-explicit-any
async function expireOpenProCheckouts(stripe: Stripe, db: { from: (t: string) => any }, userId: string): Promise<void> {
  try {
    const { data } = await db.from("checkout_buyers").select("stripe_session_id")
      .eq("user_id", userId).eq("checkout_function", "create-subscription-checkout")
      .gt("created_at", new Date(Date.now() - 86_400_000).toISOString()).limit(5);
    await Promise.allSettled((Array.isArray(data) ? data : []).map((r: { stripe_session_id: string }) => stripe.checkout.sessions.expire(r.stripe_session_id)));
  } catch (_) { /* a stale tab is never a reason to refuse a sale */ }
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
      { auth: { persistSession: false } },
    );

    // Fail open on a counter error (a checkout is revenue); only an explicit
    // "no" refuses.
    const { data: allowed } = await supabase.rpc("check_rate_limit", {
      p_function: "create-subscription-checkout",
      p_ip: clientAddressOr(req.headers),
      p_max_requests: 20,
      p_window_minutes: 60,
    });
    if (allowed === false) return json({ error: "Too many requests. Please try again later." }, 429);

    // A connected app's token (or one issued for another audience) is not
    // the person on the website, and a plan it bought would be theirs.
    const notWebsite = websiteTokenRefusal(req.headers);
    if (notWebsite) return json(refusedCallerBody(notWebsite), 401);
    const body = await req.json().catch(() => ({}));
    const buyer = await signedInUser(supabase.auth, req.headers, Deno.env.get("SUPABASE_ANON_KEY") ?? "");
    const email = buyer?.email ?? null;
    if (!buyer?.id || !email) {
      return json({ error: "Sign in to subscribe, so the plan is attached to your account.", signInRequired: true }, 401);
    }
    const env = (k: string) => Deno.env.get(k);
    // The EU/UK switch, off by default: with it on, the buyer must have asked
    // for the service to start inside the withdrawal period.
    const consentMissing = euConsentRefusal(env, "subscription", body);
    if (consentMissing) return json(euConsentAnswer(consentMissing), 400);

    // THE BUYER'S OWN TICK ON THE AUTOMATIC-RENEWAL BOX, before Stripe.
    if (!autoRenewConsentOf(body)) {
      const answer = autoRenewRefusal({ body, acceptLanguage: req.headers.get("accept-language") });
      console.log("[CREATE-SUBSCRIPTION-CHECKOUT] refused: auto_renew_consent_required");
      return json(answer.body, answer.status);
    }
    const consentedAt = new Date().toISOString();

    // An account granted the agent by hand already has Pro (the agent includes it).
    if (await manualAgentGrant(supabase, email)) return json({ alreadySubscribed: true, tier: "agent" });

    const stripeKey = Deno.env.get("STRIPE_SECRET_KEY");
    if (!stripeKey) throw new Error("STRIPE_SECRET_KEY is not set");
    const stripe = new Stripe(stripeKey, { apiVersion: "2025-12-15.clover" });

    // Don't double-bill: a live plan, or one that owes money, is answered
    // before Stripe is asked for anything new. The account's own plans count
    // wherever their billing address now is (S14).
    const standing = await accountSubscriptionStanding(stripe, supabase, { id: buyer.id, email });
    const verdict = checkoutVerdict(standing, "pro");
    if (verdict.kind !== "proceed") return json(verdictBody(verdict));

    // Only our own hosts get the buyer back (S8-060); a forged Origin gets the site.
    const origin = checkoutOrigin(req.headers.get("origin"), env);
    // A referred customer's first paid Pro month is the one sale an affiliate
    // earns on (_shared/affiliate-commission.ts): Pro sells no trial, so this
    // session is that month. The rule's name and its amount are stamped over
    // policyMetadata's "none".
    const policy = withReferralCommission(policyMetadata(body, env), PRO_FIRST_MONTH_MARKER);
    // THE ADDRESS'S STRIPE CUSTOMER ONLY IF THIS ACCOUNT OWNS IT (S12-099): a
    // password sign-up on a former customer's address must not have its plan
    // billed to that customer and see their invoices in the portal.
    const reuseCustomerId = await reusableCustomer(supabase, { id: buyer.id, email }, standing.reuseCustomerId);
    // The buyer's user id ON THE SUBSCRIPTION: the copy checkProByEmail reads
    // to bind pro_subscribers.user_id, on every later refresh.
    // The service-start request (EU/UK switch) rides on the plan too: a
    // withdrawal reads it there to know whether the days provided may be kept.
    // The renewal consent rides on the plan too, for its whole life.
    await expireOpenProCheckouts(stripe, supabase, buyer.id);
    const expiresAt = Math.floor(Date.now() / 1000) + PRO_CHECKOUT_OPEN_SECONDS;
    const subscriptionBuyer = {
      user_id: buyer.id,
      ...(policy.service_start_consent ? { service_start_consent: policy.service_start_consent } : {}),
      ...autoRenewMetadata(consentedAt),
    };
    const session = await stripe.checkout.sessions.create({
      ...(reuseCustomerId ? { customer: reuseCustomerId } : { customer_email: email }),
      mode: "subscription",
      line_items: [
        {
          price_data: {
            currency: "usd",
            unit_amount: PRO_PRICE_CENTS,
            recurring: { interval: "month" },
            product_data: {
              name: PRO_PRODUCT_NAME,
              description: PRO_STRIPE_DESCRIPTION,
            },
          },
          quantity: 1,
        },
      ],
      allow_promotion_codes: true,
      expires_at: expiresAt,
      // THE BUYER, three ways (the session, its metadata, the subscription).
      client_reference_id: buyer.id,
      subscription_data: { metadata: subscriptionBuyer },
      // The session id comes back so the account page can confirm the plan
      // before the webhook has refreshed the cache (S8-055).
      success_url: `${origin}/account?pro=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/pricing?pro=cancelled`,
      metadata: { product_type: "pro_subscription", customer_email: email, user_id: buyer.id, ...policy, ...autoRenewMetadata(consentedAt) },
      // Renewal terms beside Stripe's pay button; tax and the billing address
      // only with the EU/UK switch on. In the buyer's site language, with
      // Stripe's page in the same one.
      ...sessionPolicy({
        mode: "subscription", env, hasCustomer: !!reuseCustomerId,
        renewal: renewalTerms(PRO_PRICE_CENTS, null, checkoutLanguageOf(body)), language: checkoutLanguageOf(body),
      }),
    });

    // THE CONSENT ON OUR SIDE, before the browser has the url. A plan sold
    // without its consent on file is worse than a retry: the session is
    // expired and the buyer asked to press again.
    const consentKept = await recordAutoRenewConsent(supabase, {
      stripeSessionId: session.id, userId: buyer.id, termsVersion: policy.terms_version || null, priceCents: PRO_PRICE_CENTS, consentedAt,
    });
    if (consentKept !== "recorded") {
      try {
        await stripe.checkout.sessions.expire(session.id);
      } catch (expireErr) {
        console.error("[CREATE-SUBSCRIPTION-CHECKOUT] Could not expire the session whose consent was not recorded:", expireErr instanceof Error ? expireErr.message : expireErr);
      }
      return json({ error: "We couldn't start checkout just now, so nothing was charged. Please press again in a minute.", retryable: true }, 503);
    }

    // The start is on record before the browser has the url, so no
    // navigation can race it; keyed on the session id, so a second checkout
    // is a second row. Never blocks the purchase.
    await recordCheckoutStart(supabase, {
      stripeSessionId: session.id,
      checkoutFunction: "create-subscription-checkout",
      productType: "pro_subscription",
      productId: null,
      amountCents: session.amount_total,
      currency: session.currency,
      mode: session.mode,
      context: checkoutContextOf(body),
      metadata: { planCents: PRO_PRICE_CENTS, termsVersion: policy.terms_version || null, referral: !!policy.referral_code, serviceStartConsent: policy.service_start_consent ?? null, autoRenewConsentAt: consentedAt, expiresAt: new Date(expiresAt * 1000).toISOString() },
    });
    // The account behind the session, before the browser has the url (CP-022).
    await recordCheckoutBuyer(supabase, {
      stripeSessionId: session.id, caller: { kind: "signed_in", id: buyer.id, email }, checkoutFunction: "create-subscription-checkout", productType: "pro_subscription",
      address: clientAddressOr(req.headers, "") || null,
    });

    console.log(`[CREATE-SUBSCRIPTION-CHECKOUT] Session ${session.id} created`);
    return json({ url: session.url, sessionId: session.id });
  } catch (error) {
    console.error("[CREATE-SUBSCRIPTION-CHECKOUT] Error:", error);
    return json({ error: "Could not start checkout. Please try again." }, 500);
  }
});
