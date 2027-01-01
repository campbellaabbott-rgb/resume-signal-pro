// deploy-stamp: 2026-10-09T13:00Z
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import Stripe from "https://esm.sh/stripe@18.5.0";
import { getServiceClient } from "../_shared/supabase-client.ts";
import { checkoutContextOf, recordCheckoutStart } from "../_shared/checkout-start.ts";
import { rememberCheckoutResume, tempResumeIdOf } from "../_shared/checkout-resume-ref.ts";
import { clientAddressOr } from "../_shared/client-address.ts";
import { accountProStanding, PRO_ENTITLEMENT_RPC } from "../_shared/pro.ts";
import { grantRedeemUntil, mintingPeriodEnd } from "./grant-window.ts";
import { FULL_ANALYSIS_PRODUCT_NAME, FULL_ANALYSIS_PRODUCT_TYPE } from "../_shared/full-analysis.ts";
import { checkoutOrigin, euConsentAnswer, euConsentRefusal, euSalesPolicy, policyMetadata, sessionPolicy } from "../_shared/checkout-policy.ts";
import {
  buyerMetadata, buyerSessionFields, CALLER_UNAVAILABLE_BODY, checkoutCaller, fairUseAnswer, grantCapOf, recordCheckoutBuyer,
  refusedCallerBody,
} from "../_shared/checkout-buyer.ts";
import { planPaid, UNPAID_PLAN_NOTE } from "../_shared/consumable-paid.ts";
import { PRO_GRANTS_PER_DAY } from "../_shared/pro-perks.ts";
// The owner's test-mode rehearsal only (S13-043).
import { REHEARSAL_UNCONFIGURED, rehearsalKeyOf, rehearsalRefusal } from "./owner-rehearsal.ts";

// Provable from outside without a purchase: every response, the CORS
// preflight included, carries this in x-fn-build.
// 2026-10-11.23 (wave 4 round 2, checkout-catalogue): a buyer in the EU, the
// EEA or the UK is refused while the EU/UK switch is off, and the GET says
// so (territoryRefused); an auth server that cannot answer is a 503, never a
// paid session for a Pro member; a Pro grant over the cap is a fair-use 429;
// a signed-in buyer's account rides the session and checkout_buyers; the
// billing address is always collected; a connected app's token, or one
// issued for another audience, is refused with a 401 (critical-path CP-D).
// Owner decisions 2026-10-17, same build: a buyer in India is refused with
// the EU, the EEA and the UK, in words that name what was checked
// (sales-territory.ts).
// 2026-10-11.29 (wave 4 round 2 integration): the session records the
// page's language (allow-listed), so the purchase-link mail and the sweep
// write to the buyer in it (S12-114, payments-delivery's handoff).
// 2026-10-27.1 (sales stay on, owner 2026-10-27): the analysis is sold
// whether or not the seller's name and address are filled in, as on main;
// the GET answers the EU/UK switch and the territory only, as before.
// 2026-10-31.1 (owner 2026-10-27, on the EU, the EEA, the UK and India: "keep
// selling as today"): nobody is refused for where they are. A buyer there
// checks out as on main: no currency, time zone, country header or address
// lookup refuses a sale, the GET answers the EU/UK switch alone (no
// territoryRefused), and the session asks for a billing address only with the
// switch on, as sessionPolicy always did. The RU/NG/PK block was main's, as
// before (removed 2026-11-03.1, below).
// 2026-11-03.1 (S13-061; owner 2026-10-27, "keep selling as today"): the
// last refusal by place is gone too. It read only country headers the
// platform never sends (cf-ipcountry, x-vercel-ip-country), so it refused
// nobody but a caller who wrote the header himself; no header, time zone or
// address refuses a sale now. A refusal by region, should the owner want
// one, is a Stripe Radar rule, never a header this function reads.
// Same build (S13-043): the owner can mint a TEST-mode Full Analysis session
// to rehearse the sale end to end: x-admin-key with ADMIN_API_KEY, testMode
// true in the body and an sk_test_ test key (owner-rehearsal.ts). Without
// the owner's key the body's testMode is ignored and every session is live.
// 2026-11-03.1 (S9-001, fix/audit-rest-abuse): _shared/checkout-buyer.ts refuses a connected app's token whatever role it names; the access-token hook gives it role mcp_client, which the old check passed to the auth server as a buyer.
// 2026-11-10.1 (hotfix lane pro, sweep S14): the _shared/pro.ts it bundles
// refreshes a cache row that names a Stripe customer by that customer instead
// of clearing it when an address search finds nothing, and gained the
// by-customer and by-account readers.
// 2026-11-10.1 (hotfix H4, C-S14-010): the checkout records which stored
// résumé, posting and LinkedIn text it was bought against
// (checkout_resume_refs, as create-product-checkout does), and whether the
// page had a posting (hasPosting in its checkout_starts row), so the analysis
// reads them by the purchase on another device or after the page lost them.
// Best effort and time-bounded: a sale never waits on it or fails for it.
// 2026-11-10.2 (fix/hotfix-2026-11-10, the integration): both lanes' changes
// above together. hotfix/pro and hotfix/paid each stamped 2026-11-10.1 on
// code of its own, so the merged code takes the next sequence (DEPLOY-LEDGER §3).
// 2026-11-10.3 (cost wave, lane ci-edge, cost audit 2026-11-08 Do first #10): the CORS answer says Access-Control-Max-Age 7200, so a browser asks the preflight once per two hours instead of before every call.
// 2026-11-12.1 (bug round of 2026-11-08, part A, payments lane, S14X-078, S14X-079, RC-S13-063): a grant carries the window of the month that paid for it, a member's second press is handed the newest unopened grant, and the buyer's network key is recorded.
// 2026-11-21.1 (bug round of 2026-11-19, lane money, MONEY-1118-01): a member's open grant is handed back only while nothing has begun on it. A grant with a run working on it (a live analysis_run_leases row for pro_<id>) or an analysis already delivered (a purchased_content row for pro_<id> whose consumed_at stamp is not written) is never moved to another résumé: the press takes the newest idle grant of the day, or mints one, and the day's cap still bounds the mint. Before, a second press with another résumé during the run moved the running grant, and the second résumé was served the first one's analysis. The same build carries the payments-webhook lane's S10-075 through _shared/checkout-resume-ref.ts (the module it bundles tells a résumé reference that could not be read from one that was never kept; this function only writes the reference), and now bundles _shared/pro-perks.ts for the day's cap.
// 2026-11-21.2 (the ship branch fix/1129-ship, DEPLOY-LEDGER §3): 2026-11-21.1 is lane money's build, stamped on code without the payments-webhook lane's _shared/checkout-resume-ref.ts; the merged bundle carries both, so it takes the next sequence. No line of this function changed.
// 2026-12-20.1 (debug round, 2026-12-20): a checkout opened from a ?coupon= link sends Stripe the discount alone; discounts and allow_promotion_codes are one-or-the-other in Stripe's API.
// 2026-12-27.1 (fix/1227-admin-lockout): the owner's rehearsal answers the admin lockout first: 5 wrong tries from one address refuse it for 15 minutes (429). A visitor's checkout never reaches it.
// 2026-12-27: re-stamped for the copy audit's shared changes (Terms version 2026-12-27
// accepted beside 2026-07-10; seller named, mail footer with the contact address).
// 2026-12-31.1 (full debug D4-01, S14X-101): the owner's slow or failed checkout alert says what happened, never who asked: it no longer carries the buyer's address (the parsers' rule).
const FN_BUILD = "create-checkout.2026-12-31.1";

