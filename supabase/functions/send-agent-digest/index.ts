// deploy-stamp: 2026-10-09T14:00Z
// Agent morning email — the last hop of the overnight loop.
//
// agent-runner already scores fresh postings against each mandate and writes
// the survivors to agent_queue with their REASONS. Until now nothing told the
// candidate: the Morning Queue was a page you had to remember to open. This
// sends the shortlist, with the same reasons the UI shows, before they're up.
//
// Discipline this inherits from the rest of the platform:
//   - Never email an empty shortlist. No picks = no send. The claim's stamp
//     stays: the read found no ready pick made since the last mail, so the
//     window it closes held nothing to tell (review of the wave-3
//     integration; a cursor handed back here kept the mandate at the head of
//     every later claim).
//   - Entitlement is re-checked at SEND time against agent_subscribers, not
//     assumed from the mandate — a lapsed subscriber stops receiving.
//   - Reasons are the stored ones. This email never re-derives or embellishes:
//     if the runner didn't record a reason, the email doesn't claim one.
//   - The footer says what THIS mandate's agent does (register L9-14): it told
//     every subscriber "We never submit anything for you - you always press
//     send", including auto-mode accounts that were sold "applies for you".
//     apply_mode is read per mandate; review says nothing goes until released,
//     auto says the agent sends within its daily cap, and a mode that could
//     not be read gets no sentence at all rather than a guess.
//
// Trigger on a schedule shortly after agent-runner: POST {"action":"send"}.
//
// THE BATCH ANSWERS THE SCHEDULER AND OUR SERVICE ROLE, NOBODY ELSE
// (2026-10-04). It answered any POST and stamped email_last_sent_at only after
// the awaited send, so concurrent posts each read the same due mandates and
// mailed every subscriber once per post. The cron now sends x-email-cron
// (_shared/email-cron.ts), and mandates are CLAIMED by agent_digest_claim_batch,
// which stamps them in the statement that chooses them (FOR UPDATE SKIP
// LOCKED, at most once per 20 hours).
//
// WHAT A SKIP DOES TO THE CLAIM (review of the wave-3 integration,
// 2026-10-10; 20261009144000). The claim orders by email_attempted_at, then
// the cursor, NULLS FIRST, and takes 500 a run. Every skip used to hand the
// cursor back, so 500 mandates that are never mailed (lapsed plans, pass
// buyers, opted in by default, and empty shortlists) sat at the head of every
// claim and nobody behind them was reached. Now:
//   - not entitled, suppressed, no address, or an empty shortlist: the claim's
//     stamps stay. There is nothing to tell, and the mandate is looked at a
//     day later, behind the rest;
//   - a failed send, a failed plan read or a failed shortlist read: the cursor
//     goes back, so the window is retried, but the attempt stamp stays, so it
//     waits behind every mandate not yet tried;
//   - claimed but never reached before the clock: both stamps go back.
import { Resend } from "https://esm.sh/resend@2.0.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { ACCOUNT_SUBSCRIPTION_RPC, entitledAccounts } from "../_shared/agent-entitlement.ts";
import { isScheduledCaller } from "../_shared/email-cron.ts";
import { sameSecret } from "../_shared/service-caller.ts";
import { CUSTOMER_REPLY_TO } from "../_shared/customer-mail.ts";
import { sellerFooterHtml } from "./seller-footer.ts";
import { oneClickHeaders, oneClickUrl, redirectToConfirm, unsubscribeParams, unsubscribePageUrl } from "../_shared/unsubscribe-link.ts";

