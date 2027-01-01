// Stripe payment reconciliation sweep (robustness #5).
//
// The safety net for a dropped webhook. stripe-webhook writes an idempotency
// marker to used_stripe_sessions at the TOP of triggerProductDelivery for EVERY
// paid checkout session (one-time products, scan packs, subscriptions alike), and
// the browser success-page path (verify-product-purchase) claims the same marker.
// So a session Stripe reports as PAID with NO marker means BOTH fulfilment paths
// missed it — a customer who paid and got nothing.
//
// This lists recent paid sessions from Stripe (the source of truth for money),
// cross-checks the markers, RE-DELIVERS each orphan through stripe-webhook, and
// EMAILS THE OWNER what it found and what each re-delivery did. It never moves
// money, and the HTTP response carries counts only (no PII).
//
// RE-DELIVERY (2026-11-03.1, audit S13-028). The alarm used to say "recover
// each via the recover-purchase function", and that function reads only
// purchased_content, which an order the webhook never saw does not have: it
// answered {found:false}, and the buyer was never mailed. Now each orphan's
// completed-checkout event is rebuilt from the session Stripe listed, signed
// with STRIPE_WEBHOOK_SECRET in Stripe's own scheme (reconcile.ts,
// redeliveryOf) and posted to stripe-webhook, which runs the delivery it
// missed exactly as for Stripe: the claim, the order row and the buyer's
// mail. A session counts as re-delivered only when its ORDER ROW
// (product_deliveries) says it was delivered: the webhook writes the claim
// marker before it generates anything, so a marker alone is a claim, and a
// claimed order that is still generating or failed is said as such (the
// fixer's review). Each session is re-sent at most once a fortnight (a door per
// session, given back when the webhook did not answer 2xx, so the next run
// tries again), at most MAX_REDELIVERIES a run. The owner's mail names, per
// session, what happened and, for one that did not take, the manual remedy:
// resend the event from the Stripe Dashboard.
//
// THE RUN HAS A CLOCK (the recheck of S13-028). Ten re-deliveries at 25 s each,
// after a list that could wait on Stripe for minutes, pass the platform's cut of
// an isolate at about 150 s: the sweep died before its mail and its stamp, and
// what it found went with it. Now the list stops at LIST_BUDGET_MS and keeps
// what it read, no re-delivery starts past RUN_BUDGET_MS and none runs past
// RUN_HARD_MS, each mail attempt is bounded, and a session left over is said as
// such and counted in `deferred`. It takes no door, so the next run sends it.
//
// WHO MAY RUN IT (2026-10-04 completeness review). It used to answer anyone:
// "counts only, so no secret gate is needed". But every POST paged through up
// to 20 Stripe list calls on our key, with a lookback the caller chose -- an
// unauthenticated amplifier for spending our Stripe rate limit, which every
// checkout shares. It now answers only:
//   - the pg_cron job, whose x-reconcile-cron key migration 20261005113000
//     generated in the vault (reconcile_cron_key_matches checks it and never
//     returns it), or
//   - the service-role key, or the owner's ADMIN_API_KEY (x-admin-key), for a
//     hand-run.
// Anything else is a 401 before any client is built or any Stripe call made.
// The lookback stays bounded (1 hour to 14 days) and the paging at 20 pages.
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import Stripe from "https://esm.sh/stripe@18.5.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { Resend } from "https://esm.sh/resend@2.0.0";
import { findOrphanSessions, redeliveryOf, redeliveryOutcomeLine, redeliveryStateOf, type DeliveryRow, type ReconcileSession } from "./reconcile.ts";
import { isServiceRoleCaller } from "../_shared/service-caller.ts";
import { adminKeyAccepted, adminKeyRefusal } from "../_shared/admin-key.ts";
import { checkoutSessionSettled } from "../_shared/pass-settlement.ts";
import { buyerEmailOf } from "../_shared/buyer-email.ts";

