// Hiring Data & API — the B2B data product page. The dataset we already
// publish for free (lifecycle-tracked postings, fills vs re-listing churn,
// salary ranges, daily accuracy audits) is licensable in bulk; this page
// states what's in it, what's deliberately NOT in it (zero jobseeker data:
// no résumé or profile is in the dataset at any tier), the access tiers, and
// the integrity fence:
// data access never includes editing rights. EN-only, like the other data
// pages (Ghost Job Index / Hiring Trends precedent).
//
// SELF-SERVE KEYS ARE LIVE (2026-08-26). The header used to say "mailto for
// now — no self-serve keys until there's a customer to justify it", and that
// reasoning had it backwards: an API nobody can try is an API nobody becomes a
// customer of. The free tier below exists to be used before anyone is billed.
// BULK licensing stays a mailto, because that genuinely is a conversation.

import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Database, ShieldCheck, Scale, Newspaper, FlaskConical, Building2, CheckCircle2, XCircle, Mail, KeyRound, Terminal, Copy, Check, Loader2, Blocks } from "lucide-react";
import { SEO } from "@/components/seo/SEO";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { supabase } from "@/integrations/supabase/client";
import { MCP_FIT_ALLOWANCE, MCP_PAGE_HOSTS, andList } from "@/config/mcp-tools";
import { servingSourceSummary } from "@/config/ats-vendors";
import { CLOSURE_RECORD_WINDOW_DAYS, closureCountSpanDays } from "@/lib/hiring-trends-trust";
import { apiKeyTokenFromHash, errorBodyOf, forgetConfirmFragment } from "@/lib/confirm-link";
import { stashedFragment } from "@/lib/auth-fragment";
import { PurchaseTerms } from "@/components/PurchaseTerms";
import { purchaseTerms } from "@/lib/purchase-terms";
import { BUILDER_PLAN_ANCHOR, BUILDER_PLAN_MAIL_SUBJECT, BUILDER_PLAN_PRICE_USD } from "@/config/builder-plan";
import { publicApiBase } from "@/config/public-endpoints";

const rpc = (fn: string, args?: Record<string, unknown>) =>
  (supabase as unknown as { rpc: (f: string, a?: Record<string, unknown>) => Promise<{ data: unknown }> }).rpc(fn, args);

// en-US, as the bake prints it (S14X-255).
const fmt = (n: number | null | undefined) => (typeof n === "number" ? n.toLocaleString("en-US") : "—");

const CONTACT = "resumeboostersupp@gmail.com";

/**
 * "DAILY" ONLY WHILE THE RUN RECORD SAYS SO (CONTENT-7). The accuracy re-check
 * is scheduled once a day, and in the ten scheduled days from 7 November 2026
 * it wrote a result once; this page said "every day" and "audited against them
 * daily" regardless. It reads the newest run (get_audit_result, the Ghost Job
 * Index's own accessor) and says "daily" only while that run is under 36 hours
 * old; past that, "scheduled daily; latest run <date>"; with no run read, only
 * "scheduled daily".
 *
 * These are COPIES of auditAgeHours, AUDIT_DAILY_MAX_HOURS and auditRunDate in
 * src/pages/GhostJobIndex.tsx, which this page may not import: that module
 * imports the board's page (src/pages/Jobs.tsx) and would put both in this
 * page's first load. src/test/the-data-api-says-daily-only-when-it-is.test.tsx
 * holds each copy equal to its original.
 */
