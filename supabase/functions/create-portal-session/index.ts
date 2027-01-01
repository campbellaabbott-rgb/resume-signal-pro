// deploy-stamp: 2026-10-09T13:00Z
// Opens the Stripe customer billing portal so Pro subscribers can update
// their card or cancel. Requires a signed-in user (JWT) — the portal exposes
// billing details, so an email in the body is not enough.
//
// Its Stripe read (checkProByEmail) refreshes the Pro cache, which since
// wave 2 also binds the row to the account a plan names (20261008130000).

import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import Stripe from "https://esm.sh/stripe@18.5.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";
import { checkProByEmail } from "../_shared/pro.ts";
import { accountProvenEmail } from "../_shared/account-proof.ts";
import { checkoutOrigin } from "../_shared/checkout-policy.ts";
import { refusedCallerBody, websiteTokenRefusal } from "../_shared/checkout-buyer.ts";
import { boundCustomerOfRows, portalCustomerOf, type BoundRow } from "../_shared/pro-answer.ts";

// Provable from outside without an account: every response, the CORS
// preflight included, carries this in x-fn-build.
// 2026-10-14.1 (R1 integration): _shared/mailbox-proof.ts gained the proof-row
// readers and maskEmail; provenMailbox, the one import here, is unchanged.
// 2026-10-14.23 (wave 4 round 2, checkout-catalogue; R1 stamped this function
// on a later day, so it keeps that day with a higher sequence): the portal
// returns to /account?portal=return, so the Pro card asks Stripe again and a
// plan cancelled there reads "Ends", not "Renews" (S12-076); a plan bound to
// this account is found by the account when the address on it has changed
// (S12-053, the portal half); a connected app's token, or one issued for
// another audience, is refused with a 401 and never opens the billing
// portal (critical-path CP-D, S9-001).
// 2026-11-03.1 (S9-001, fix/audit-rest-abuse): _shared/checkout-buyer.ts refuses a connected app's token whatever role it names, so one the access-token hook gave role mcp_client never opens the billing portal.
// 2026-11-10.1 (hotfix lane pro, sweep S14: M-S14-002): the customer a row
// bound to this account names is read before the Stripe lookup refreshes
// anything, and preferred whenever the address holds no live or owing plan,
// so a member whose billing email changed in Stripe's portal still reaches
// billing; a plan found only through the customer its row names is opened
// for the account it is bound to, never on a proof of the old mailbox; and a
// member with two bound plans is sent to the live or owing one, never to the
// one whose row was written last.
// 2026-11-10.2 (cost wave, lane ci-edge, cost audit 2026-11-08 Do first #10): the CORS answer says Access-Control-Max-Age 7200, so a browser asks the preflight once per two hours instead of before every call.
// 2026-11-12.1 (bug round of 2026-11-08, part A, payments lane, S14X-229): an address the account proved by code opens billing for an unbound plan.
// 2026-12-27: re-stamped for the copy audit's shared changes (Terms version 2026-12-27
// accepted beside 2026-07-10; seller named, mail footer with the contact address).
const FN_BUILD = "create-portal-session.2026-12-27.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Max-Age": "7200",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Expose-Headers": "x-fn-build",
  "x-fn-build": FN_BUILD,
};

/** Does a Pro or agent cache row bound to this account name this Stripe customer? */
async function rowBindsCustomer(
  // deno-lint-ignore no-explicit-any
  db: { from: (t: string) => any },
  userId: string,
  customerId: string,
): Promise<boolean> {
  for (const table of ["pro_subscribers", "agent_subscribers"]) {
    try {
      const { data, error } = await db.from(table).select("user_id")
        .eq("user_id", userId).eq("stripe_customer_id", customerId).limit(1);
      if (!error && Array.isArray(data) && data.length > 0) return true;
    } catch (_) {
      // An unread table proves nothing; the other proofs still apply.
    }
  }
  return false;
}

/**
 * The Stripe customer a Pro or agent cache row bound to this account names:
 * a live plan's first, then an owing one's, then any (Pro before agent,
 * newest first only between alike); null for none. The newest row alone used
 * to decide, and check-subscription's refresh of an ended plan made its row
 * the newest, so a member owing on another plan was sent to the ended one.
 */
