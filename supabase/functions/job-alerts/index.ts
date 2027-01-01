// deploy-stamp: 2026-12-31T22:00Z
// EMAIL-ONLY JOB ALERTS (owner, 2026-12-06: "a really good plg motion").
//
// A visitor on /jobs, a field page or a company page leaves an address and
// gets that view's new openings on any day the board adds some (owner,
// 2026-12-12; 20261212100000), with no account. Four actions:
//
//   subscribe   (browser) writes a PENDING alert and mails one confirmation
//               link. Always answers the same "check your inbox", so it
//               never tells a caller whether an address is already on a list.
//               Limited to 8 sign-ups an hour per network (a keyed hash,
//               _shared/network-bucket.ts) and 5 a day per address.
//   confirm     (the site's /alerts/confirm page, a POST) turns it on. The
//               link in the mail opens that page; a mail scanner following a
//               GET confirms nothing.
//   unsubscribe the digest's one-click pattern (_shared/unsubscribe-link.ts).
//   send        (the scheduler only, x-email-cron) mails each confirmed alert
//               its new openings since the last mail, in the saved-search
//               digest's words, at most daily, never a posting twice;
//               up to ten listed, the new ones first (digest-more-jobs.ts).
//
// Pending alerts are never mailed anything but their one confirmation, and an
// address on suppressed_emails is never mailed at all.
import { Resend } from "https://esm.sh/resend@2.0.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { searchCallerHeader } from "../_shared/search-caller.ts";
import { boardReaderHeader } from "../_shared/board-reader-key.ts";
import { isScheduledCaller } from "../_shared/email-cron.ts";
import { sameSecret } from "../_shared/service-caller.ts";
import { SITE_URL as UNSUB_SITE, oneClickHeaders, oneClickUrl, unsubscribeParams } from "../_shared/unsubscribe-link.ts";

// The confirm page's list name lives here, not in the shared UnsubscribeList
// type: widening that type changes the source of every mailer importing it,
// so each would need a new build stamp and a deploy for no runtime change.
const unsubscribePageUrl = (params: Record<string, string>): string =>
  `${UNSUB_SITE}/email/unsubscribe#${new URLSearchParams({ list: "job-alert", ...params }).toString()}`;
const redirectToConfirm = (params: Record<string, string>): Response =>
  new Response(null, { status: 303, headers: { Location: unsubscribePageUrl(params), "Cache-Control": "no-store" } });
import { sellerFooterHtml } from "../_shared/seller.ts";
import { CUSTOMER_REPLY_TO } from "../_shared/customer-mail.ts";
import { mailSafeText } from "../_shared/mail-text.ts";
import { networkBucket } from "../_shared/network-bucket.ts";
// Byte-identical copies of ../send-search-digest/copy.ts and posted.ts: the
// platform uploads one function's folder (plus _shared), so an import from a
// sibling function does not bundle. Never edit the copies; cp the originals.
import { DIGEST_COPY, formatCount } from "./digest-copy.ts";
import { postedDaysAgo } from "./digest-posted.ts";
// A byte-identical copy of ../send-search-digest/more-jobs.ts (more jobs in each mail, 2026-12-25).
import { EXTRA_WINDOW_DAYS, SHOWN_MAX, pickExtras, plainText, widenTitleQuery } from "./digest-more-jobs.ts";
import { alertBoardFilters, alertBoardUrl, alertKey, alertLabel, labelAsWatched, normaliseAlertParams, normaliseEmail, type AlertParams } from "./alert.ts";
import { ACCOUNT_COPY, CONFIRM_COPY, alertLanguage } from "./copy.ts";

