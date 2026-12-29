// deploy-stamp: 2026-10-09T14:00Z
// Sends the free scan summary to the user's email — our first lead-capture
// touchpoint. Uses the same Resend setup as send-analysis-email and stores
// the address in the leads table so follow-up campaigns have a source.
//
// A DOOR ANYONE CAN KNOCK ON, SO EVERYTHING ABOUT IT IS BOUNDED (2026-10-04).
// The free scan has no session to ask for, and this sends from our verified
// domain to whatever address the body names, so it cannot prove the address
// belongs to the caller. What it does instead:
//   - counts per NETWORK (the caller's /24 or /48, from the platform's address
//     via clientAddress, never the first forwarded hop, which the caller
//     writes): 12 an hour. The old per-first-hop limit could be reset by
//     writing a new x-forwarded-for on every request;
//   - counts per RECIPIENT: 3 reports a day, however many networks ask, and
//     at most one fix-plan drip a month;
//   - stops at 300 reports a day overall;
//   - sends nothing to an address that unsubscribed, bounced or complained;
//   - prints a SENTENCE only when free-keyword-scan sealed it: the issues,
//     fix steps, occupation and report id must match the seal in the scan's
//     reportMeta.mailSeal (_shared/scan-mail-seal.ts), so the words in a mail
//     from our domain are our scanner's, never a caller's. An unsealed request
//     gets the numbers and our own copy only, no drip, and its own much
//     smaller daily ceiling, so it cannot use up the sealed allowance;
//   - a seal is good for a week, and one report id is mailed at most
//     PER_REPORT times a month, whoever asks and to whichever addresses: one
//     free scan cannot be replayed to a list of strangers;
//   - the verdict sentence is ours, built from numbers: the scanner's carried
//     the model's reading of the resume's job title, which is the resume
//     author's free text;
//   - clamps every number, clips every text field, drops every link, bare
//     domain, e-mail address and phone number from them (_shared/mail-text.ts),
//     and escapes all of it.
// The counters are mail_door_take (20261004100000), whose windows are as long
// as they say; check_rate_limit's are not (each call there sweeps every row
// older than its own window, and its callers' windows run from 24 minutes).
//
// IT NO LONGER TOUCHES THE MARKET-PULSE LIST. A ticked box here used to write
// the address into that list, unconfirmed, for any address anyone typed
// (defect sweep 1.59); the pulse now has its own double opt-in in
// send-market-pulse, and a subscribePulse field in this body is ignored.
//
// AND THE FIX-PLAN SEQUENCE NEEDS ITS OWN CLICK. A ticked drip box used to
// queue four mails to the typed address at once. Now it only puts a button in
// the report mail, which goes to that address; POST {action:"confirm-drip",
// token} from the button's page (/fix-plan/confirm) queues the sequence, once a
// month per address at most (_shared/scan-drip-link.ts).

import { Resend } from "https://esm.sh/resend@2.0.0";
import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { networkBucket } from "../_shared/network-bucket.ts";
import { scanMailSealValid } from "../_shared/scan-mail-seal.ts";
import { mailSafeText } from "../_shared/mail-text.ts";
import { openDripLink, signDripLink, type DripPlan } from "../_shared/scan-drip-link.ts";
import { FIX_PLAN_SEQUENCE_OFFERED } from "./sequence-offered.ts";
import { alertOwnerOnce } from "../_shared/owner-alert.ts";
import { redirectToConfirm, unsubscribeParams, unsubscribePageUrl } from "../_shared/unsubscribe-link.ts";
import { sellerFooterHtml, sellerFooterText } from "../_shared/seller.ts";
import { CUSTOMER_REPLY_TO } from "../_shared/customer-mail.ts";
import { mailLanguageOf, REPORT_COPY, reportDate, type MailLanguage, type ReportCopy } from "./copy.ts";

// Provable from outside without sending anything: every response, the CORS
// preflight included, carries this in x-fn-build.
// 2026-10-09.24: no change of its own; _shared/unsubscribe-link.ts gained the
// agent-digest list it imports beside (S11-132).
// 2026-10-11.25: the fix-plan sequence is marketing (S12-010, CP-016): every
// mail in it is queued as marketing, with a plain-text part and the seller
// line once the seller is named.
// 2026-10-25.1 (homepage switch-over, step 11; reservation home-pricing): the
// "Rescan free" and "Get the full analysis" links name the scanner's own
// address, /resume-checker, since "/" becomes the job board; mail already
// sent with "/" still reaches the scanner through the "/" route's redirect.
// 2026-10-27.1 (sales stay on, owner 2026-10-27): the button and the
// sequence no longer wait for the seller's legal name and postal address, as
// on main, and no response carries a marketing-state header.
// 2026-10-31.1 (land/all carries the homepage switch-over): 2026-10-27.1's
// sending with 2026-10-25.1's /resume-checker links, neither branch's build.
// 2026-11-01.1 (S13-099): "Get the full analysis" lands on /pricing#full-analysis, the Full Analysis card.
// 2026-11-03.1 (audit-rest held mail): the report and the fix-plan mails are
// written in the reader's language (S13-102, copy.ts); a mail that never left
// hands its counts back (S13-098, mail_door_give); an unsubscribe never lowers
// a bounce or a complaint (S13-068).
// 2026-11-09.1 (cost wave, lane ci-edge, cost audit 2026-11-08 Do first #10): the CORS answer says Access-Control-Max-Age 7200, so a browser asks the preflight once per two hours instead of before every call.
// 2026-11-12.1 (bug round of 2026-11-08, part A, mail lane, owner S14X-012 option B): the fix-plan sequence is withdrawn (./sequence-offered.ts), so a report mail carries no button and a button from a mail already sent queues nothing and answers withdrawn. And (owner S14X-101 'remove') a report mail no longer copies its address into the lead list: nothing mailed that list, and 20261112103000 empties it.
// 2026-11-13.1 (bug round of 2026-11-08, part B, mail-b lane, S14X-170): the outcome lines promise no public figure from an answer, and the score preview says it is a rough guide, in all nine languages (copy.ts).
// 2026-12-27: re-stamped for the copy audit's shared changes (Terms version 2026-12-27
// accepted beside 2026-07-10; seller named, mail footer with the contact address).
const FN_BUILD = "send-scan-report.2026-12-27.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Max-Age": "7200",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "x-fn-build": FN_BUILD,
};