/** How long the checkout waits for the résumé reference before answering without it. */
const RESUME_REF_WAIT_MS = 2_000;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Declare EdgeRuntime for background tasks
declare const EdgeRuntime: { waitUntil: (promise: Promise<unknown>) => void };

// Performance monitoring thresholds (ms)
const SLOW_REQUEST_THRESHOLD = 5000; // 5s for checkout
const VERY_SLOW_THRESHOLD = 10000;

const ADMIN_EMAIL = Deno.env.get("ADMIN_EMAIL") || "resumeboostersupp@gmail.com";
const ALERT_COOLDOWN_MS = 60 * 60 * 1000; // 1 hour between alerts per type
const alertLastSent: Record<string, number> = {};

// Send alert email (non-blocking, rate-limited)
async function sendAlert(alertType: string, subject: string, details: Record<string, unknown>) {
  const now = Date.now();
  const lastSent = alertLastSent[alertType] || 0;
  
  if (now - lastSent < ALERT_COOLDOWN_MS) {
    console.log(`[ALERT] Skipping ${alertType} alert (cooldown active)`);
    return;
  }
  
  alertLastSent[alertType] = now;
  
  try {
    const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY");
    if (!RESEND_API_KEY) return;
    
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${RESEND_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: "Resume Booster Alerts <onboarding@resend.dev>",
        to: [ADMIN_EMAIL],
        subject: `🚨 ${subject}`,
        html: `
          <h2>Checkout Alert - Revenue Impact</h2>
          <p><strong>Alert Type:</strong> ${alertType}</p>
          <p><strong>Time:</strong> ${new Date().toISOString()}</p>
          <h3>Details:</h3>
          <pre style="background:#f4f4f4;padding:15px;border-radius:5px;">${JSON.stringify(details, null, 2)}</pre>
        `,
      }),
    });
    
    if (!response.ok) {
      console.error("[ALERT] Failed to send:", await response.text());
    } else {
      console.log(`[ALERT] Sent ${alertType} alert`);
    }
  } catch (error) {
    console.error("[ALERT] Error sending alert:", error);
  }
}

// deno-lint-ignore no-explicit-any
type Db = { from: (t: string) => any; rpc: (fn: string, args: Record<string, unknown>) => any };

/** The session id a grant's analysis runs, leases and is redeemed under (analyze-resume reads pro_<id>). */
const grantSessionOf = (grantId: string) => `pro_${grantId}`;

/**
 * THE GRANTS WHOSE ANALYSIS HAS BEGUN (MONEY-1118-01), as their pro_<id>
 * session ids: a live run lease (analysis_run_leases, expires_at still ahead:
 * a run is working on it now) or a redemption row (purchased_content: the
 * analysis is delivered, and its consumed_at stamp, written after it, is not
 * there yet or never landed). Either way the grant's analysis is of the
 * résumé it was pressed with, so moving it to another résumé would serve that
 * résumé someone else's analysis. Both tables are read here, in place:
 * analyze-resume's lease helpers stay in their own function. A lease past its
 * time is a run the platform killed, so it does not count. null when either
 * read fails: whether a grant is idle is then unknown, and the caller mints.
 */