// 2026-12-19.1: re-stamp only, so a deploy of what changed since 2026-12-12.4 (digest-copy.ts, digest-posted.ts, this file) can be told from the live build.
// 2026-12-20.1 (debug round, 2026-12-20): a mail call that throws is a refused send (given back, or the sign-up asked again), never the end of the run; an alert the run never reached is due the next hour; a U.S. ZIP is watched as its state.
// 2026-12-22.1: re-stamp only; two commits after 89abf0e9 changed this function under the 12-20.1 stamp.
// 2026-12-25.1 (owner 12-25, "more jobs in each email", feat/1225-digest-more-jobs): the alert mail lists up to 10 postings, as the saved-search digest now does: the new ones (the count, 10 shown, was 5), then "still open and matching your search" (the alert's own filters, not new, never mailed to it, newest first, 30 days), then "similar roles" (digest-more-jobs.ts widenTitleQuery), each recorded in job_alert_sent; still sent only when something is new; a plain-text part beside the HTML.
// 2026-12-27.1 (copy audit round 2, owner 12-27): the footer's seller line names "Resume Booster" and the support address (_shared/seller.ts; no postal address exists to print). The Terms and Privacy pages published with it date themselves by this build (docs/deploy-ledger.json datedAtDeploy).
// 2026-12-30.1 (accounts-tools round 4): a resent confirmation keeps the first mail's link working (confirm_token_hash_prev, 20261230130000; audit M8); a second tab's sign-up of the same search answers "check your inbox", not 503 (L17); the send asks the board for every filter alert.ts keeps (more than six only while JOB_ALERT_ALL_FILTERS_ON, all-filters-switch.ts, which is off). Every write of the new column falls back without it while 20261230130000 is not applied.
// 2026-12-31.1 (full debug D5, mail): every send run is stamped (job_board_meta mail_run:job_alerts = {at, due, sent, givenBack, refused, everyHours: 1}), so mail-watch R11 sees the alerts stop running or send nothing; before, it watched the digest, the pulse and the agent digest only, and a job-alerts run whose every send was refused still answered 200.
const FN_BUILD = "job-alerts.2026-12-31.1";
const SITE_URL = "https://resumebooster.work";
const FROM = "Resume Booster <reports@resumebooster.work>";
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Max-Age": "7200",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "x-fn-build": FN_BUILD,
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const PER_NETWORK_HOUR = 8;
/**
 * SIGN-UPS FROM THE CONNECTOR (2026-12-12: a person in Claude or ChatGPT asks
 * for an alert; agent-mcp create_job_alert). Every such call reaches us from
 * the connector's own address, and the people behind it from a few platform
 * egress ranges, so the per-network figure above would refuse all but eight
 * an hour. The connector instead sends the service key, channel "agent" and
 * agentBucket: a hash of the caller's keyless allowance bucket, never an
 * address. Each bucket may start PER_AGENT_BUCKET_HOUR sign-ups an hour, the
 * whole channel PER_AGENT_CHANNEL_HOUR. A bucket the connector marks
 * agentShared is a whole platform's (every Claude user is one bucket there):
 * it is held only by the channel figure, so one person cannot spend everyone's
 * hour. The double opt-in is unchanged: the
 * address gets one confirmation link and nothing else until its owner presses it.
 */
const PER_AGENT_BUCKET_HOUR = 5;
const PER_AGENT_CHANNEL_HOUR = 60;
const AGENT_BUCKET = /^[0-9a-f]{16,64}$/;
const PER_ADDRESS_DAY = 5;
// A pending alert's confirmation may be sent again: every 10 minutes in the
// hour after it was asked for (the mail went to spam, the person asked twice),
// then once a day. A resend updates the row instead of inserting one, so the
// insert counts above never see it: without these, repeating the same sign-up
// every 10 minutes mailed one address ~144 times a day per search.
const RESEND_CONFIRM_AFTER_MS = 10 * 60 * 1000;
const RESEND_FAST_FOR_MS = 60 * 60 * 1000;
const RESEND_CONFIRM_SLOW_MS = 24 * 60 * 60 * 1000;
// Confirmation mails one address may get in a day, across all its pending alerts.
const CONFIRMS_PER_ADDRESS_DAY = 5;
const CLAIM_BATCH = 25;
const RUN_MAX = 400;
const RUN_BUDGET_MS = 100_000;
const BOARD_CALL_MS = 20_000;
const CANDIDATES = 60;
/**
 * THE RUN IS STAMPED (full debug D5, as the digest's NB-37). mail-watch R11
 * reads job_board_meta mail_run:<class> and rings when a class has not run
 * within its cadence plus 2 hours, or composed mail and sent none on two runs
 * in a row. The alerts wrote no stamp and no send-log row, so a cron switched
 * off, or a run whose every send the provider refused (the answer is still
 * 200), rang nothing. due is the mails composed, refused the ones the provider
 * would not take, givenBack every claim handed back; everyHours is 1 because
 * the job runs every hour. Counts and a time only; a stamp that cannot be
 * written never fails the run.
 */
const RUN_STAMP_KEY = "mail_run:job_alerts";
const RUN_EVERY_HOURS = 1;

