// deploy-stamp: 2026-10-09T13:00Z
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import Stripe from "https://esm.sh/stripe@18.5.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { checkoutContextOf, recordCheckoutStart } from "../_shared/checkout-start.ts";
import { clientAddressOr } from "../_shared/client-address.ts";
import { checkoutOrigin, euConsentAnswer, euConsentRefusal, policyMetadata, sessionPolicy } from "../_shared/checkout-policy.ts";
import { cutCheckoutAnswer, SCAN_PACKS_ON_SALE } from "../_shared/product-cuts.ts";

// Provable from outside without a purchase: every response, the CORS
// preflight included, carries this in x-fn-build.
// 2026-10-11.23 (wave 4 round 2, checkout-catalogue): scan packs are no longer
// sold (owner decision 2026-10-12, the product line); a purchase answers 410
// before the limiter or Stripe. Credits already bought stay spendable.
// 2026-10-11.24 (recheck 3, 2026-10-26): _shared/product-cuts.ts gained the closed form of the reports line and reads the seller gate; a scan pack's sentence is unchanged.
// 2026-10-27.1 (sales stay on, owner 2026-10-27): _shared/product-cuts.ts lost that closed form and no longer reads a seller gate; a scan pack's sentence is unchanged.
// 2026-11-09.1 (cost wave, lane ci-edge, cost audit 2026-11-08 Do first #10): the CORS answer says Access-Control-Max-Age 7200, so a browser asks the preflight once per two hours instead of before every call.
// 2026-11-13.1 (bug round part B, the owner's S14X-143 pick B of 2026-11-18, through _shared/product-cuts.ts): a scan pack's sentence says a past buyer's link keeps working and names no day count.
// 2026-12-27: re-stamped for the copy audit's shared changes (Terms version 2026-12-27
// accepted beside 2026-07-10; seller named, mail footer with the contact address).
const FN_BUILD = "create-scan-pack-checkout.2026-12-27.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Max-Age": "7200",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "x-fn-build": FN_BUILD,
};

// Price per credit must match PRODUCTS.scanPack in src/config/products.ts
// ($2 for 10 credits = $0.20/credit). Uses inline price_data instead of a
// fixed Stripe Price object — CREDIT_PRICE_ID previously pointed at a $1/credit
// price, 5x what the purchase UI displays and charges the customer for.
const PRICE_PER_CREDIT_CENTS = 20;
// THE SMALLEST PACK STRIPE WILL CHARGE (platform sweep L6-11). Stripe's
// minimum USD charge is $0.50, so 1 credit ($0.20) and 2 ($0.40) were offered
// by both pickers and refused by Stripe every time, as a generic 500. Three
// credits ($0.60) is the first amount that clears it; the pickers start
// there too (src/config/scan-credits.ts mirrors this number).
export const MIN_CREDITS = 3;
export const MAX_CREDITS = 100;
const RATE_LIMIT = 10;
const RATE_WINDOW_MINUTES = 60;