/**
 * The plain-text part of a queued drip mail, from its HTML: a link keeps its
 * address in brackets, block ends become line breaks, entities are decoded.
 * Mail clients that show no HTML, and spam filters, read this part.
 */
export function dripText(html: string): string {
  const decode = (s: string) => s
    .replace(/&nbsp;/g, " ").replace(/&middot;/g, "·").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&amp;/g, "&");
  return decode(
    String(html ?? "")
      .replace(/<(script|style)[\s\S]*?<\/\1>/gi, "")
      .replace(/<a\b[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, (_m, href: string, inner: string) => `${inner.replace(/<[^>]+>/g, "")} (${href})`)
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(p|div|h[1-6]|li|ol|ul|tr)>/gi, "\n")
      .replace(/<li\b[^>]*>/gi, "- ")
      .replace(/<[^>]+>/g, ""),
  )
    .split("\n").map((l) => l.replace(/[ \t]+/g, " ").trim()).filter((l, i, a) => l || (i > 0 && a[i - 1]))
    .join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PER_NETWORK_PER_HOUR = 12;
const PER_RECIPIENT_PER_DAY = 3;
const ALL_PER_DAY = 300;
/** Requests without a valid seal: numbers-only mails, on a ceiling of their own. */
const UNSEALED_PER_DAY = 40;
/** Sends of one sealed report (its report id) in PER_REPORT_WINDOW_MIN, to any addresses. */
const PER_REPORT = 3;
const PER_REPORT_WINDOW_MIN = 30 * 1440;
const DRIP_ONCE_PER_DAYS = 30;
const SITE_URL = "https://resumebooster.work";
const FROM = "Resume Booster <reports@resumebooster.work>";

const reply = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