// Provable from outside without sending anything: every response, the CORS
// preflight included, carries this in x-fn-build.
// 2026-10-09.24: the unsubscribe is the confirm page and an RFC 8058
// one-click POST; a GET changes nothing (S11-132).
// 2026-10-11.25 (wave 4): the batch waited for the seller's legal name and
// postal address.
// 2026-10-27.1 (sales stay on, owner 2026-10-27): it does not, as on main,
// and no response carries a marketing-state header.
// 2026-11-09.1 (cost wave, lane ci-edge, cost audit 2026-11-08 Do first #10): the CORS answer says Access-Control-Max-Age 7200, so a browser asks the preflight once per two hours instead of before every call.
// 2026-11-12.1 (bug round of 2026-11-08, part A, mail lane): each recipient is checked against the do-not-mail list, fit is scored only against the owner's own scan, postings are dated by the calendar day, and every run is stamped.
// 2026-12-27: re-stamped for the copy audit's shared changes (Terms version 2026-12-27
// accepted beside 2026-07-10; seller named, mail footer with the contact address).
// send-agent-digest.2027-01-01.1 (job-board .135 upload room): seller-footer.ts moved from _shared into this folder, the only function
// importing it; code unchanged. Lovable uploads job-board with the whole of _shared.
const FN_BUILD = "send-agent-digest.2027-01-01.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Max-Age": "7200",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "x-fn-build": FN_BUILD,
};
const SITE_URL = "https://resumebooster.work";
// Never more than one morning mail per ~20h, even if the cron double-fires:
// the floor lives in agent_digest_claim_batch (20261004100000).
const CLAIM_BATCH = 500;
// Nothing new starts after 100 s; a claimed mandate not reached is handed
// back with its cursor intact (S8-052: the isolate dies near 150 s).
const RUN_BUDGET_MS = 100_000;
const MAX_ROWS_IN_EMAIL = 6;
/**
 * THE RUN IS STAMPED (NB-37): job_board_meta mail_run:agent_digest = {at,
 * due, sent, givenBack, refused}, read by mail-watch R11, so a digest that
 * stops trying is seen. due is the mails composed after the run's own
 * opt-outs, entitlement and suppressions. Counts and a time only, best effort.
 */
const RUN_STAMP_KEY = "mail_run:agent_digest";

// deno-lint-ignore no-explicit-any
async function stampRun(db: SupabaseClient<any, any, any>, counts: { due: number; sent: number; givenBack: number; refused: number }) {
  const at = new Date().toISOString();
  try {
    const { error } = await db.from("job_board_meta").upsert({ k: RUN_STAMP_KEY, v: { at, ...counts }, updated_at: at }, { onConflict: "k" });
    if (error) console.warn("[AGENT-DIGEST] run stamp not written:", String(error.message ?? "").slice(0, 120));
  } catch (e) {
    console.warn("[AGENT-DIGEST] run stamp not written:", (e as Error)?.message?.slice(0, 120));
  }
}

/** The footer's sentence for a mandate's apply mode; null when the mode is unknown. */
export function modeSentence(mode: { apply_mode?: unknown; auto_apply_daily_cap?: unknown } | undefined): string | null {
  if (mode?.apply_mode === "review") return "Your agent is in review mode: nothing is sent until you release it from your queue.";
  if (mode?.apply_mode === "auto") {
    const cap = Number(mode.auto_apply_daily_cap);
    return Number.isFinite(cap) && cap > 0
      ? `Your agent is in auto mode: it sends applications for you, up to ${cap} a day. Hold any of these from your queue.`
      : "Your agent is in auto mode: it sends applications for you within your daily cap. Hold any of these from your queue.";
  }
  return null;
}

function escapeHtml(text: string | number | undefined | null): string {
  if (text === undefined || text === null) return "";
  return String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#039;");
}

async function hmacToken(id: string): Promise<string> {
  const secret = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "digest-secret";
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(id.toLowerCase()));
  return Array.from(new Uint8Array(sig)).slice(0, 16).map((b) => b.toString(16).padStart(2, "0")).join("");
}

type Reason = { k: string; pct?: number; n?: number; days?: number; top?: string[] };