export const DATA_API_AUDIT_DAILY_MAX_HOURS = 36;
export const dataApiAuditAgeHours = (at: string | null | undefined, now: number = Date.now()): number | null => {
  const t = typeof at === "string" ? new Date(at).getTime() : NaN;
  return Number.isFinite(t) ? (now - t) / 3_600_000 : null;
};
export const dataApiAuditRunDate = (at: string): string =>
  new Date(at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

/** The words for the re-check's cadence in each place this page states it. */
export interface AuditCadenceCopy {
  cardTitle: string;
  cardBody: string;
  hero: string;
  description: string;
}
export function dataApiAuditCopy(at: string | null | undefined, now: number = Date.now()): AuditCadenceCopy {
  const h = dataApiAuditAgeHours(at, now);
  if (h !== null && h <= DATA_API_AUDIT_DAILY_MAX_HOURS) {
    return {
      cardTitle: "Daily accuracy audits",
      cardBody: "We sample random live postings every day and re-check them against the companies' own systems, stratified per hiring system. The audit trail ships with the data.",
      hero: "audited against them daily",
      description: "daily accuracy audits",
    };
  }
  const when = h === null ? "scheduled daily" : `scheduled daily; latest run ${dataApiAuditRunDate(at as string)}`;
  return {
    cardTitle: "Accuracy audits",
    cardBody: `Accuracy audits are ${when}. Each run samples random live postings and re-checks them against the companies' own systems, stratified per hiring system. The audit trail ships with the data.`,
    hero: `audited against them (${when})`,
    description: `accuracy audits (${when})`,
  };
}

// Read from the same env the client is built with, so the documented base URL
// cannot drift from the project these docs are served by, and spelled by the
// one builder the bake and both llms files use (SEO-015), which falls back to
// the project's own address rather than printing "undefined" in a build with
// no environment.
const API_BASE = publicApiBase(import.meta.env.VITE_SUPABASE_URL);

// THE PARAMS LINE IS A PROMISE, not a summary. A reader builds against it, so
// it lists what the function actually accepts — including the ones it will
// refuse and say where they work instead (sort, engine=ranked).
const ENDPOINTS: Array<{ path: string; body: string; params?: string; notes?: string[] }> = [
  {
    path: "GET /v1/jobs",
    body: "Live postings, newest first. Every result is still open in the employer's own feed and posted within the last 30 days. Page with cursor= — each response carries page.nextCursor.",
    params: "q, country, category, company_token, work_mode, source, experience_band, department, location, remote, employment_type, pay_basis, has_stated_pay, max_years, max_age_days, agent_ready_only, exclude_agencies, salary_min, salary_max, include_unstated_pay, posted_after, posted_before, limit (max 100), offset (max 10,000), cursor, include, explain, engine, sort (engine=ranked only)",
    notes: [
      "country, category, company_token, work_mode, source and experience_band take a comma list — country=US,GB — capped at 5, 3, 12, 3, 8 and 4 values, the same caps the board applies. Over the cap is a 400, never a silent slice.",
      "A value outside a closed set (an unknown source, category, work mode or experience band) is a 400 naming the valid values. It is never an empty page, which would read as a statement about the market in answer to a typo.",
      "One hiring system inside that set is refused rather than filtered: SmartRecruiters, withheld until SmartRecruiters (SAP) gives permission. It stays on the public job board. No endpoint here returns its rows on any tier, /v1/companies does not list its employers, and naming it in source= (or one of its employers in company_token=) answers 451 with the reason. A 400 would be wrong, because the value really is in the set; an empty 200 would be worse, because it would tell your code there are no such jobs. /v1 lists the excluded systems and the reason in its own index.",
      "U.S. federal announcements (source=usajobs) are served once the agency's own statement of who may apply is stored: read who_may_apply and closes_at on the row before suggesting one, since some are open only to current federal staff, veterans or another group. Until that statement is stored, /v1/jobs leaves the announcement out and /v1/jobs/{id} answers 404.",
      "include=description adds the posting body to every row and caps that request at 25 rows a page — descriptions average ~5.7KB, so a 100-row page would be ~570KB. Page with cursor= to walk the rest. /v1/jobs/{id} always carries it.",
      "engine=ranked (paid) swaps the default title match for the site's full relevance/rescue engine, and passes its disclosures through. explain=1 appends a diagnostics block naming every filter that bound and how.",
    ],
  },
  { path: "GET /v1/jobs/{id}", body: "One posting, description included. Returns 404 once the employer withdraws it — never a stale 200, so you can tell 'gone' from 'we stopped looking'." },
  // EVERY PUBLIC ROUTE IS LISTED (RC-S13-105): the application route was served
  // and metered for weeks while no page an agent reads named it.
  // A FORM ONLY WHERE WE READ ONE (GEO-1b, SEO audit 2026-11-18b). "When its
  // hiring system publishes one" promised a form for every system that has
  // one, and /v1 does not read every such system's form (an Ashby posting
  // answers "not-read-on-this-surface", owner decision of 2026-11-16). The
  // route promises the form only where we read that system's form.
  {
    path: "GET /v1/jobs/{id}/application",
    body: "The employer's own application form for a live posting, where we read that hiring system's form: each question with who should answer it (the person, by default), read from the employer's page and cached for 24 hours. A posting whose form we do not read, or whose system publishes none, answers with a form.source that says so (\"not-published\" or \"not-read-on-this-surface\") beside its apply link. It never fills or submits anything — the person answers and presses submit on the employer's own site. Metered as one call.",
  },
  {
    path: "GET /v1/changes",
    body: "What opened and what closed since a timestamp — and for each close, whether the role genuinely came down or was re-listed under a new id. Almost nobody else can answer the second half. The two halves reach back different distances on a free key, and every response says how far each one went: closureHistoryDays, openedHistoryDays, and closureSince, the lower bound the closure query actually ran with.",
    params: "since (ISO). opened reaches back 30 days on any key. closed reaches back 72 hours on a free key and 180 days on a paid one — a free since= further back is not refused, it is answered with 30 days of opened and 72 hours of closed, and closureWindowNarrowed says so. limit (max 100), opened_cursor, closed_cursor, include_suspect",
    notes: [
      "closed leaves out, by default, batches our own collector flagged as a possible failed read: a single pass that removed so much of one board that the takedown may be ours, not the employer's. include_suspect=true returns them too, each marked suspectBatch: true, and every response says which you got in suspectBatchesIncluded.",
      "suspectBatch: false means the collector assessed the batch and did not doubt it. Closures written before it began assessing its batches carry suspectBatch: null instead: they were never assessed, so neither walk leaves a failed read of ours out of them. Only a paid key reaches back that far.",
      "A default walk, with outcome relisted and closedAtIsObservation rows dropped, is counted on the same rules as the board's daily takedown figure — except that figure also counts the hiring systems this API may not redistribute, so the feed can come out lower by those, never higher.",
      // S14X-065: a takedown's row can commit minutes after its stamp, so each
      // list reads only to a settled horizon and hands back where to resume.
      // This page can publish before the API that does it, so it describes
      // both shapes a response can take.
      "Both lists are ordered oldest first and page on their own: follow page.opened.nextCursor as opened_cursor and page.closed.nextCursor as closed_cursor until hasMore is false. When a list carries settledThrough (page.opened.settledThrough, page.closed.settledThrough), it reads only up to that settled horizon: a closure's row can be written minutes after the time it is stamped with, so the newest minutes are served on a later call. Such a list also carries resumeCursor; resume by sending it back as opened_cursor or closed_cursor, never by moving since to the last time you saw, which is the walk that loses rows. A response without them runs each list up to the moment it was read.",
    ],
  },
  { path: "GET /v1/companies", body: "Employers ranked by open postings, from the same cached facet the board itself renders. open_postings counts postings the employer has not taken down, dated inside the last 30 days — the same rule /v1/jobs serves, so the two join. Carries asOf and a basis line; open_postings is null, never a substitute number, when a pass could not compute it.", params: "q, limit (max 100), cursor" },
  {
    path: "GET /v1/stats",
    body: "Headline counts, the closure log, and the two questions a buyer asks first: how fresh, and from which systems. Every figure carries its own asOf and names its basis.",
    notes: [
      "feedFreshness is the measured age of our last re-check of each employer feed behind a live posting — p50, p95 and max, in minutes. It is our re-check cadence, not how long ago a role was posted.",
      "bySource gives description coverage and stated-date coverage per hiring system, plus which systems the circuit breaker currently has quarantined. Its totals stand on postings the employer has not withdrawn, WITHOUT the 30-day window — so they sum above livePostings and below trackedPostings, and the response says so.",
    ],
  },
  { path: "GET /v1/usage", body: "Your own consumption for the last 30 days, by day and by endpoint, plus what is left of your limits today." },
  { path: "POST /v1/fit", body: `${MCP_FIT_ALLOWANCE}, counted together with fit_resume on the MCP server. POST a résumé and get the board's best matches back scored, with the terms that matched and the terms that are missing. A résumé cannot ride a query string, so this is the one route that takes a body — and it stores nothing.` },
];

/**
 * Self-serve issuance, behind a mailbox. The key is shown once — only its hash
 * is stored — and only to someone who opened the link mailed to the address.
 *
 * TWO STEPS (defect sweep 1.43). The form used to hand a working key to
 * whoever typed an address, so a script could hold as many free keys as it
 * cared to invent addresses. Now the form mails a single-use link; the link
 * opens this page with #confirm=… and the button below redeems it.
 */
type Issued = { key: string; limits: { perMinute: number; perDay: number }; retired: string[] };
type ApiError = { error?: { code?: string; message?: string } | string } | null;

const messageOf = (b: ApiError): string | null =>
  b && typeof b.error === "object" && b.error?.message ? b.error.message : null;

function GetAKeyBody({ box }: { box: React.RefObject<HTMLDivElement> }) {
  const { i18n } = useTranslation();
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [requestedFor, setRequestedFor] = useState<string | null>(null);
  const [confirmToken, setConfirmToken] = useState<string | null>(() =>
    typeof window === "undefined" ? null : apiKeyTokenFromHash(stashedFragment(window.location.hash, "/data-api")));
  const [issued, setIssued] = useState<Issued | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // A confirmation link lands on this page's top; the button it needs is
  // half-way down, so bring it into view.
  useEffect(() => {
    if (confirmToken) box.current?.scrollIntoView({ block: "center" });
  }, [confirmToken, box]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr(null);
    try {
      // The Terms version the line above the button showed (item 12); the
      // function records it with the request. The page's language writes the
      // confirmation mail (S13-102); the live build ignores a field it does not read.
      const { termsVersion } = purchaseTerms();
      const { data, error } = await supabase.functions.invoke("api-key-request", { body: { email, name, language: i18n.language, ...(termsVersion ? { termsVersion } : {}) } });
      const d = (error ? await errorBodyOf(error) : data) as ApiError & { requested?: boolean };
      if (error || !d?.requested) { setErr(messageOf(d) ?? "Could not send the confirmation email. Try again shortly."); return; }
      setRequestedFor(email.trim());
    } catch {
      setErr("Could not reach the key service. Try again shortly.");
    } finally { setBusy(false); }
  };

  const confirm = async () => {
    if (!confirmToken) return;
    setBusy(true); setErr(null);
    try {
      const { data, error } = await supabase.functions.invoke("api-key-request", { body: { action: "confirm", token: confirmToken } });
      const d = (error ? await errorBodyOf(error) : data) as ApiError & {
        key?: string; limits?: { perMinute: number; perDay: number }; retiredPrefixes?: string[];
      };
      if (error || !d?.key || !d.limits) {
        const code = d && typeof d.error === "object" ? d.error?.code : undefined;
        setErr(messageOf(d) ?? "Could not create the key right now. Open the link again shortly.");
        // A spent, expired or malformed link cannot be retried: offer the form.
        if (code === "already_used" || code === "expired" || code === "invalid_link") {
          setConfirmToken(null);
          forgetConfirmFragment();
        }
        return;
      }
      setIssued({ key: d.key, limits: d.limits, retired: Array.isArray(d.retiredPrefixes) ? d.retiredPrefixes : [] });
      setConfirmToken(null);
      forgetConfirmFragment();
    } catch {
      setErr("Could not reach the key service. Try again shortly.");
    } finally { setBusy(false); }
  };

  if (issued) {
    return (
      <div className="p-6 rounded-2xl bg-card border border-border">
        <h3 className="font-semibold mb-2 flex items-center gap-2"><KeyRound className="w-4 h-4 text-primary" /> Your key</h3>
        {/* Shown once, and said so plainly: only a hash is stored, and the key
            is not in any email, so there is no screen anywhere that can show
            it again. */}
        <p className="text-sm text-muted-foreground mb-3">
          Copy this now — we store only a hash and never email the key, so this is the only time it can be shown.
        </p>
        <div className="flex items-center gap-2 mb-3">
          <code className="flex-1 px-3 py-2 rounded-lg bg-muted text-xs overflow-x-auto whitespace-nowrap">{issued.key}</code>
          <button
            type="button"
            onClick={() => { navigator.clipboard?.writeText(issued.key); setCopied(true); setTimeout(() => setCopied(false), 1500); }}
            className="shrink-0 inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-border text-sm hover:text-foreground text-muted-foreground"
          >
            {copied ? <Check className="w-4 h-4 text-success" /> : <Copy className="w-4 h-4" />} {copied ? "Copied" : "Copy"}
          </button>
        </div>
        {issued.retired.length > 0 && (
          <p className="text-sm text-warning mb-3">
            An address holds at most three live keys, so the one used least recently ({issued.retired.map((p) => `${p}…`).join(", ")}) was retired.
          </p>
        )}
        <p className="text-sm text-muted-foreground">
          Free tier: {issued.limits.perMinute} requests/minute, {issued.limits.perDay.toLocaleString("en-US")}/day.
        </p>
      </div>
    );
  }

  if (confirmToken) {
    return (
      <div className="p-6 rounded-2xl bg-card border border-border">
        <h3 className="font-semibold mb-2 flex items-center gap-2"><KeyRound className="w-4 h-4 text-primary" /> Create your key</h3>
        {/* A button, not the page load: mail scanners open links by
            themselves, and a key minted by a scanner's prefetch would be
            shown to the scanner. */}
        <p className="text-sm text-muted-foreground mb-4">
          Your address is confirmed by this link. The key appears below, once.
        </p>
        {err && <p className="text-sm text-destructive mb-3">{err}</p>}
        <button
          type="button" onClick={confirm} disabled={busy}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:bg-primary/90 transition-colors disabled:opacity-60"
        >
          {busy ? <><Loader2 className="w-4 h-4 animate-spin" /> Creating…</> : <>Create my key</>}
        </button>
      </div>
    );
  }

  if (requestedFor) {
    return (
      <div className="p-6 rounded-2xl bg-card border border-border">
        <h3 className="font-semibold mb-2 flex items-center gap-2"><Mail className="w-4 h-4 text-primary" /> Check your inbox</h3>
        {/* The server answers the same whether or not it mailed (an address
            that bounced, complained, or already had two links today gets no
            mail), so this says only what is true in every case. */}
        <p className="text-sm text-muted-foreground">
          If <span className="text-foreground">{requestedFor}</span> can receive mail from us, a link is on its way. Open it
          within 24 hours and your key is shown on the page it opens. No key exists until then. An address gets at most two
          links a day, so if nothing arrives, use the newest one in its inbox or try again tomorrow.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="p-6 rounded-2xl bg-card border border-border">
      <h3 className="font-semibold mb-2 flex items-center gap-2"><KeyRound className="w-4 h-4 text-primary" /> Get a free key</h3>
      <p className="text-sm text-muted-foreground mb-4">
        No account, no card. We email you a link; the key is shown once, on the page it opens.
      </p>
      <div className="grid sm:grid-cols-2 gap-3 mb-3">
        <input
          type="email" required value={email} onChange={(e) => setEmail(e.target.value)}
          placeholder="you@company.com" aria-label="Email address"
          className="px-3 py-2.5 rounded-lg bg-background border border-border text-sm"
        />
        <input
          type="text" value={name} onChange={(e) => setName(e.target.value)}
          placeholder="What are you building? (optional)" aria-label="Key name"
          className="px-3 py-2.5 rounded-lg bg-background border border-border text-sm"
        />
      </div>
      {err && <p className="text-sm text-destructive mb-3">{err}</p>}
      <PurchaseTerms kind="signup" className="mb-3" />
      <button
        type="submit" disabled={busy}
        className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:bg-primary/90 transition-colors disabled:opacity-60"
      >
        {busy ? <><Loader2 className="w-4 h-4 animate-spin" /> Sending…</> : <>Email me a link</>}
      </button>
      <p className="text-xs text-muted-foreground mt-3">
        An address can hold three live keys; a fourth retires the one used least recently. A free key nobody uses for 30
        days retires on its own.
      </p>
    </form>
  );
}

function GetAKey() {
  const box = useRef<HTMLDivElement>(null);
  return <div ref={box}><GetAKeyBody box={box} /></div>;
}

/**
 * THE BUILDER API CARD — planned, and a demand test (owner decision
 * 2026-10-11). It names the planned price and what the tier would include,
 * and its only action is an email asking for it: there is no checkout, no
 * Stripe link and no sign-up behind it, and billing is built only after a
 * written request arrives (src/config/builder-plan.ts). The /v1 refusals
 * point here by its anchor. Its sentences are i18n keys in all nine locales;
 * the price is interpolated from the constant.
 */
function BuilderCard() {
  const { t } = useTranslation();
  return (
    <div id={BUILDER_PLAN_ANCHOR} data-builder-card className="p-6 rounded-2xl bg-card border border-primary/30 flex flex-col scroll-mt-24">
      <div className="p-3 rounded-xl bg-primary/10 w-fit mb-4">
        <Blocks className="w-6 h-6 text-primary" />
      </div>
      <h3 className="text-lg font-semibold">{t("dataApiPage.builderName", "Builder API (planned)")}</h3>
      <div className="text-2xl font-bold text-primary mb-3">
        {t("dataApiPage.builderPrice", "${{price}} a month", { price: BUILDER_PLAN_PRICE_USD })}
      </div>
      <p className="text-sm text-muted-foreground mb-3 flex-1">
        {t("dataApiPage.builderBody", "Ranked search, résumé fit scoring at volume and 180 days of closures, for display inside your own product with attribution. No feeds or resale; those are the commercial licence. Tell us if you'd use it.")}
      </p>
      <p className="text-xs text-muted-foreground mb-6">
        {t("dataApiPage.builderNotYet", "Not on sale yet: nothing is charged, and we reply to every request by email.")}
      </p>
      <a
        href={`mailto:${CONTACT}?subject=${encodeURIComponent(BUILDER_PLAN_MAIL_SUBJECT)}`}
        className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:bg-primary/90 transition-colors"
      >
        <Mail className="w-4 h-4" /> {t("dataApiPage.builderCta", "Request Builder")}
      </a>
    </div>
  );
}

export default function DataApi() {
  const { t } = useTranslation();
  const [stats, setStats] = useState<{ total_open?: number; total_companies?: number; total_company_names?: number; closed_90d?: number; tracking_days?: number; observed_days?: number } | null>(null);
  /** When the newest accuracy re-check ran; null until read, and on a failed read. */
  const [auditAt, setAuditAt] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const { data } = await Promise.resolve(rpc("get_stats_cache")).catch(() => ({ data: null }));
        const cache = data as { ghost_stats?: { total_open?: number; total_companies?: number; total_company_names?: number; closed_90d?: number; tracking_days?: number; observed_days?: number } } | null;
        if (cache?.ghost_stats) setStats(cache.ghost_stats);
      } catch { /* stats are decorative here; the page stands without them */ }
    })();
    (async () => {
      try {
        const { data } = await Promise.resolve(rpc("get_audit_result")).catch(() => ({ data: null }));
        const at = (data as { at?: unknown } | null)?.at;
        if (typeof at === "string") setAuditAt(at);
      } catch { /* no run read: the copy says only "scheduled daily" */ }
    })();
  }, []);
  const auditCopy = dataApiAuditCopy(auditAt);

  // THE TILE PRINTED THE LEDGER'S AGE AS THE COUNT'S WINDOW. closed_90d counts
  // the last 90 days; observed_days is the age of the whole closure ledger,
  // which is no longer pruned. The label below was written to stop printing a
  // window we never watched (the log was 12 days deep and the tile said 90),
  // and it fixed that by printing the depth -- which is exact only while the
  // depth is the smaller of the two. From about 2026-10-12 it is not, and the
  // tile would have read as every closure in a record longer than the count.
  // It prints the span the count covers, and the depth beside it once they
  // differ. With no depth it prints the count's own window, as the crawler's
  // label does, rather than a dash where the number of days should be.
  const closureDays = stats?.observed_days ?? stats?.tracking_days;
  const closureSpan = closureCountSpanDays(closureDays);
  const closureLabel = closureSpan === null
    ? `closures logged in the last ${CLOSURE_RECORD_WINDOW_DAYS} days`
    : closureDays !== undefined && closureDays > closureSpan
      ? `closures logged in the last ${closureSpan} days, from a record ${fmt(closureDays)} days deep`
      : `closures logged in ${fmt(closureSpan)} days`;

  const inDataset = [
    // DERIVED, never typed. The hand-written run this replaced named five
    // systems and ended in "and more" — a tail written when the board read
    // eleven and still on the page at nineteen. The helper computes both the
    // lead and the count from the one list, and it names only systems the
    // board actually serves rows from.
    { title: "Lifecycle-tracked postings", body: `Every opening from companies' official applicant-tracking feeds (${servingSourceSummary(5)}) — with first-seen, company-stated post date where the vendor provides one, and the exact close date when it comes down.` },
    { title: "Takedowns vs. re-listing churn", body: "When a posting closes we record whether it genuinely came down or was re-listed under a new ID. A takedown is never called a hire: a hire, a withdrawal and a cancelled requisition look the same from a feed." },
    { title: "Stated salary ranges", body: "Salary ranges extracted from posting text where the company itself states them, normalized by currency and period. Never estimated, never modeled." },
    { title: auditCopy.cardTitle, body: auditCopy.cardBody },
  ];

  const notInDataset = [
    { title: "Zero jobseeker data", body: "No job seeker's résumé or profile is in this dataset, at any tier, and that data is not for sale. The résumés our users give us are kept only as long as /trust says, for their own use. This dataset is about employers' public postings only." },
    // R5b: the dataset carries staffing agencies' boards and the federal
    // listing site as well as employers' own systems, so it claims only what
    // holds for every row: read from the system that published it.
    { title: "Never copied from another job board", body: `${t("boardSource.sentence")} Nothing comes from search-engine scrapes or third-party lists.` },
    { title: "No modeled guesses", body: "No estimated salaries, no inferred headcounts, no synthetic history. Fields we can't observe are null, not imputed." },
  ];

  const tiers = [
    {
      icon: Newspaper,
      name: "Journalists",
      price: "Free",
      body: "Working on a story about ghost jobs, hiring slowdowns, or salary transparency? We'll pull the numbers for you, explain exactly how they're computed, and you cite Resume Booster as the source.",
      cta: "Request data for a story",
      subject: "Press data request",
    },
    {
      icon: FlaskConical,
      name: "Academic & nonprofit research",
      price: "At cost",
      body: "Bulk exports of the lifecycle corpus for labor-market research, with full methodology documentation. Priced to cover preparation, not to profit from research.",
      cta: "Describe your research",
      subject: "Research data request",
    },
    {
      icon: Building2,
      name: "Commercial license",
      price: "Custom",
      body: "Recurring feeds or API access to postings, closures, takedown and churn signals for commercial use. Tell us the shape of what you need and we'll quote it.",
      cta: "Talk to us",
      subject: "Commercial data license",
    },
  ];

  return (
    <>
      <SEO
        title="Hiring Data & API — lifecycle-tracked job posting data | Resume Booster"
        description={`License the dataset behind our live board: lifecycle-tracked postings from official company career sites, genuine takedowns vs re-listing churn, stated salary ranges, and ${auditCopy.description}. Free for journalists with attribution.`}
        path="/data-api"
      />
      <Header />

      <main className="min-h-screen pt-20">
        {/* Hero */}
        <section className="py-16 md:py-24 bg-gradient-to-b from-primary/5 via-background to-background">
          <div className="container">
            <div className="max-w-3xl mx-auto text-center">
              <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-primary/10 border border-primary/20 mb-6">
                <Database className="w-4 h-4 text-primary" />
                <span className="text-sm font-medium text-primary">Hiring Data &amp; API</span>
              </div>
              <h1 className="text-4xl md:text-5xl font-bold mb-6">
                The job-posting dataset that tracks <span className="text-primary">what actually happens</span>
              </h1>
              <p className="text-xl text-muted-foreground mb-8">
                Most job data stops at "posted." Ours follows every posting to the end: when it closed, whether it was
                genuinely taken down or quietly re-listed, and what the company said it paid — collected only from
                companies' own official career sites and {auditCopy.hero}.
              </p>
              <div className="flex flex-wrap justify-center gap-4 text-sm">
                <div className="flex items-center gap-2 px-4 py-2 rounded-lg bg-card border border-border">
                  <span className="font-bold text-foreground">{fmt(stats?.total_open)}</span>
                  <span className="text-muted-foreground">open postings tracked now</span>
                </div>
                <div className="flex items-center gap-2 px-4 py-2 rounded-lg bg-card border border-border">
                  <span className="font-bold text-foreground">{fmt(stats?.total_company_names ?? stats?.total_companies)}</span>
                  <span className="text-muted-foreground">
                    {stats?.total_company_names ? "companies" : "employer feeds"}
                  </span>
                </div>
                <div className="flex items-center gap-2 px-4 py-2 rounded-lg bg-card border border-border">
                  <span className="font-bold text-foreground">{fmt(stats?.closed_90d)}</span>
                  {/* 90 was the REQUESTED window; the log began 2026-07-14. The
                      same payload carries the real depth, so use it and never
                      print a window we did not watch -- nor, once the ledger
                      outlives the count, a depth the count does not cover.
                      closureLabel above says which. */}
                  <span className="text-muted-foreground">{closureLabel}</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* What's in it / what's not */}
        <section className="py-16">
          <div className="container">
            <div className="grid lg:grid-cols-2 gap-10 max-w-6xl mx-auto">
              <div>
                <h2 className="text-2xl font-bold mb-6 flex items-center gap-2">
                  <CheckCircle2 className="w-6 h-6 text-primary" /> What's in the dataset
                </h2>
                <div className="space-y-4">
                  {inDataset.map((item) => (
                    <div key={item.title} className="p-5 rounded-xl bg-card border border-border">
                      <h3 className="font-semibold mb-1">{item.title}</h3>
                      <p className="text-sm text-muted-foreground">{item.body}</p>
                    </div>
                  ))}
                </div>
              </div>
              <div>
                <h2 className="text-2xl font-bold mb-6 flex items-center gap-2">
                  <XCircle className="w-6 h-6 text-muted-foreground" /> What's deliberately not
                </h2>
                <div className="space-y-4">
                  {notInDataset.map((item) => (
                    <div key={item.title} className="p-5 rounded-xl bg-card border border-border">
                      <h3 className="font-semibold mb-1">{item.title}</h3>
                      <p className="text-sm text-muted-foreground">{item.body}</p>
                    </div>
                  ))}
                </div>
                <div className="mt-6 p-5 rounded-xl bg-primary/5 border border-primary/20">
                  <div className="flex items-center gap-2 mb-1">
                    <Scale className="w-5 h-5 text-primary" />
                    <h3 className="font-semibold">The integrity fence</h3>
                  </div>
                  <p className="text-sm text-muted-foreground">
                    Buying data access never includes editing rights. No license, at any price, changes what our data
                    says about any company — including the licensee. See our{" "}
                    <Link to="/trust" className="text-primary hover:underline">data-independence policy</Link>.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Self-serve + reference. Placed ABOVE the licensing tiers on purpose:
            the fastest way to sell a dataset is to let someone query it. */}
        <section className="py-16 border-t border-border">
          <div className="container">
            <div className="text-center mb-12">
              <h2 className="text-3xl font-bold mb-4">Query it yourself</h2>
              <p className="text-muted-foreground max-w-2xl mx-auto">
                A read-only JSON API over the live board. Free tier, self-serve, no card.
              </p>
            </div>

            <div className="max-w-3xl mx-auto mb-10">
              <GetAKey />
              <p className="text-sm text-muted-foreground text-center mt-4">
                Pointing an AI agent at this data instead of writing code? The same free keys work on our{" "}
                <Link to="/agents" className="text-primary hover:underline">MCP server</Link> — connect{" "}
                {andList(MCP_PAGE_HOSTS.map((h) => h.name))}, or any other agent. Every tool, limit and error is in
                the <Link to="/docs/mcp" className="text-primary hover:underline">MCP server docs</Link>.
              </p>
            </div>

            <div className="max-w-3xl mx-auto">
              <div className="p-6 rounded-2xl bg-card border border-border mb-6">
                <h3 className="font-semibold mb-3 flex items-center gap-2"><Terminal className="w-4 h-4 text-primary" /> First call</h3>
                <pre className="text-xs overflow-x-auto p-3 rounded-lg bg-muted"><code>{`curl "${API_BASE}/v1/jobs?q=nurse&country=US&limit=5" \\
  -H "Authorization: Bearer YOUR_KEY"`}</code></pre>
                <p className="text-sm text-muted-foreground mt-3">
                  Paginate with <code className="text-xs">cursor=</code>, not <code className="text-xs">offset=</code>:
                  a cursor seeks, an offset makes the database walk and discard every row it skips, so deep
                  offsets get slower the further you go (they are capped at 10,000 for that reason).
                  Responses are <code className="text-xs">ETag</code>ged — send{" "}
                  <code className="text-xs">If-None-Match</code> and a poll that would return what you already
                  have answers <code className="text-xs">304</code>.
                </p>
                <p className="text-sm text-muted-foreground mt-3">
                  Every response carries <code className="text-xs">X-RateLimit-Remaining</code> and{" "}
                  <code className="text-xs">X-Quota-Remaining</code>. Refusals carry a machine-readable{" "}
                  <code className="text-xs">error.code</code> — <code className="text-xs">rate_limited</code>,{" "}
                  <code className="text-xs">quota_exceeded</code>, <code className="text-xs">invalid_key</code> — so a
                  client can tell "slow down" from "you are not who you say you are".
                </p>
              </div>

              <div className="rounded-2xl bg-card border border-border divide-y divide-border">
                {ENDPOINTS.map((e) => (
                  <div key={e.path} className="p-5">
                    <code className="text-sm font-semibold text-primary">{e.path}</code>
                    <p className="text-sm text-muted-foreground mt-1">{e.body}</p>
                    {e.params && (
                      <p className="text-xs text-muted-foreground mt-2">
                        <span className="font-medium">Params:</span> <code className="text-xs">{e.params}</code>
                      </p>
                    )}
                    {e.notes && (
                      <ul className="text-xs text-muted-foreground mt-2 space-y-1">
                        {e.notes.map((n) => (
                          <li key={n}>• {n}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                ))}
              </div>

              {/* The same fences the board serves under, stated to the people
                  most likely to resell the data onward. */}
              <div className="mt-6 p-5 rounded-xl bg-muted/40 border border-border">
                <h4 className="font-semibold text-sm mb-2">What the API will never return</h4>
                <ul className="text-sm text-muted-foreground space-y-1.5">
                  <li>• A posting the employer has already withdrawn — those become 404, not stale rows.</li>
                  <li>• Anything older than the 30-day freshness window.</li>
                  <li>• Estimated or modelled fields. Salary is what the employer stated, or null.</li>
                  <li>• Any jobseeker data. No résumé or profile is in the dataset, so there is none to return.</li>
                </ul>
              </div>
            </div>
          </div>
        </section>

        {/* Tiers */}
        <section className="py-16 border-t border-border bg-muted/20">
          <div className="container">
            <div className="text-center mb-12">
              <h2 className="text-3xl font-bold mb-4">Access</h2>
              <p className="text-muted-foreground max-w-2xl mx-auto">
                The free tier above is self-serve. These are for volume, history and bulk export —
                every request gets a human reply, usually within a day.
              </p>
            </div>
            <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-6 max-w-6xl mx-auto">
              {tiers.map((tier) => {
                const Icon = tier.icon;
                return (
                  <div key={tier.name} className="p-6 rounded-2xl bg-card border border-border flex flex-col">
                    <div className="p-3 rounded-xl bg-primary/10 w-fit mb-4">
                      <Icon className="w-6 h-6 text-primary" />
                    </div>
                    <h3 className="text-lg font-semibold">{tier.name}</h3>
                    <div className="text-2xl font-bold text-primary mb-3">{tier.price}</div>
                    <p className="text-sm text-muted-foreground mb-6 flex-1">{tier.body}</p>
                    <a
                      href={`mailto:${CONTACT}?subject=${encodeURIComponent(tier.subject)}`}
                      className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:bg-primary/90 transition-colors"
                    >
                      <Mail className="w-4 h-4" /> {tier.cta}
                    </a>
                  </div>
                );
              })}
              <BuilderCard />
            </div>
            <p className="text-center text-sm text-muted-foreground mt-8">
              Free press access requires attribution to Resume Booster with a link. That's the whole price.
            </p>
          </div>
        </section>

        {/* Methodology cross-links */}
        <section className="py-16">
          <div className="container">
            <div className="max-w-3xl mx-auto text-center">
              <ShieldCheck className="w-10 h-10 text-primary mx-auto mb-4" />
              <h2 className="text-2xl font-bold mb-4">Kick the tires first</h2>
              <p className="text-muted-foreground mb-8">
                A live slice of this dataset is already public. Check the numbers yourself before you ask for the rest.
              </p>
              <div className="flex flex-wrap justify-center gap-3 text-sm">
                <Link to="/ghost-job-index" className="px-4 py-2 rounded-lg bg-card border border-border hover:border-primary/40 transition-colors">Ghost Job Index</Link>
                <Link to="/hiring-trends" className="px-4 py-2 rounded-lg bg-card border border-border hover:border-primary/40 transition-colors">Weekly Hiring Trends</Link>
                <Link to="/entry-level-index" className="px-4 py-2 rounded-lg bg-card border border-border hover:border-primary/40 transition-colors">Entry-Level Index</Link>
                <Link to="/jobs" className="px-4 py-2 rounded-lg bg-card border border-border hover:border-primary/40 transition-colors">The live board</Link>
              </div>
            </div>
          </div>
        </section>
      </main>

      <Footer />
    </>
  );
}
