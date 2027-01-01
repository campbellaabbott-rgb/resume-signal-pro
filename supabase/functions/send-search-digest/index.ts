// deploy-stamp: 2026-10-09T14:00Z
// Feature 4 — weekly saved-search digest. Each opted-in saved search gets an
// email counting how many NEW postings match it since the search's last
// digest, with up to ten listed (the new ones first, then the same search's
// still-open ones and similar roles, each section named; ./more-jobs.ts) and
// a link back to the live board.
// Opt-in only (user_job_searches.digest_opt_in); HMAC unsubscribe like the
// market pulse. Trigger on a schedule: POST /send-search-digest {"action":"send"}.
//
// THE BATCH ANSWERS THE SCHEDULER AND OUR SERVICE ROLE, NOBODY ELSE
// (2026-10-04). It answered any POST, selected the due searches, and stamped
// each one only after its awaited send, so N concurrent posts mailed every
// opted-in user N times (and ran N board searches per saved search). The cron
// now sends x-email-cron (_shared/email-cron.ts), and the searches are CLAIMED
// by search_digest_claim_batch, which stamps them in the statement that
// chooses them (FOR UPDATE SKIP LOCKED): a second run in flight gets a
// disjoint set or nothing. A search that is skipped for a passing reason (no
// address, a transient empty list, a failed send) gives its claim back, so it
// is retried next run exactly as before.
import { Resend } from "https://esm.sh/resend@2.0.0";
import { computeFit } from "../_shared/fit-score.ts";
// A saved search replayed on a cadence is OUR call on a REAL user's query —
// neither candidate demand nor monitoring, so it gets its own caller value
// rather than being flattened into either. See _shared/search-caller.ts.
import { searchCallerHeader } from "../_shared/search-caller.ts";
// The board counts anonymous reads per address; this proves the digest's
// read is ours, not a browser's, and grants nothing else.
import { boardReaderHeader } from "../_shared/board-reader-key.ts";
import { isScheduledCaller } from "../_shared/email-cron.ts";
import { sameSecret } from "../_shared/service-caller.ts";
import { oneClickHeaders, oneClickUrl, redirectToConfirm, unsubscribeParams, unsubscribePageUrl } from "../_shared/unsubscribe-link.ts";
import { sellerFooterHtml } from "../_shared/seller.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { CUSTOMER_REPLY_TO } from "../_shared/customer-mail.ts";
import { mailSafeText } from "../_shared/mail-text.ts";
import { DIGEST_COPY, formatCount, storedLanguage, type MailLanguage } from "./copy.ts";
import { postedDaysAgo } from "./posted.ts";
import { SHOWN_MAX, extraWindowDays, pickExtras, plainText, widenTitleQuery } from "./more-jobs.ts";

// Provable from outside without sending anything: every response, the CORS
// preflight included, carries this in x-fn-build.
// 2026-10-09.6 (S11-005): asks the board with groupSimilar off, so a folded card never hides the postings it mails about.
// 2026-10-09.24: _shared/unsubscribe-link.ts gained the agent-digest list it
// imports beside (S11-132).
// 2026-10-09.25 (wave-3 fix round integration): carries both of the above.
// 2026-10-11.25 (S12-115): a failed description read in strong-match mode
// gives the claim back instead of advancing the window.
// 2026-10-25.1 (homepage switch-over, step 11; reservation home-pricing): the
// "scan your resume" tip links /resume-checker, since "/" becomes the job board.
// 2026-11-02.1 (board-stream ui round, S12-021): a watch saved on an employer
// page that pools several boards carries `companies`, and the digest asks for
// and links every one of them.
// 2026-11-03.1 (audit-rest held mail): the first-match subject is keyed on
// whether a match was ever mailed, not on the claim's stamp (S13-083); an old
// agent-ready search is no longer narrowed to the sendable vendors (S13-118);
// the mail speaks the language kept on the saved search (S13-102).
// 2026-11-09.1 (cost wave, lane ci-edge, cost audit 2026-11-08 Do first #10): the CORS answer says Access-Control-Max-Age 7200, so a browser asks the preflight once per two hours instead of before every call.
// 2026-11-12.1 (bug round of 2026-11-08, part A, mail lane): each recipient is checked against the do-not-mail list, a saved search's name and query carry no link, domain, address or phone number, a possible fit is called possible, and every run is stamped.
// 2026-11-19.1 (OD16, lane api4/od16-federal): a USAJOBS announcement prints no age, like the board's cards, because USAJOBS re-dates an open-continuous announcement each time it is reposted (posted.ts REDATING_SOURCES, pinned to src/lib/listing/age.ts).
// 2026-12-22.2 (Check fit round 2, fix/1222-checkfit-r2): carries _shared/fit-score.ts (years from month ranges, overlaps merged); nothing of its own changed.
// 2026-12-25.1 (owner 12-25, "more jobs in each email", feat/1225-digest-more-jobs): a mail lists up to 10 postings: the new ones (the headline's count, 10 shown, was 5), then "still open and matching your search" (the same search, not new, never mailed to it, newest first, inside its freshness window and 30 days), then "similar roles" (the query with its level taken off, more-jobs.ts widenTitleQuery, corpus src/test/digest-1225), each recorded as sent; still sent only when something is new; a plain-text part beside the HTML.
// 2026-12-27: re-stamped for the copy audit's shared changes (Terms version 2026-12-27
// accepted beside 2026-07-10; seller named, mail footer with the contact address).
const FN_BUILD = "send-search-digest.2026-12-27.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Max-Age": "7200",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "x-fn-build": FN_BUILD,
};
const SITE_URL = "https://resumebooster.work";
// Per-search cadence floors. The old single 6-day gate meant "watch this
// company" and threshold alerts couldn't email faster than weekly on a board
// that re-verifies feeds every 10-15 minutes. daily = a 20-hour floor (one
// email a day, drift-proof against cron jitter); weekly keeps the old rhythm.
// These floors live in search_digest_claim_batch (20261004100000), where the
// claim is atomic: daily = 20 hours, anything else = 6 days.
// THE RUN HAS A CLOCK (S8-052). Claiming 400 at once and working them one by
// one ran past the ~150 s isolate limit, and every claimed row left behind
// lost its window. Now
// rows are claimed 25 at a time, nothing new starts after 100 s, and a row
// claimed but not started is handed back.
// A HANDED-BACK ROW WAITS AT THE BACK OF THE QUEUE (review of the wave-3
// integration, 2026-10-10; 20261009144000). The claim used to order by the
// window stamp alone, NULLS FIRST, so a search handed back with its old stamp
// led the next claim: within a run it stopped the run, and across runs the
// same failing searches (a board that cannot count them, a send that keeps
// failing) took the clock or the 400 and nothing behind them was ever reached.
// The claim now orders by digest_attempted_at first and stamps it, so a search
// the run worked, whatever came of it, goes behind every search not yet
// worked. A give-back after an attempt restores only the window stamp, and is
// written at once (an isolate killed mid-run used to leave every give-back of
// that run unwritten, the windows lost). A row claimed but never started gets
// both stamps back, and keeps its place. A suppressed or mailbox-less owner
// keeps the claim's stamps and is looked at a cadence later.
const CLAIM_BATCH = 25;
const RUN_MAX = 400;
const RUN_BUDGET_MS = 100_000;
// No board call outlives the isolate (~150 s): each gets at most 20 s, and
// never past 140 s into the run.
const BOARD_CALL_MS = 20_000;
const RUN_HARD_MS = 140_000;
/** Rows read per search: the window's newest, deduped against what was already mailed. */
const CANDIDATES = 60;
/** search_digest_sent (20261008120000) began filling with the deploy of 2026-10-11: a search older than this may have been mailed before it. */
const SENT_RECORD_BEGAN_MS = Date.UTC(2026, 9, 12);
/**
 * The bar a "strong match" alert sets (SavedSearchesCard: 10 is "Possible
 * fit+", 20 "Strong fit only"). Below it a mail that cleared its bar is a
 * possible match, never called strong (S14X-171).
 */