/** Render the runner's stored reasons as plain English. Only what it recorded. */
function reasonText(reasons: unknown): string {
  const rs = Array.isArray(reasons) ? reasons as Reason[] : [];
  const out: string[] = [];
  for (const r of rs) {
    if (r.k === "fit" && typeof r.pct === "number") {
      const top = Array.isArray(r.top) ? r.top.filter(Boolean).slice(0, 3) : [];
      out.push(top.length ? `${r.pct}% match · ${top.join(", ")}` : `${r.pct}% match`);
    } else if (r.k === "fills" && typeof r.n === "number") {
      out.push(`${r.n} roles actually filled recently`);
    } else if (r.k === "fresh" && typeof r.days === "number") {
      out.push(r.days === 0 ? "posted today" : r.days === 1 ? "posted yesterday" : `posted ${r.days}d ago`);
    } else if (r.k === "salary") {
      out.push("meets your pay floor");
    }
  }
  return out.join(" · ");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  const supabase = createClient(Deno.env.get("SUPABASE_URL") ?? "", serviceKey);
  const url = new URL(req.url);

  // ── Unsubscribe — turns email_opt_in off (_shared/unsubscribe-link.ts) ──
  // A GET (the link in every shortlist already sent, and every mail scanner
  // that follows it) changes nothing and opens the confirm page; only a POST
  // -- the page's button, or the mail client's RFC 8058 one-click --
  // unsubscribes (S11-132). It used to flip the flag on the GET, so a
  // corporate inbox's link prefetch silently ended a subscriber's mail.
  if (req.method === "GET" && url.searchParams.get("action") === "unsubscribe") {
    return redirectToConfirm("agent-digest", { id: url.searchParams.get("id") ?? "", token: url.searchParams.get("token") ?? "" });
  }
  if (req.method === "POST") {
    const un = await unsubscribeParams(req, url);
    if (un) {
      const id = un.id ?? "";
      const token = un.token ?? "";
      if (!/^[0-9a-f-]{36}$/i.test(id) || !sameSecret(token, await hmacToken(id))) {
        return json({ error: "invalid unsubscribe link" }, 400);
      }
      const { error: unErr } = await supabase.from("agent_mandates").update({ email_opt_in: false }).eq("user_id", id);
      if (unErr) {
        console.error("[AGENT-DIGEST] unsubscribe failed:", unErr.message);
        return json({ error: "could not unsubscribe right now" }, 503);
      }
      return json({ unsubscribed: true });
    }
  }

  try {
    // Explicit action gate, same contract as send-search-digest/send-market-
    // pulse: this function is verify_jwt=false so the cron can trigger it,
    // which means ANY anonymous POST reaches here — without the gate, a
    // stray POST ran a real send sweep (the ~20h throttle bounded the blast,
    // but the send hour became attacker-choosable). The cron posts
    // {"action":"send"}.
    let body: { action?: string } = {};
    try { body = await req.json(); } catch { /* empty body → gated below */ }
    if (body.action !== "send") {
      return new Response(JSON.stringify({ error: "POST { action: 'send' } to run a digest batch" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }
    if (!(await isScheduledCaller(req.headers, supabase, serviceKey))) {
      return json({ error: "The batch send is for the scheduler only." }, 401);
    }
    const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY");
    if (!RESEND_API_KEY) {
      return new Response(JSON.stringify({ error: "RESEND_API_KEY not configured" }),
        { status: 503, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }
    const resend = new Resend(RESEND_API_KEY);

    // THE CLAIM IS THE SELECTION: opted-in mandates not mailed in 20 hours,
    // stamped in the same statement, each with the stamp it had before (the
    // "new picks since" cursor, and what a give-back restores).
    const startedAt = Date.now();
    const { data: claimed, error: claimErr } = await supabase.rpc("agent_digest_claim_batch", { p_limit: CLAIM_BATCH });
    if (claimErr) throw claimErr;
    const list = ((claimed ?? []) as Array<{ ad_user_id: string; ad_email: string; ad_prev_sent_at: string | null; ad_prev_attempted_at?: string | null }>)
      .map((r) => ({
        user_id: r.ad_user_id, email: r.ad_email, email_last_sent_at: r.ad_prev_sent_at,
        attempted: "ad_prev_attempted_at" in r ? { prev: r.ad_prev_attempted_at ?? null } : undefined,
      }));
    if (list.length === 0) {
      await stampRun(supabase, { due: 0, sent: 0, givenBack: 0, refused: 0 });
      return json({ ok: true, sent: 0, skipped: 0, note: "no opted-in mandates due" });
    }
    /**
     * Hand a claim back: the cursor returns to where it was, so the window is
     * retried. A mandate this run tried keeps the claim's attempt stamp and
     * waits behind the rest; one never reached (`untouched`) gets that stamp
     * back too. The attempt stamp is written only when the claim returned it.
     */
    let givenBack = 0;
    const giveBack = async (m: { user_id: string; email_last_sent_at: string | null; attempted?: { prev: string | null } }, untouched = false) => {
      givenBack++;
      const patch: Record<string, string | null> = { email_last_sent_at: m.email_last_sent_at };
      if (untouched && m.attempted) patch.email_attempted_at = m.attempted.prev;
      const { error: gbErr } = await supabase.from("agent_mandates").update(patch).eq("user_id", m.user_id);
      if (gbErr) console.warn(`[AGENT-DIGEST] claim on ${m.user_id} not handed back:`, String(gbErr.message ?? "").slice(0, 120));
    };

    // Entitlement at SEND time, BY ACCOUNT (sweep S8-076): the plan
    // agent_subscription_rows answers for each claimed user id, the read every
    // other agent gate makes since 20261005130000. The digest used to look the
    // plan up by the mandate's address, so after an account or Stripe email
    // change it skipped a paying subscriber, or kept mailing a cancelled one.
    // A failed read entitles nobody, and every claim is given back.
    let entitled = new Set<string>();
    let plansUnread = false;
    {
      const ids = [...new Set(list.map((m) => m.user_id).filter(Boolean))];
      const { data: subs, error: subErr } = await supabase.rpc(ACCOUNT_SUBSCRIPTION_RPC, { p_user_ids: ids });
      if (subErr) { plansUnread = true; console.warn("[AGENT-DIGEST] subscription read failed; nobody is mailed this run:", String(subErr.message ?? "").slice(0, 120)); }
      else entitled = entitledAccounts(subs);
    }

    // What each agent actually does, for the footer. A failed read leaves the
    // map empty and every footer without a mode sentence.
    const modes = new Map<string, { apply_mode?: unknown; auto_apply_daily_cap?: unknown }>();
    {
      const { data: modeRows, error: modeErr } = await supabase
        .from("agent_mandates").select("user_id, apply_mode, auto_apply_daily_cap")
        .in("user_id", list.map((m) => m.user_id));
      if (modeErr) console.warn("[AGENT-DIGEST] apply_mode read failed; footers carry no mode sentence:", modeErr.message?.slice(0, 120));
      for (const r of (modeRows ?? []) as Array<{ user_id: string; apply_mode?: unknown; auto_apply_daily_cap?: unknown }>) modes.set(r.user_id, r);
    }

    // Global unsubscribes win over everything. THE LIST IS READ PER ADDRESS
    // (S14X-062): it was read whole, in one request with no range and its
    // error thrown away, so past PostgREST's 1,000 rows, or on a failed read,
    // a suppressed address was mailed.
    let sent = 0, skipped = 0, handedBack = 0, suppressed = 0, suppressionUnread = 0, refused = 0, due = 0;
    for (let i = 0; i < list.length; i++) {
      const m = list[i];
      if (Date.now() - startedAt >= RUN_BUDGET_MS) {
        for (const rest of list.slice(i)) { await giveBack(rest, true); handedBack++; }
        break;
      }
      // The plans could not be read: nobody is known to be entitled, so every
      // window is retried.
      if (plansUnread) { await giveBack(m); skipped++; continue; }
      // The set holds user ids; the address is only where the mail goes. A
      // mandate nobody may mail keeps the claim's stamps.
      if (!m.email || !entitled.has(m.user_id)) { skipped++; continue; }
      // A hit keeps the claim's stamps; a read that failed retries the window.
      const { data: stop, error: stopErr } = await supabase.from("suppressed_emails").select("reason").eq("email", m.email.toLowerCase()).maybeSingle();
      if (stopErr) {
        console.warn(`[AGENT-DIGEST] do-not-mail read failed for ${m.user_id}; claim given back:`, String(stopErr.message ?? "").slice(0, 120));
        await giveBack(m); suppressionUnread++; skipped++; continue;
      }
      if (stop) { suppressed++; skipped++; continue; }

      // Only picks the user hasn't been told about. Still 'ready' = not yet
      // approved or dismissed in the UI, so the mail never re-surfaces a
      // posting they already actioned.
      let q = supabase.from("agent_queue")
        .select("posting_id, title, company, location, apply_url, salary, fit_pct, reasons, created_at")
        .eq("user_id", m.user_id)
        .eq("status", "ready")
        .order("fit_pct", { ascending: false })
        .limit(MAX_ROWS_IN_EMAIL);
      if (m.email_last_sent_at) q = q.gt("created_at", m.email_last_sent_at);
      const { data: picks, error: picksErr } = await q;
      // A shortlist that could not be read is not an empty one: retry the window.
      if (picksErr) { await giveBack(m); skipped++; continue; }

      const rows = (picks ?? []) as Array<{
        posting_id: string; title: string; company: string; location: string | null;
        apply_url: string; salary: string | null; fit_pct: number | null; reasons: unknown;
      }>;
      // Never email an empty shortlist. The claim's stamp stays: this read found
      // no ready pick made since the last mail, so the window holds nothing to
      // lose, and handing the cursor back kept the mandate at the head of the
      // queue.
      if (rows.length === 0) { skipped++; continue; }

      const token = await hmacToken(m.user_id);
      // The link opens the confirm page on our own domain; the headers give
      // the mail client a one-click POST (S11-132).
      const unsubParams = { id: m.user_id, token };
      const unsubUrl = unsubscribePageUrl("agent-digest", unsubParams);
      const unsubHeaders = oneClickHeaders(oneClickUrl(Deno.env.get("SUPABASE_URL") ?? "", "send-agent-digest", unsubParams));
      const queueUrl = `${SITE_URL}/account?utm_source=email&utm_medium=agent_digest#agent`;

      const itemsHtml = rows.map((r) => {
        const why = reasonText(r.reasons);
        return `
        <tr><td style="padding:12px 0;border-bottom:1px solid #eef2f7">
          <div style="font-size:14px;font-weight:600;color:#0f172a">${escapeHtml(r.title)}</div>
          <div style="font-size:12px;color:#64748b;margin-top:2px">${escapeHtml(r.company)}${r.location ? " · " + escapeHtml(r.location) : ""}${r.salary ? " · " + escapeHtml(r.salary) : ""}</div>
          ${why ? `<div style="font-size:12px;color:#16a34a;margin-top:3px">${escapeHtml(why)}</div>` : ""}
        </td><td style="padding:12px 0;border-bottom:1px solid #eef2f7;text-align:right;vertical-align:middle">
          <a href="${escapeHtml(r.apply_url)}" style="font-size:12px;color:#2563eb;text-decoration:none;font-weight:600">Open&nbsp;→</a>
        </td></tr>`;
      }).join("");

      const n = rows.length;
      const footer = modeSentence(modes.get(m.user_id));
      const html = `
<!DOCTYPE html><html><body style="margin:0;padding:0;background:#f1f5f9;font-family:Helvetica,Arial,sans-serif">
  <div style="max-width:560px;margin:0 auto;padding:24px 16px">
    <div style="text-align:center;padding:0 0 14px">
      <span style="font-size:17px;font-weight:800;color:#0f172a">Resume <span style="color:#2563eb">Booster</span></span>
      <div style="font-size:11px;color:#94a3b8;margin-top:2px">Your Apply Agent · overnight shortlist</div>
    </div>
    <div style="background:#fff;border:1px solid #e2e8f0;border-radius:14px;padding:22px">
      <p style="font-size:15px;color:#0f172a;margin:0 0 4px"><b>${escapeHtml(n)}</b> ${n === 1 ? "role is" : "roles are"} worth your morning</p>
      <p style="font-size:13px;color:#64748b;margin:0 0 16px">
        Checked overnight against your résumé, straight from companies' own job boards.
        Churny employers were skipped; each line says why it made the list.
      </p>
      <table style="width:100%;border-collapse:collapse">${itemsHtml}</table>
      <div style="text-align:center;margin-top:20px">
        <a href="${escapeHtml(queueUrl)}" style="display:inline-block;background:#2563eb;color:#fff;font-size:13px;font-weight:600;text-decoration:none;padding:10px 18px;border-radius:8px">Review in your queue</a>
      </div>
      ${footer ? `<p style="font-size:11px;color:#94a3b8;margin:16px 0 0;text-align:center">${escapeHtml(footer)}</p>` : ""}
    </div>
    <div style="text-align:center;padding:14px 0 0">
      <a href="${escapeHtml(unsubUrl)}" style="font-size:11px;color:#94a3b8">Stop these morning emails</a>
      ${sellerFooterHtml()}
    </div>
  </div>
</body></html>`;

      due++;
      try {
        const { error: sendErr } = await resend.emails.send({
          from: "Resume Booster <agent@resumebooster.work>",
          to: [m.email],
          reply_to: CUSTOMER_REPLY_TO,
          subject: n === 1 ? "1 role worth your morning" : `${n} roles worth your morning`,
          html,
          headers: unsubHeaders,
        });
        if (sendErr) { refused++; throw new Error(String((sendErr as { message?: string }).message ?? "send refused")); }
        // The claim's stamp is the new cursor.
        sent++;
      } catch (e) {
        // Send failed — the claim is handed back so the next run retries this window.
        console.warn(`[AGENT-DIGEST] send failed for ${m.user_id}:`, (e as Error)?.message?.slice(0, 150));
        await giveBack(m);
        skipped++;
      }
    }

    await stampRun(supabase, { due, sent, givenBack, refused });
    return json({ ok: true, sent, skipped, handedBack, suppressed, suppressionUnread });
  } catch (e) {
    console.error("[AGENT-DIGEST] error:", (e as Error)?.message);
    return json({ error: "Agent digest temporarily unavailable" }, 500);
  }
});

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}