async function grantSessionsBegun(db: Db, grantIds: string[]): Promise<Set<string> | null> {
  const sessions = grantIds.map(grantSessionOf);
  const [leases, redeemed] = await Promise.all([
    db.from("analysis_run_leases").select("session_id").in("session_id", sessions).gt("expires_at", new Date().toISOString()),
    db.from("purchased_content").select("stripe_session_id").in("stripe_session_id", sessions),
  ]);
  if (leases?.error || redeemed?.error || !Array.isArray(leases?.data) || !Array.isArray(redeemed?.data)) return null;
  const begun = new Set<string>();
  for (const row of leases.data) if (typeof row?.session_id === "string") begun.add(row.session_id);
  for (const row of redeemed.data) if (typeof row?.stripe_session_id === "string") begun.add(row.stripe_session_id);
  return begun;
}

/**
 * ONE OPEN GRANT A DAY (S14X-079): the member's newest unopened, unrevoked
 * Full Analysis grant of the last day, moved to the résumé of this press,
 * instead of a new row each press (a reload or a second tab used one of the
 * day's ten). ONLY AN IDLE ONE (MONEY-1118-01): a grant whose analysis is
 * running or delivered (grantSessionsBegun) is skipped, and the next idle one
 * of the day is taken. null when none is idle, or when the grants or their
 * runs cannot be read: then one is minted, and pro_grants_cap still bounds it.
 */
async function openAnalysisGrant(db: Db, userId: string, resumeSessionId: string | null): Promise<string | null> {
  try {
    const { data, error } = await db.from("pro_grants").select("id")
      .eq("user_id", userId).eq("product_type", FULL_ANALYSIS_PRODUCT_TYPE)
      .is("consumed_at", null).is("revoked_at", null)
      .gt("created_at", new Date(Date.now() - 86_400_000).toISOString())
      .order("created_at", { ascending: false }).limit(PRO_GRANTS_PER_DAY);
    const ids = !error && Array.isArray(data)
      ? data.map((g: { id?: unknown }) => g?.id).filter((id: unknown): id is string => typeof id === "string")
      : [];
    if (!ids.length) return null;
    const begun = await grantSessionsBegun(db, ids);
    if (!begun) return null;
    for (const id of ids) {
      if (begun.has(grantSessionOf(id))) continue;
      const { data: moved, error: moveError } = await db.from("pro_grants").update({ resume_session_id: resumeSessionId })
        .eq("id", id).is("consumed_at", null).select("id");
      if (moveError) return null;
      // Spent between the read and the move: the next idle one, if any.
      if (Array.isArray(moved) && moved.length) return id;
    }
    return null;
  } catch (_) {
    return null;
  }
}

/** redeem_until for a grant minted now (S14X-078): the paid period's end plus a week; null when unknown. */
async function grantWindowEnd(db: Db, userId: string): Promise<string | null> {
  try {
    const { data, error } = await db.rpc(PRO_ENTITLEMENT_RPC, { p_user_id: userId });
    return error ? null : grantRedeemUntil(mintingPeriodEnd(data));
  } catch (_) {
    return null;
  }
}

/** A database without pro_grants.redeem_until (before 20261112110000). */
const noWindowColumn = (e: { code?: string; message?: string } | null) =>
  !!e && (e.code === "PGRST204" || e.code === "42703") && /redeem_until/.test(String(e.message ?? ""));

// Performance tracking helper with alerting
// The owner's alert says what happened, never who asked: no buyer address (S14X-101, full debug D4-01).
const trackPerformance = (startTime: number, operation: string, success: boolean, details?: Record<string, unknown>) => {
  const duration = Date.now() - startTime;
  const level = duration > VERY_SLOW_THRESHOLD ? 'CRITICAL' : duration > SLOW_REQUEST_THRESHOLD ? 'SLOW' : 'OK';
  console.log(`[PERF] ${operation} | ${duration}ms | ${level} | success=${success}${details ? ` | ${JSON.stringify(details)}` : ''}`);
  
  // Send alert for CRITICAL performance or errors (checkout is revenue-critical)
  if (level === 'CRITICAL' || !success) {
    EdgeRuntime.waitUntil(
      sendAlert(
        success ? `${operation}_slow` : `${operation}_error`,
        success ? `CHECKOUT SLOW (${duration}ms) - Revenue Impact` : `CHECKOUT ERROR - Revenue Impact`,
        { operation, duration, level, success, ...details }
      )
    );
  }
  
  return duration;
};

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Max-Age": "7200",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "x-fn-build": FN_BUILD,
};

// Module-level singletons (reduces latency variance on warm invocations)
const supabase = getServiceClient();

let stripeInstance: Stripe | null = null;
function getStripe(stripeKey: string): Stripe {
  if (!stripeInstance) {
    stripeInstance = new Stripe(stripeKey, { apiVersion: "2025-12-15.clover" });
  }
  return stripeInstance;
}