// The only external tell of which bundle is live. Bump on every deploy — twice
// this month a fix was "deployed" and the old code was still answering, and the
// version marker is the single thing that separates that from a job not running.
// 2026-11-03.1 (audit-rest money, S13-028): each orphan is re-delivered
// through stripe-webhook, and the owner's mail says what each re-delivery did
// instead of naming a recovery function that could not find the order.
// Also 2026-11-03.1 (the audit-rest fixer): "delivered" is read from the
// order row, never from the claim marker alone.
// Also 2026-11-03.1 (audit-rest held mail): the run keeps a clock, so its mail
// and its stamp always happen and what is left waits for the next run.
// 2026-11-21.1 (bug round of 2026-11-19, lane payments-delivery, S10-082):
// the marker read's error is read, the ids go 100 at a time, and a run whose
// read failed judges no orphan (no false alarm, no re-delivery) and says so.
// 2026-12-27.1 (fix/1227-admin-lockout): a wrong x-admin-key counts toward the admin lockout, and a locked address is a 429 (_shared/admin-key.ts adminKeyRefusal).
const BUILD_VERSION = "2026-12-27.1";
const FN_BUILD = `reconcile-stripe.${BUILD_VERSION}`;

const MAX_PAGES = 20;
const DEFAULT_LOOKBACK_HOURS = 48;
const MAX_LOOKBACK_HOURS = 24 * 14;
/** Sessions re-sent to stripe-webhook in one run; the rest wait for the next. */
const MAX_REDELIVERIES = 10;
/** One re-delivery's wait for the webhook's answer. */
const REDELIVERY_MS = 25_000;
/** A session is re-sent at most once in this window (a door per session). */
const REDELIVERY_DOOR_MINUTES = 14 * 24 * 60;
/** Stop asking Stripe for more pages this far into the run; keep what was read. */
const LIST_BUDGET_MS = 45_000;
/** One list call's wait, with one retry. The SDK's own defaults allow minutes. */
const LIST_CALL_MS = 15_000;
/** No new re-delivery starts this far into the run. */
const RUN_BUDGET_MS = 90_000;
/** A re-delivery in flight is cut here, which leaves the mail and the stamp their time. */
const RUN_HARD_MS = 105_000;
/** One attempt at the owner's mail; the SDK's send takes no signal. */
const MAIL_ATTEMPT_MS = 10_000;
/** Session ids per marker read: one list of every id grows the request past what one read carries. */
const MARKER_READ_CHUNK = 100;

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-reconcile-cron, x-admin-key",
  "Access-Control-Expose-Headers": "x-fn-build",
  "x-fn-build": FN_BUILD,
};
const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const unauthorized = () => json({ error: "Unauthorized" }, 401);

