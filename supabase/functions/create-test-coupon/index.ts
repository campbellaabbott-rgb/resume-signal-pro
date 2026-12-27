// deploy-stamp: 2026-07-04T18:44Z
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import Stripe from "https://esm.sh/stripe@18.5.0";
import { stamped } from "../_shared/fn-build.ts";
import { adminKeyAccepted, adminKeyRefusal } from "../_shared/admin-key.ts";

// The build every response names (x-fn-build); see _shared/fn-build.ts.
// 2026-11-03.1 (S13-062): a run without body.code mints a code nobody can
// guess (TEST plus 16 random characters) instead of one fixed name printed in
// a public repository, which a stranger could redeem first on any checkout.
// 2026-12-27.2 (fix/1227-admin-lockout): 5 wrong admin tries from one address refuse it for 15 minutes, the right password included (429); ADMIN_API_KEY is exempt (_shared/admin-key.ts adminKeyRefusal).
const FN_BUILD = "create-test-coupon.2026-12-27.2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

/**
 * A CODE NOBODY CAN GUESS (S13-062). Without body.code this minted one fixed
 * name, in a public repository, as a live 100%-off promotion code valid on
 * every checkout. Now: TEST and 16 characters from a 32-letter alphabet drawn
 * by crypto.getRandomValues (80 bits), returned in the answer.
 */
export function unguessableCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return "TEST" + Array.from(bytes, (b) => alphabet[b % 32]).join("");
}

// Admin-only, one-off utility for minting test coupons. Gated the same way as
// get-analytics/get-error-telemetry — without this gate, anyone who discovered
// the endpoint could call it repeatedly to mint unlimited 100%-off codes against
// live Stripe. Not meant to be called from the frontend; invoke directly with
// the admin key when you actually need a coupon.
serve(stamped(FN_BUILD, async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get("x-admin-key") || req.headers.get("authorization")?.replace("Bearer ", "") || "";

    const refused = await adminKeyRefusal(req.headers, authHeader);
    if (refused) return new Response(JSON.stringify({ error: refused.error }), { status: refused.status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    if (!adminKeyAccepted(authHeader)) {
      return new Response(
        JSON.stringify({ error: "Unauthorized" }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const stripeKey = Deno.env.get("STRIPE_SECRET_KEY");
    if (!stripeKey) {
      return new Response(
        JSON.stringify({ error: "STRIPE_SECRET_KEY not configured" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const stripe = new Stripe(stripeKey, { apiVersion: "2025-12-15.clover" });
    const isLiveMode = stripeKey.startsWith("sk_live_");

    const body = await req.json().catch(() => ({}));
    // A code the owner passes, as given; none, or one with no letter or digit
    // left once cleaned, is one nobody can guess (S13-062).
    const asked = typeof body.code === "string" ? body.code.toUpperCase().replace(/[^A-Z0-9]/g, "") : "";
    const code = asked || unguessableCode();
    const expiresInHours = typeof body.expiresInHours === "number" ? body.expiresInHours : 48;

    const coupon = await stripe.coupons.create({
      percent_off: 100,
      duration: "once",
      max_redemptions: 1,
      name: `Test coupon (${code})`,
    });

    const promotionCode = await stripe.promotionCodes.create({
      coupon: coupon.id,
      code,
      max_redemptions: 1,
      expires_at: Math.floor(Date.now() / 1000) + expiresInHours * 3600,
    });

    return new Response(
      JSON.stringify({
        success: true,
        code: promotionCode.code,
        couponId: coupon.id,
        promotionCodeId: promotionCode.id,
        expiresAt: new Date(promotionCode.expires_at! * 1000).toISOString(),
        isLiveMode,
        warning: isLiveMode
          ? "This Stripe key is in LIVE mode — this is a real coupon against real payments."
          : "This Stripe key is in TEST mode — no real money is involved regardless of the coupon.",
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );

  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    console.error("[CREATE-TEST-COUPON] Error:", errorMessage);
    return new Response(
      JSON.stringify({ error: errorMessage }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
}));