const STRONG_FIT_BAR = 20;
/**
 * THE RUN IS STAMPED (NB-37). mail-watch counts the rows a mail class writes,
 * so a class that stopped trying wrote none and rang nothing. Every run ends
 * by writing job_board_meta mail_run:search_digest = {at, due, sent,
 * givenBack, refused}: due is the mails composed after the run's own opt-outs
 * and suppressions, refused the sends the provider would not take, givenBack
 * the claims handed back. Counts and a time only; a stamp that cannot be
 * written never fails the run.
 */
const RUN_STAMP_KEY = "mail_run:search_digest";

/**
 * The board's answer for THIS window, or null. The digest asks for newSince
 * (posted_at OR first_seen after the last send, register L10-02) and the board
 * echoes the window it applied; an answer without the echo came from a bundle
 * that ignored the key, and would mail an unwindowed search as "new".
 */
function windowAnswer(j: unknown, since: string): unknown {
  if (!j || typeof j !== "object") return null;
  const echoed = (j as { newSince?: unknown }).newSince;
  if (typeof echoed !== "string" || Date.parse(echoed) !== Date.parse(since)) return null;
  return j;
}

function escapeHtml(text: string | number | undefined | null): string {
  if (text === undefined || text === null) return "";
  return String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#039;");
}

async function hmacToken(id: string): Promise<string> {
  const secret = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "digest-secret";
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(id.toLowerCase()));
  return Array.from(new Uint8Array(sig)).slice(0, 16).map((b) => b.toString(16).padStart(2, "0")).join("");
}

// Every field the board can filter on must be represented here: the digest
// promises "matches for THIS search", so any param the query carries but the
// digest drops widens the email past what the user saw. country, workMode and
// the freshness window were missing — a US-only alert mailed worldwide roles
// (bug sweep 2026-07-26).
type SearchParams = {
  q?: string; category?: string; includeUncategorised?: boolean; location?: string;
  remote?: boolean; workMode?: string; company?: string; experience?: string;
  country?: string; salaryFloor?: number; maxAgeDays?: number;
  salaryCeiling?: number; payBasis?: string; hasStatedPay?: boolean;
  includeUnstatedPay?: boolean; maxYears?: number; department?: string; vendor?: string;
  employmentType?: string; excludeAgencies?: boolean;
  /** An employer page's watch: every board of the employer (S12-021). */
  companies?: string[];
};

/** The boards a search covers: an employer's list when saved, else its one board. */
function companiesOf(p: SearchParams): string[] | undefined {
  const many = Array.isArray(p.companies)
    ? p.companies.filter((c): c is string => typeof c === "string" && c.trim() !== "").slice(0, 12)
    : [];
  return many.length ? many : p.company ? [p.company] : undefined;
}