const logStep = (step: string, details?: Record<string, unknown>) => {
  const detailsStr = details ? ` - ${JSON.stringify(details)}` : '';
  console.log(`[CREATE-SCAN-PACK-CHECKOUT] ${step}${detailsStr}`);
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  // SCAN PACKS ARE NO LONGER SOLD: answered before the limiter, the body's
  // address or Stripe, so nothing is counted or charged.
  if (!SCAN_PACKS_ON_SALE) {
    const asked = await req.clone().json().catch(() => null);
    const answer = cutCheckoutAnswer("scanPack", {
      body: asked,
      acceptLanguage: req.headers.get("accept-language"),
      origin: checkoutOrigin(req.headers.get("origin"), (k: string) => Deno.env.get(k)),
    });
    console.log("[CREATE-SCAN-PACK-CHECKOUT] refused: scan packs are no longer sold");
    return new Response(JSON.stringify(answer.body), { status: answer.status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }

  // The platform's word for the caller's address, never the first forwarded
  // hop, which a caller writes itself and could rotate per request.
  const clientIp = clientAddressOr(req.headers);

  try {
    logStep("Function started", { ip: clientIp });

    // Parse request body
    let requestBody;
    try {
      requestBody = await req.json();
    } catch {
      return new Response(
        JSON.stringify({ error: "Invalid request format" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const { email, creditAmount } = requestBody;

    // Validate email
    if (!email || typeof email !== 'string' || !email.includes('@')) {
      logStep("Invalid email provided");
      return new Response(
        JSON.stringify({ error: "Valid email address is required" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Validate credit amount (MIN_CREDITS-MAX_CREDITS): below the minimum is
    // a clear 400 here, not a Stripe refusal surfacing as a generic 500.
    const credits = parseInt(creditAmount) || 10;
    if (credits < MIN_CREDITS || credits > MAX_CREDITS) {
      logStep("Invalid credit amount", { creditAmount });
      return new Response(
        JSON.stringify({ error: `Credit amount must be between ${MIN_CREDITS} and ${MAX_CREDITS}`, minCredits: MIN_CREDITS, maxCredits: MAX_CREDITS }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const normalizedEmail = email.toLowerCase().trim();
    logStep("Request validated", { email: normalizedEmail, credits });

    // Initialize Supabase
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    // Rate limit check
    const { data: allowed, error: rlError } = await supabase.rpc('check_rate_limit', {
      p_ip: clientIp,
      p_function: 'create-scan-pack-checkout',
      p_max_requests: RATE_LIMIT,
      p_window_minutes: RATE_WINDOW_MINUTES
    });

    if (rlError) {
      console.error("[CREATE-SCAN-PACK-CHECKOUT] Rate limit check error:", rlError);
    } else if (!allowed) {
      logStep("Rate limit exceeded", { ip: clientIp });
      return new Response(
        JSON.stringify({ error: "Too many requests. Please try again later." }),
        { status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Initialize Stripe
    const stripeKey = Deno.env.get("STRIPE_SECRET_KEY");
    if (!stripeKey) {
      console.error("[CREATE-SCAN-PACK-CHECKOUT] STRIPE_SECRET_KEY is not set");
      return new Response(
        JSON.stringify({ error: "Payment service temporarily unavailable" }),
        { status: 503, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const stripe = new Stripe(stripeKey, { apiVersion: "2025-12-15.clover" });
    const env = (k: string) => Deno.env.get(k);
    // Only our own hosts get the buyer back (S8-060).
    const origin = checkoutOrigin(req.headers.get("origin"), env);
    const consentMissing = euConsentRefusal(env, "payment", requestBody);
    if (consentMissing) {
      return new Response(
        JSON.stringify(euConsentAnswer(consentMissing)),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }
    const policy = policyMetadata(requestBody, env);

    // NO STRIPE CUSTOMER IS LOOKED UP BY THE TYPED ADDRESS (S8-059). Nobody
    // signs in here, so the address is a claim: it used to attach a
    // stranger's payment and receipt to whatever Customer that address
    // already had (a subscriber's, say). The address only prefills Stripe's
    // form and names the receipt.
    // Create checkout session with quantity = number of credits
    // Stripe handles currency conversion automatically for international cards
    const session = await stripe.checkout.sessions.create({
      customer_email: normalizedEmail,
      line_items: [
        {
          price_data: {
            currency: "usd",
            product_data: { name: "Resume Scan Credit" },
            unit_amount: PRICE_PER_CREDIT_CENTS,
          },
          quantity: credits,
        },
      ],
      mode: "payment",
      allow_promotion_codes: true,
      success_url: `${origin}/product-success?session_id={CHECKOUT_SESSION_ID}&product=scanPack`,
      cancel_url: `${origin}/payment-failed?product=scanPack`,
      // Enhanced payment options for international customers
      payment_method_options: {
        card: {
          setup_future_usage: undefined,
        },
      },
      metadata: {
        product_type: "scan_pack",
        credits: credits.toString(),
        customer_email: normalizedEmail,
        ...policy,
      },
      ...sessionPolicy({ mode: "payment", env, receiptEmail: normalizedEmail }),
    });

    // The start is on record before the browser has the url, so no
    // navigation can race it; keyed on the session id, so a second checkout
    // is a second row. Never blocks the purchase.
    await recordCheckoutStart(supabase, {
      stripeSessionId: session.id,
      checkoutFunction: "create-scan-pack-checkout",
      productType: "scan_pack",
      productId: "scanPack",
      amountCents: session.amount_total,
      currency: session.currency,
      mode: session.mode,
      context: checkoutContextOf(requestBody),
      metadata: { credits, termsVersion: policy.terms_version || null, referral: !!policy.referral_code, withdrawalWaiver: policy.withdrawal_waiver ?? null },
    });

    logStep("Checkout session created", { sessionId: session.id, email: normalizedEmail, credits });

    return new Response(
      JSON.stringify({ url: session.url, sessionId: session.id }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 200 }
    );
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    console.error("[CREATE-SCAN-PACK-CHECKOUT] Error:", errorMessage);
    
    return new Response(
      JSON.stringify({ error: "Failed to create checkout. Please try again." }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 500 }
    );
  }
});