const RATE_LIMIT = 30; // 30 requests per hour (increased for checkout - revenue critical)
const RATE_WINDOW_MINUTES = 60;
const BASE_PRICE_USD = 5;
const MAX_RETRIES = 2;
const RETRY_DELAY_MS = 1000;

// Supported currencies with exchange rates (approximate, updated periodically)
// Amount is in smallest currency unit (cents, pence, etc.)
const CURRENCY_RATES: Record<string, { rate: number; minUnit: number }> = {
  usd: { rate: 1, minUnit: 100 },
  cad: { rate: 1.40, minUnit: 100 },
  gbp: { rate: 0.79, minUnit: 100 },
  eur: { rate: 0.92, minUnit: 100 },
  inr: { rate: 84.50, minUnit: 100 },
  aud: { rate: 1.58, minUnit: 100 },
  jpy: { rate: 154, minUnit: 1 }, // JPY has no decimal
  mxn: { rate: 20.20, minUnit: 100 },
  brl: { rate: 6.10, minUnit: 100 },
  php: { rate: 58.50, minUnit: 100 },
  sgd: { rate: 1.35, minUnit: 100 },
  nzd: { rate: 1.75, minUnit: 100 },
  chf: { rate: 0.89, minUnit: 100 },
  sek: { rate: 10.90, minUnit: 100 },
  nok: { rate: 11.20, minUnit: 100 },
  dkk: { rate: 6.90, minUnit: 100 },
  pln: { rate: 4.05, minUnit: 100 },
  zar: { rate: 18.20, minUnit: 100 },
  hkd: { rate: 7.80, minUnit: 100 },
  krw: { rate: 1420, minUnit: 1 }, // KRW has no decimal
  thb: { rate: 35.00, minUnit: 100 },
  myr: { rate: 4.45, minUnit: 100 },
  idr: { rate: 15900, minUnit: 100 },
  ils: { rate: 3.65, minUnit: 100 },
  aed: { rate: 3.67, minUnit: 100 },
  twd: { rate: 32.50, minUnit: 100 },
  czk: { rate: 23.50, minUnit: 100 },
  huf: { rate: 390, minUnit: 100 },
  ron: { rate: 4.70, minUnit: 100 },
  uyu: { rate: 44.50, minUnit: 100 },
};

const logStep = (step: string, details?: Record<string, unknown>) => {
  const detailsStr = details ? ` - ${JSON.stringify(details)}` : '';
  console.log(`[CREATE-CHECKOUT] ${step}${detailsStr}`);
};

/** Currencies Stripe bills in whole major units: the smallest-unit amount must
 *  be divisible by 100. https://docs.stripe.com/currencies#special-cases */
export const STRIPE_WHOLE_UNIT_CURRENCIES = new Set(["twd", "huf", "ugx"]);

export function calculateAmount(currency: string): { amount: number; currency: string } {
  const lowerCurrency = currency.toLowerCase();
  const currencyData = CURRENCY_RATES[lowerCurrency];
  
  if (!currencyData) {
    // Fallback to USD if currency not supported
    return { amount: BASE_PRICE_USD * 100, currency: "usd" };
  }
  
  // Multiply by minUnit BEFORE rounding — rounding major units first (e.g. 4.6 → 5)
  // then multiplying by 100 gives €5.00 instead of €4.60 (26% overcharge for GBP).
  let amountInSmallestUnit = Math.round(BASE_PRICE_USD * currencyData.rate * currencyData.minUnit);

  // THREE CURRENCIES STRIPE TREATS SPECIALLY, and one of them was unbuyable.
  //
  // Stripe requires TWD, HUF and UGX amounts to be evenly divisible by 100 — it
  // charges them in whole major units despite presenting them with two decimal
  // places. 5 x 32.50 x 100 = 16,250 for TWD, which is not, so every Taiwanese
  // customer's checkout session was rejected with invalid_request_error. HUF
  // escaped only by arithmetic luck (5 x 390 x 100 = 195,000, divisible), which
  // is why TWD was the only one broken: it is the only rate in the table with a
  // half unit.
  //
  // Rounding to the nearest whole major unit gives NT$163 rather than NT$162.50.
  // The table is hand-edited, so the next rate with a fractional part would have
  // reintroduced this silently — hence the test.
  if (STRIPE_WHOLE_UNIT_CURRENCIES.has(lowerCurrency)) {
    amountInSmallestUnit = Math.round(amountInSmallestUnit / 100) * 100;
  }

  return { amount: amountInSmallestUnit, currency: lowerCurrency };
}

// ONE KEY PER LOGICAL REQUEST (platform sweep L6-17). It used to be the
// caller's address and a 5-second bucket, which was wrong both ways: this
// function's own retry after a Stripe 500 replayed Stripe's stored 500 (Stripe
// saves the first result for a key, errors included), and a second request
// from the same address in the same bucket -- a double-click, a retry, a
// shared office NAT -- sent different params (expires_at is per request), got
// idempotency_error and a failed $5 checkout. Each ATTEMPT of a request gets
// its own suffix (see createStripeSessionWithRetry), so a retry is a real
// retry; the cost of a duplicate is an unused checkout session that expires
// on its own, never a second charge.
export function generateIdempotencyKey(): string {
  return `checkout_${crypto.randomUUID()}`;
}