function escapeHtml(text: string | number | undefined | null): string {
  if (text === undefined || text === null) return "";
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

/**
 * The report as this function will render it: every field below is rebuilt
 * from the request by cleanReport, never passed through. The request itself is
 * untyped input from anyone.
 */
interface ScanReport {
  score: number;
  projectedScore: number | null;
  scoreBreakdown: { keywords: number; format: number; quantification: number } | null;
  peerPercentile: number | null;
  applicationPassRate: number | null;
  redFlags: Array<{ issue: string }>;
  fixRoadmap: { steps: Array<{ order: number | null; step: string; minutes: number; scoreImpact: number }>; totalMinutes: number } | null;
  industry: string | null;
  reportId: string | null;
  scoreBand: { low: number; high: number } | null;
  findingsSummary: { critical: number; warnings: number; passed: number } | null;
  keywordSource: { source: "onet" | "job_description" | "model"; occupation?: string; code?: string } | null;
  /** The box was ticked: the report mail carries the button that starts the fix-plan sequence. */
  dripOptIn: boolean;
  /**
   * The sentences matched free-keyword-scan's seal. When false, every
   * sentence field above is empty (redFlags, fixRoadmap, occupation,
   * reportId): a mail carries no words a caller wrote.
   */
  sealed: boolean;
}

/** A finite number, rounded and clamped to [lo, hi]; null for anything else. */
function num(v: unknown, lo: number, hi: number): number | null {
  const n = typeof v === "number" ? v : NaN;
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : null;
}

/**
 * Plain text, one line, at most `max` characters, with every link, bare
 * domain, e-mail address and phone number taken out (_shared/mail-text.ts).
 * The scan writes these sentences from a resume the caller chose; a way to
 * reach someone in one is never ours, and a mail from our domain must not
 * carry a stranger's.
 */
const plain = mailSafeText;

/**
 * The verdict line, in our words and from numbers only. The scanner's own
 * verdict named the model's reading of the resume's current job title, which
 * is whatever the resume's author typed, so it is never mailed.
 */
function verdictOf(r: ScanReport, c: ReportCopy): string {
  if (r.applicationPassRate === null) return "";
  return c.verdict(r.applicationPassRate, r.findingsSummary?.critical ?? 0);
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * The request, rebuilt field by field; null when there is no score to report.
 * `sealed` says whether the request's sentences matched the scan's seal; when
 * it is false they are all dropped, and only numbers and fixed enums remain.
 */
function cleanReport(b: Record<string, unknown>, sealed: boolean): ScanReport | null {
  const score = num(b.score, 0, 100);
  if (score === null) return null;
  if (!sealed) b = { ...b, redFlags: undefined, fixRoadmap: undefined, reportId: undefined, keywordSource: isObj(b.keywordSource) ? { ...b.keywordSource, occupation: undefined } : b.keywordSource };
  const sb = isObj(b.scoreBreakdown) ? b.scoreBreakdown : null;
  const band = isObj(b.scoreBand) ? b.scoreBand : null;
  const fs = isObj(b.findingsSummary) ? b.findingsSummary : null;
  const ks = isObj(b.keywordSource) ? b.keywordSource : null;
  const fr = isObj(b.fixRoadmap) ? b.fixRoadmap : null;
  const steps = fr && Array.isArray(fr.steps)
    ? fr.steps.filter(isObj).slice(0, 8).map((s) => ({
      order: num(s.order, 1, 99),
      step: plain(s.step, 240),
      minutes: num(s.minutes, 0, 600) ?? 0,
      scoreImpact: num(s.scoreImpact, -100, 100) ?? 0,
    })).filter((s) => s.step)
    : [];
  const source = ks && (ks.source === "onet" || ks.source === "job_description" || ks.source === "model") ? ks.source : null;
  const code = ks && typeof ks.code === "string" && /^\d{2}-\d{4}(?:\.\d{2})?$/.test(ks.code) ? ks.code : undefined;
  const occupation = ks ? plain(ks.occupation, 120) || undefined : undefined;
  const reportId = typeof b.reportId === "string" && /^[A-Za-z0-9]{6,32}$/.test(b.reportId) ? b.reportId : null;
  const low = band ? num(band.low, 0, 100) : null;
  const high = band ? num(band.high, 0, 100) : null;
  return {
    score,
    projectedScore: num(b.projectedScore, 0, 100),
    scoreBreakdown: sb
      ? { keywords: num(sb.keywords, 0, 100) ?? 0, format: num(sb.format, 0, 100) ?? 0, quantification: num(sb.quantification, 0, 100) ?? 0 }
      : null,
    peerPercentile: num(b.peerPercentile, 0, 100),
    applicationPassRate: num(b.applicationPassRate, 0, 100),
    redFlags: Array.isArray(b.redFlags)
      ? b.redFlags.filter(isObj).slice(0, 3).map((f) => ({ issue: plain(f.issue, 240) })).filter((f) => f.issue)
      : [],
    fixRoadmap: steps.length ? { steps, totalMinutes: num(fr?.totalMinutes, 0, 6000) ?? 0 } : null,
    industry: plain(b.industry, 64) || null,
    reportId,
    scoreBand: low !== null && high !== null ? { low, high } : null,
    findingsSummary: fs
      ? { critical: num(fs.critical, 0, 999) ?? 0, warnings: num(fs.warnings, 0, 999) ?? 0, passed: num(fs.passed, 0, 999) ?? 0 }
      : null,
    keywordSource: source ? { source, ...(occupation ? { occupation } : {}), ...(code ? { code } : {}) } : null,
    dripOptIn: b.dripOptIn === true,
    sealed,
  };
}

async function sha256Hex(s: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(buf), (x) => x.toString(16).padStart(2, "0")).join("");
}

// deno-lint-ignore no-explicit-any
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Admin = SupabaseClient<any, any, any>;

/**
 * One count at a mail door (mail_door_take, 20261004100000). Answers "ok" only
 * when the database said yes: a door that cannot count stays shut.
 */
async function take(admin: Admin, door: string, bucket: string, max: number, windowMinutes: number): Promise<"ok" | "full" | "error"> {
  const { data, error } = await admin.rpc("mail_door_take", {
    p_door: door, p_bucket: bucket, p_max: max, p_window_minutes: windowMinutes,
  });
  if (error) {
    console.error(`[SEND-SCAN-REPORT] ${door} count failed:`, error.message?.slice(0, 160));
    return "error";
  }
  return data === true ? "ok" : "full";
}

/** One count handed back to a door whose mail never left (mail_door_give, 20261103165000). Best effort. */
async function give(admin: Admin, door: string, bucket: string, windowMinutes: number): Promise<void> {
  const { error } = await admin.rpc("mail_door_give", { p_door: door, p_bucket: bucket, p_window_minutes: windowMinutes });
  if (error) console.error(`[SEND-SCAN-REPORT] ${door} count not handed back:`, error.message?.slice(0, 160));
}

const recipientBucket = async (serviceKey: string, email: string) =>
  (await sha256Hex(`${serviceKey}:scan-report-recipient:${email}`)).slice(0, 32);

/** A refused enqueue, and whether the mails queued before it were taken back. */
class DripNotQueued extends Error {
  constructor(message: string, readonly undone: boolean) { super(message); }
}

/**
 * THE FIX-PLAN SEQUENCE, queued for `plan.email` -- called only from the
 * confirm-drip action, after the inbox's owner pressed the button the report
 * mail carried. Four mails, days 2/4/6/14 from the click. All four or none:
 * a refused enqueue deletes the ones already queued (DripNotQueued.undone
 * says whether every delete held).
 */
async function queueDrip(admin: Admin, plan: DripPlan, lang: MailLanguage): Promise<void> {
  const c = REPORT_COPY[lang];
  const email = plan.email;
  // Get-or-create the address's unsubscribe token
  let token: string | null = null;
  const { data: existing } = await admin.from("email_unsubscribe_tokens").select("token").eq("email", email).maybeSingle();
  if (existing?.token) {
    token = existing.token;
  } else {
    token = crypto.randomUUID().replace(/-/g, "");
    await admin.from("email_unsubscribe_tokens").insert({ token, email });
  }
  const score = plan.score;
  const rescanUrl = `${SITE_URL}/resume-checker?utm_source=email&utm_medium=scan_report&utm_campaign=rescan`;
  const unsubUrl = unsubscribePageUrl("scan-report", { token: token ?? "" });
  const blue = (href: string) => (text: string) => `<a href="${href}" style="color:#2563eb">${text}</a>`;
  const footer = `<p style="font-size:11px;color:#94a3b8;text-align:center;margin-top:18px">${c.dripFooter((text) => `<a href="${unsubUrl}" style="color:#94a3b8">${text}</a>`)}</p>${sellerFooterHtml()}`;
  const wrap = (inner: string) => `<!DOCTYPE html><html lang="${lang}"><body style="margin:0;padding:0;background:#f1f5f9;font-family:Helvetica,Arial,sans-serif"><div style="max-width:560px;margin:0 auto;padding:24px 16px"><div style="background:#fff;border-radius:14px;padding:26px 24px;border:1px solid #e2e8f0">${inner}</div>${footer}</div></body></html>`;

  const steps = plan.steps;
  const topSteps = steps.slice(0, 3);
  const restSteps = steps.slice(3, 6);
  const rid = plan.reportId;
  const interviews = `${SITE_URL}/?outcome=interview&rid=${encodeURIComponent(rid ?? "")}`;
  const noResponse = `${SITE_URL}/?outcome=no_response&rid=${encodeURIComponent(rid ?? "")}`;
  const rejected = `${SITE_URL}/?outcome=rejected&rid=${encodeURIComponent(rid ?? "")}`;
  const day2 = wrap(`
    <h2 style="font-size:17px;color:#0f172a;margin:0 0 8px">${c.day2Heading(topSteps.length > 0)}</h2>
    <p style="font-size:13px;color:#475569">${c.day2Intro(score, rid ? escapeHtml(rid) : null)}</p>
    ${topSteps.length ? `<ol style="font-size:13px;color:#334155;padding-left:18px">${topSteps.map((s) => `<li style="margin-bottom:6px">${escapeHtml(s.step)} <span style="color:#94a3b8">${c.stepEffort(s.minutes, s.scoreImpact)}</span></li>`).join("")}</ol>` : `<p style="font-size:13px;color:#334155">${c.day2Fallback}</p>`}
    <p style="font-size:13px;color:#475569">${c.day2Builder(blue(`${SITE_URL}/builder?utm_source=email&utm_medium=drip&utm_campaign=day2`))}</p>`);
  const day4 = wrap(`
    <h2 style="font-size:17px;color:#0f172a;margin:0 0 8px">${c.day4Heading}</h2>
    ${restSteps.length ? `<p style="font-size:13px;color:#475569">${c.day4Intro}</p><ol start="4" style="font-size:13px;color:#334155;padding-left:18px">${restSteps.map((s) => `<li style="margin-bottom:6px">${escapeHtml(s.step)} <span style="color:#94a3b8">${c.stepOnlyMinutes(s.minutes)}</span></li>`).join("")}</ol>` : `<p style="font-size:13px;color:#475569">${c.day4Fallback}</p>`}
    <p style="font-size:13px;color:#475569">${c.day4Wording}</p>`);
  const day6 = wrap(`
    <h2 style="font-size:17px;color:#0f172a;margin:0 0 8px">${c.day6Heading}</h2>
    <p style="font-size:13px;color:#475569">${c.day6Intro(score, blue(rescanUrl))}</p>
    <p style="font-size:13px;color:#475569">${c.day6Outcome(blue(interviews), blue(noResponse))}</p>`);
  // Day 14: THE outcome ask — the one question the capture checkbox
  // promises. Links land on the homepage handler (?outcome=&rid=) which
  // records via the record_scan_outcome RPC, anonymously.
  const day14 = wrap(`
    <h2 style="font-size:17px;color:#0f172a;margin:0 0 8px">${c.day14Heading}</h2>
    <p style="font-size:13px;color:#475569">${c.day14Intro(score)}</p>
    <p style="font-size:14px;font-weight:600">${blue(interviews)(c.day14Interviews)} &nbsp;·&nbsp; ${blue(noResponse)(c.day14NoResponse)} &nbsp;·&nbsp; ${blue(rejected)(c.day14Rejected)}</p>
    <p style="font-size:13px;color:#475569">${c.day14Why}</p>
    <p style="font-size:13px;color:#475569">${c.day14Rescan(blue(rescanUrl))}</p>`);

  const DAY = 86400;
  const drips: Array<{ html: string; subject: string; delay: number }> = [
    { html: day2, subject: c.subjectDay2, delay: 2 * DAY },
    { html: day4, subject: c.subjectDay4, delay: 4 * DAY },
    { html: day6, subject: c.subjectDay6, delay: 6 * DAY },
    { html: day14, subject: c.subjectDay14, delay: 14 * DAY },
  ];
  const queued: number[] = [];
  for (const d of drips) {
    // An enqueue the database refused is a sequence that never starts: the
    // ones before it are taken back and confirm-drip answers 503, never
    // "queued".
    const { data: msgId, error: enqErr } = await admin.rpc("enqueue_email_delayed", {
      queue_name: "transactional_emails",
      payload: {
        message_id: crypto.randomUUID(),
        to: email,
        from: FROM,
        reply_to: CUSTOMER_REPLY_TO,
        sender_domain: "notify.resumebooster.work",
        subject: d.subject,
        html: d.html,
        // A marketing sequence the person started (CP-016): a plain-text
        // part that carries the unsubscribe link and the seller line too.
        text: [dripText(d.html), sellerFooterText()].filter(Boolean).join("\n\n"),
        purpose: "marketing",
        label: "fix-plan-drip",
        unsubscribe_token: token,
        queued_at: new Date().toISOString(),
        // When the message becomes due: process-email-queue ages a message
        // from here, so a day-4 mail is not "older than the 60-minute TTL"
        // the moment it becomes visible (register L13-39).
        due_at: new Date(Date.now() + d.delay * 1000).toISOString(),
      },
      delay_seconds: d.delay,
    });
    if (enqErr) {
      let undone = true;
      for (const id of queued) {
        const { error: delErr } = await admin.rpc("delete_email", { queue_name: "transactional_emails", message_id: id });
        if (delErr) undone = false;
      }
      throw new DripNotQueued(`enqueue_email_delayed refused: ${String((enqErr as { message?: string }).message ?? enqErr).slice(0, 160)}`, undone);
    }
    if (typeof msgId === "number" && Number.isFinite(msgId)) queued.push(msgId);
    else if (typeof msgId === "string" && /^\d+$/.test(msgId)) queued.push(Number(msgId));
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  // Unsubscribe for the fix-plan drip (linked from every drip email). It
  // inserts into suppressed_emails, which the queue processor checks before
  // every non-auth send — so already-queued day-4/6 emails are dropped too.
  // A GET (the link in drips already queued, and every mail scanner that
  // follows it) changes nothing and opens the confirm page on our domain;
  // only a POST with the token unsubscribes (register L10-14).
  const reqUrl = new URL(req.url);
  if (req.method === "GET") {
    if (reqUrl.searchParams.get("action") === "unsubscribe") {
      return redirectToConfirm("scan-report", { token: reqUrl.searchParams.get("token") ?? "" });
    }
    return new Response("Not found", { status: 404 });
  }
  if (req.method === "POST") {
    const un = await unsubscribeParams(req, reqUrl);
    if (un) {
      const token = un.token ?? "";
      if (!/^[0-9a-f]{32}$/.test(token)) return reply({ error: "invalid unsubscribe link" }, 400);
      const admin = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "");
      const { data: row } = await admin.from("email_unsubscribe_tokens").select("email").eq("token", token).maybeSingle();
      if (!row) return reply({ error: "invalid unsubscribe link" }, 400);
      // NEVER LOWERS A REASON (S13-068). The token is permanent, so an older
      // drip's button or a mail client's one-click can arrive after the address
      // bounced or complained, and those stop legal notices where "unsubscribe"
      // does not. A row already here stays as it is.
      const { error: supErr } = await admin.from("suppressed_emails").upsert({ email: row.email, reason: "unsubscribe" }, { onConflict: "email", ignoreDuplicates: true });
      if (supErr) {
        console.error("[SEND-SCAN-REPORT] unsubscribe failed:", supErr.message);
        return reply({ error: "could not unsubscribe right now" }, 503);
      }
      await admin.from("email_unsubscribe_tokens").update({ used_at: new Date().toISOString() }).eq("token", token);
      return reply({ unsubscribed: true });
    }
  }

  try {
    const raw = await req.json().catch(() => null);
    if (!isObj(raw)) return reply({ success: false, error: "Body must be a JSON object" }, 400);
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

    // ── The button in a report mail: start the fix-plan sequence ──────────
    if (raw.action === "confirm-drip") {
      const plan = await openDripLink(serviceKey, raw.token);
      if (!plan) return reply({ success: false, error: "This link has expired or is not valid." }, 410);
      // Withdrawn (S14X-012 option B, ./sequence-offered.ts): nothing is queued.
      if (!FIX_PLAN_SEQUENCE_OFFERED) return reply({ success: true, queued: false, reason: "withdrawn" });
      const admin = createClient(Deno.env.get("SUPABASE_URL") ?? "", serviceKey);
      const net = await networkBucket(req.headers, serviceKey, "scan-report");
      const atNet = await take(admin, "send-scan-report:drip-confirm", net, 20, 60);
      if (atNet === "error") return reply({ success: false, error: "Could not start it right now. Try the button again shortly." }, 503);
      if (atNet === "full") return reply({ success: false, error: "Too many requests. Please try again later." }, 429);
      const { data: suppressed, error: supErr } = await admin
        .from("suppressed_emails").select("email").eq("email", plan.email).maybeSingle();
      if (supErr) return reply({ success: false, error: "Could not start it right now. Try the button again shortly." }, 503);
      if (suppressed) return reply({ success: true, queued: false, reason: "opted_out" });
      // ONE SEQUENCE PER ADDRESS PER 30 DAYS, however many buttons are pressed.
      const dripBucket = await recipientBucket(serviceKey, plan.email);
      const due = await take(admin, "send-scan-report:drip", dripBucket, 1, DRIP_ONCE_PER_DAYS * 1440);
      if (due === "error") return reply({ success: false, error: "Could not start it right now. Try the button again shortly." }, 503);
      if (due === "full") return reply({ success: true, queued: false, reason: "already_started" });
      try {
        await queueDrip(admin, plan, mailLanguageOf(raw, req.headers.get("accept-language")));
      } catch (e) {
        console.error("[SEND-SCAN-REPORT] drip enqueue failed:", e instanceof Error ? e.message.slice(0, 160) : String(e));
        // The month's slot was taken above. A retry can work only if nothing
        // of this attempt is left queued AND the slot is given back; then,
        // and only then, the page says to press the button again.
        const undone = e instanceof DripNotQueued ? e.undone : false;
        const { error: slotErr } = undone
          ? await admin.from("mail_door_counts").delete().eq("door", "send-scan-report:drip").eq("bucket", dripBucket)
          : { error: { message: "not attempted: queued mails could not all be taken back" } };
        if (undone && !slotErr) {
          return reply({ success: false, error: "Could not start it right now. Try the button again shortly." }, 503);
        }
        console.error("[SEND-SCAN-REPORT] drip attempt not fully undone:", (slotErr as { message?: string } | null)?.message ?? "");
        // retry:false -- the page must not ask for a press that can only
        // answer "already started".
        return reply({ success: false, error: "Could not start the whole sequence.", retry: false }, 503);
      }
      console.log("[SEND-SCAN-REPORT] fix-plan drip queued after its button was pressed (4 emails)");
      return reply({ success: true, queued: true });
    }

    const email = (typeof raw.email === "string" ? raw.email : "").trim().toLowerCase();
    if (email.length > 254 || !EMAIL_RE.test(email)) {
      return reply({ success: false, error: "Invalid email address" }, 400);
    }
    // The sentences print only if free-keyword-scan sealed exactly these, in
    // the last week, for a report id this function can count.
    const sealed = (await scanMailSealValid(serviceKey, raw, raw.mailSeal))
      && typeof raw.reportId === "string" && /^[A-Za-z0-9]{6,32}$/.test(raw.reportId);
    // From here on `body` is the rebuilt report, never the request.
    const body = cleanReport(raw, sealed);
    if (!body) return reply({ success: false, error: "Missing score" }, 400);
    const lang = mailLanguageOf(raw, req.headers.get("accept-language"));
    const c = REPORT_COPY[lang];

    const admin = createClient(Deno.env.get("SUPABASE_URL") ?? "", serviceKey);
    const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY");
    const resend = RESEND_API_KEY ? new Resend(RESEND_API_KEY) : null;
    const ownerMail = async (m: { to: string[]; subject: string; html: string }) => {
      if (resend) await resend.emails.send({ from: FROM, ...m });
    };

    // 1. THE NETWORK. Twelve an hour from one /24 (or /48), keyed on the
    //    platform's address. The previous key was the FIRST x-forwarded-for
    //    hop, which the caller writes, so a fresh header was a fresh allowance.
    const net = await networkBucket(req.headers, serviceKey, "scan-report");
    const atNet = await take(admin, "send-scan-report", net, PER_NETWORK_PER_HOUR, 60);
    if (atNet === "error") return reply({ success: false, error: "Could not send right now. Please try again shortly." }, 503);
    if (atNet === "full") return reply({ success: false, error: "Too many requests. Please try again later." }, 429);

    // 2. THE RECIPIENT. Three reports a day to one address, however many
    //    networks ask: a stranger rotating networks still reaches a given
    //    inbox three times. The bucket is a keyed hash, never the address.
    const recipient = await recipientBucket(serviceKey, email);
    const atRecipient = await take(admin, "send-scan-report:recipient", recipient, PER_RECIPIENT_PER_DAY, 1440);
    if (atRecipient === "error") return reply({ success: false, error: "Could not send right now. Please try again shortly." }, 503);
    if (atRecipient === "full") {
      return reply({ success: false, error: "That address has already been sent several reports today. Try again tomorrow, or use the PDF download." }, 429);
    }
    // A COUNT STAYS TAKEN ONLY FOR A MAIL THAT LEFT (S13-098). Three refused
    // sends during a provider incident used up the report's 30-day allowance,
    // and the day's ceiling filled with mail nobody got, so a healthy provider
    // the next day still answered "already emailed several times". Each door
    // past this point goes on this list, and every way out with no mail sent
    // hands them back. The network's count stays: it bounds requests, not mail.
    const taken: Array<[door: string, bucket: string, windowMinutes: number]> = [["send-scan-report:recipient", recipient, 1440]];
    const handBack = async () => { for (const [door, bucket, minutes] of taken) await give(admin, door, bucket, minutes); };

    // 3. THE REPORT. One sealed report goes out at most PER_REPORT times a
    //    month, to any addresses: its sentences came from a resume the caller
    //    chose, so one free scan must not become a mailing to strangers. Taken
    //    before the day's ceiling, so a replay never draws on what real scans'
    //    mails need.
    if (body.sealed && body.reportId) {
      const reportBucket = (await sha256Hex(`${serviceKey}:scan-report-report:${body.reportId}`)).slice(0, 32);
      const atReport = await take(admin, "send-scan-report:report", reportBucket, PER_REPORT, PER_REPORT_WINDOW_MIN);
      if (atReport !== "ok") await handBack();
      if (atReport === "error") return reply({ success: false, error: "Could not send right now. Please try again shortly." }, 503);
      if (atReport === "full") {
        return reply({ success: false, error: "This report has already been emailed several times. Use the PDF download, or run a fresh scan next month." }, 429);
      }
      taken.push(["send-scan-report:report", reportBucket, PER_REPORT_WINDOW_MIN]);
    }

    // 4. EVERYONE. A day's ceiling, so the worst case is a number. Unsealed
    //    requests (numbers only) have a small ceiling of their own, so a flood
    //    of them can never use up the allowance real scans' mails draw on.
    //    Reaching either tells the owner (once a day).
    const ceilingDoor = sealed ? "send-scan-report:all" : "send-scan-report:unsealed";
    const atAll = await take(admin, ceilingDoor, "all", sealed ? ALL_PER_DAY : UNSEALED_PER_DAY, 1440);
    if (atAll !== "ok") {
      console.error(`[SEND-SCAN-REPORT] daily ceiling: ${atAll}`);
      if (atAll === "full") await alertOwnerOnce(admin, ceilingDoor, "reached its daily ceiling", ownerMail);
      await handBack();
      return reply({ success: false, error: "Report emails are paused for today. The PDF download works meanwhile." }, 503);
    }
    taken.push([ceilingDoor, "all", 1440]);

    // 5. THE RECIPIENT'S OWN WORD, LAST. An address that unsubscribed,
    //    bounced or complained gets nothing from here, whoever typed it. The
    //    answer is the ordinary one: whether an address opted out of our mail
    //    is its owner's business. It is asked only after every count, so no
    //    count's refusal (a full inbox day, a full report, a full day) can
    //    tell a suppressed address from one that is not.
    const { data: suppressed, error: supErr } = await admin
      .from("suppressed_emails").select("email").eq("email", email).maybeSingle();
    if (supErr) {
      await handBack();
      return reply({ success: false, error: "Could not send right now. Please try again shortly." }, 503);
    }
    if (suppressed) return reply({ success: true });

    // The address goes to the report mail and nowhere else: it is not copied
    // into the lead list (S14X-101, the owner's answer 'remove'), which no job
    // ever mailed and 20261112103000 empties.

    if (!resend) {
      console.error("[SEND-SCAN-REPORT] RESEND_API_KEY not configured");
      await handBack();
      return reply({ success: false, error: "Email service not configured" }, 503);
    }

    const ctaUrl = `${SITE_URL}/pricing?utm_source=email&utm_medium=scan_report&utm_campaign=free_scan#full-analysis`;
    const rescanUrl = `${SITE_URL}/resume-checker?utm_source=email&utm_medium=scan_report&utm_campaign=rescan`;

    const score = Math.round(body.score);
    const scoreColor = score >= 70 ? "#16a34a" : score >= 50 ? "#d97706" : "#dc2626";
    const scoreBg = score >= 70 ? "#f0fdf4" : score >= 50 ? "#fffbeb" : "#fef2f2";
    const scoreLabel = score >= 70 ? c.labelGood : score >= 50 ? c.labelWork : c.labelRisk;

    // Email-safe horizontal bar (nested divs degrade gracefully in Outlook)
    const bar = (label: string, value: number, color: string) => `
      <tr>
        <td style="padding:4px 0;font-size:12px;color:#555;width:110px">${escapeHtml(label)}</td>
        <td style="padding:4px 0">
          <div style="background:#eee;border-radius:6px;height:8px;width:100%">
            <div style="background:${color};border-radius:6px;height:8px;width:${Math.min(Math.max(value, 2), 100)}%"></div>
          </div>
        </td>
        <td style="padding:4px 0 4px 8px;font-size:12px;font-weight:700;color:#111;width:36px;text-align:right">${escapeHtml(value)}%</td>
      </tr>`;

    const rows: string[] = [];

    if (body.reportId) {
      rows.push(`<p style="font-size:11px;letter-spacing:1px;text-transform:uppercase;color:#888;margin:0 0 4px">${c.reportHead} &nbsp;·&nbsp; #${escapeHtml(body.reportId)} &nbsp;·&nbsp; ${reportDate(lang)}</p>`);
    }
    if (body.findingsSummary) {
      const fs = body.findingsSummary;
      rows.push(`<p style="font-size:13px;margin:0 0 10px"><span style="color:#dc2626;font-weight:700">${c.critical(fs.critical)}</span> &nbsp;·&nbsp; <span style="color:#d97706;font-weight:700">${c.warnings(fs.warnings)}</span> &nbsp;·&nbsp; <span style="color:#16a34a;font-weight:700">${c.passed(fs.passed)}</span></p>`);
    }
    const verdict = verdictOf(body, c);
    if (verdict) {
      rows.push(`<p style="font-size:15px;line-height:1.55;color:#111;font-weight:600;margin:0 0 12px">${escapeHtml(verdict)}</p>`);
    }

    // Score panel
    rows.push(`
      <div style="background:${scoreBg};border:1px solid ${scoreColor}22;border-radius:12px;text-align:center;padding:20px 16px;margin:0 0 16px">
        <div style="font-size:52px;font-weight:800;color:${scoreColor};line-height:1">${escapeHtml(score)}<span style="font-size:18px;font-weight:400;color:#888">/100</span></div>
        <div style="display:inline-block;background:${scoreColor};color:#fff;font-size:11px;font-weight:700;padding:3px 10px;border-radius:99px;margin-top:8px;letter-spacing:0.5px;text-transform:uppercase">${scoreLabel}</div>
        ${body.projectedScore && Math.round(body.projectedScore) > score ? `<div style="font-size:13px;color:#16a34a;margin-top:10px;font-weight:600">${c.projected(Math.round(body.projectedScore))}</div>` : ""}
        ${body.scoreBand ? `<div style="font-size:11px;color:#888;margin-top:6px">${c.band(Math.round(body.scoreBand.low), Math.round(body.scoreBand.high))}</div>` : ""}
      </div>`);

    // Breakdown bars
    if (body.scoreBreakdown) {
      const sb = body.scoreBreakdown;
      rows.push(`
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 16px">
          ${bar(c.barKeywords, sb.keywords, "#2563eb")}
          ${bar(c.barFormat, sb.format, "#d97706")}
          ${bar(c.barQuantification, sb.quantification, "#16a34a")}
        </table>`);
    }

    // Comparison stat boxes
    if (body.peerPercentile != null || body.applicationPassRate != null) {
      rows.push(`
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 16px"><tr>
          ${body.peerPercentile != null ? `<td width="49%" style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;text-align:center;padding:12px 8px"><div style="font-size:22px;font-weight:800;color:#111">${escapeHtml(body.peerPercentile)}<span style="font-size:12px;color:#888">${c.percentileMark}</span></div><div style="font-size:11px;color:#666">${c.percentile}</div></td>` : ""}
          ${body.peerPercentile != null && body.applicationPassRate != null ? `<td width="2%"></td>` : ""}
          ${body.applicationPassRate != null ? `<td width="49%" style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;text-align:center;padding:12px 8px"><div style="font-size:22px;font-weight:800;color:#111">${escapeHtml(body.applicationPassRate)}<span style="font-size:12px;color:#888">%</span></div><div style="font-size:11px;color:#666">${c.passRate}</div></td>` : ""}
        </tr></table>`);
    }

    // Top issues with severity accents
    if (body.redFlags && body.redFlags.length > 0) {
      rows.push(`
        <h3 style="font-size:13px;color:#111;margin:18px 0 8px;text-transform:uppercase;letter-spacing:0.5px">⚠️ ${c.topIssues}</h3>
        ${body.redFlags.slice(0, 3).map((f, i) => `
          <div style="border-left:3px solid #dc2626;background:#fef2f2;border-radius:0 8px 8px 0;padding:8px 12px;margin:0 0 6px">
            <span style="font-size:13px;color:#333"><b style="color:#dc2626">${i + 1}.</b> ${escapeHtml(f.issue)}</span>
          </div>`).join("")}`);
    }

    // Fix plan as a checklist
    if (body.fixRoadmap && body.fixRoadmap.steps.length > 0) {
      rows.push(`
        <h3 style="font-size:13px;color:#111;margin:18px 0 8px;text-transform:uppercase;letter-spacing:0.5px">✅ ${c.fixPlanHeading(body.fixRoadmap.totalMinutes)}</h3>
        ${body.fixRoadmap.steps.slice(0, 8).map(s => `
          <div style="border:1px solid #e2e8f0;border-radius:8px;padding:10px 12px;margin:0 0 6px">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
              <td style="font-size:13px;color:#333;line-height:1.4"><b style="color:#2563eb">${escapeHtml(s.order ?? "")}.</b> ${escapeHtml(s.step)}</td>
              <td style="white-space:nowrap;text-align:right;padding-left:10px;vertical-align:top">
                <span style="font-size:11px;color:#888">${c.stepMinutes(s.minutes)}</span>
                <span style="display:inline-block;background:#f0fdf4;color:#16a34a;font-size:11px;font-weight:700;padding:2px 7px;border-radius:99px;margin-left:4px">${c.stepPoints(s.scoreImpact)}</span>
              </td>
            </tr></table>
          </div>`).join("")}`);
    }

    if (body.keywordSource?.source === "onet" && body.keywordSource.code) {
      rows.push(`<p style="font-size:11px;color:#888;margin:14px 0 0">${c.onetNote(escapeHtml(body.keywordSource.code), body.keywordSource.occupation ? escapeHtml(body.keywordSource.occupation) : undefined)}</p>`);
    } else if (body.keywordSource?.source === "job_description") {
      rows.push(`<p style="font-size:11px;color:#888;margin:14px 0 0">${c.postingNote}</p>`);
    }

    // Without the seal there are no sentences to print, so the mail says where
    // they are instead -- in our words, not the caller's.
    if (!body.sealed) {
      rows.push(`<p style="font-size:13px;color:#475569;margin:14px 0 0">${c.unsealedNote}</p>`);
    }

    // THE FIX-PLAN SEQUENCE ASKS, IT DOES NOT START. A ticked box puts this
    // button in the mail that goes to the address; nothing is queued until
    // its page is opened and its button pressed. Sealed reports only: the
    // sequence is the fix plan's steps, and an unsealed request has none.
    let dripLink = "";
    if (FIX_PLAN_SEQUENCE_OFFERED && body.dripOptIn && body.sealed) {
      const token = await signDripLink(serviceKey, {
        email,
        score,
        reportId: body.reportId,
        steps: (body.fixRoadmap?.steps ?? []).slice(0, 6).map((s) => ({ step: s.step, minutes: s.minutes, scoreImpact: s.scoreImpact })),
      });
      if (token) dripLink = `${SITE_URL}/fix-plan/confirm#d=${token}`;
    }
    if (dripLink) {
      rows.push(`
        <div style="margin:18px 0 0;padding:14px;border:1px solid #bfdbfe;background:#eff6ff;border-radius:10px;text-align:center">
          <p style="font-size:13px;color:#1e3a8a;margin:0 0 10px">${c.dripAsk}</p>
          <a href="${escapeHtml(dripLink)}" style="display:inline-block;background:#2563eb;color:#fff;font-size:13px;font-weight:700;padding:10px 20px;border-radius:8px;text-decoration:none">${c.dripButton}</a>
          <p style="font-size:11px;color:#64748b;margin:8px 0 0">${c.dripNote}</p>
        </div>`);
    }

    const preheader = c.preheader(score, body.fixRoadmap?.totalMinutes || null, body.sealed);

    const html = `
<!DOCTYPE html><html lang="${lang}"><body style="margin:0;padding:0;background:#f1f5f9;font-family:Helvetica,Arial,sans-serif">
  <div style="display:none;max-height:0;overflow:hidden;font-size:1px;color:#f1f5f9">${escapeHtml(preheader)}</div>
  <div style="max-width:560px;margin:0 auto;padding:24px 16px">
    <div style="text-align:center;padding:0 0 14px">
      <span style="font-size:17px;font-weight:800;color:#0f172a">Resume <span style="color:#2563eb">Booster</span></span>
      <div style="font-size:11px;color:#94a3b8;margin-top:2px">${c.headTagline} · ${escapeHtml(new Date().toISOString().slice(0, 10))}</div>
    </div>
    <div style="background:#fff;border-radius:14px;padding:26px 24px;border:1px solid #e2e8f0">
      ${rows.join("\n")}
      <div style="text-align:center;margin-top:22px">
        <a href="${ctaUrl}" style="display:inline-block;background:#2563eb;color:#fff;font-size:15px;font-weight:700;padding:13px 30px;border-radius:10px;text-decoration:none">${c.cta}</a>
        <div style="margin-top:10px"><a href="${rescanUrl}" style="font-size:12px;color:#64748b;text-decoration:underline">${c.rescan}</a></div>
      </div>
      ${body.reportId ? `
      <div style="margin-top:20px;padding-top:16px;border-top:1px solid #e2e8f0;text-align:center">
        <p style="font-size:12px;color:#64748b;margin:0 0 8px">${c.outcomeAsk}</p>
        <a href="https://resumebooster.work/?outcome=interview&rid=${escapeHtml(body.reportId)}" style="font-size:12px;color:#2563eb;text-decoration:underline;margin:0 6px">${c.outcomeInterviews}</a>
        <a href="https://resumebooster.work/?outcome=no_response&rid=${escapeHtml(body.reportId)}" style="font-size:12px;color:#2563eb;text-decoration:underline;margin:0 6px">${c.outcomeNoResponse}</a>
        <a href="https://resumebooster.work/?outcome=rejected&rid=${escapeHtml(body.reportId)}" style="font-size:12px;color:#2563eb;text-decoration:underline;margin:0 6px">${c.outcomeRejected}</a>
      </div>` : ""}
    </div>
    <p style="font-size:11px;color:#94a3b8;text-align:center;margin-top:16px;line-height:1.5">
      ${c.footerRetention}<br>
      ${c.footerWhy}<br>
      ${c.footerFollowUp}
    </p>
    ${sellerFooterHtml()}
  </div>
</body></html>`;

    // A send the provider refused, or that threw, never left: its counts go
    // back, and the visitor can try again once the provider is healthy.
    let sendFailure: unknown = null;
    try {
      const { error } = await resend.emails.send({
        from: FROM,
        to: [email],
        reply_to: CUSTOMER_REPLY_TO,
        subject: body.sealed ? c.subjectSealed(Math.round(body.score)) : c.subjectUnsealed(Math.round(body.score)),
        html,
      });
      sendFailure = error;
    } catch (e) {
      sendFailure = e;
    }
    if (sendFailure) {
      console.error("[SEND-SCAN-REPORT] Resend error:", sendFailure);
      await handBack();
      return reply({ success: false, error: "Failed to send email" }, 502);
    }
    if (body.dripOptIn && !body.sealed) console.log("[SEND-SCAN-REPORT] no fix-plan button: the report was not sealed by the scan");

    return reply({ success: true });
  } catch (e) {
    console.error("[SEND-SCAN-REPORT] Uncaught:", e);
    return reply({ success: false, error: "Unexpected error" }, 500);
  }
});