async function boundCustomerOf(
  // deno-lint-ignore no-explicit-any
  db: { from: (t: string) => any },
  userId: string,
): Promise<string | null> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId)) return null;
  const rows: BoundRow[] = [];
  for (const table of ["pro_subscribers", "agent_subscribers"]) {
    try {
      const { data, error } = await db.from(table).select("stripe_customer_id, status, current_period_end, updated_at")
        .eq("user_id", userId).order("updated_at", { ascending: false }).limit(10);
      if (!error && Array.isArray(data)) rows.push(...(data as BoundRow[]));
    } catch (_) {
      // An unread table names no customer.
    }
  }
  return boundCustomerOfRows(rows);
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const stripeKey = Deno.env.get("STRIPE_SECRET_KEY");
    if (!stripeKey) throw new Error("STRIPE_SECRET_KEY is not set");
    const stripe = new Stripe(stripeKey, { apiVersion: "2025-12-15.clover" });

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
      { auth: { persistSession: false } },
    );

    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return new Response(JSON.stringify({ error: "Sign in required" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    // A connected app's token (or one issued for another audience) is not
    // the person on the website: the portal shows their card and can cancel.
    const notWebsite = websiteTokenRefusal(req.headers);
    if (notWebsite) {
      return new Response(JSON.stringify(refusedCallerBody(notWebsite)), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const jwt = authHeader.replace("Bearer ", "");
    const { data } = await supabase.auth.getUser(jwt);
    const email = data?.user?.email?.toLowerCase();
    if (!email) {
      return new Response(JSON.stringify({ error: "Sign in required" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const uid = data?.user?.id ?? "";
    // THE ACCOUNT'S OWN PLAN, WHEN ITS ADDRESS CHANGED (S12-053). Stripe is
    // searched by the account's CURRENT address, so after an address change a
    // subscriber's plan was not found and the portal answered 404 while the
    // plan kept charging. A cache row bound to this account names its
    // customer; that binding is the same proof the check below accepts.
    // READ BEFORE THE LOOKUP REFRESHES ANYTHING (S14, M-S14-002): the lookup
    // used to null the row's customer when the address search found nothing
    // (a billing email changed in Stripe's portal), so this read then found
    // no customer and the member was told "No subscription found".
    const boundCustomer = await boundCustomerOf(supabase, uid);
    const found = await checkProByEmail(stripe, supabase, email);
    // A plan the address's row reached through its customer is this
    // account's when the plan names it or a row bound to it names that customer.
    const foundIsOwn = found.matchedBy === "customer" && !!uid && !!found.stripeCustomerId &&
      (found.boundUserId === uid || await rowBindsCustomer(supabase, uid, found.stripeCustomerId));
    // The address's own live or owing plan is opened as before; then this
    // account's live or owing plan the lookup reached by its customer; then
    // the plan this account is bound to; otherwise whatever the lookup found.
    const { customerId, viaBinding, mailboxCounts } = portalCustomerOf(found, boundCustomer, foundIsOwn);
    if (!customerId) {
      return new Response(JSON.stringify({ error: "No subscription found for this account" }), {
        status: 404,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // A SESSION FOR AN ADDRESS IS NOT THE SUBSCRIBER (sweep S8-001). While
    // sign-ups are auto-confirmed, anyone can register a subscriber's address
    // and hold a session for it at once; the portal shows their card, address
    // and invoices and can cancel the plan. It opens here only for the account
    // the plan names (metadata.user_id) or a session that proved the mailbox.
    // Anyone else is sent to Stripe's own emailed portal login, which proves
    // the mailbox itself, so a paying password user can still cancel.
    //
    // A ROW THE DATABASE ALREADY BINDS COUNTS TOO (S11-015; owner decision
    // 2026-10-11). Plans bought before checkouts stamped metadata.user_id
    // carry no buyer in Stripe, but 20261008130000 bound their cache rows to
    // the account, and check-subscription reads them as this account's. Such
    // a subscriber was offered "Manage subscription" and then refused. A Pro
    // or agent row bound to THIS account whose stripe_customer_id is the
    // customer the portal would open is the proof the plan gates accept.
    //
    // A PLAN THE ADDRESS DID NOT FIND IS NOT OPENED ON A PROOF OF THE ADDRESS
    // (S14): a customer found only because the address's cache row names it
    // no longer carries that address in Stripe, so only the binding counts.
    const foundIt = found.stripeCustomerId === customerId;
    const bound = !!uid && (viaBinding || (foundIt && found.boundUserId === uid) || await rowBindsCustomer(supabase, uid, customerId));
    // The account's proof of its address, as the other account pages read it
    // (S14X-229): a session proof, or R1's recorded code or link proof.
    const proven = bound || (mailboxCounts && !!(await accountProvenEmail(data?.user, jwt, {
      db: supabase,
      confirmedSince: Deno.env.get("EMAIL_CONFIRMED_SINCE") ?? null,
      supabaseUrl: Deno.env.get("SUPABASE_URL") ?? "",
      anonKey: Deno.env.get("SUPABASE_ANON_KEY") ?? "",
    })));
    if (!proven) {
      const loginUrl = Deno.env.get("STRIPE_PORTAL_LOGIN_URL") ?? "";
      if (/^https:\/\/billing\.stripe\.com\//.test(loginUrl)) {
        return new Response(JSON.stringify({ url: loginUrl, verify: "email" }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      return new Response(JSON.stringify({
        error: "To protect your billing details, open billing from the link in your Stripe receipt, or email resumeboostersupp@gmail.com from this address.",
        code: "mailbox_unproven",
      }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    // Only our own hosts get the subscriber back (S8-060).
    const origin = checkoutOrigin(req.headers.get("origin"), (k) => Deno.env.get(k));
    const portal = await stripe.billingPortal.sessions.create({
      customer: customerId,
      // The marker tells the Pro card to ask Stripe again (check-subscription
      // fresh), so a cancel made in the portal shows at once (S12-076).
      return_url: `${origin}/account?portal=return`,
    });

    return new Response(JSON.stringify({ url: portal.url }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    console.error("[CREATE-PORTAL-SESSION] Error:", error);
    return new Response(JSON.stringify({ error: error instanceof Error ? error.message : "Unknown error" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