function boardUrl(p: SearchParams): string {
  const qs = new URLSearchParams();
  if (p.q) qs.set("q", p.q);
  if (p.location) qs.set("location", p.location);
  if (p.remote) qs.set("remote", "1");
  if (p.workMode) qs.set("mode", p.workMode);
  const boards = companiesOf(p);
  if (boards) qs.set("company", boards.join(","));
  if (p.category) qs.set("category", p.category);
  if (p.experience) qs.set("experience", p.experience);
  if (p.country) qs.set("country", p.country);
  if (p.salaryFloor) qs.set("salaryFloor", String(p.salaryFloor));
  // Board URL spellings, verbatim from Jobs.tsx's initial.get sync — statedPay
  // and inclUnstatedPay are flags ("1"), fresh is the freshness window's name.
  if (p.category && p.includeUncategorised) qs.set("inclUncat", "1");
  if (p.maxAgeDays) qs.set("fresh", String(p.maxAgeDays));
  if (p.salaryCeiling) qs.set("salaryCeiling", String(p.salaryCeiling));
  if (p.payBasis) qs.set("payBasis", p.payBasis);
  if (p.hasStatedPay) qs.set("statedPay", "1");
  if (p.includeUnstatedPay) qs.set("inclUnstatedPay", "1");
  if (p.maxYears) qs.set("maxYears", String(p.maxYears));
  if (p.department) qs.set("department", p.department);
  if (p.vendor) qs.set("vendor", p.vendor);
  if (p.employmentType) qs.set("etype", p.employmentType);
  if (p.excludeAgencies) qs.set("noAgencies", "1");
  const s = qs.toString();
  return `${SITE_URL}/jobs${s ? `?${s}` : ""}`;
}