/** The promise's answer, or a rejection once `ms` have passed. */
function withClock<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const clock = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`no answer in ${ms} ms`)), ms);
  });
  return Promise.race([work, clock]).finally(() => clearTimeout(timer));
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  const startedAt = Date.now();
  const elapsed = () => Date.now() - startedAt;

  // The owner's key or the service role opens it outright. Otherwise only a
  // cron key long enough to be the vault's is even asked about, so a
  // stranger's POST costs no database call and no Stripe call.
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  const refused = await adminKeyRefusal(req.headers, req.headers.get("x-admin-key") ?? "");
  if (refused) return new Response(JSON.stringify({ error: refused.error }), { status: refused.status, headers: { ...cors, "Content-Type": "application/json" } });
  const byServer = isServiceRoleCaller(req.headers, serviceKey)
    || adminKeyAccepted(req.headers.get("x-admin-key") ?? "");
  const cronKey = req.headers.get("x-reconcile-cron") ?? "";
  if (!byServer && cronKey.length < 32) return unauthorized();

  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, serviceKey);
  if (!byServer) {
    const { data: matches, error: keyError } = await supabase.rpc("reconcile_cron_key_matches", { p_key: cronKey });
    if (keyError || matches !== true) {
      if (keyError) console.error("[RECONCILE-STRIPE] cron key check failed:", keyError.message?.slice(0, 160));
      return unauthorized();
    }
  }

  const stripeKey = Deno.env.get("STRIPE_SECRET_KEY");
  if (!stripeKey) return json({ error: "STRIPE_SECRET_KEY not configured" }, 500);
  const stripe = new Stripe(stripeKey, { apiVersion: "2025-12-15.clover" });

  let body: { lookbackHours?: number } = {};
  try { body = await req.json(); } catch { /* cron may send an empty body */ }
  // Look back long enough to clear Stripe's webhook retry window but stay inside
  // the 30-day used_stripe_sessions retention.
  const lookbackHours = Math.min(Math.max(Number(body.lookbackHours) || DEFAULT_LOOKBACK_HOURS, 1), MAX_LOOKBACK_HOURS);
  const sinceEpoch = Math.floor((Date.now() - lookbackHours * 3_600_000) / 1000);

  try {
    // Page through recent checkout sessions (Stripe = source of truth for money).
    const paid: ReconcileSession[] = [];
    // The listed session objects, kept for a re-delivery: the webhook reads
    // the session it is handed, so it gets Stripe's own copy.
    const listed = new Map<string, Stripe.Checkout.Session>();
    let startingAfter: string | undefined;
    // True when this run stopped reading before Stripe's list ended.
    let listCut = false;
    for (let page = 0; page < MAX_PAGES; page++) {
      if (page > 0 && elapsed() >= LIST_BUDGET_MS) { listCut = true; break; }
      let res: Stripe.ApiList<Stripe.Checkout.Session>;
      try {
        res = await stripe.checkout.sessions.list({
          created: { gte: sinceEpoch },
          limit: 100,
          ...(startingAfter ? { starting_after: startingAfter } : {}),
        }, { timeout: LIST_CALL_MS, maxNetworkRetries: 1 });
      } catch (e) {
        // The first page failing is a failed run. A later one must not lose
        // the orphans already found on the pages before it.
        if (page === 0) throw e;
        console.error(`[RECONCILE-STRIPE] list page ${page + 1} failed; working from what was read:`, e);
        listCut = true;
        break;
      }
      for (const s of res.data) {
        // Match the webhook's own definition of "should be fulfilled": paid,
        // or a payment-mode session a 100%-off code completed at $0.
        if (s.status === "complete" && checkoutSessionSettled(s)) {
          paid.push({
            id: s.id,
            // customer_details first: an anonymous buyer's address exists only there.
            email: buyerEmailOf(s),
            amountCents: s.amount_total ?? null,
            currency: s.currency ?? "usd",
            product: s.metadata?.product_name ?? s.metadata?.product_type ?? null,
            createdIso: new Date((s.created ?? 0) * 1000).toISOString(),
          });
          listed.set(s.id, s);
        }
      }
      if (!res.has_more || res.data.length === 0) break;
      startingAfter = res.data[res.data.length - 1].id;
    }

    // Which of those paid sessions have a fulfilment marker? (S10-082.) The
    // read's error was dropped, and every id went in one list, which 48
    // hours of sales can grow past what one request carries: a read that
    // failed left no marker, every paid session in the lookback counted as
    // an orphan, each was re-sent to the webhook and the owner was mailed a
    // false alarm. Now the ids go MARKER_READ_CHUNK at a time, and a run
    // with any read that failed judges no orphan at all: it says so in its
    // answer and its stamp, and the next run reads them again.
    const markers = new Set<string>();
    let markerReadFailed = false;
    const ids = paid.map((p) => p.id);
    for (let i = 0; i < ids.length && !markerReadFailed; i += MARKER_READ_CHUNK) {
      try {
        const { data: rows, error: markerError } = await supabase
          .from("used_stripe_sessions")
          .select("session_id")
          .in("session_id", ids.slice(i, i + MARKER_READ_CHUNK));
        if (markerError) {
          markerReadFailed = true;
          console.error("[RECONCILE-STRIPE] marker read failed; no orphan is judged this run:", String(markerError.message ?? markerError).slice(0, 160));
          break;
        }
        for (const r of (rows ?? []) as Array<{ session_id: string }>) markers.add(r.session_id);
      } catch (e) {
        markerReadFailed = true;
        console.error("[RECONCILE-STRIPE] marker read failed; no orphan is judged this run:", e);
      }
    }

    const orphans = markerReadFailed ? [] : findOrphanSessions(paid, markers);

    // RE-DELIVER EACH ORPHAN (S13-028). What happened to each, for the mail.
    const webhookSecret = Deno.env.get("STRIPE_WEBHOOK_SECRET") ?? "";
    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const outcome = new Map<string, string>();
    // Judged by the order row, never by the claim marker alone (the fixer's
    // review): redelivered counts what its row says is delivered.
    let redelivered = 0;
    let inProgress = 0;
    let failedAfterClaim = 0;
    let sent = 0;
    // Orphans this run had no room for. Their doors stay untaken, so the next run sends them.
    let deferred = 0;
    for (const o of orphans) {
      const session = listed.get(o.id);
      if (!webhookSecret || !supabaseUrl || !session) { outcome.set(o.id, "not re-sent: STRIPE_WEBHOOK_SECRET is not set"); continue; }
      if (sent >= MAX_REDELIVERIES) { outcome.set(o.id, `not re-sent: ${MAX_REDELIVERIES} a run, the next run sends it`); deferred++; continue; }
      if (elapsed() >= RUN_BUDGET_MS) { outcome.set(o.id, "not re-sent: the run's clock ran out, the next run sends it"); deferred++; continue; }
      const door = { p_door: "reconcile-redeliver", p_bucket: o.id.slice(0, 64), p_max: 1, p_window_minutes: REDELIVERY_DOOR_MINUTES };
      const { data: first, error: doorError } = await supabase.rpc("mail_door_take", door);
      if (doorError || first !== true) {
        outcome.set(o.id, doorError ? "not re-sent: its door could not be asked" : "re-sent before and still not delivered");
        continue;
      }
      sent++;
      let accepted = false;
      let status = "no answer";
      try {
        const { body, signature } = await redeliveryOf(session, webhookSecret);
        const res = await fetch(`${supabaseUrl}/functions/v1/stripe-webhook`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "stripe-signature": signature, Authorization: `Bearer ${serviceKey}` },
          body,
          signal: AbortSignal.timeout(Math.max(1000, Math.min(REDELIVERY_MS, RUN_HARD_MS - elapsed()))),
        });
        accepted = res.ok;
        status = String(res.status);
        await res.body?.cancel();
      } catch (e) {
        status = String(e).slice(0, 80);
      }
      if (!accepted) {
        // Given back, so the next run tries again.
        await supabase.from("mail_door_counts").delete().eq("door", door.p_door).eq("bucket", door.p_bucket);
        outcome.set(o.id, `re-delivery failed (${status})`);
        continue;
      }
      const { data: marked } = await supabase.from("used_stripe_sessions").select("session_id").eq("session_id", o.id).maybeSingle();
      if (!marked) {
        outcome.set(o.id, "re-sent and acknowledged, but still no delivery marker");
        continue;
      }
      // The marker is written before anything is generated: the order row
      // says what happened next.
      const { data: orderRows, error: orderError } = await supabase.from("product_deliveries")
        .select("status, email_sent_at, email_success, generation_error, email_error").eq("stripe_session_id", o.id).limit(5);
      if (orderError) {
        inProgress++;
        outcome.set(o.id, "claimed by the webhook; its order row could not be read, so not counted as delivered: check product_deliveries");
        continue;
      }
      const judged = redeliveryStateOf((orderRows ?? []) as DeliveryRow[]);
      if (judged.state === "delivered") redelivered++;
      else if (judged.state === "failed") failedAfterClaim++;
      else inProgress++;
      outcome.set(o.id, redeliveryOutcomeLine(judged));
    }

    // Did the alert actually leave the building? `null` means there was nothing
    // to send, which is NOT the same as a send that failed — and neither is the
    // same as a missing key. Orphans found with no RESEND_API_KEY currently
    // produces one console.error nobody reads, which would make the loudest
    // event this function can detect its quietest observable.
    let alerted: boolean | null = null;

    if (orphans.length > 0) {
      const resendKey = Deno.env.get("RESEND_API_KEY");
      const adminEmail = Deno.env.get("ADMIN_EMAIL") || "resumeboostersupp@gmail.com";
      if (resendKey) {
        const esc = (x: string | null) => (x ?? "—").replace(/[<>&]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;" }[c]!));
        const rows = orphans.map((o) =>
          `<tr><td>${o.createdIso}</td><td><code>${esc(o.id)}</code></td><td>${esc(o.email)}</td><td>${o.amountCents != null ? (o.amountCents / 100).toFixed(2) + " " + o.currency.toUpperCase() : "—"}</td><td>${esc(o.product)}</td><td>${esc(outcome.get(o.id) ?? null)}</td></tr>`,
        ).join("");
        const subject = `⚠️ ${orphans.length} paid Stripe session(s) the webhook missed: ${redelivered} delivered${failedAfterClaim ? `, ${failedAfterClaim} failed` : ""}${inProgress ? `, ${inProgress} still generating` : ""}${deferred ? `, ${deferred} left for the next run` : ""}`;
        const html = `<h2>Stripe reconciliation: ${orphans.length} paid session(s) the webhook missed</h2>`
          + `<p>These were PAID in Stripe in the last ${lookbackHours}h but had no <code>used_stripe_sessions</code> marker: the webhook (and the success-page fallback) both missed them. This sweep re-sent each one's completed-checkout event to stripe-webhook, which runs the delivery it missed and mails the buyer as it would have. Judged by each order's row in product_deliveries: ${redelivered} of ${orphans.length} are now delivered${failedAfterClaim ? `, ${failedAfterClaim} were claimed and then failed (refund them or send them by hand)` : ""}${inProgress ? `, ${inProgress} are claimed and still generating (not delivered yet)` : ""}${deferred ? `, ${deferred} were not re-sent in this run and the next run sends them` : ""}.</p>`
          + (listCut ? `<p>This run stopped reading Stripe's list before its end, so there may be more; the next run reads it again.</p>` : "")
          + `<p>For any row not re-delivered: in the Stripe Dashboard, open Developers, then Events, find the session's <code>checkout.session.completed</code> event and press Resend. That runs the same delivery.</p>`
          + `<table border="1" cellpadding="6" style="border-collapse:collapse"><tr><th>Created</th><th>Session</th><th>Email</th><th>Amount</th><th>Product</th><th>This sweep</th></tr>${rows}</table>`;
        // ALERTED MEANS ACCEPTED (CP-027). The SDK answers a refusal as
        // {error} without throwing, so "alerted: true" was recorded for a mail
        // Resend refused. Our own domain first, then Resend's onboarding
        // sender (which reaches only ADMIN_EMAIL); true only on an acceptance.
        const resend = new Resend(resendKey);
        alerted = false;
        for (const from of ["Resume Booster Alerts <alerts@resumebooster.work>", "Resume Booster Alerts <onboarding@resend.dev>"]) {
          try {
            const sent = await withClock(resend.emails.send({ from, to: [adminEmail], subject, html }), MAIL_ATTEMPT_MS) as { error?: { message?: string } | null } | undefined;
            if (!sent?.error) { alerted = true; break; }
            console.error(`[RECONCILE-STRIPE] owner email refused from ${from}:`, sent.error.message ?? "refused");
          } catch (e) {
            console.error(`[RECONCILE-STRIPE] owner email from ${from} failed:`, e);
          }
        }
      } else {
        alerted = false;
        console.error("[RECONCILE-STRIPE] RESEND_API_KEY not set — cannot alert on orphans");
      }
    }

    console.log(`[RECONCILE-STRIPE] ${paid.length} paid sessions over ${lookbackHours}h, ${orphans.length} orphan(s), ${redelivered} delivered, ${failedAfterClaim} failed after the claim, ${inProgress} still generating, ${deferred} left for the next run, list cut: ${listCut}, marker read failed: ${markerReadFailed}, ${elapsed()} ms`);

    // WHAT THE LAST SWEEP SAW, so a healthy result stops being indistinguishable
    // from no result. Counts only — session ids, addresses and amounts stay in
    // the owner email, because this row is read by an anon-facing status
    // endpoint and a sweep must not become a way to enumerate purchases.
    //
    // Note what is NOT written here: lastCronAt. That belongs to
    // reconcile_stripe_tick(), which only the scheduler can call. Keeping them
    // in separate rows keeps a hand-run from ever looking like a cron run.
    const stampedAt = new Date().toISOString();
    try {
      await supabase.from("job_board_meta").upsert({
        k: "reconcile_stripe_run",
        v: { at: stampedAt, buildVersion: BUILD_VERSION, checkedPaid: paid.length,
             orphans: orphans.length, redelivered, inProgress, failedAfterClaim, deferred, listCut, alerted, lookbackHours, markerReadFailed },
        updated_at: stampedAt,
      }, { onConflict: "k" });
    } catch (e) {
      // Never fail the sweep over its own bookkeeping. The email is the product
      // here; the stamp is only how we find out the email never happened.
      console.error("[RECONCILE-STRIPE] run stamp failed:", e);
    }

    // Counts only — never PII. A run that could not read the markers judged
    // nothing, so it answers 503: the cron's refusal count sees it.
    return json({ checkedPaid: paid.length, orphans: orphans.length, redelivered, inProgress, failedAfterClaim, deferred, listCut, alerted, lookbackHours,
                  markerReadFailed, buildVersion: BUILD_VERSION, at: stampedAt }, markerReadFailed ? 503 : 200);
  } catch (e) {
    console.error("[RECONCILE-STRIPE] error:", e);
    return json({ error: "reconciliation failed" }, 500);
  }
});