// Sleep helper for retry delays
const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

// Retry wrapper for Stripe API calls
async function createStripeSessionWithRetry(
  stripe: Stripe,
  sessionParams: Stripe.Checkout.SessionCreateParams,
  idempotencyKey: string,
  maxRetries: number = MAX_RETRIES
): Promise<Stripe.Checkout.Session> {
  let lastError: Error | null = null;
  
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      logStep(`Stripe API attempt ${attempt}/${maxRetries}`);
      
      const session = await stripe.checkout.sessions.create(sessionParams, {
        idempotencyKey: `${idempotencyKey}_${attempt}`,
      });
      
      logStep(`Stripe session created successfully on attempt ${attempt}`);
      return session;
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));
      
      // Don't retry for certain errors
      const errorMessage = lastError.message.toLowerCase();
      if (
        errorMessage.includes('invalid api key') ||
        errorMessage.includes('authentication') ||
        errorMessage.includes('invalid_request_error') ||
        errorMessage.includes('card_error')
      ) {
        logStep(`Non-retryable Stripe error: ${lastError.message}`);
        throw lastError;
      }
      
      // Log and wait before retry (if not last attempt)
      if (attempt < maxRetries) {
        const delay = RETRY_DELAY_MS * attempt; // Exponential backoff
        logStep(`Stripe API error, retrying in ${delay}ms`, { 
          attempt, 
          error: lastError.message 
        });
        await sleep(delay);
      }
    }
  }
  
  // All retries exhausted
  logStep(`All ${maxRetries} Stripe API attempts failed`);
  throw lastError;
}