/** The run's stamp for mail-watch R11; best effort, never fails the run (NB-37). */
// deno-lint-ignore no-explicit-any
async function stampRun(db: SupabaseClient<any, any, any>, counts: { due: number; sent: number; givenBack: number; refused: number }) {
  const at = new Date().toISOString();
  try {
    const { error } = await db.from("job_board_meta").upsert({ k: RUN_STAMP_KEY, v: { at, ...counts }, updated_at: at }, { onConflict: "k" });
    if (error) console.error("[SEARCH-DIGEST] run stamp not written:", String(error.message ?? "").slice(0, 120));
  } catch (e) {
    console.error("[SEARCH-DIGEST] run stamp not written:", e instanceof Error ? e.message.slice(0, 120) : String(e));
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  const supabase = createClient(Deno.env.get("SUPABASE_URL") ?? "", serviceKey);

  // ── Unsubscribe — turns digest_opt_in off (_shared/unsubscribe-link.ts) ──
  // A GET (the link in every digest already sent, and every mail scanner that
  // follows it) changes nothing and opens the confirm page; only a POST -- the
  // page's button, or the mail client's RFC 8058 one-click -- unsubscribes.
  const url = new URL(req.url);
  if (req.method === "GET" && url.searchParams.get("action") === "unsubscribe") {
    return redirectToConfirm("search-digest", { id: url.searchParams.get("id") ?? "", token: url.searchParams.get("token") ?? "" });
  }
  if (req.method === "POST") {
    const un = await unsubscribeParams(req, url);
    if (un) {
      const id = un.id ?? "";
      const token = un.token ?? "";
      if (!/^[0-9a-f-]{36}$/i.test(id) || !sameSecret(token, await hmacToken(id))) {
        return new Response(JSON.stringify({ error: "invalid unsubscribe link" }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }
      const { error: unErr } = await supabase.from("user_job_searches").update({ digest_opt_in: false }).eq("id", id);
      if (unErr) {
        console.error("[SEARCH-DIGEST] unsubscribe failed:", unErr.message);
        return new Response(JSON.stringify({ error: "could not unsubscribe right now" }), { status: 503, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }
      return new Response(JSON.stringify({ unsubscribed: true }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }
  }

  try {
    const body = await req.json().catch(() => ({}));
    if (body.action !== "send") {
      return new Response(JSON.stringify({ error: "POST { action: 'send' }" }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }
    if (!(await isScheduledCaller(req.headers, supabase, serviceKey))) {
      return new Response(JSON.stringify({ error: "The batch send is for the scheduler only." }), { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }
    const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY");
    if (!RESEND_API_KEY) return new Response(JSON.stringify({ error: "RESEND_API_KEY not configured" }), { status: 503, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    const resend = new Resend(RESEND_API_KEY);
    const boardBase = `${Deno.env.get("SUPABASE_URL")}/functions/v1/job-board`;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
    const readerProof = await boardReaderHeader(Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "");

    const startedAt = Date.now();
    const overBudget = () => Date.now() - startedAt >= RUN_BUDGET_MS;
    type Claimed = { id: string; digest_last_sent_at: string | null; attempted?: { prev: string | null } };
    /**
     * Hand a claim back, written now. The window stamp returns to what it was,
     * so the search is due again with its window intact. A search this run
     * worked keeps the claim's attempt stamp and so waits behind the rest of
     * the queue; one never started (`untouched`) gets that stamp back too,
     * and keeps its place. The attempt stamp is written only when the claim
     * returned it (a claim from before 20261009144000 does not).
     */
    let givenBack = 0;
    const giveBack = async (s: Claimed, untouched = false) => {
      givenBack++;
      const patch: Record<string, string | null> = { digest_last_sent_at: s.digest_last_sent_at };
      if (untouched && s.attempted) patch.digest_attempted_at = s.attempted.prev;
      const { error: gbErr } = await supabase.from("user_job_searches").update(patch).eq("id", s.id);
      if (gbErr) console.error(`[SEARCH-DIGEST] claim on ${s.id} not handed back:`, gbErr.message);
    };
    /** A board call's clock: 20 s, and never past the run's hard limit. */
    const boardClock = () => Math.max(1_000, Math.min(BOARD_CALL_MS, RUN_HARD_MS - (Date.now() - startedAt)));

    // THE DO-NOT-MAIL LIST IS READ PER ADDRESS (S14X-062). It was read whole,
    // in one request with no range and its error thrown away: PostgREST
    // answers 1,000 rows at most, so an address past them was mailed, and a
    // failed read became "nobody is suppressed". Each owner's address is now
    // looked up once it is known (every writer stores it lower-cased).
    let sent = 0, skipped = 0, considered = 0, handedBack = 0, suppressed = 0, suppressionUnread = 0, refused = 0, due = 0;
    const seen = new Set<string>();
    claiming: while (considered < RUN_MAX && !overBudget()) {
    // THE CLAIM IS THE SELECTION. Each row comes back already stamped (its
    // own cadence decided in SQL), with the stamps it had before: the window
    // stamp is the "new since" window, and both are what a give-back restores.
    const { data: claimed, error } = await supabase.rpc("search_digest_claim_batch", { p_limit: Math.min(CLAIM_BATCH, RUN_MAX - considered) });
    if (error) { if (considered === 0) throw error; console.error("[SEARCH-DIGEST] a later claim failed:", error.message); break; }
    const searches = ((claimed ?? []) as Array<{
      sd_id: string; sd_user_id: string; sd_name: string; sd_params: unknown;
      sd_prev_sent_at: string | null; sd_fit_threshold: number | null; sd_cadence: string | null;
      sd_prev_attempted_at?: string | null;
    }>).map((r) => ({
      id: r.sd_id, user_id: r.sd_user_id, name: r.sd_name, params: r.sd_params,
      digest_last_sent_at: r.sd_prev_sent_at, fit_threshold: r.sd_fit_threshold, digest_cadence: r.sd_cadence,
      attempted: "sd_prev_attempted_at" in r ? { prev: r.sd_prev_attempted_at ?? null } : undefined,
    }));
    // A row this run already took is never worked twice: should a claim
    // return one again, that claim is undone.
    const fresh = searches.filter((x) => !seen.has(x.id));
    for (const again of searches) if (seen.has(again.id)) await giveBack(again, true);
    if (fresh.length === 0) break;
    for (const x of fresh) seen.add(x.id);
    considered += fresh.length;
    for (let i = 0; i < fresh.length; i++) {
      const s = fresh[i];
      if (overBudget()) {
        // Claimed, never started: back to due, window and place intact.
        for (const rest of fresh.slice(i)) { await giveBack(rest, true); handedBack++; }
        break claiming;
      }
      const p = (s.params ?? {}) as SearchParams;
      const since = (s.digest_last_sent_at as string | null) ?? new Date(Date.now() - 7 * 24 * 3600 * 1000).toISOString();

      // Resolve the recipient email (service-role admin lookup by user_id).
      // A lookup that failed is passing (the claim goes back); an owner with
      // no mailbox or a suppressed one keeps the claim's stamp.
      const { data: userRes, error: userErr } = await supabase.auth.admin.getUserById(s.user_id as string);
      const email = userRes?.user?.email?.toLowerCase();
      if (userErr && !email) { await giveBack(s); skipped++; continue; }
      if (!email) { skipped++; continue; }
      // A hit keeps the claim's stamps (looked at a cadence later); a read
      // that failed is not an answer, so the window is retried.
      const { data: stop, error: stopErr } = await supabase.from("suppressed_emails").select("reason").eq("email", email).maybeSingle();
      if (stopErr) {
        console.error(`[SEARCH-DIGEST] do-not-mail read failed for search ${s.id}; claim given back:`, String(stopErr.message ?? "").slice(0, 120));
        await giveBack(s); suppressionUnread++; skipped++; continue;
      }
      if (stop) { suppressed++; skipped++; continue; }

      // Count NEW matches since last digest, and pull the freshest few.
      const askBoard = (extra: Record<string, unknown>, windowed: boolean) =>
        fetch(boardBase, {
          method: "POST",
          signal: AbortSignal.timeout(boardClock()),
          headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}`, "Content-Type": "application/json", ...searchCallerHeader("digest"), ...readerProof },
          // EVERY field the board can filter on, or the digest mails a wider
          // search than the one saved. The seven that were hand-list-dropped
          // (ceiling, basis, stated-pay, unstated widening, years, department,
          // vendor) and the silent omission of includeUncategorised all ride
          // now; the save-side toast stopped naming them as left out in the
          // same change. THE ONE THAT DOES NOT: an old search's retired
          // agent-ready flag (S13-118). The board page dropped that filter, so
          // opening the search showed every role while the mail counted the
          // four sendable vendors, about 5% of it, with no control to see or
          // remove the narrowing. Whatever the row still holds, it is ignored.
          body: JSON.stringify({
            action: "list",
            q: p.q || undefined,
            category: p.category || undefined,
            includeUncategorised: p.includeUncategorised || undefined,
            location: p.location || undefined,
            remote: p.remote || undefined,
            workMode: p.workMode || undefined,
            companies: companiesOf(p),
            experience: p.experience || undefined,
            country: p.country || undefined,
            salaryFloor: p.salaryFloor || undefined,
            maxAgeDays: p.maxAgeDays || undefined,
            salaryCeiling: p.salaryCeiling || undefined,
            payBasis: p.payBasis || undefined,
            hasStatedPay: p.hasStatedPay || undefined,
            includeUnstatedPay: p.includeUnstatedPay || undefined,
            maxYears: p.maxYears || undefined,
            department: p.department || undefined,
            vendor: p.vendor || undefined,
            employmentType: p.employmentType || undefined,
            // The agency opt-out rides the digest the day it is savable, or
            // the alert mails postings the saved screen hid.
            excludeAgencies: p.excludeAgencies || undefined,
            includeFacets: false,
            // Postings, not folded cards (S11-005): a fold keeps one row of a
            // role posted in many places, so the mail named one store's posting
            // for twenty-two.
            groupSimilar: false,
            ...extra,
          }),
        }).then((r) => (r.ok ? r.json() : null)).then((j) => (windowed ? windowAnswer(j, since) : j)).catch(() => null);
      /** The NEW window's answer: echoed or null (L10-02). */
      const callBoard = (extra: Record<string, unknown>) => askBoard(extra, true);

      // AN ANSWER THAT IS NOT A NUMBER IS NOT ZERO (register L10-03). A failed
      // or timed-out board call, a {total:null, countUnavailable:true} answer,
      // or an answer from a bundle that did not apply the window all used to
      // read as "nothing new", and the claim's advanced stamp then deleted that
      // window's matches for good. Each now gives the claim back.
      const countRes = await callBoard({ countOnly: true, newSince: since });
      const rawNew = (countRes as { total?: unknown } | null)?.total;
      if (typeof rawNew !== "number" || !Number.isFinite(rawNew)) {
        console.error(`[SEARCH-DIGEST] board count unavailable for search ${s.id}; claim given back`);
        await giveBack(s); skipped++; continue;
      }
      // The board caps counting for speed (count_jobs_capped, 2026-07-25), so a
      // broad saved search comes back as exactly the cap with countCapped set.
      // Rendering that bare would email "10,000 new openings" as though it were
      // exact when the real figure is higher — so the copy says "10,000+".
      const rawCapped = (countRes as { countCapped?: boolean } | null)?.countCapped === true;
      if (rawNew === 0) {
        // Nothing new: the claim's stamp advances the window, as the old
        // explicit stamp here did.
        skipped++;
        continue;
      }
      /** Postings this search already mailed (search_digest_sent, 30 days), or null when unreadable. */
      const alreadySent = async (ids: string[]): Promise<Set<string> | null> => {
        if (!ids.length) return new Set();
        const { data, error: sentErr } = await supabase.from("search_digest_sent").select("posting_id").eq("search_id", s.id).in("posting_id", ids);
        if (sentErr) { console.error("[SEARCH-DIGEST] sent-id read failed:", sentErr.message); return null; }
        return new Set((data ?? []).map((r: { posting_id: string }) => r.posting_id));
      };

      // Fit-threshold alerts: when the saved search has a fit_threshold, score the
      // new postings against the user's latest résumé and only alert on ones that
      // actually clear the bar — so the email is "3 strong matches for you", not
      // "40 new postings". Falls back to the plain digest if no résumé is on file.
      const threshold = Number((s as { fit_threshold?: number }).fit_threshold) || 0;
      type MailJob = { id?: string; source?: string | null; company: string; title: string; location: string; applyUrl: string; fit?: number; postedAt?: string | null };
      let jobs: MailJob[];
      /** Every id the NEW window answered with: never listed again below as "still open". */
      let windowIds: string[] = [];
      let newCount: number;
      let countIsLowerBound = false;
      let strongMode = false;
      /** What this mail counts as sent, recorded only after the send succeeds. */
      let mailedIds: string[] = [];

      let resumeText = "";
      if (threshold > 0) {
        // The account's PINNED matching résumé wins (explicit choice); latest
        // scan stays the fallback — same resolution order as the board.
        const { data: prof } = await supabase
          .from("user_profiles").select("matching_scan_id, matching_resume_text")
          .eq("user_id", s.user_id).maybeSingle();
        resumeText = ((prof?.matching_resume_text as string | null) ?? "").trim();
        if (resumeText.length < 100 && prof?.matching_scan_id) {
          // The pin is the account's own write, so the scan it names is read
          // only when it is the owner's (NB-12): the service role would read
          // anyone's, and an alert was scored against a stranger's résumé.
          const { data: pinned } = await supabase
            .from("user_scans").select("resume_text").eq("id", prof.matching_scan_id).eq("user_id", s.user_id).maybeSingle();
          resumeText = ((pinned?.resume_text as string | null) ?? "").trim();
        }
        if (resumeText.length < 100) {
          const { data: scanRow } = await supabase
            .from("user_scans").select("resume_text")
            .eq("user_id", s.user_id).not("resume_text", "is", null)
            .order("created_at", { ascending: false }).limit(1).maybeSingle();
          resumeText = ((scanRow?.resume_text as string | null) ?? "").trim();
        }
      }

      if (threshold > 0 && resumeText.length >= 100) {
        strongMode = true;
        const candRes = await callBoard({ limit: CANDIDATES, offset: 0, newSince: since });
        const candJobs = (candRes as { jobs?: unknown } | null)?.jobs;
        if (!Array.isArray(candJobs)) { await giveBack(s); skipped++; continue; }
        const sentBefore = await alreadySent(candJobs.map((j: { id?: string }) => j.id).filter((x): x is string => !!x));
        if (!sentBefore) { await giveBack(s); skipped++; continue; }
        const cand = (candJobs as Array<{ id: string; source?: string | null; company: string; title: string; location: string; applyUrl: string; postedAt?: string | null }>)
          .filter((j) => !sentBefore.has(j.id));
        const ids = cand.map((j) => j.id).filter(Boolean);
        const descById = new Map<string, string>();
        if (ids.length > 0) {
          // A READ THAT FAILED IS NOT "NOTHING CLEARED THE BAR" (S12-115). A
          // timed-out description read left every candidate without a
          // description, none passed, and the claim's advanced stamp deleted
          // the window's matches for good. It now gives the claim back.
          const { data: descRows, error: descErr } = await supabase.from("job_board_postings").select("id, description").in("id", ids);
          if (descErr || !Array.isArray(descRows)) {
            console.error(`[SEARCH-DIGEST] description read failed for search ${s.id}; claim given back:`, String((descErr as { message?: string } | null)?.message ?? "no rows answer").slice(0, 160));
            await giveBack(s); skipped++; continue;
          }
          for (const r of descRows) descById.set(r.id as string, ((r.description as string | null) ?? ""));
        }
        const passing = cand
          .map((j) => {
            const d = descById.get(j.id) ?? "";
            if (d.length < 150) return null;
            const f = computeFit(d, resumeText, 40);
            return typeof f.pct === "number" && f.pct >= threshold ? { ...j, fit: f.pct } : null;
          })
          .filter((x): x is { id: string; source?: string | null; company: string; title: string; location: string; applyUrl: string; postedAt?: string | null; fit: number } => x !== null)
          .sort((a, b) => b.fit - a.fit);
        if (passing.length === 0) {
          // Nothing cleared the bar this window — don't email; the claim's
          // stamp advances the window.
          skipped++;
          continue;
        }
        newCount = passing.length;
        jobs = passing.slice(0, SHOWN_MAX);
        windowIds = candJobs.map((j: { id?: string }) => j.id).filter((x): x is string => typeof x === "string");
        mailedIds = passing.map((j) => j.id);
      } else {
        // The list's window is the count's — the headline says "new since we
        // last checked", so the rows below it must actually BE that.
        const listRes = await callBoard({ limit: CANDIDATES, offset: 0, newSince: since });
        const listJobs = (listRes as { jobs?: unknown } | null)?.jobs;
        if (!Array.isArray(listJobs) || listJobs.length === 0) { await giveBack(s); skipped++; continue; } // count said new but no list (transient) — retry next run, claim handed back
        const all = listJobs as Array<{ id?: string; source?: string | null; company: string; title: string; location: string; applyUrl: string; postedAt?: string | null }>;
        const sentBefore = await alreadySent(all.map((j) => j.id).filter((x): x is string => !!x));
        if (!sentBefore) { await giveBack(s); skipped++; continue; }
        const fresh = all.filter((j) => !j.id || !sentBefore.has(j.id));
        // Everything in the window was mailed before (a re-dated posting, a
        // reset discovery date): nothing new, and the claim's stamp advances.
        if (fresh.length === 0) { skipped++; continue; }
        // Counted, never guessed: when the list held the whole window the
        // number is the fresh rows; otherwise the board's count less the rows
        // proven already mailed, still marked "+" if the board capped it.
        const sawAll = rawNew <= all.length;
        newCount = sawAll ? fresh.length : rawNew - (all.length - fresh.length);
        countIsLowerBound = !sawAll && rawCapped;
        jobs = fresh.slice(0, SHOWN_MAX);
        windowIds = all.map((j) => j.id).filter((x): x is string => typeof x === "string");
        mailedIds = fresh.map((j) => j.id).filter((x): x is string => !!x);
      }

      // MORE JOBS IN EACH MAIL (owner, 2026-12-25; ./more-jobs.ts). Below the
      // new ones, while there is room for SHOWN_MAX: the same search's
      // postings that are still open and were never mailed to it, then the
      // search with its level taken off. Neither is counted in the headline,
      // and each is best effort: a read that fails leaves its section out and
      // never holds back the new ones.
      const windowDays = extraWindowDays(p.maxAgeDays);
      const inMail = new Set<string>([...windowIds, ...mailedIds]);
      let stillOpen: MailJob[] = [];
      let similar: MailJob[] = [];
      const room = () => SHOWN_MAX - jobs.length - stillOpen.length - similar.length;
      const timeLeft = () => RUN_HARD_MS - (Date.now() - startedAt) > 15_000;
      /** Rows for a section: the search (or its widened query), not new, unsent, scored when the search has a fit bar. */
      const extraSection = async (q: string | undefined, titlePhrase?: string): Promise<MailJob[]> => {
        if (room() <= 0 || !timeLeft()) return [];
        const r = await askBoard({ ...(q !== undefined ? { q } : {}), limit: CANDIDATES, offset: 0, sort: "newest", maxAgeDays: windowDays }, false);
        const rows = (r as { jobs?: unknown } | null)?.jobs;
        if (!Array.isArray(rows)) return [];
        const typed = rows as MailJob[];
        const before = await alreadySent(typed.map((j) => j.id).filter((x): x is string => typeof x === "string" && !!x));
        if (!before) return [];
        const exclude = new Set<string>([...inMail, ...before]);
        let picks = pickExtras(typed, { exclude, room: strongMode ? CANDIDATES : room(), windowDays, titlePhrase });
        if (strongMode && picks.length) {
          // A fit-bar search lists only what clears its bar, here as above.
          const { data: dRows, error: dErr } = await supabase.from("job_board_postings").select("id, description").in("id", picks.map((j) => j.id as string));
          if (dErr || !Array.isArray(dRows)) return [];
          const d = new Map<string, string>(dRows.map((x: { id: string; description: string | null }) => [x.id, x.description ?? ""]));
          picks = picks.flatMap((j) => {
            const text = d.get(j.id as string) ?? "";
            if (text.length < 150) return [];
            const f = computeFit(text, resumeText, 40);
            return typeof f.pct === "number" && f.pct >= threshold ? [{ ...j, fit: f.pct }] : [];
          });
        }
        picks = picks.slice(0, Math.max(0, room()));
        for (const j of picks) inMail.add(j.id as string);
        return picks;
      };
      stillOpen = await extraSection(undefined);
      const widened = widenTitleQuery(p.q);
      if (widened) similar = await extraSection(widened, widened);
      for (const j of [...stillOpen, ...similar]) if (j.id) mailedIds.push(j.id);

      // THE READER'S LANGUAGE (S13-102), kept on the saved search. Read on its
      // own so a run deployed before 20261103240000 only stays in English.
      const { data: localeRow, error: localeErr } = await supabase.from("user_job_searches").select("locale").eq("id", s.id).maybeSingle();
      const lang: MailLanguage = storedLanguage(localeErr ? null : (localeRow as { locale?: unknown } | null)?.locale);
      const c = DIGEST_COPY[lang];
      // TEXT THE ACCOUNT TYPED, IN A MAIL FROM OUR DOMAIN (NB-2, the hardening
      // half): a search's name and its free-text query are whatever the
      // account wrote, and the address the digest goes to may never have been
      // proven. Both are printed with every link, bare domain, address and
      // phone number taken out and clipped to 80 characters, as the scan
      // report's model text is; a name that was nothing but those reads as the
      // card's own "Saved search".
      const safeName = mailSafeText(s.name, 80) || c.tagline;

      const token = await hmacToken(s.id as string);
      // "10,000+" when the board could only tell us "at least this many".
      const shownCount = countIsLowerBound ? `${formatCount(newCount, lang)}+` : String(newCount);
      const unsubParams = { id: s.id as string, token };
      const unsubUrl = unsubscribePageUrl("search-digest", unsubParams);
      const unsubHeaders = oneClickHeaders(oneClickUrl(Deno.env.get("SUPABASE_URL") ?? "", "send-search-digest", unsubParams));
      const viewUrl = `${boardUrl(p)}${boardUrl(p).includes("?") ? "&" : "?"}utm_source=email&utm_medium=search_digest`;

      // THE BOARD'S RULE FOR AN AGE (S14X-172, S14X-252): whole calendar days,
      // so a posting dated today reads today in the 14:23 mail (Math.round of
      // 0.6 of a day read "yesterday"), and nothing for a system that moves
      // its date when a posting is edited (./posted.ts).
      const runDay = new Date();
      const fmtPosted = (j: { id?: string; source?: string | null; postedAt?: string | null }) => {
        const d = postedDaysAgo(j, runDay);
        if (d === null) return "";
        return d === 0 ? c.postedToday : d === 1 ? c.postedYesterday : c.postedDaysAgo(d);
      };
      const rowsOf = (list: MailJob[]) => list.map((j) => {
        // Deep-link to OUR posting page (fit scan, live verify, prep answers
        // all live there); the bare ATS exit is the fallback for rows the
        // board can't resolve.
        const rowUrl = j.id
          ? `${SITE_URL}/jobs?job=${encodeURIComponent(j.id)}&utm_source=email&utm_medium=search_digest`
          : j.applyUrl;
        return `
        <tr><td style="padding:10px 0;border-bottom:1px solid #eef2f7">
          <div style="font-size:14px;font-weight:600;color:#0f172a"><a href="${escapeHtml(rowUrl)}" style="color:#0f172a;text-decoration:none">${escapeHtml(j.title)}</a></div>
          <div style="font-size:12px;color:#64748b">${escapeHtml(j.company)}${j.location ? " · " + escapeHtml(j.location) : ""}${fmtPosted(j) ? ` · ${escapeHtml(fmtPosted(j))}` : ""}${typeof j.fit === "number" ? ` · <span style="color:#16a34a;font-weight:600">${c.fitMatch(escapeHtml(j.fit))}</span>` : ""}</div>
        </td><td style="padding:10px 0;border-bottom:1px solid #eef2f7;text-align:right;vertical-align:middle">
          <a href="${escapeHtml(rowUrl)}" style="font-size:12px;color:#2563eb;text-decoration:none;font-weight:600">${c.view}&nbsp;→</a>
        </td></tr>`;
      }).join("");
      const rows = rowsOf(jobs);
      const similarUrl = widened ? `${boardUrl({ ...p, q: widened })}${boardUrl({ ...p, q: widened }).includes("?") ? "&" : "?"}utm_source=email&utm_medium=search_digest&utm_content=similar` : "";
      const sectionHtml = (heading: string, note: string, list: MailJob[]) => `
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

      const html = `
<!DOCTYPE html><html lang="${lang}"><body style="margin:0;padding:0;background:#f1f5f9;font-family:Helvetica,Arial,sans-serif">
  <div style="max-width:560px;margin:0 auto;padding:24px 16px">
    <div style="text-align:center;padding:0 0 14px">
      <span style="font-size:17px;font-weight:800;color:#0f172a">Resume <span style="color:#2563eb">Booster</span></span>
      <div style="font-size:11px;color:#94a3b8;margin-top:2px">${c.tagline} · ${escapeHtml(safeName)}</div>
    </div>
    <div style="background:#fff;border:1px solid #e2e8f0;border-radius:14px;padding:22px">
      <p style="font-size:15px;color:#0f172a;margin:0 0 4px">${c.countLine(escapeHtml(shownCount), newCount, strongMode)}</p>
      <p style="font-size:13px;color:#64748b;margin:0 0 16px">${c.lead(escapeHtml(safeName), newCount, strongMode)}</p>
      <table style="width:100%;border-collapse:collapse">${rows}</table>${stillOpenHtml}
      <div style="text-align:center;margin:20px 0 4px">
        <a href="${escapeHtml(viewUrl)}" style="display:inline-block;background:#2563eb;color:#fff;font-size:14px;font-weight:700;padding:11px 22px;border-radius:10px;text-decoration:none">${c.seeAll(escapeHtml(shownCount))}</a>
      </div>${similarHtml}
      <p style="font-size:12px;color:#94a3b8;text-align:center;margin:10px 0 0">${c.tip((text) => `<a href="${SITE_URL}/resume-checker" style="color:#2563eb;text-decoration:none">${text}</a>`)}</p>
    </div>
    <p style="font-size:11px;color:#94a3b8;text-align:center;margin:14px 0 0">
      ${c.footer((text) => `<a href="${escapeHtml(unsubUrl)}" style="color:#94a3b8">${text}</a>`)}
    </p>${sellerFooterHtml()}
  </div>
</body></html>`;

      // The same mail as plain text, for clients that show no HTML.
      const rowText = (j: MailJob) => {
        const rowUrl = j.id ? `${SITE_URL}/jobs?job=${encodeURIComponent(j.id)}&utm_source=email&utm_medium=search_digest` : j.applyUrl;
        const meta = [j.company, j.location, fmtPosted(j), typeof j.fit === "number" ? plainText(c.fitMatch(String(j.fit))) : ""].filter(Boolean).join(" · ");
        return `- ${j.title}\n  ${meta}\n  ${rowUrl}`;
      };
      const text = [
        plainText(c.countLine(shownCount, newCount, strongMode)),
        plainText(c.lead(safeName, newCount, strongMode)),
        "",
        ...jobs.map(rowText),
        ...(stillOpen.length ? ["", c.stillOpenHeading, c.stillOpenNote, ...stillOpen.map(rowText)] : []),
        "",
        `${plainText(c.seeAll(shownCount))}: ${viewUrl}`,
        ...(similar.length && widened ? ["", plainText(c.similarHeading(!!p.location)), plainText(c.similarNote(widened)), ...similar.map(rowText), "", `${plainText(c.seeSimilar(widened))}: ${similarUrl}`] : []),
        "",
        plainText(c.tip((t) => `${t} (${SITE_URL}/resume-checker)`)),
        plainText(c.footer((t) => `${t}: ${unsubUrl}`)),
      ].join("\n");

      try {
        const catLabel = p.category ? (c.category[p.category] ?? null) : (mailSafeText(p.q, 80) || null);
        // First-ever send on a daily-cadence search = the user clicked "Alert
        // me when this exists" (or watch-company) and this is the moment it
        // exists. Say that, plainly — it's the single most awaited email the
        // board sends. "FIRST-EVER" IS WHETHER A MATCH WAS EVER MAILED (S13-083),
        // never the window stamp: the claim stamps every run, the empty ones
        // too, so the zero-result alert this subject was written for had a
        // stamp by its first real match and never got it. search_digest_sent
        // keeps a search's last mailed postings until the next mail replaces
        // them, so a row there means a mail went; a read that failed is not
        // "never", so it gets the plain subject. The wait has to have happened:
        // a first-ever run with matches (no earlier stamp) is an ordinary watch
        // on day one. A search older than that record may have been mailed before
        // it began, so "never" cannot be read for it either.
        const isDaily = String((s as { digest_cadence?: string }).digest_cadence ?? "") === "daily";
        const waited = isDaily && !!s.digest_last_sent_at;
        const { data: everMailed, error: everErr } = waited
          ? await supabase.from("search_digest_sent").select("posting_id").eq("search_id", s.id).limit(1)
          : { data: null, error: null };
        let firstMatch = waited && !everErr && Array.isArray(everMailed) && everMailed.length === 0;
        if (firstMatch) {
          const { data: born, error: bornErr } = await supabase.from("user_job_searches").select("created_at").eq("id", s.id).maybeSingle();
          firstMatch = !bornErr && Date.parse(String((born as { created_at?: unknown } | null)?.created_at ?? "")) >= SENT_RECORD_BEGAN_MS;
        }
        const subject = firstMatch
          ? c.subjectFirstMatch(shownCount, newCount, safeName)
          : strongMode
            ? (threshold >= STRONG_FIT_BAR ? c.subjectStrong(shownCount, newCount, safeName) : c.subjectPossible(shownCount, newCount, safeName))
            : c.subjectPlain(shownCount, newCount, catLabel, safeName);
        due++;
        const { error: sendErr } = await resend.emails.send({ from: "Resume Booster <reports@resumebooster.work>", to: email, reply_to: CUSTOMER_REPLY_TO, subject, html, text, headers: unsubHeaders });
        if (sendErr) { refused++; throw new Error(String((sendErr as { message?: string }).message ?? "send refused")); }
        sent++;
        // Remembered so a re-dated or re-discovered posting is not mailed
        // twice; a failed record costs at most one repeat, never a lost mail.
        if (mailedIds.length) {
          const { error: recErr } = await supabase.rpc("search_digest_record_sent", { p_search_id: s.id, p_posting_ids: mailedIds });
          if (recErr) console.error("[SEARCH-DIGEST] sent-id record failed:", recErr.message);
        }
      } catch (e) {
        // A failed send gives its claim back, so the next run retries it.
        console.error("[SEARCH-DIGEST] send failed:", e instanceof Error ? e.message : e);
        await giveBack(s);
        skipped++;
      }
    }
    }
    await stampRun(supabase, { due, sent, givenBack, refused });
    return new Response(JSON.stringify({ ok: true, sent, skipped, considered, handedBack, suppressed, suppressionUnread }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
  } catch (e) {
    console.error("[SEARCH-DIGEST] error:", e instanceof Error ? e.message : e);
    return new Response(JSON.stringify({ error: "digest run failed" }), { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }
});