const escapeHtml = (t: unknown) => String(t ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

/**
 * A column 20261230130000 adds, refused because the database predates it
 * (PostgREST: PGRST204 on a write, 42703 on a read). The write or read is
 * then made again without it, so a deploy of this build ahead of the
 * migration changes nothing that worked.
 */
const missingColumn = (e: { code?: string; message?: string } | null | undefined, col: string): boolean =>
  !!e && (e.code === "PGRST204" || e.code === "42703" || String(e.message ?? "").includes(col));

async function sha256Hex(s: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** The unsubscribe token: an HMAC of the alert id under the service key, as the digest's. */
async function unsubToken(id: string): Promise<string> {
  const secret = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "job-alerts-secret";
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(`job-alerts:${secret}`), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(id.toLowerCase()));
  return Array.from(new Uint8Array(sig)).slice(0, 16).map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** The board's answer for THIS window, or null when the board did not echo the window it applied (send-search-digest's rule). */
function windowAnswer(j: unknown, since: string): unknown {
  if (!j || typeof j !== "object") return null;
  const echoed = (j as { newSince?: unknown }).newSince;
  if (typeof echoed !== "string" || Date.parse(echoed) !== Date.parse(since)) return null;
  return j;
}

/** The run stamp (RUN_STAMP_KEY above). Never throws. */
// deno-lint-ignore no-explicit-any
async function stampRun(db: any, counts: { due: number; sent: number; givenBack: number; refused: number }) {
  const at = new Date().toISOString();
  try {
    const { error } = await db.from("job_board_meta").upsert({ k: RUN_STAMP_KEY, v: { at, ...counts, everyHours: RUN_EVERY_HOURS }, updated_at: at }, { onConflict: "k" });
    if (error) console.warn("[JOB-ALERTS] run stamp not written:", String(error.message ?? "").slice(0, 120));
  } catch (e) {
    console.warn("[JOB-ALERTS] run stamp not written:", String((e as Error)?.message ?? e).slice(0, 120));
  }
}

/**
 * One mail, and never a throw. The SDK returns { error } for a refusal it can
 * read but THROWS on a network failure or a 5xx that is not JSON, and a throw
 * here ended the request with every other
 * alert the run had claimed stamped as mailed.
 */
async function sendMail(resend: Resend, mail: Parameters<Resend["emails"]["send"]>[0]): Promise<{ error: unknown }> {
  try {
    return { error: (await resend.emails.send(mail)).error ?? null };
  } catch (e) {
    return { error: { message: `threw: ${String((e as Error)?.message ?? e).slice(0, 160)}` } };
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  const db = createClient(Deno.env.get("SUPABASE_URL") ?? "", serviceKey);
  const url = new URL(req.url);

  // ── Unsubscribe: a GET opens the confirm page, a POST unsubscribes ──
  if (req.method === "GET" && url.searchParams.get("action") === "unsubscribe") {
    return redirectToConfirm({ id: url.searchParams.get("id") ?? "", token: url.searchParams.get("token") ?? "" });
  }
  if (req.method === "GET") return json({ build: FN_BUILD });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  const un = await unsubscribeParams(req, url);
  if (un) {
    const id = un.id ?? "";
    if (!/^[0-9a-f-]{36}$/i.test(id) || !sameSecret(un.token ?? "", await unsubToken(id))) return json({ error: "invalid unsubscribe link" }, 400);
    const stopped = { status: "unsubscribed", unsubscribed_at: new Date().toISOString(), confirm_token_hash: null };
    let { error } = await db.from("job_alerts").update({ ...stopped, confirm_token_hash_prev: null }).eq("id", id);
    if (missingColumn(error, "confirm_token_hash_prev")) ({ error } = await db.from("job_alerts").update(stopped).eq("id", id));
    if (error) { console.error("[JOB-ALERTS] unsubscribe failed:", error.message); return json({ error: "could not unsubscribe right now" }, 503); }
    return json({ unsubscribed: true });
  }

  const body = await req.json().catch(() => ({})) as Record<string, unknown>;

  // ── Subscribe ──
  if (body.action === "subscribe") {
    const email = normaliseEmail(body.email);
    if (!email) return json({ error: "Enter a valid email address." }, 400);
    const params: AlertParams = normaliseAlertParams(body.params);
    const key = alertKey(params);
    const label = mailSafeText(labelAsWatched(alertLabel(body.label), body.params, params), 120) || "New jobs";
    const page = typeof body.page === "string" && body.page.startsWith("/") ? body.page.slice(0, 300) : null;
    const locale = alertLanguage(body.locale);
    const agent = body.channel === "agent";
    if (agent) {
      const bearer = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
      if (!serviceKey || !sameSecret(bearer, serviceKey)) return json({ error: "The agent channel is for the connector only." }, 401);
      if (typeof body.agentBucket !== "string" || !AGENT_BUCKET.test(body.agentBucket)) return json({ error: "agentBucket must be a hex hash." }, 400);
    }
    const ipHash = agent ? `agent:${body.agentBucket}` : await networkBucket(req.headers, serviceKey, "job-alerts");
    const accepted = json({ ok: true, check: "inbox" });

    const hourAgo = new Date(Date.now() - 3600_000).toISOString();
    const { count: fromNet, error: netErr } = await db.from("job_alerts").select("id", { count: "exact", head: true }).eq("ip_hash", ipHash).gte("created_at", hourAgo);
    if (netErr) { console.error("[JOB-ALERTS] rate read failed:", netErr.message); return json({ error: "Try again in a minute." }, 503); }
    const shared = agent && body.agentShared === true;
    if (!shared && (fromNet ?? 0) >= (agent ? PER_AGENT_BUCKET_HOUR : PER_NETWORK_HOUR)) return json({ error: "Too many sign-ups from this network. Try again later." }, 429);
    if (agent) {
      const { count: fromAgents, error: chanErr } = await db.from("job_alerts").select("id", { count: "exact", head: true }).like("ip_hash", "agent:%").gte("created_at", hourAgo);
      if (chanErr) { console.error("[JOB-ALERTS] agent rate read failed:", chanErr.message); return json({ error: "Try again in a minute." }, 503); }
      if ((fromAgents ?? 0) >= PER_AGENT_CHANNEL_HOUR) return json({ error: "Too many sign-ups through assistants right now. Try again later." }, 429);
    }
    const dayAgo = new Date(Date.now() - 86_400_000).toISOString();
    const { count: forAddress } = await db.from("job_alerts").select("id", { count: "exact", head: true }).eq("email", email).gte("created_at", dayAgo);
    if ((forAddress ?? 0) >= PER_ADDRESS_DAY) return accepted;

    const { data: stop, error: stopErr } = await db.from("suppressed_emails").select("reason").eq("email", email).maybeSingle();
    if (stopErr) { console.error("[JOB-ALERTS] do-not-mail read failed:", stopErr.message); return json({ error: "Try again in a minute." }, 503); }
    if (stop) return accepted;

    const { data: live, error: liveErr } = await db.from("job_alerts").select("id, status, confirm_sent_at, created_at, confirm_token_hash").eq("email", email).eq("alert_key", key).neq("status", "unsubscribed").maybeSingle();
    if (liveErr) { console.error("[JOB-ALERTS] live read failed:", liveErr.message); return json({ error: "Try again in a minute." }, 503); }
    if (live?.status === "confirmed") return accepted;
    if (live && live.confirm_sent_at) {
      const young = Date.now() - Date.parse(live.created_at) < RESEND_FAST_FOR_MS;
      if (Date.now() - Date.parse(live.confirm_sent_at) < (young ? RESEND_CONFIRM_AFTER_MS : RESEND_CONFIRM_SLOW_MS)) return accepted;
    }
    const { count: confirmsToday, error: sentErr } = await db.from("job_alerts").select("id", { count: "exact", head: true }).eq("email", email).eq("status", "pending").gte("confirm_sent_at", dayAgo);
    if (sentErr) { console.error("[JOB-ALERTS] confirm count read failed:", sentErr.message); return json({ error: "Try again in a minute." }, 503); }
    if ((confirmsToday ?? 0) >= CONFIRMS_PER_ADDRESS_DAY) return accepted;

    const token = Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => b.toString(16).padStart(2, "0")).join("");
    const tokenHash = await sha256Hex(token);
    const now = new Date().toISOString();
    let id: string;
    if (live) {
      // THE LAST DELIVERED MAIL'S LINK STILL WORKS (audit M8): the token it
      // carried is kept as the previous one, so the newest and the one before
      // it both confirm. A hash whose mail was refused (confirm_sent_at set
      // back to null) was never delivered, so it never displaces the one that
      // was: the previous hash is left as it is.
      const resent = { confirm_token_hash: tokenHash, confirm_sent_at: now, label, page, locale };
      let { error } = await db.from("job_alerts").update(live.confirm_sent_at ? { ...resent, confirm_token_hash_prev: live.confirm_token_hash ?? null } : resent).eq("id", live.id);
      if (missingColumn(error, "confirm_token_hash_prev")) ({ error } = await db.from("job_alerts").update(resent).eq("id", live.id));
      if (error) { console.error("[JOB-ALERTS] pending update failed:", error.message); return json({ error: "Try again in a minute." }, 503); }
      id = live.id;
    } else {
      const { data: row, error } = await db.from("job_alerts")
        .insert({ email, params, alert_key: key, label, page, locale, confirm_token_hash: tokenHash, confirm_sent_at: now, ip_hash: ipHash })
        .select("id").single();
      // A second tab sent the same sign-up a moment earlier (L17): its request
      // holds the one live row and mails the one confirmation.
      if (error?.code === "23505") return accepted;
      if (error || !row) { console.error("[JOB-ALERTS] insert failed:", error?.message); return json({ error: "Try again in a minute." }, 503); }
      id = row.id;
    }

    const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY");
    if (!RESEND_API_KEY) return json({ error: "Email is not available right now." }, 503);
    const c = CONFIRM_COPY[locale];
    const confirmUrl = `${SITE_URL}/alerts/confirm#${new URLSearchParams({ id, token }).toString()}`;
    const html = `<!DOCTYPE html><html lang="${locale}"><body style="margin:0;padding:0;background:#f1f5f9;font-family:Helvetica,Arial,sans-serif">
  <div style="max-width:520px;margin:0 auto;padding:24px 16px">
    <div style="text-align:center;padding:0 0 14px"><span style="font-size:17px;font-weight:800;color:#0f172a">Resume <span style="color:#2563eb">Booster</span></span></div>
    <div style="background:#fff;border:1px solid #e2e8f0;border-radius:14px;padding:22px;text-align:center">
      <p style="font-size:17px;font-weight:700;color:#0f172a;margin:0 0 10px">${c.heading}</p>
      <p style="font-size:14px;color:#334155;margin:0 0 20px">${c.body(escapeHtml(label))}</p>
      <a href="${escapeHtml(confirmUrl)}" style="display:inline-block;background:#2563eb;color:#fff;font-size:14px;font-weight:700;padding:11px 22px;border-radius:10px;text-decoration:none">${c.button}</a>
      <p style="font-size:12px;color:#94a3b8;margin:18px 0 0">${c.ignore}</p>
    </div>${sellerFooterHtml()}
  </div>
</body></html>`;
    const { error: sendErr } = await sendMail(new Resend(RESEND_API_KEY), { from: FROM, to: email, reply_to: CUSTOMER_REPLY_TO, subject: c.subject(label), html });
    if (sendErr) {
      console.error("[JOB-ALERTS] confirmation refused:", String((sendErr as { message?: string }).message ?? ""));
      await db.from("job_alerts").update({ confirm_sent_at: null }).eq("id", id);
      return json({ error: "We couldn't send the confirmation email. Try again in a minute." }, 503);
    }
    return accepted;
  }

  // ── Confirm ──
  if (body.action === "confirm") {
    const id = typeof body.id === "string" ? body.id : "";
    const token = typeof body.token === "string" ? body.token : "";
    if (!/^[0-9a-f-]{36}$/i.test(id) || !/^[0-9a-f]{48}$/.test(token)) return json({ error: "This confirmation link is not valid." }, 400);
    let { data: row, error } = await db.from("job_alerts").select("id, status, confirm_token_hash, confirm_token_hash_prev, params, label").eq("id", id).maybeSingle();
    if (missingColumn(error, "confirm_token_hash_prev")) ({ data: row, error } = await db.from("job_alerts").select("id, status, confirm_token_hash, params, label").eq("id", id).maybeSingle());
    if (error) return json({ error: "Try again in a minute." }, 503);
    // Already on: say so, but not what it is for. The token was spent (its hash
    // is gone), so nothing here proves the caller holds this person's link.
    if (row?.status === "confirmed") return json({ confirmed: true });
    const presented = await sha256Hex(token);
    const prev = (row as { confirm_token_hash_prev?: string | null } | null)?.confirm_token_hash_prev ?? null;
    const holds = !!row?.confirm_token_hash && (sameSecret(presented, row.confirm_token_hash) || (!!prev && sameSecret(presented, prev)));
    if (!row || row.status !== "pending" || !holds) {
      return json({ error: "This confirmation link is not valid or has expired." }, 400);
    }
    const confirmed = { status: "confirmed", confirmed_at: new Date().toISOString(), confirm_token_hash: null };
    let { error: upErr } = await db.from("job_alerts").update({ ...confirmed, confirm_token_hash_prev: null }).eq("id", id).eq("status", "pending");
    if (missingColumn(upErr, "confirm_token_hash_prev")) ({ error: upErr } = await db.from("job_alerts").update(confirmed).eq("id", id).eq("status", "pending"));
    if (upErr) return json({ error: "Try again in a minute." }, 503);
    const watched = normaliseAlertParams(row.params);
    return json({ confirmed: true, label: labelAsWatched(row.label, row.params, watched), url: alertBoardUrl(watched) });
  }

  // ── Send (the scheduler only) ──
  if (body.action === "send") {
    if (!(await isScheduledCaller(req.headers, db, serviceKey))) return json({ error: "The batch send is for the scheduler only." }, 401);
    const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY");
    if (!RESEND_API_KEY) return json({ error: "RESEND_API_KEY not configured" }, 503);
    const resend = new Resend(RESEND_API_KEY);
    const boardBase = `${Deno.env.get("SUPABASE_URL")}/functions/v1/job-board`;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
    const readerProof = await boardReaderHeader(serviceKey);
    const startedAt = Date.now();
    const overBudget = () => Date.now() - startedAt >= RUN_BUDGET_MS;
    let sent = 0, skipped = 0, considered = 0, givenBack = 0, suppressed = 0, due = 0, refused = 0;
    type Claimed = { ja_id: string; ja_email: string; ja_params: unknown; ja_label: string; ja_locale: string | null; ja_prev_sent_at: string | null; ja_confirmed_at: string | null };
    // One this run never reached (`untouched`) also loses the claim's attempt stamp: the claim passes over an alert
    // tried in the last 6 hours, and the hourly runs exist to pick up what one run's budget left (20261208100100).
    const giveBack = async (a: Claimed, untouched = false) => {
      givenBack++;
      const { error } = await db.from("job_alerts").update({ last_sent_at: a.ja_prev_sent_at, ...(untouched ? { last_attempted_at: null } : {}) }).eq("id", a.ja_id);
      if (error) console.error(`[JOB-ALERTS] claim on ${a.ja_id} not handed back:`, error.message);
    };
    await db.rpc("job_alert_prune_sent");

    claiming: while (considered < RUN_MAX && !overBudget()) {
      const { data: claimed, error } = await db.rpc("job_alert_claim_batch", { p_limit: Math.min(CLAIM_BATCH, RUN_MAX - considered) });
      // A claim that fails at once writes no stamp: the run did not happen, and R11 says so once it is late.
      if (error) { if (considered === 0) return json({ error: "claim failed" }, 500); break; }
      const batch = (claimed ?? []) as Claimed[];
      if (!batch.length) break;
      considered += batch.length;
      for (let i = 0; i < batch.length; i++) {
        const a = batch[i];
        if (overBudget()) { for (const rest of batch.slice(i)) await giveBack(rest, true); break claiming; }
        const { data: stop, error: stopErr } = await db.from("suppressed_emails").select("reason").eq("email", a.ja_email).maybeSingle();
        if (stopErr) { await giveBack(a); skipped++; continue; }
        if (stop) { suppressed++; skipped++; continue; }
        const p = normaliseAlertParams(a.ja_params);
        // New since the last mail; for the first, since the alert was confirmed (at most a week back).
        // A daily alert (20261212100000) reads about a day: the claim is due 20 hours after the last.
        const weekAgo = Date.now() - 7 * 86_400_000;
        const since = a.ja_prev_sent_at ?? new Date(Math.max(weekAgo, Date.parse(a.ja_confirmed_at ?? "") || weekAgo)).toISOString();
        const askBoard = (extra: Record<string, unknown>, windowed: boolean) => fetch(boardBase, {
          method: "POST",
          signal: AbortSignal.timeout(BOARD_CALL_MS),
          headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}`, "Content-Type": "application/json", ...searchCallerHeader("digest"), ...readerProof },
          body: JSON.stringify({
            // Every filter the alert keeps (alert.ts; the first six unless JOB_ALERT_ALL_FILTERS_ON).
            action: "list", ...alertBoardFilters(p), includeFacets: false, groupSimilar: false, ...extra,
          }),
        }).then((r) => (r.ok ? r.json() : null)).then((j) => (windowed ? windowAnswer(j, since) : j)).catch(() => null);
        const callBoard = (extra: Record<string, unknown>) => askBoard(extra, true);

        const countRes = await callBoard({ countOnly: true, newSince: since }) as { total?: unknown; countCapped?: boolean } | null;
        const total = countRes?.total;
        if (typeof total !== "number" || !Number.isFinite(total)) { await giveBack(a); skipped++; continue; }
        if (total === 0) { skipped++; continue; }
        const listRes = await callBoard({ limit: CANDIDATES, offset: 0, newSince: since }) as { jobs?: unknown } | null;
        const all = Array.isArray(listRes?.jobs) ? listRes!.jobs as Array<{ id?: string; source?: string | null; company: string; title: string; location: string; applyUrl: string; postedAt?: string | null }> : null;
        if (!all || !all.length) { await giveBack(a); skipped++; continue; }
        const ids = all.map((j) => j.id).filter((x): x is string => !!x);
        const { data: sentRows, error: sentErr } = ids.length
          ? await db.from("job_alert_sent").select("posting_id").eq("alert_id", a.ja_id).in("posting_id", ids)
          : { data: [], error: null };
        if (sentErr) { await giveBack(a); skipped++; continue; }
        const before = new Set((sentRows ?? []).map((r: { posting_id: string }) => r.posting_id));
        const fresh = all.filter((j) => !j.id || !before.has(j.id));
        if (!fresh.length) { skipped++; continue; }
        const sawAll = total <= all.length;
        const newCount = sawAll ? fresh.length : total - (all.length - fresh.length);
        const lowerBound = !sawAll && countRes?.countCapped === true;

        // MORE JOBS IN EACH MAIL (owner, 2026-12-25; digest-more-jobs.ts): the
        // saved-search digest's two sections below the new ones, while there is
        // room. Best effort: a read that fails leaves its section out.
        type AlertJob = (typeof all)[number];
        const shownNew = fresh.slice(0, SHOWN_MAX);
        const inMail = new Set<string>(ids);
        let stillOpen: AlertJob[] = [];
        let similar: AlertJob[] = [];
        const room = () => SHOWN_MAX - shownNew.length - stillOpen.length - similar.length;
        const extraSection = async (q: string | undefined, titlePhrase?: string): Promise<AlertJob[]> => {
          if (room() <= 0 || Date.now() - startedAt > RUN_BUDGET_MS) return [];
          const r = await askBoard({ ...(q !== undefined ? { q } : {}), limit: CANDIDATES, offset: 0, sort: "newest", maxAgeDays: EXTRA_WINDOW_DAYS }, false) as { jobs?: unknown } | null;
          if (!Array.isArray(r?.jobs)) return [];
          const rows = r!.jobs as AlertJob[];
          const rIds = rows.map((j) => j.id).filter((x): x is string => typeof x === "string" && !!x);
          const { data: was, error: wasErr } = rIds.length
            ? await db.from("job_alert_sent").select("posting_id").eq("alert_id", a.ja_id).in("posting_id", rIds)
            : { data: [], error: null };
          if (wasErr) return [];
          const exclude = new Set<string>([...inMail, ...(was ?? []).map((x: { posting_id: string }) => x.posting_id)]);
          const picks = pickExtras(rows, { exclude, room: room(), windowDays: EXTRA_WINDOW_DAYS, titlePhrase });
          for (const j of picks) inMail.add(j.id as string);
          return picks;
        };
        stillOpen = await extraSection(undefined);
        const widened = widenTitleQuery(p.q);
        if (widened) similar = await extraSection(widened, widened);
        const similarBoard = widened ? alertBoardUrl({ ...p, q: widened }) : "";
        const similarUrl = widened ? `${similarBoard}${similarBoard.includes("?") ? "&" : "?"}utm_source=email&utm_medium=job_alert&utm_content=similar` : "";

        const lang = alertLanguage(a.ja_locale);
        const c = DIGEST_COPY[lang];
        const name = mailSafeText(labelAsWatched(a.ja_label, a.ja_params, p), 80) || c.tagline;
        const shown = lowerBound ? `${formatCount(newCount, lang)}+` : String(newCount);
        const unsubParams = { id: a.ja_id, token: await unsubToken(a.ja_id) };
        const unsubUrl = unsubscribePageUrl(unsubParams);
        const board = alertBoardUrl(p);
        const viewUrl = `${board}${board.includes("?") ? "&" : "?"}utm_source=email&utm_medium=job_alert`;
        const runDay = new Date();
        const acct = ACCOUNT_COPY[lang];
        // Sign-in comes back to the alert's own board (a path on this site, as Auth's safeNextPath accepts).
        const boardPath = (() => { const u = new URL(board); return `${u.pathname}${u.search}`; })();
        const accountUrl = `${SITE_URL}/auth?next=${encodeURIComponent(boardPath)}&utm_source=email&utm_medium=job_alert&utm_content=account`;
        const rowsOf = (list: AlertJob[]) => list.map((j) => {
          const d = postedDaysAgo(j, runDay);
          const posted = d === null ? "" : d === 0 ? c.postedToday : d === 1 ? c.postedYesterday : c.postedDaysAgo(d);
          const rowUrl = j.id ? `${SITE_URL}/jobs?job=${encodeURIComponent(j.id)}&utm_source=email&utm_medium=job_alert` : j.applyUrl;
          // The board's save prompt (SaveFromLinkPrompt): signs a reader in first, saves nothing until they choose.
          const saveUrl = j.id ? `${SITE_URL}/jobs?job=${encodeURIComponent(j.id)}&save=1&utm_source=email&utm_medium=job_alert&utm_content=save` : null;
          return `
        <tr><td style="padding:10px 0;border-bottom:1px solid #eef2f7">
          <div style="font-size:14px;font-weight:600;color:#0f172a"><a href="${escapeHtml(rowUrl)}" style="color:#0f172a;text-decoration:none">${escapeHtml(j.title)}</a></div>
          <div style="font-size:12px;color:#64748b">${escapeHtml(j.company)}${j.location ? " · " + escapeHtml(j.location) : ""}${posted ? ` · ${escapeHtml(posted)}` : ""}</div>
        </td><td style="padding:10px 0;border-bottom:1px solid #eef2f7;text-align:right;vertical-align:middle">
          <a href="${escapeHtml(rowUrl)}" style="font-size:12px;color:#2563eb;text-decoration:none;font-weight:600">${c.view}&nbsp;→</a>${saveUrl ? `<br><a href="${escapeHtml(saveUrl)}" style="font-size:12px;color:#64748b;text-decoration:none">${acct.save}</a>` : ""}
        </td></tr>`;
        }).join("");
        const rows = rowsOf(shownNew);
        const sectionHtml = (heading: string, note: string, list: AlertJob[]) => `
      <p style="font-size:14px;font-weight:700;color:#0f172a;margin:22px 0 2px">${heading}</p>
      <p style="font-size:12px;color:#64748b;margin:0 0 6px">${note}</p>
      <table style="width:100%;border-collapse:collapse">${rowsOf(list)}</table>`;
        const stillOpenHtml = stillOpen.length ? sectionHtml(c.stillOpenHeading, c.stillOpenNote, stillOpen) : "";
        const similarHtml = similar.length && widened
          ? `${sectionHtml(c.similarHeading(!!p.location), c.similarNote(escapeHtml(widened)), similar)}
      <div style="text-align:center;margin:14px 0 4px">
        <a href="${escapeHtml(similarUrl)}" style="display:inline-block;color:#2563eb;font-size:13px;font-weight:700;padding:8px 16px;border:1px solid #bfdbfe;border-radius:10px;text-decoration:none">${c.seeSimilar(escapeHtml(widened))}</a>
      </div>`
          : "";
        const html = `<!DOCTYPE html><html lang="${lang}"><body style="margin:0;padding:0;background:#f1f5f9;font-family:Helvetica,Arial,sans-serif">
  <div style="max-width:560px;margin:0 auto;padding:24px 16px">
    <div style="text-align:center;padding:0 0 14px">
      <span style="font-size:17px;font-weight:800;color:#0f172a">Resume <span style="color:#2563eb">Booster</span></span>
      <div style="font-size:11px;color:#94a3b8;margin-top:2px">${escapeHtml(name)}</div>
    </div>
    <div style="background:#fff;border:1px solid #e2e8f0;border-radius:14px;padding:22px">
      <p style="font-size:15px;color:#0f172a;margin:0 0 4px">${c.countLine(escapeHtml(shown), newCount, false)}</p>
      <p style="font-size:13px;color:#64748b;margin:0 0 16px">${c.lead(escapeHtml(name), newCount, false)}</p>
      <table style="width:100%;border-collapse:collapse">${rows}</table>${stillOpenHtml}
      <div style="text-align:center;margin:20px 0 4px">
        <a href="${escapeHtml(viewUrl)}" style="display:inline-block;background:#2563eb;color:#fff;font-size:14px;font-weight:700;padding:11px 22px;border-radius:10px;text-decoration:none">${c.seeAll(escapeHtml(shown))}</a>
      </div>${similarHtml}
      <p style="font-size:12px;color:#94a3b8;text-align:center;margin:10px 0 0">${c.tip((text) => `<a href="${SITE_URL}/resume-checker?utm_source=email&amp;utm_medium=job_alert" style="color:#2563eb;text-decoration:none">${text}</a>`)}</p>
      <p style="font-size:12px;color:#94a3b8;text-align:center;margin:8px 0 0" data-alert-account="">${acct.tracker((text) => `<a href="${escapeHtml(accountUrl)}" style="color:#2563eb;text-decoration:none">${text}</a>`)}</p>
      <p style="font-size:12px;color:#94a3b8;text-align:center;margin:8px 0 0" data-alert-another="">${acct.another(
        (text) => `<a href="${SITE_URL}/job-alerts?utm_source=email&amp;utm_medium=job_alert&amp;utm_content=another" style="color:#2563eb;text-decoration:none">${text}</a>`,
        (text) => `<a href="${SITE_URL}/job-alerts?utm_source=email&amp;utm_medium=job_alert&amp;utm_content=friend" style="color:#2563eb;text-decoration:none">${text}</a>`,
      )}</p>
    </div>
    <p style="font-size:11px;color:#94a3b8;text-align:center;margin:14px 0 0">
      ${acct.stop((text) => `<a href="${escapeHtml(unsubUrl)}" style="color:#94a3b8">${text}</a>`)}
    </p>${sellerFooterHtml()}
  </div>
</body></html>`;
        const what = p.category ? (c.category[p.category] ?? null) : null;
        // The same mail as plain text, for clients that show no HTML.
        const rowText = (j: AlertJob) => {
          const d = postedDaysAgo(j, runDay);
          const posted = d === null ? "" : d === 0 ? c.postedToday : d === 1 ? c.postedYesterday : c.postedDaysAgo(d);
          const rowUrl = j.id ? `${SITE_URL}/jobs?job=${encodeURIComponent(j.id)}&utm_source=email&utm_medium=job_alert` : j.applyUrl;
          return `- ${j.title}\n  ${[j.company, j.location, posted].filter(Boolean).join(" · ")}\n  ${rowUrl}`;
        };
        const text = [
          plainText(c.countLine(shown, newCount, false)),
          plainText(c.lead(name, newCount, false)),
          "",
          ...shownNew.map(rowText),
          ...(stillOpen.length ? ["", c.stillOpenHeading, c.stillOpenNote, ...stillOpen.map(rowText)] : []),
          "",
          `${plainText(c.seeAll(shown))}: ${viewUrl}`,
          ...(similar.length && widened ? ["", plainText(c.similarHeading(!!p.location)), plainText(c.similarNote(widened)), ...similar.map(rowText), "", `${plainText(c.seeSimilar(widened))}: ${similarUrl}`] : []),
          "",
          plainText(c.tip((t) => `${t} (${SITE_URL}/resume-checker)`)),
          plainText(acct.stop((t) => `${t}: ${unsubUrl}`)),
        ].join("\n");
        due++;
        const { error: sendErr } = await sendMail(resend, {
          from: FROM, to: a.ja_email, reply_to: CUSTOMER_REPLY_TO, subject: c.subjectPlain(shown, newCount, what, name), html, text,
          headers: oneClickHeaders(oneClickUrl(Deno.env.get("SUPABASE_URL") ?? "", "job-alerts", unsubParams)),
        });
        if (sendErr) { console.error("[JOB-ALERTS] send refused:", String((sendErr as { message?: string }).message ?? "")); refused++; await giveBack(a); skipped++; continue; }
        sent++;
        const mailed = [...fresh, ...stillOpen, ...similar].map((j) => j.id).filter((x): x is string => !!x).map((posting_id) => ({ alert_id: a.ja_id, posting_id }));
        if (mailed.length) {
          const { error: recErr } = await db.from("job_alert_sent").upsert(mailed, { onConflict: "alert_id,posting_id" });
          if (recErr) console.error("[JOB-ALERTS] sent record failed:", recErr.message);
        }
      }
    }
    await stampRun(db, { due, sent, givenBack, refused });
    return json({ ok: true, sent, skipped, considered, givenBack, suppressed });
  }

  return json({ error: "Unknown action" }, 400);
});