serve(async (req) => {
  const requestStartTime = Date.now();
  
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  // THE PAGE ASKS WHETHER THE EU/UK SWITCH IS ON (S11-142): a GET answers
  // the switch and nothing else, before any limiter or Stripe call, so the
  // buy buttons can show the box the moment the owner turns it on.
  if (req.method === "GET") {
    const env = (k: string) => Deno.env.get(k);
    return new Response(JSON.stringify(euSalesPolicy(env)), {
      headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "public, max-age=60" },
    });
  }

  // The platform's word for the caller's address (cf-connecting-ip, else the
  // last forwarded hop), never the first hop, which a caller writes itself
  // and could rotate per request to dodge the limit below.
  const clientIp = clientAddressOr(req.headers);

  try {
    logStep("Function started", { ip: clientIp });

    // Parse body early so warm-up can short-circuit without hitting DB or Stripe API
    let requestBody: any;
    try {
      requestBody = await req.json();
    } catch {
      logStep("Invalid JSON in request body");
      return new Response(
        JSON.stringify({ error: "Invalid request format. Please try again." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Warm-up requests should NEVER create real Stripe sessions or consume rate limits
    if (requestBody?._warmup === true) {
      const stripeKey = Deno.env.get("STRIPE_SECRET_KEY");
      if (stripeKey) {
        // Initialize Stripe client (no network calls)
        getStripe(stripeKey);
      }

      if (!supabase) {
        console.error("[CREATE-CHECKOUT] Missing backend configuration during warm-up");
      }

      return new Response(
        JSON.stringify({ warmed: true, timestamp: new Date().toISOString() }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 200 }
      );
    }

    if (!supabase) {
      throw new Error("Missing Supabase configuration");
    }

    // Check BOTH rate limits in parallel (saves ~100-200ms)
    const [rateLimitResult, globalRateLimitResult] = await Promise.all([
      supabase.rpc('check_rate_limit', {
        p_ip: clientIp,
        p_function: 'create-checkout',
        p_max_requests: RATE_LIMIT,
        p_window_minutes: RATE_WINDOW_MINUTES
      }),
      supabase.rpc('check_global_rate_limit', {
        p_ip: clientIp,
        p_max_requests: 100,
        p_window_minutes: 60
      })
    ]);

    if (rateLimitResult.error) {
      console.error("[CREATE-CHECKOUT] Rate limit check error:", rateLimitResult.error);
    } else if (!rateLimitResult.data) {
      logStep("Rate limit exceeded", { ip: clientIp });
      return new Response(
        JSON.stringify({ error: "Too many requests. Please try again later.", code: "rate_limited_function" }),
        { status: 429, headers: { ...corsHeaders, "Content-Type": "application/json", "Retry-After": "3600" } }
      );
    }

    if (globalRateLimitResult.error) {
      console.error("[CREATE-CHECKOUT] Global rate limit check error:", globalRateLimitResult.error);
    } else if (!globalRateLimitResult.data) {
      logStep("Global rate limit exceeded", { ip: clientIp });
      return new Response(
        JSON.stringify({ error: "Too many requests. Please try again later.", code: "rate_limited_budget" }),
        { status: 429, headers: { ...corsHeaders, "Content-Type": "application/json", "Retry-After": "3600" } }
      );
    }

    const stripeKey = Deno.env.get("STRIPE_SECRET_KEY");
    if (!stripeKey) {
      console.error("[CREATE-CHECKOUT] STRIPE_SECRET_KEY is not set");
      return new Response(
        JSON.stringify({ error: "Payment service temporarily unavailable. Please try again later." }),
        { status: 503, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }
    logStep("Stripe key verified");

    // NO RÉSUMÉ TEXT IS READ FROM THIS BODY. Until 2026-10-04 the first 500
    // characters of it (the name, email, phone and address header, in
    // practice) were copied into the Stripe session's metadata, where Stripe
    // kept them and stripe-webhook stored them again in webhook_events. Nothing
    // ever read them: the analysis is fulfilled on the success page from the
    // temporary store, whose id the browser already holds. A body that still
    // carries the text (an old cached bundle) is simply not looked at.
    const { currency: requestedCurrency, promoCode } = requestBody;
    // THE BUYER'S LANGUAGE (S12-114): the purchase-link mail stripe-webhook
    // sends and the retry sweep resend read metadata.language, and fell back
    // to English for every Full Analysis buyer because this session never
    // carried it. Allow-listed against the site's languages, as
    // create-product-checkout does, since it flows into Stripe's metadata.
    const CHECKOUT_LANGUAGES = ['en', 'en-GB', 'es', 'hi', 'tl', 'de', 'fr', 'fr-CA', 'nl', 'pt'];
    const checkoutLanguage = typeof requestBody?.language === 'string' && CHECKOUT_LANGUAGES.includes(requestBody.language)
      ? requestBody.language : 'en';
    logStep("Received request", { currency: requestedCurrency });

    // Validate currency format if provided
    if (requestedCurrency && typeof requestedCurrency !== 'string') {
      logStep("Invalid currency format");
      return new Response(
        JSON.stringify({ error: "Invalid currency format. Please refresh and try again." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // THE OWNER'S TEST-MODE REHEARSAL (S13-043). The session is minted on
    // the Stripe test account, so the owner pays it with a test card and
    // watches analyze-resume deliver it (it reads a cs_test_ session with the
    // test key). Asked only with the owner's key; a visitor's testMode is
    // ignored, so no visitor is ever sent a session that takes no money.
    const refused = await rehearsalRefusal(req.headers, requestBody, (k) => Deno.env.get(k));
    if (refused) {
      return new Response(
        JSON.stringify({ error: refused.error }),
        { status: refused.status, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }
    const rehearsalKey = rehearsalKeyOf(req.headers, requestBody, (k) => Deno.env.get(k));
    const ownerTestMode = rehearsalKey !== null;
    if (rehearsalKey === "") {
      return new Response(
        JSON.stringify({ error: REHEARSAL_UNCONFIGURED }),
        { status: 503, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }
    const stripe = rehearsalKey ? new Stripe(rehearsalKey, { apiVersion: "2025-12-15.clover" }) : getStripe(stripeKey);
    if (ownerTestMode) logStep("Owner test-mode rehearsal: the session is minted on the test account");
    const env = (k: string) => Deno.env.get(k);
    // Only our own hosts get the buyer back (S8-060). This fell back to
    // lovable.dev, a host that is not ours at all.
    const origin = checkoutOrigin(req.headers.get("origin"), env);

    // THE FULL ANALYSIS IS PART OF PRO (owner decision 2026-10-04, platform
    // sweep L3-04). The Pro card and Pro's own Stripe page said "every paid
    // tool included -- Full Analysis", and this function charged a Pro member
    // $5 for it anyway: it had no signed-in path at all. A signed-in account
    // whose plan may mint consumables (the one rule, _shared/pro-standing.ts:
    // both caches, by the VERIFIED account, never an address on the session,
    // and not a trial) gets a single-use grant instead of a Stripe session,
    // exactly as create-product-checkout mints one, and the success page
    // redeems it through analyze-resume like a paid session. A trial, or no
    // plan, buys at the price below.
    //
    // THREE ANSWERS (checkout-buyer.ts, CP-025): a token the auth server
    // refused is an anonymous buyer; an auth server that could not answer is
    // a 503, because a Pro member must never be sent to pay for this.
    const caller = await checkoutCaller(supabase.auth, req.headers, Deno.env.get("SUPABASE_ANON_KEY") ?? "");
    if (caller.kind === "unavailable") {
      logStep("The auth server could not answer; not starting a checkout", { reason: caller.reason });
      return new Response(JSON.stringify(CALLER_UNAVAILABLE_BODY), { status: 503, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }
    // A connected app's token (or one issued for another audience) is not
    // the person on the website: it neither buys nor mints their analysis.
    if (caller.kind === "refused") {
      logStep("Refused: the token is not a website session", { reason: caller.reason });
      return new Response(JSON.stringify(refusedCallerBody(caller)), { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }
    // A signed-in buyer's verified address, for Stripe's receipt.
    const receiptEmail: string | null = caller.kind === "signed_in" ? caller.email : null;
    if (caller.kind === "signed_in") {
      const member = { id: caller.id, email: caller.email };
      const standing = await accountProStanding(supabase, member.id);
      if (!standing.known) {
        // Charging a member for a tool their plan includes is worse than a retry.
        return new Response(
          JSON.stringify({ error: "We couldn't check your plan just now. Please try again in a minute." }),
          { status: 503, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
      // A TRIAL'S FIRST REAL PAYMENT FIRST (S12-098): the hour between a
      // trial's end and its first charge reads "active" in the cache.
      const paid = standing.consumables ? await planPaid(stripe, supabase, member.id) : "paid";
      if (paid !== "paid") {
        logStep("No grant: the plan's payment is not confirmed", { paid });
        return new Response(
          JSON.stringify(paid === "unpaid"
            ? { error: UNPAID_PLAN_NOTE, planUnpaid: true }
            : { error: "We couldn't check your plan just now. Please try again in a minute." }),
          { status: paid === "unpaid" ? 409 : 503, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
      if (standing.consumables) {
        const tempSessionId = typeof requestBody?.tempSessionId === "string" && UUID_RE.test(requestBody.tempSessionId)
          ? requestBody.tempSessionId : null;
        const reused = await openAnalysisGrant(supabase, member.id, tempSessionId);
        const row = {
          email: member.email,
          user_id: member.id,
          product_id: "fullAnalysis",
          product_type: FULL_ANALYSIS_PRODUCT_TYPE,
          product_name: FULL_ANALYSIS_PRODUCT_NAME,
          resume_session_id: tempSessionId,
        };
        const redeemUntil = reused ? null : await grantWindowEnd(supabase, member.id);
        const mint = (r: Record<string, unknown>) => supabase.from("pro_grants").insert(r).select("id").single();
        let { data: grant, error: grantError } = reused
          ? { data: { id: reused }, error: null }
          : await mint(redeemUntil ? { ...row, redeem_until: redeemUntil } : row);
        if (redeemUntil && noWindowColumn(grantError)) ({ data: grant, error: grantError } = await mint(row));
        if (!grantError && grant?.id) {
          logStep(reused ? "The member's open grant handed back" : "Pro grant issued for the full analysis", { grant: grant.id });
          trackPerformance(requestStartTime, 'create-checkout', true, { proIncluded: true });
          return new Response(JSON.stringify({
            url: `${origin}/success?session_id=pro_${grant.id}`,
            sessionId: `pro_${grant.id}`,
            proIncluded: true,
          }), { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 200 });
        }
        // OVER THE CAP (owner decision D7): fair use, never a charge.
        const cap = grantCapOf(grantError);
        if (cap) {
          const answer = fairUseAnswer(cap);
          logStep("Pro grant refused by the cap", { cap });
          return new Response(JSON.stringify(answer.body), { status: answer.status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
        }
        // Never a charge for an included tool: a failed mint is a retry.
        logStep("Pro grant insert failed", { error: grantError?.message ?? "no id returned" });
        return new Response(
          JSON.stringify({ error: "We couldn't unlock your included analysis just now. Please try again in a minute." }),
          { status: 503, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
      if (standing.trialing) logStep("Trialing plan: the full analysis is bought, not minted, while the trial runs");
    }

    // The EU/UK switch (off by default): a paid report delivered at once
    // needs the buyer's waiver of the withdrawal period first.
    const consentMissing = euConsentRefusal(env, "payment", requestBody);
    if (consentMissing) {
      return new Response(
        JSON.stringify(euConsentAnswer(consentMissing)),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }
    const policy = policyMetadata(requestBody, env);

    // Optional coupon code (normalize to UPPERCASE)
    const normalizedPromoCode =
      typeof promoCode === "string" ? promoCode.trim().toUpperCase() : "";

    let promotionCodeId: string | null = null;

    if (normalizedPromoCode) {
      logStep("Promo code provided", { promoCode: normalizedPromoCode });

      const promotionCodes = await stripe.promotionCodes.list({
        code: normalizedPromoCode,
        active: true,
        limit: 1,
      });

      if (!promotionCodes.data.length) {
        logStep("Promo code not found/invalid", { promoCode: normalizedPromoCode });
        return new Response(
          JSON.stringify({
            error: "Invalid coupon code. Please check the code and try again.",
          }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      promotionCodeId = promotionCodes.data[0].id;
      logStep("Promo code resolved", { promotionCodeId });
    }

    // Calculate amount in the requested currency
    const { amount, currency } = calculateAmount(requestedCurrency || "usd");
    logStep("Calculated price", { amount, currency, baseUSD: BASE_PRICE_USD });

    // Validate calculated amount (sanity check)
    if (amount < 100 || amount > 10000000) { // Between $1 and $100,000 equivalent
      logStep("Invalid calculated amount", { amount });
      return new Response(
        JSON.stringify({ error: "Invalid payment amount. Please refresh and try again." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // One key for this request and its retries (see generateIdempotencyKey).
    const idempotencyKey = generateIdempotencyKey();

    // Create session params
    const sessionParams: Stripe.Checkout.SessionCreateParams = {
      line_items: [
        {
          price_data: {
            currency: currency,
            product_data: {
              name: "Resume Booster Analysis",
              description: "Comprehensive AI-powered resume analysis with ATS optimization, bullet rewrites, and action plan",
            },
            unit_amount: amount,
          },
          quantity: 1,
        },
      ],
      mode: "payment",
      success_url: `${origin}/success?session_id={CHECKOUT_SESSION_ID}`,
      // Backing out of Stripe lands here, and the page offers the way back to
      // what they were buying (L3-15), so it is told which product.
      cancel_url: `${origin}/payment-failed?product=fullAnalysis`,
      allow_promotion_codes: true, // Enable coupon/promo code input field
      // Every value here is kept by Stripe for the life of the account, so
      // only what Stripe itself needs and nothing a person wrote.
      metadata: {
        originalCurrency: currency,
        baseAmountUSD: BASE_PRICE_USD.toString(),
        product_type: 'full_analysis',
        language: checkoutLanguage,
        ...buyerMetadata(caller),
        ...policy,
      },
      // THE ACCOUNT THAT BOUGHT IT (CP-022) and its verified address (CP-012).
      ...buyerSessionFields(caller),
      ...(receiptEmail ? { customer_email: receiptEmail } : {}),
      // Additional reliability settings
      expires_at: Math.floor(Date.now() / 1000) + 30 * 60, // Session expires in 30 minutes
      // A signed-in buyer's receipt; tax and the billing address only with the EU/UK switch on.
      ...(sessionPolicy({ mode: "payment", env, receiptEmail }) as Partial<Stripe.Checkout.SessionCreateParams>),
    };

    if (promotionCodeId) {
      sessionParams.discounts = [{ promotion_code: promotionCodeId }];
      // Stripe takes one of the two fields, so the code box is left out, not sent as false.
      delete sessionParams.allow_promotion_codes;
    }

    // Create checkout session with retry logic
    const session = await createStripeSessionWithRetry(stripe, sessionParams, idempotencyKey);

    // WHAT THE PURCHASE WAS BOUGHT AGAINST (C-S14-010): the stored copy's id
    // stays on our side, keyed by the session, so analyze-resume can read the
    // résumé, posting and LinkedIn text by the purchase for the 24 hours the
    // store keeps them. Never blocks the purchase: a reference not written in
    // time leaves the analysis as it was before, asking the page for them.
    const tempResumeId = tempResumeIdOf(requestBody?.tempSessionId);
    if (tempResumeId) {
      let wait: ReturnType<typeof setTimeout> | undefined;
      const kept = await Promise.race([
        rememberCheckoutResume(supabase, session.id, tempResumeId),
        new Promise<"slow">((resolve) => { wait = setTimeout(() => resolve("slow"), RESUME_REF_WAIT_MS); }),
      ]);
      clearTimeout(wait);
      if (kept !== "recorded") logStep("Résumé reference not kept", { sessionId: session.id, outcome: kept });
    }
    // Whether the page held a posting when it checked out: kept with the
    // start, so the success page can ask for the posting even once the
    // stored copy has expired.
    const hasPosting = typeof requestBody?.hasJobDescription === "boolean" ? requestBody.hasJobDescription : null;

    // The start is on record before the browser has the url, so no
    // navigation can race it; keyed on the session id, so a second checkout
    // is a second row. Never blocks the purchase.
    await recordCheckoutStart(supabase, {
      stripeSessionId: session.id,
      checkoutFunction: "create-checkout",
      productType: "full_analysis",
      productId: "fullAnalysis",
      amountCents: session.amount_total ?? amount,
      currency: session.currency ?? currency,
      mode: session.mode ?? "payment",
      context: checkoutContextOf(requestBody),
      metadata: { promo: !!promotionCodeId, requestedCurrency: requestedCurrency ?? null, termsVersion: policy.terms_version || null, referral: !!policy.referral_code, withdrawalWaiver: policy.withdrawal_waiver ?? null, ...(hasPosting !== null ? { hasPosting } : {}), ...(ownerTestMode ? { testMode: true } : {}) },
    });
    // The account behind the session, before the browser has the url.
    await recordCheckoutBuyer(supabase, { stripeSessionId: session.id, caller, checkoutFunction: "create-checkout", productType: "full_analysis", address: clientAddressOr(req.headers, "") || null });

    trackPerformance(requestStartTime, 'create-checkout', true, { currency, amount });
    logStep("Checkout session created", { sessionId: session.id, currency, amount });

    return new Response(JSON.stringify({ url: session.url, sessionId: session.id }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 200,
    });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    trackPerformance(requestStartTime, 'create-checkout', false, { error: errorMessage });
    console.error("[CREATE-CHECKOUT] Error:", errorMessage, error);
    
    // Provide more specific error messages
    let userMessage = "Failed to create checkout session. Please try again.";
    let statusCode = 500;
    
    if (errorMessage.includes('Invalid API Key') || errorMessage.includes('api_key')) {
      userMessage = "Payment service configuration error. Please contact support.";
      statusCode = 503;
    } else if (errorMessage.includes('authentication')) {
      userMessage = "Payment service authentication error. Please contact support.";
      statusCode = 503;
    } else if (errorMessage.includes('currency')) {
      userMessage = "Invalid currency. Please refresh and try again.";
      statusCode = 400;
    } else if (errorMessage.includes('amount')) {
      userMessage = "Invalid payment amount. Please refresh and try again.";
      statusCode = 400;
    } else if (errorMessage.includes('rate_limit') || errorMessage.includes('too many requests')) {
      userMessage = "Payment service is busy. Please wait a moment and try again.";
      statusCode = 429;
    } else if (errorMessage.includes('timeout') || errorMessage.includes('network')) {
      userMessage = "Connection to payment service timed out. Please try again.";
      statusCode = 503;
    }
    
    return new Response(JSON.stringify({ error: userMessage }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: statusCode,
    });
  }
});