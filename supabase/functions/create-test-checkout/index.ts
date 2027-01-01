// deploy-stamp: 2026-10-09T13:00Z
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import Stripe from "https://esm.sh/stripe@18.5.0";
import { checkoutOrigin } from "../_shared/checkout-policy.ts";

// Provable from outside without a purchase: every response, the CORS
// preflight included, carries this in x-fn-build.
// 2026-10-11.23 (wave 4 round 2, checkout-catalogue; critical-path CP-033):
// switched off. It is unauthenticated (verify_jwt false), minted a Stripe
// test session for any caller, returned to the public dev page and rehearsed
// none of the real checkout path. A POST answers 410 before Stripe.
// 2026-11-09.1 (cost wave, lane ci-edge, cost audit 2026-11-08 Do first #10): the CORS answer says Access-Control-Max-Age 7200, so a browser asks the preflight once per two hours instead of before every call.
// 2026-12-27: re-stamped for the copy audit's shared changes (Terms version 2026-12-27
// accepted beside 2026-07-10; seller named, mail footer with the contact address).
const FN_BUILD = "create-test-checkout.2026-12-27.1";

/** The dev checkout's switch: off. Typed `boolean` so the dormant path still type-checks. */
const TEST_CHECKOUT_ON: boolean = false;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Max-Age": "7200",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Expose-Headers": "x-fn-build",
  "x-fn-build": FN_BUILD,
};

// Test mode products - these should be created in your Stripe TEST dashboard
// For now, we'll create test products dynamically using price_data
const logStep = (step: string, details?: Record<string, unknown>) => {
  const detailsStr = details ? ` - ${JSON.stringify(details)}` : '';
  console.log(`[CREATE-TEST-CHECKOUT] ${step}${detailsStr}`);
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  if (!TEST_CHECKOUT_ON) {
    return new Response(
      JSON.stringify({ retired: true, reason: "test_checkout_off", error: "The development checkout is switched off." }),
      { status: 410, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }

  try {
    logStep("Function started");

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

    const { productId, productName, priceUsd } = requestBody;

    if (!productId || !productName || !priceUsd) {
      logStep("Missing required fields", { productId, productName, priceUsd });
      return new Response(
        JSON.stringify({ error: "Missing productId, productName, or priceUsd" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    logStep("Request validated", { productId, productName, priceUsd });

    // Initialize Stripe with TEST key
    const stripeTestKey = Deno.env.get("STRIPE_TEST_SECRET_KEY");
    if (!stripeTestKey) {
      console.error("[CREATE-TEST-CHECKOUT] STRIPE_TEST_SECRET_KEY is not set");
      return new Response(
        JSON.stringify({ error: "Test mode not configured. Please add STRIPE_TEST_SECRET_KEY." }),
        { status: 503, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Verify it's actually a test key
    if (!stripeTestKey.startsWith("sk_test_")) {
      console.error("[CREATE-TEST-CHECKOUT] STRIPE_TEST_SECRET_KEY is not a test key");
      return new Response(
        JSON.stringify({ error: "Invalid test key configuration" }),
        { status: 503, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const stripe = new Stripe(stripeTestKey, { apiVersion: "2025-12-15.clover" });
    // Only our own hosts get the buyer back (S8-060).
    const origin = checkoutOrigin(req.headers.get("origin"), (k) => Deno.env.get(k));

    // Create checkout session with price_data (for testing without pre-created prices)
    const session = await stripe.checkout.sessions.create({
      line_items: [
        {
          price_data: {
            currency: "usd",
            product_data: {
              name: `[TEST] ${productName}`,
              description: `Test checkout for ${productId}`,
            },
            unit_amount: Math.round(priceUsd * 100), // Convert to cents
          },
          quantity: 1,
        },
      ],
      mode: "payment",
      success_url: `${origin}/dev/checkout-test?success=true&product=${productId}`,
      cancel_url: `${origin}/dev/checkout-test?canceled=true`,
      metadata: {
        test_mode: "true",
        product_id: productId,
        product_name: productName,
      },
    });

    logStep("Test checkout session created", { 
      sessionId: session.id, 
      product: productName,
      amount: priceUsd
    });

    return new Response(
      JSON.stringify({ url: session.url, sessionId: session.id }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 200 }
    );
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    console.error("[CREATE-TEST-CHECKOUT] Error:", errorMessage);
    
    return new Response(
      JSON.stringify({ error: `Test checkout failed: ${errorMessage}` }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 500 }
    );
  }
});
