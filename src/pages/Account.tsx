// Account dashboard: score history, target goal, fix checklist, scan compare,
// application tracker, credits, and purchases. Scans/profile/applications come
// straight from RLS-protected tables; credits and purchases key by email in
// service-role tables and are fetched through the get-account-data function.
//
// The 2026-11-08 bug round (account lane):
//   S14X-258  a failed read of the scans or the tracker says so, with Try
//             again, and keeps what the page held; it no longer reads as an
//             empty tracker, nor offers every local scan for re-import.
//   S14X-200  "Apply now" is never offered on a saved row whose posting the
//             closure log says came down or is coming down.
//   S14X-201  the closed-postings count is postings that came down and stayed
//             down: a re-listed, live posting is not counted closed.
//   S14X-203  a tracked posting the lifecycle read did not answer reads "Not
//             checked yet", never "Posting still open".
//   S14X-204  the fit check's hourly limit is said as the hourly limit.
//   RC-S12-185 the reply-window line quotes only a share the employer page
//             itself states: fills, never every takedown, and the censored
//             line only where the employer page says it.
//   S14X-100  the download carries what only the server can read.
//   S14X-230  a refused delete links the billing page it names.
//   S14X-255  dates and counts print in the reader's language.
//
// The 2026-11-19 reconcile (account lane):
//   S10-066   with no matching résumé pinned, the gap report, the morning
//             queue, the apply copilot and the apply kit read the newest scan
//             that holds its text. A homepage rescan stores none, and reading
//             the newest scan left all four with no CV.
//   S10-069   the tracker reads its exact count and pages: the header says how
//             many there are, and "Load older applications" reaches the rest.
//   S11-095   a saved job moved on to any other stage is dated the day it
//             moved, in the reader's own calendar; the "which resume gets
//             interviews" table counts only rows that were sent.

import { DeviceSavesPrompt } from "@/components/jobs/DeviceSavesPrompt";
import { YourMarketCard } from "@/components/account-tools/YourMarketCard";
import { InterviewPrepPanel } from "@/components/account-tools/InterviewPrepPanel";
import { NegotiationPanel } from "@/components/account-tools/NegotiationPanel";
import { useEffect, useState, useCallback, useMemo, useRef } from "react";
import { useNavigate, Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  TrendingUp, LogOut, Loader2, ScanSearch,
  ListChecks, GitCompare, Briefcase, Plus, Trash2, AlertTriangle, ExternalLink,
} from "lucide-react";
import { toast } from "sonner";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { useAuth } from "@/contexts/AuthContext";
import { accountGuardNotices } from "@/lib/account-guard-notice";
import { SavedSearchesCard } from "@/components/account/SavedSearchesCard";
import { ApplyKitPanel } from "@/components/account/ApplyKitPanel";
import { ApplyCopilotPanel } from "@/components/account/ApplyCopilotPanel";
import { ApplyQueuePanel } from "@/components/account/ApplyQueuePanel";
import { ClosedReplacementsPanel } from "@/components/account/ClosedReplacementsPanel";
import { AccountNav, SettingsJumps } from "@/components/account/AccountNav";
import { Skeleton } from "@/components/ui/skeleton";
import { SavedSearchNews } from "@/components/account/SavedSearchNews";
import { AccountView, useAccountView } from "@/components/account/AccountView";
import type { AccountViewName } from "@/lib/account-views";
import { orderTrackerRows, CLOSED_STAGES, OPEN_PREP_EVENT, prepAnchorId, accountViewHref, applyReadySteps } from "@/lib/account-views";
import { namedFollowUpDraft } from "@/lib/follow-up-queue";
import { FollowUpQueue } from "@/components/account/FollowUpQueue";
import { AddApplication, type NewApplication } from "@/components/account/AddApplication";
// The observation-window floor, imported rather than re-typed: /jobs declares
// it, every surface that publishes a fourteen-day fill claim reads the same
// number. A second literal here is how one page starts publishing what another
// refuses about the same employer.
import { FILL_RATE_MIN_TRACKING_DAYS, activelyHiringVerdict, gatedVerdict, growthVerdict } from "@/pages/Jobs";
import type { HiringVerdictFn } from "@/lib/tracker-intel";
import type { FillCurve } from "@/lib/board-job";

/** The board's own verdict, handed to the tracker's reads: the library and its components never import the board page. */
const boardHiringVerdict: HiringVerdictFn = (curve, growth) =>
  activelyHiringVerdict(gatedVerdict((curve ?? undefined) as FillCurve | undefined), growthVerdict(growth ?? null));
import { GapReport } from "@/components/account/GapReport";
import { type Fit, REMEASURE_PAUSE_MS, REMEASURE_PER_LOAD, autoRemeasureAllowance, gapBasisScanId, readGapFits, remeasureKey, resumeFingerprint, rowsToRemeasure, skillGapOf, spendAutoRemeasure, writeGapFits } from "@/lib/gap-report";
import { InterviewsHub } from "@/components/account/InterviewsHub";
import { INTERVIEW_OFF } from "@/lib/interviewAttribution";
import { JobsForYouCard } from "@/components/account/JobsForYouCard";
import { useResumeFileImport, MIN_RESUME_CHARS } from "@/components/account/ResumeFileImport";
import { CopyFallback, copyOrFallback } from "@/components/account/CopyFallback";
import { WeeklyGoal } from "@/components/account/WeeklyGoal";
import { FollowUpNudge } from "@/components/account/FollowUpNudge";
import { RowNotes, hasNotesColumn } from "@/components/account/RowNotes";
import { RowReminder } from "@/components/account/RowReminder";
import { RemindersCard } from "@/components/account/RemindersCard";
import { REMINDER_READ_COLUMNS, dayFromToday, hasReminderColumn, type ReminderRow } from "@/lib/tracker-reminders";
import { ApplyReadyLine } from "@/components/account/ApplyReadyLine";
import { interviewDayMs, interviewHasTime, interviewLabel, interviewLocalDay, interviewLocalTime, interviewSortMs, interviewValue } from "@/lib/interview-time";
import { type GoalRow } from "@/lib/weekly-goal";
import { PIPELINE_COLUMNS, mergePipeline, pipelineRowOf, stageLoadedNote, type PipelineRow } from "@/lib/tracker-pipeline";
import { hiddenMeansLeaving, setLeaveToken, writeOnLeave } from "@/lib/leave-write";
import { TrackerRowIntel, useTrackerIntel } from "@/components/account/TrackerRowIntel";
import { ApplicationInsights } from "@/components/account/ApplicationInsights";
import { CloseWindowLine } from "@/components/account/ClosingSoon";
import { AccountCardBoundary } from "@/components/account/AccountCardBoundary";
import { CompaniesYouFollow, FollowButton } from "@/components/account/CompaniesYouFollow";
import { employerToken } from "@/lib/tracker-intel";
import type { WindowCurve } from "@/lib/closing-window";
import { byFollowUpValue, daysQuiet, needsFollowUp, noResponseDue, QUIET_NUDGE_DAYS } from "@/lib/follow-up";
import { fitTrackedRow, markTrackedJobApplied, matchingVersion, saveJobToTracker } from "@/lib/account-job-actions";
import { useApplyReturn, type ApplyOpen } from "@/lib/apply-return";
import { fitTier } from "@/lib/resume-matches";
import { DidYouApplyPrompt } from "@/components/account/DidYouApplyPrompt";
import { useProSubscription } from "@/hooks/use-pro-subscription";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { ProSubscriptionCard } from "@/components/ProSubscriptionCard";
import { CreditsAndPurchases, type AccountPass } from "@/components/account/CreditsAndPurchases";
import type { AccountOrder } from "@/components/account/OrdersList";
import { SecurityCard, type MailboxProofSummary } from "@/components/account/SecurityCard";
import { SignOutChoice } from "@/components/auth/SignOutChoice";
import { DataPrivacyCard } from "@/components/account/DataPrivacyCard";
import { MyActivityCard } from "@/components/account/MyActivityCard";
import { AccountSettingsCards } from "@/components/account/ConnectedAIsCard";
import { lastScanResumeToOffer, localScansToOffer } from "@/lib/account-history-import";
import { LocalHistoryOffer } from "@/components/account/LocalHistoryOffer";
import type { ScanHistoryEntry } from "@/hooks/use-scan-history";
import { WithdrawalPanel } from "@/components/account/WithdrawalPanel";
import { collectAccountExport, collectServerExport, exportActivityCapped, exportGaps, type ExportClient } from "@/lib/account-export";
import { savedOffersOf } from "@/lib/negotiation";
import { deleteRefusalView, type DeleteRefusal, type DeleteRefusalView } from "@/lib/account-delete";
import { trackedEmployerChip } from "@/lib/tracked-employer-chip";
import { hiringRecordGate, type HiringRecordRow } from "@/lib/hiring-record-gate";
import { trackedPostingState } from "@/lib/interviewAttribution";
import { count as fmtCount, date as fmtDate } from "@/lib/format";
import { industryName, versionName } from "@/lib/version-name";

interface FixItem { step: string; done: boolean }

interface UserScan {
  id: string;
  ats_score: number;
  projected_score: number | null;
  industry: string | null;
  verdict: string | null;
  red_flag_count: number | null;
  fix_plan: FixItem[] | null;
  label: string | null;
  created_at: string;
  // Present only when the user explicitly saved the document with this
  // version (the opt-in exception to "never stored").
  resume_text?: string | null;
  report_id?: string | null;
}

interface Application {
  id: string;
  company: string;
  role: string;
  status: string;
  scan_id: string | null;
  scan_score: number | null;
  applied_at: string;
  job_posting?: string | null;
  fit_pct?: number | null;
  fit_missing?: string[] | null;
  job_id?: string | null;
  apply_url?: string | null;
  location?: string | null;
  posting_closed_at?: string | null;
  // Measured lifecycle (get_application_lifecycle), not inferred from a visit.
  lifecycle_outcome?: string | null;
  days_standing?: number | null;
  /** TRUE when posting_closed_at is the day we could finally SEE the posting
   *  was gone rather than the day it went (a lap_backfill closure: a big
   *  board's first observable lap, late by an unknown amount up to the
   *  freshness window). Session-scoped and never persisted -- see the loader,
   *  which deliberately does not write such a date to the database at all. */
  posting_closed_at_is_observation?: boolean;
  posting_checked_at?: string | null;
  kit?: unknown;
  /** Stamped on every stage change; older rows fall back to applied_at (the user's own stated date). */
  status_changed_at?: string | null;
  /** "I nudged them" marker — resets the quiet clock on the follow-up chip. */
  followed_up_at?: string | null;
  /** Scheduled interview date (drives the Do-next strip's upcoming entries). */
  interview_at?: string | null;
  /** The member's own notes on the row (U10); the key is absent until 20261225100000 is applied. */
  notes?: string | null;
  /** The member's reminder day (round 3, F1); the key is absent until 20261230100000 is applied. */
  remind_on?: string | null;
}

/** One tracker-row chip (X14): small, quiet, wraps on a phone. */
const CHIP = "inline-flex items-center rounded-full border border-border px-2 py-0.5 text-[11px] text-muted-foreground";
// Days since the row last MOVED, and the follow-up threshold (7 days): both
// in lib/follow-up, which the tracker row's Follow up chip reads too.
// Saved-but-never-applied staleness: postings close; after this long the
// honest prompt is "apply or archive".
const SAVED_STALE_DAYS = 5;

/** The subset of get_company_fill_curve this page reads. Every field is
 *  optional: a row from an older deploy, or a token the curve has no history
 *  for, must degrade to showing nothing rather than to a zero. */
interface CompanyFillCurve extends HiringRecordRow {
  /** ROLES taken down in the last 90 days and not brought back (20261008110000):
   *  closed once, not superseded, not serving again. A CEILING. NOT fills_90d,
   *  which counts closure events -- a role that closed twice is two of those. */
  filled_roles_90d?: number | null;
  /** ROLES that came back in the same window. A FLOOR. */
  relisted_roles_90d?: number | null;
  /** R(14) — cumulative incidence of a genuine fill by day 14, 0..1. */
  fill_rate_14?: number | null;
  /** Board-level relist share, a FLOOR: the collector logs one re-list per
   *  title per company per 24h, so the true share is at least this. */
  churn?: number | null;
  /** True => S(30) > 0.5, i.e. more than half the roles were still open at 30
   *  days and there IS no median inside our window. Never render a number. */
  median_censored?: boolean;
  /** dated / (dated + undated) for this employer. NOT part of `sufficient` —
   *  it says what population the rate speaks for, not whether it is stable. */
  dated_coverage?: number | null;
  /** The RPC's own gate: n_at_risk_14 >= 25, fills_le_14 >= 5, CI half-width
   *  <= 0.15. Below it we say "not enough history", never a number. */
  sufficient?: boolean;
  tracking_days?: number;
}
/** Coverage bands from docs/hiring-health-model.md §5. Above PLAIN the rate
 *  speaks for the board; between the two it must name its population; below
 *  QUALIFY the duration claim is suppressed entirely. */
const FILL_COVERAGE_PLAIN = 0.6;
const FILL_COVERAGE_QUALIFY = 0.3;
/** The published horizon. R(14) sits strictly inside the observable window for
 *  every dated posting, so it needs no extrapolation. */
const FILL_HORIZON_DAYS = 14;



interface AccountData {
  credits: number;
  purchases: Array<{ product: string; date: string }>;
  /** The account's Agent Passes, which are never purchased_content rows (L6-12). */
  passes: AccountPass[];
  /** Each order with its status, amount and session (get-account-data, plan CP-022). */
  orders?: AccountOrder[];
  /** False while this sign-in has not proven the account's mailbox (get-account-data). */
  mailboxProven?: boolean;
  /** How and when the proven address was proven (get-account-data; the Security card). */
  mailboxProof?: MailboxProofSummary | null;
  /** The guard, run by get-account-data as a backstop, cleared a password set before the proof (plan CP-H). */
  passwordCleared?: boolean;
  /** ...and ended every session, this one included: sign in again. */
  signedOut?: boolean;
}

const toFixPlan = (value: Json | null | undefined): FixItem[] | null => {
  if (!Array.isArray(value)) return null;
  const items = value.filter((item): item is { step: string; done?: boolean } =>
    typeof item === "object" && item !== null && !Array.isArray(item) && typeof item.step === "string"
  );
  return items.map((item) => ({ step: item.step, done: item.done === true }));
};

const mapScanRow = (row: { id: string; ats_score: number; projected_score: number | null; industry: string | null; verdict: string | null; red_flag_count: number | null; fix_plan: Json | null; label: string | null; created_at: string; resume_text?: string | null; report_id?: string | null }): UserScan => ({
  id: row.id,
  ats_score: row.ats_score,
  projected_score: row.projected_score,
  industry: row.industry,
  verdict: row.verdict,
  red_flag_count: row.red_flag_count,
  fix_plan: toFixPlan(row.fix_plan),
  label: row.label,
  created_at: row.created_at,
  resume_text: row.resume_text ?? null,
  report_id: row.report_id ?? null,
});

const fixPlanToJson = (items: FixItem[]): Json => items.map((item) => ({ step: item.step, done: item.done }));

/** Rates and tables read from this many sent applications; below it they are noise. */
const STATS_FROM = 5;

const APP_STATUSES = ["saved", "applied", "interviewing", "offer", "rejected", "no_response"] as const;
// Pipeline quick-advance: the natural next stage per status (one-tap ➜).
const NEXT_STATUS: Record<string, string> = { saved: "applied", applied: "interviewing", interviewing: "offer" };
const STATUS_STYLES: Record<string, string> = {
  saved: "bg-secondary text-secondary-foreground",
  applied: "bg-primary/10 text-primary",
  interviewing: "bg-warning/10 text-warning",
  offer: "bg-success/10 text-success",
  rejected: "bg-muted text-muted-foreground",
  no_response: "bg-muted text-muted-foreground",
};

/** How long a tracker change waits for its Undo before it is written (acct 2026-12-24). */
const UNDO_MS = 6000;

/** A posting the closure log says is gone or going: nothing offers to apply to it (S14X-200). */
const POSTING_GONE = new Set(["came_down", "going_down"]);

/** The most rows one account's tracker holds (the server's cap, Postgres 54000 past it). */
const TRACKER_ROW_CAP = 2000;
/** The server's refusal past a cap: the tracker's 2,000 rows or the 100 saved searches. */
const isCapRefusal = (e: unknown) => (e as { code?: string } | null)?.code === "54000";
/** How many tracker rows one read brings (S10-069). */
const TRACKER_PAGE = 100;
/**
 * PostgREST answers at most this many rows per response (the project's
 * max-rows, Supabase's default), whatever .limit() asks (review of round 3).
 */
const PG_MAX_ROWS = 1000;
type PagedRead = { data: unknown[] | null; error: unknown; capped: boolean };
/**
 * A read of up to the tracker's 2,000-row cap, one PostgREST response at a
 * time: .range(0, 999), then .range(1000, 1999) only when the first came back
 * full. `build` must order by a unique tail (the id) so the two pages neither
 * repeat nor skip a row. `capped` is said honestly: the read stopped at the cap,
 * so there may be rows it did not reach.
 */
const readUpToCap = async (build: (from: number, to: number) => PromiseLike<{ data?: unknown; error?: unknown } | null | undefined>): Promise<PagedRead> => {
  // One tick first: a builder is sent when it is awaited, so without it this
  // read would go out ahead of the tracker's own page asked beside it.
  await null;
  const out: unknown[] = [];
  for (let from = 0; from < TRACKER_ROW_CAP; from += PG_MAX_ROWS) {
    const res = await build(from, Math.min(from + PG_MAX_ROWS, TRACKER_ROW_CAP) - 1);
    if (!res || res.error || !Array.isArray(res.data)) return { data: null, error: res?.error ?? true, capped: false };
    out.push(...res.data);
    if (res.data.length < PG_MAX_ROWS) return { data: out, error: null, capped: false };
  }
  return { data: out, error: null, capped: out.length >= TRACKER_ROW_CAP };
};
const untyped = () => supabase as unknown as { from: (t: string) => any };

/** One page of the tracker, newest first, with the exact count beside it (S10-069). */
const readTrackerPage = (from: number) =>
  supabase.from("user_applications").select("*", { count: "exact" })
    .order("created_at", { ascending: false })
    // Rows written in one statement share created_at: the id keeps the order
    // the same from one page to the next, so no row is read twice or skipped.
    .order("id", { ascending: false })
    .range(from, from + TRACKER_PAGE - 1);

/**
 * Every board posting id in the tracker, read apart from its pages (acct 12-22):
 * Jobs for you and the replacements for closed postings knew only the first
 * page's ids, so they could suggest a job already tracked further down. One
 * short column, up to the tracker's own cap; the account's rows only (RLS).
 * A read that throws or fails is null, and the page's own rows are used.
 */
const readTrackedJobIds = async (): Promise<string[] | null> => {
  // One tick first, so the tracker's own page read is sent ahead of this one.
  await null;
  try {
    const res = await readUpToCap((from, to) => untyped().from("user_applications")
      .select("job_id").not("job_id", "is", null).order("id", { ascending: true }).range(from, to));
    if (res.error || !Array.isArray(res.data)) return null;
    return (res.data as Array<{ job_id?: unknown }>).map((r) => r.job_id).filter((x): x is string => typeof x === "string" && !!x);
  } catch { return null; }
};

/** Today's cards at their own size while the first reads run (acct round 3, X1/X17): no jump when they land. */
function TodaySkeleton() {
  return (
    <div className="space-y-3 mb-6" aria-hidden="true" data-today-skeleton>
      <Skeleton className="h-20 w-full rounded-2xl" />
      <div className="rounded-2xl border border-border bg-card p-4 space-y-2">
        <Skeleton className="h-4 w-1/3" />
        {[0, 1, 2].map((i) => <Skeleton key={i} className="h-16 w-full rounded-xl" />)}
      </div>
    </div>
  );
}

/**
 * The opening paint for the view the link opens (acct round 4, r3 #10): a
 * Settings or tracker link painted Today's job rows, then swapped them for a
 * different page. Each view's skeleton is its own first cards' shape.
 */
function ViewSkeleton({ view }: { view: AccountViewName }) {
  if (view === "today") return <TodaySkeleton />;
  const card = (rows: number, tall: string, key: number) => (
    <div key={key} className="rounded-2xl border border-border bg-card p-4 space-y-2">
      <Skeleton className="h-4 w-1/3" />
      {Array.from({ length: rows }, (_, i) => <Skeleton key={i} className={`${tall} w-full rounded-xl`} />)}
    </div>
  );
  return (
    <div className="space-y-3 mb-6" aria-hidden="true" data-view-skeleton={view}>
      {view === "applications" && [card(1, "h-10", 0), card(3, "h-14", 1)]}
      {view === "resume" && [card(1, "h-12", 0), card(2, "h-10", 1)]}
      {view === "settings" && [card(2, "h-8", 0), card(2, "h-8", 1), card(1, "h-8", 2)]}
    </div>
  );
}

/** Today in the reader's own calendar, as user_applications.applied_at holds it (a date, S11-095). */
const localDay = (d: Date = new Date()): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** The fit check refused for its hourly limit (429, or a body saying so), not for an outage (S14X-204). */
async function fitCheckRateLimited(data: unknown, error: unknown): Promise<boolean> {
  if ((data as { rateLimited?: unknown } | null)?.rateLimited === true) return true;
  const ctx = (error as { context?: { status?: number; clone?: () => { json: () => Promise<unknown> } } } | null)?.context;
  if (ctx?.status === 429) return true;
  try { return ((await ctx?.clone?.().json()) as { rateLimited?: unknown } | undefined)?.rateLimited === true; } catch { return false; }
}

/**
 * One page per person. Another account's session can reach an open tab (a
 * confirmation link or a sign-in in another tab), and the page then stayed
 * mounted: the first person's applications, scans and résumé stood under the
 * second one's address until every read answered, and for good when one failed.
 * A new person gets a new page; the first sign-in and a token refresh do not.
 */
export default function Account() {
  const uid = useAuth().session?.user.id ?? null;
  const shown = useRef({ uid, page: 0 });
  if (uid && uid !== shown.current.uid) shown.current = { uid, page: shown.current.page + (shown.current.uid ? 1 : 0) };
  return <AccountPage key={shown.current.page} />;
}

function AccountPage() {
  const { t, i18n } = useTranslation();
  const lng = i18n.language;
  const { session, user, loading, signOut } = useAuth();
  // The reads key on WHO is signed in, never on the session object: AuthContext
  // hands over a new one on every auth event, the hourly token refresh
  // included, and keying on it re-ran every read, spent the closure check's
  // daily allowance again and remounted Jobs for you each hour (debug A).
  const uid = session?.user.id ?? null;
  const { pro } = useProSubscription();
  const navigate = useNavigate();
  // "Did you apply?" when the person is back from an employer's page (U3, T7).
  const applyReturn = useApplyReturn(uid);
  const [scans, setScans] = useState<UserScan[]>([]);
  // What this browser holds, offered and never taken silently (S12-025).
  const [localOffer, setLocalOffer] = useState<{ scans: ScanHistoryEntry[]; resume: { text: string; score: number } | null } | null>(null);
  const [account, setAccount] = useState<AccountData | null>(null);
  // S12-155: a failed get-account-data read is said, never shown as "0 credits".
  const [accountFailed, setAccountFailed] = useState(false);
  const [applications, setApplications] = useState<Application[]>([]);
  // Every sent application's stage and date, read apart from the tracker's
  // pages (debug F): the weekly goal, the week tile and the bars counted only
  // the first page, newest saved first, so a busy week could read short.
  // null = that read failed and the counts fall back to the rows on the page.
  // Round 3 (M2, M3): the same read carries the short columns Do next, the
  // interviews and follow-up cards and the insights read (lib/tracker-pipeline).
  const [goalRows, setGoalRows] = useState<PipelineRow[] | null>(null);
  // That read stopped at the tracker's 2,000-row cap: Today says it counts the newest 2,000.
  const [pipelineCapped, setPipelineCapped] = useState(false);
  // Every tracked posting id past the first page (readTrackedJobIds); null until read or when it failed.
  const [allTrackedIds, setAllTrackedIds] = useState<ReadonlySet<string> | null>(null);
  // S14X-258: the scans or the tracker could not be read on the last load.
  const [trackerFailed, setTrackerFailed] = useState(false);
  // The matching résumé could not be read: said, and never taken for "no résumé".
  const [profileFailed, setProfileFailed] = useState(false);
  // S10-069: how many rows the tracker holds (the read's exact count, kept in
  // step with adds and deletes), and where the next page starts: the rows
  // already read, moved by one for each row added above them or deleted.
  const [appsTotal, setAppsTotal] = useState<number | null>(null);
  const [appsOffset, setAppsOffset] = useState(0);
  const [appsMore, setAppsMore] = useState(false);
  const [appsLoadingMore, setAppsLoadingMore] = useState(false);
  /**
   * EVERY ROW PAST SAVED, NOT THE FIRST PAGE (accounts-tools round 3, M2, M3):
   * the page's rows, then each sent row the page has not reached, from the
   * pipeline read. Do next, Upcoming interviews, the follow-up queue, the
   * insights and "which résumé gets interviews" read this; the list itself
   * still shows the page. A row off the page has no notes key (no notes box)
   * and no posting text.
   */
  const pipelineRows: Application[] = useMemo(
    () => mergePipeline(applications, goalRows ? goalRows.map((r) => ({ ...r, scan_score: null }) as Application) : null) as Application[],
    [applications, goalRows],
  );
  // REMINDERS (round 3, F1): every row with a reminder day, read apart from
  // the pages so an old row's reminder still shows. null = not read, or the
  // column is not there yet (no card, no control); failed = said on Today.
  const [reminderRows, setReminderRows] = useState<ReminderRow[] | null>(null);
  const [remindersFailed, setRemindersFailed] = useState(false);
  const remindersOn = reminderRows !== null || applications.some(hasReminderColumn);
  const reminderList: ReminderRow[] = useMemo(
    () => (remindersOn ? mergePipeline(applications.filter(hasReminderColumn), reminderRows ?? []) as ReminderRow[] : []),
    [remindersOn, applications, reminderRows],
  );
  const pageIds = useMemo(() => new Set(applications.map((a) => a.id)), [applications]);
  /** A row's change, on the page's copy and on the pipeline read's (an off-page row lives only there). */
  const patchRow = (id: string, patch: (a: Application) => Partial<Application> | null) => {
    setApplications((prev) => prev.map((a) => { const p = a.id === id ? patch(a) : null; return p ? { ...a, ...p } : a; }));
    setGoalRows((prev) => (prev ? prev.map((r) => {
      if (r.id !== id) return r;
      const p = patch({ ...r, scan_score: null } as Application);
      return p ? { ...r, ...(p as Partial<PipelineRow>) } : r;
    }) : prev));
  };
  // Employer lifecycle facts (fills vs re-listing churn) for tracked rows —
  // most actionable exactly where you're waiting to hear back. Token comes
  // from the board posting id embedded in job_id (source:token:externalId).
  //
  // FROM THE FILL CURVE, NOT FROM A MEDIAN. This used to read
  // get_company_hiring_health.median_days_to_close and print it as "this
  // employer typically fills in ~12d". That median could only ever be drawn
  // from a window of [7, 30] days — the ingest ages a posting out at 30 and
  // every fill surface then required 7 — so it landed near 15 for every
  // employer on the board regardless of how they hire. It was our own
  // retention cap, halved, with an employer's name on it.
  //
  // get_company_fill_curve answers the question the chip was actually asking:
  // of the roles this employer posted, what share was filled within 14 days,
  // with roles still open and roles that aged off the board counted as not yet
  // filled rather than deleted from the sample.
  const [appHealth, setAppHealth] = useState<Record<string, CompanyFillCurve>>({});
  // The account's MATCHING RÉSUMÉ: an explicit, durable choice of which résumé
  // every matcher uses (board fit ranking, threshold digests, apply-agent
  // grounding). Either a pinned scan or pasted text; null/null = the default
  // (latest scan), which is what matching always used implicitly before.
  const [matching, setMatching] = useState<{ scanId: string | null; text: string | null }>({ scanId: null, text: null });
  // The pinned scan when it is older than the newest 50 the page reads: read
  // by its id, so matching never falls back to the latest scan unsaid.
  const [olderPinned, setOlderPinned] = useState<UserScan | null>(null);
  const pinnedScan = matching.scanId
    ? scans.find((s) => s.id === matching.scanId) ?? (olderPinned?.id === matching.scanId ? olderPinned : null)
    : null;
  const [pasteOpen, setPasteOpen] = useState(false);
  // The job title Jobs for you read from the résumé: Companies you follow counts open roles in it.
  const [resumeRole, setResumeRole] = useState<string | null>(null);
  const [pasteDraft, setPasteDraft] = useState("");
  const profTable = () => (supabase as unknown as { from: (t: string) => any }).from("user_profiles");
  /** Saves the matching résumé; the screen moves only once the save lands, and false says it did not (debug B). */
  const saveMatching = async (next: { scanId: string | null; text: string | null }, label: string, undo?: { scanId: string | null; text: string | null }): Promise<boolean> => {
    if (!session) return false;
    const { error } = await profTable().upsert({
      user_id: session.user.id,
      matching_scan_id: next.scanId,
      matching_resume_text: next.text ? next.text.slice(0, 50000) : null,
      matching_resume_updated_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });
    if (error) {
      toast.error(t("accountView.matchingSaveFailed", "Couldn't save your matching résumé. Nothing changed: try again."));
      return false;
    }
    setMatching(next);
    // Reset offers the résumé it replaced back (X15): one tap must not lose a pasted résumé.
    if (undo) {
      toast.success(label, {
        action: {
          label: t("accountView.undo", "Undo"),
          onClick: () => void saveMatching(undo, t("accountView.matchingRestored", "Restored: matching uses it again.")),
        },
      });
    } else toast.success(label);
    return true;
  };
  // "Reset" on a pasted résumé asks first (X15).
  const [resetAsk, setResetAsk] = useState(false);
  const resetMatching = () => {
    setResetAsk(false);
    void saveMatching({ scanId: null, text: null }, t("accountPage.matchingReset", "Back to your latest scan."), { ...matching });
  };
  // A PDF or Word file read into the matching résumé, saved by the paste's own path.
  // Over a scan (pinned or the latest) it says the scan is replaced and offers
  // Undo, as saving the paste box does (r8 #17); over a pasted résumé, Undo too,
  // so one file never loses the text it replaced (r9 #17).
  const fileImport = useResumeFileImport({
    onUse: async (text) => {
      const overScan = !matching.text && !!(matching.scanId || latestResume);
      const ok = await saveMatching({ scanId: null, text }, overScan
        ? t("accountView.matchingFileOverScan", "Saved. Matching now uses this file instead of the scan, and a new scan won't replace it until you reset.")
        : t("accountPage.matchingSaved", "Saved. Matching now uses this résumé."), overScan || matching.text ? { ...matching } : undefined);
      if (ok) setPasteOpen(false);
      return ok;
    },
  });
  // The résumé text matching should use, in explicit-choice-first order.
  // A paste under the one minimum (an 80-99 character one saved before acct
  // round 4) cannot be fit-scored: matching falls back to the pinned or latest
  // scan, and with neither the welcome card asks for the résumé again (acct
  // round 5), instead of Jobs for you asking with no way to see why.
  const pasteShort = !!matching.text && matching.text.trim().length < MIN_RESUME_CHARS;
  const matchingResume = (pasteShort ? null : matching.text)
    ?? pinnedScan?.resume_text ?? null;
  // With nothing pinned, the newest scan that HOLDS its text (S10-066). A
  // homepage rescan stores no text, so the newest scan alone left the gap
  // report, the morning queue and the apply copilot with no CV at all.
  const scansWithText = useMemo(() => scans.filter((s) => s.resume_text), [scans]);
  const latestResume = scansWithText[0]?.resume_text ?? null;
  // Application intelligence: does the fit you applied with predict getting an
  // interview? Computed from the tracker; only surfaced with enough applied
  // history to be meaningful (>=5 applied overall, >=3 per tier) — no stats on
  // two data points. Same fit thresholds as the board (20 / 10).
  const appIntel = useMemo(() => {
    const applied = pipelineRows.filter((a) => a.status !== "saved" && typeof a.fit_pct === "number");
    if (applied.length < 5) return null;
    const tiers: Record<"strong" | "possible" | "stretch", { n: number; adv: number }> = {
      strong: { n: 0, adv: 0 }, possible: { n: 0, adv: 0 }, stretch: { n: 0, adv: 0 },
    };
    for (const a of applied) {
      const pct = a.fit_pct as number;
      const tier = pct >= 20 ? "strong" : pct >= 10 ? "possible" : "stretch";
      tiers[tier].n++;
      // Ever-interviewed: a later rejection must not erase the interview
      // from the stats (audit 2026-07-25).
      if (a.status === "interviewing" || a.status === "offer" || a.interview_at != null) tiers[tier].adv++;
    }
    const shown = (["strong", "possible", "stretch"] as const).filter((t) => tiers[t].n >= 3);
    if (shown.length === 0) return null;
    return { applied: applied.length, tiers, shown };
  }, [pipelineRows]);
  const sentCount = pipelineRows.filter((a) => a.status !== "saved").length;
  /** How each résumé version sent did, best first; empty under STATS_FROM sent applications. */
  const versionStats = useMemo(() => {
    const linked = pipelineRows.filter(a => a.scan_id && a.status !== "saved");
    if (linked.length < STATS_FROM) return [];
    const byVersion = new Map<string, { sent: number; interviews: number; offers: number }>();
    for (const a of linked) {
      const stat = byVersion.get(a.scan_id!) ?? { sent: 0, interviews: 0, offers: 0 };
      stat.sent += 1;
      if (a.status === "interviewing" || a.status === "offer" || a.interview_at != null) stat.interviews += 1;
      if (a.status === "offer") stat.offers += 1;
      byVersion.set(a.scan_id!, stat);
    }
    const rows = [...byVersion.entries()]
      .map(([id, stat]) => ({ scan: scans.find(s => s.id === id), ...stat }))
      .filter((r): r is typeof r & { scan: UserScan } => !!r.scan)
      .sort((x, y) => y.interviews / y.sent - x.interviews / x.sent || y.sent - x.sent);
    return rows;
  }, [pipelineRows, scans]);
  // Skill-gap insight: the missing keywords that recur across the postings this
  // user actually pursued — the highest-signal "what to add" there is, because
  // it's drawn from their own targets, not a generic list. Floors: ≥3 apps with
  // fit data, keyword must recur (≥2) — no advice off a single posting.
  // MEASURED AGAINST THE RÉSUMÉ MATCHING USES NOW (S13-093, lib/gap-report):
  // a stored fit counts only when its row was measured against that résumé;
  // other rows with a posting are measured again for this tab, and every
  // measured row is in the denominator, fully matched ones included.
  // The basis is the scan that text came from, so a stored fit counts only
  // when it was measured against the text the report now reads (S10-066).
  const gapResume = matchingResume ?? latestResume;
  const gapBasis = gapBasisScanId(matching, pinnedScan ? [...scansWithText, pinnedScan] : scansWithText);
  const [freshFits, setFreshFits] = useState<Record<string, Fit>>({});
  // What the re-measurement depends on: a status change or a note does not
  // start it again, a new posting or another version does.
  const gapRowsKey = useMemo(() => remeasureKey(applications), [applications]);
  const gapRowsRef = useRef(applications);
  gapRowsRef.current = applications;
  // A refusal (the fit check's hourly limit, an outage) pauses it for this
  // page, so the board's own fit on a save keeps its allowance.
  const gapPausedUntil = useRef(0);
  // Rows whose fit is being checked as they are added: not measured twice.
  const fitInFlight = useRef(new Set<string>());
  // The same rows, for the screen: "checking your fit…" until it lands (r6 #6).
  const [fittingNow, setFittingNow] = useState<Set<string>>(new Set());
  useEffect(() => {
    if (!uid || !gapResume) { setFreshFits({}); return; }
    const fp = resumeFingerprint(gapResume);
    let fits = readGapFits(fp);
    setFreshFits(fits);
    if (Date.now() < gapPausedUntil.current) return;
    // At most AUTO_REMEASURE_PER_HOUR automatic checks an hour across loads
    // and tabs (the fixer's review): opening the page spent the person's own
    // application-fit allowance.
    const todo = rowsToRemeasure(gapRowsRef.current, gapBasis, fits, Math.min(REMEASURE_PER_LOAD, autoRemeasureAllowance()))
      .filter((r) => !fitInFlight.current.has(r.id));
    if (todo.length === 0) return;
    let cancelled = false;
    void (async () => {
      for (const row of todo) {
        if (cancelled) return;
        if (!spendAutoRemeasure()) return;
        try {
          const { data, error } = await supabase.functions.invoke("application-fit", {
            // The posting's stated minimum years count as on the board badge (T13).
            body: { jobPosting: row.job_posting, resumeText: gapResume, ...(row.job_id ? { jobId: row.job_id } : {}) },
          });
          if (error || !data?.success) { gapPausedUntil.current = Date.now() + REMEASURE_PAUSE_MS; return; }
          const { pct, missing } = data.data as { pct: number | null; missing: string[] };
          fits = { ...fits, [row.id]: { pct, missing: Array.isArray(missing) ? missing : [] } };
          writeGapFits(fp, fits);
          if (!cancelled) setFreshFits(fits);
        } catch { gapPausedUntil.current = Date.now() + REMEASURE_PAUSE_MS; return; }
      }
    })();
    return () => { cancelled = true; };
  }, [uid, gapResume, gapBasis, gapRowsKey]);
  const skillGap = useMemo(() => skillGapOf(applications, gapBasis, freshFits), [applications, gapBasis, freshFits]);
  // ACC1: pipeline lane filter over the tracker ("" = all stages).
  const [appFilter, setAppFilter] = useState<string>("");
  // The row an add just made, outlined once and scrolled to (acct round 5, X16).
  const [justAdded, setJustAdded] = useState<string | null>(null);
  useEffect(() => {
    if (!justAdded) return;
    const scroll = () => {
      const el = document.getElementById(`app-row-${justAdded}`);
      try { el?.scrollIntoView?.({ block: "nearest", behavior: "smooth" }); } catch { /* old browser */ }
      return !!el;
    };
    // From another view (Jobs for you's "View in tracker"), the row renders a
    // moment later, after the hash has taken the page to the tracker.
    const again = scroll() ? null : setTimeout(scroll, 250);
    const tm = setTimeout(() => setJustAdded(null), 2500);
    return () => { clearTimeout(tm); if (again) clearTimeout(again); };
  }, [justAdded]);
  // A closed row someone is taken to opens the Closed group (acct round 6).
  const [closedOpen, setClosedOpen] = useState(false);
  // A row moved into Closed re-mounts in the folded group and keyboard focus fell
  // to the page (r6 #12): it goes to the row's own status box when the group is
  // open, else to the Closed summary, so Undo or the next row is one Tab away.
  const refocusRow = useRef<string | null>(null);
  useEffect(() => {
    const id = refocusRow.current;
    if (!id) return;
    refocusRow.current = null;
    if (document.activeElement && document.activeElement !== document.body) return;
    const sel = document.getElementById(`app-row-${id}`)?.querySelector<HTMLElement>("select");
    if (sel && !sel.closest("details:not([open])")) { sel.focus(); return; }
    document.querySelector<HTMLElement>("[data-closed-rows] > summary")?.focus();
  });
  // The row just moved to Interviewing with no date: it asks when, inline (X9).
  const [askInterview, setAskInterview] = useState<string | null>(null);
  // Every row the account tracks, read or not yet read (S10-069).
  const trackedTotal = appsTotal !== null ? Math.max(appsTotal, applications.length) : applications.length;
  const stageCounts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const a of applications) c[a.status] = (c[a.status] ?? 0) + 1;
    return c;
  }, [applications]);
  /**
   * EVERY ROW'S STAGE, NOT ONLY THE LOADED PAGE'S (round 12, r6 #13). "All"
   * counted every row (trackedTotal) while each stage chip and "Closed (N)"
   * counted the first 100. The week read (goalRows) already holds the stage
   * of every row past Saved; a row on the page is read from the page (its
   * newest stage), and the Saved rows not loaded are what is left of the
   * total. Without that read, or with every row loaded, the page's counts.
   */
  const stageTotals = useMemo(() => {
    if (!appsMore || !goalRows) return stageCounts;
    const c: Record<string, number> = { ...stageCounts };
    const onPage = new Set(applications.map((a) => a.id));
    let offPageSent = 0;
    for (const r of goalRows) {
      if (onPage.has(r.id) || !r.status || r.status === "saved") continue;
      c[r.status] = (c[r.status] ?? 0) + 1;
      offPageSent++;
    }
    const savedOff = Math.max(0, trackedTotal - applications.length - offPageSent);
    if (savedOff > 0) c.saved = (c.saved ?? 0) + savedOff;
    return c;
  }, [stageCounts, appsMore, goalRows, applications, trackedTotal]);
  // A stage whose last row moved away has no chip to turn it off: the list
  // shows every stage again instead of an empty list (acct round 6).
  const activeFilter = appFilter && (stageTotals[appFilter] ?? 0) > 0 ? appFilter : "";
  // What the week figures count: every sent application when that read
  // landed, else the rows on the page (and the goal says it is capped).
  // A row on the page is the newest word on it (a stage moved here, a row
  // just added); the read adds the rows the page has not reached.
  const weekRows: GoalRow[] = pipelineRows;
  const weekRowsCapped = goalRows === null && appsMore;
  // ACC3 "Do next": ONE synthesized answer to "what should I do right now",
  // from data already on the tracker — upcoming interviews first (a date you
  // must not miss), then quiet applications worth a nudge, then saved jobs
  // aging toward closure. Capped at 3; empty when the pipeline needs nothing.
  const doNext = useMemo(() => {
    const items: Array<{ kind: "interview" | "undated" | "ready" | "followup" | "saved"; app: Application; n: number }> = [];
    const today = new Date(); today.setHours(0, 0, 0, 0);
    // interview_at is a day (UTC midnight) or a day and a time (round 11):
    // its day is read in the viewer's zone, or today's interview disappears
    // west of UTC (audit). lib/interview-time.
    const ivMs = (iso: string) => interviewDayMs(iso);
    const upcoming = pipelineRows
      .filter((a) => a.interview_at && !INTERVIEW_OFF.has(a.status) && ivMs(a.interview_at) >= today.getTime())
      .sort((a, b) => interviewSortMs(a.interview_at) - interviewSortMs(b.interview_at));
    for (const a of upcoming) items.push({ kind: "interview", app: a, n: Math.round((ivMs(a.interview_at!) - today.getTime()) / 86_400_000) });
    // Interviewing with no date: the inline ask was skipped once and never came
    // back (r6 #10). Asked again here, newest move first.
    const undated = pipelineRows
      .filter((a) => a.status === "interviewing" && !a.interview_at)
      .sort((a, b) => Date.parse(b.status_changed_at ?? b.applied_at) - Date.parse(a.status_changed_at ?? a.applied_at));
    for (const a of undated) items.push({ kind: "undated", app: a, n: 0 });
    // ONE SAVED ROW THAT IS READY TO APPLY (round 12): its Ready line's steps
    // are all done (posting, résumé, fit, and the kit for Pro), so the next
    // step is the application itself. The best fit first; not a gone posting.
    const ready = applications
      .filter((a) => a.status === "saved" && !POSTING_GONE.has(trackedPostingState(a)))
      .filter((a) => {
        const sent = a.scan_id ? scans.find((x) => x.id === a.scan_id)?.resume_text : null;
        return applyReadySteps(a, { hasResume: !!(sent ?? gapResume), kitOffered: pro.active })?.next === null;
      })
      .sort((a, b) => (b.fit_pct ?? 0) - (a.fit_pct ?? 0))[0];
    if (ready) items.push({ kind: "ready", app: ready, n: ready.fit_pct ?? 0 });
    const quiet = pipelineRows
      .filter((a) => a.status === "applied" && daysQuiet(a) >= QUIET_NUDGE_DAYS)
      .sort(byFollowUpValue());
    for (const a of quiet) items.push({ kind: "followup", app: a, n: daysQuiet(a) });
    const agingSaved = applications
      .filter((a) => a.status === "saved" && a.id !== ready?.id && daysQuiet(a) >= SAVED_STALE_DAYS && !POSTING_GONE.has(trackedPostingState(a)))
      .sort((a, b) => daysQuiet(b) - daysQuiet(a));
    for (const a of agingSaved) items.push({ kind: "saved", app: a, n: daysQuiet(a) });
    return items.slice(0, 3);
  }, [applications, pipelineRows, scans, gapResume, pro.active]);
  // The Upcoming interviews card right below leaves these out.
  const interviewsAbove = useMemo(() => new Set(doNext.filter((d) => d.kind === "interview").map((d) => d.app.id)), [doNext]);
  // The follow-up queue below Do next leaves out the follow-ups Do next shows (round 12).
  const followUpsAbove = useMemo(() => new Set(doNext.filter((d) => d.kind === "followup").map((d) => d.app.id)), [doNext]);
  const [targetScore, setTargetScore] = useState<number | null>(null);
  const [fetching, setFetching] = useState(true);
  // Credits, orders and the mailbox proof (get-account-data): Settings only, so
  // Today never waits on it (acct round 3, X1). Its own loading flag.
  const [accountFetching, setAccountFetching] = useState(true);
  const accountSeq = useRef(0);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  // "matching" = the matching résumé's own version (acct 2026-12-24), not the newest scan.
  const [newAppScanId, setNewAppScanId] = useState<string>("matching");
  const defaultVersion = matchingVersion(matching, scans, olderPinned);
  const [fitOpenId, setFitOpenId] = useState<string | null>(null);
  const [fitPosting, setFitPosting] = useState("");
  const [fitLoading, setFitLoading] = useState(false);

  /** The fit of a row's new posting, checked at once and kept (a link's posting, a pasted one). `say`: a tap asked for it, so a failure is said (round 11). */
  const fitRowNow = (row: Application, posting: string, fitWith: string, say = false) => {
    fitInFlight.current.add(row.id);
    setFittingNow((s) => new Set(s).add(row.id));
    void fitTrackedRow(row.id, posting, fitWith, row.job_id).then((fit) => {
      setFittingNow((s) => { const n = new Set(s); n.delete(row.id); return n; });
      if (fit && gapResume && fitWith === gapResume) {
        // The gap report's own measurement of this row, so it is not asked again.
        const fp = resumeFingerprint(gapResume);
        writeGapFits(fp, { ...readGapFits(fp), [row.id]: { pct: fit.fit_pct, missing: fit.fit_missing } });
        setFreshFits((prev) => ({ ...prev, [row.id]: { pct: fit.fit_pct, missing: fit.fit_missing } }));
      }
      fitInFlight.current.delete(row.id);
      if (fit) setApplications((prev) => prev.map((x) => (x.id === row.id ? { ...x, ...fit } : x)));
      else if (say) toast.error(t("accountPage.fitCheckFailed", "Fit check failed. Try again shortly."));
    });
  };
  // A POSTING PASTED WHERE A TOOL ASKS FOR ONE (T3): the prep sheet, the pay
  // panel and the row kit carry on with it, and its fit is checked.
  const savePosting = async (a: Application, text: string): Promise<boolean> => {
    const posting = text.trim().slice(0, 20000);
    if (posting.length < 100) return false;
    const res = await supabase.from("user_applications").update({ job_posting: posting } as never).eq("id", a.id).select("id");
    if (writeRefused(res)) return false;
    setApplications((prev) => prev.map((x) => (x.id === a.id ? { ...x, job_posting: posting } : x)));
    if (gapResume) fitRowNow(a, posting, gapResume);
    return true;
  };

  /**
   * OPEN A ROW'S FIT BOX (round 11): its Details open, the box open with the
   * row's posting in it, and focus in the box, from anywhere on the row.
   */
  const openRowFit = (a: Application) => {
    setFitOpenId(a.id);
    setFitPosting(a.job_posting ?? "");
    requestAnimationFrame(() => {
      const details = document.getElementById(`app-row-${a.id}`)?.querySelector<HTMLDetailsElement>("[data-row-details]");
      if (details) details.open = true;
      document.getElementById(`fit-posting-${a.id}`)?.focus();
    });
  };
  /** Open a row's Details (the kit lives there) and bring it into view. */
  const openRowDetails = (a: Application) => {
    const details = document.getElementById(`app-row-${a.id}`)?.querySelector<HTMLDetailsElement>("[data-row-details]");
    if (!details) return;
    details.open = true;
    details.querySelector<HTMLElement>("summary")?.focus();
  };

  // Per-application posting fit: deterministic keyword coverage of the sent
  // version, computed by the application-fit function and stored on the row.
  const runFitCheck = async (a: Application, resumeText: string | null) => {
    if (!resumeText || fitPosting.trim().length < 100) return;
    setFitLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke("application-fit", {
        body: { jobPosting: fitPosting, resumeText, ...(a.job_id ? { jobId: a.job_id } : {}) },
      });
      if (error || !data?.success) {
        toast.error(await fitCheckRateLimited(data, error)
          ? t("accountView.fitCheckHourly", "Hourly limit reached: you can check fit again within the hour.")
          : t("accountPage.fitCheckFailed", "Fit check failed. Try again shortly."));
        return;
      }
      const { pct, missing } = data.data as { pct: number | null; missing: string[] };
      // Shown once it is saved: a refused save used to show the new fit until
      // the next load. The posting stays in the box to try again.
      const res = await supabase.from("user_applications").update({
        job_posting: fitPosting.slice(0, 20000), fit_pct: pct, fit_missing: missing,
      } as never).eq("id", a.id).select("id");
      if (writeRefused(res)) {
        toast.error(t("accountPage.fitCheckFailed", "Fit check failed. Try again shortly."));
        return;
      }
      // The gap report's own measurement of this row was of the old posting:
      // it goes, and the row is measured again (S13-093), unless this check
      // was against the résumé the report reads, which then is its measurement.
      if (gapResume && (freshFits[a.id] || resumeText === gapResume)) {
        const { [a.id]: _old, ...rest } = freshFits;
        const next = resumeText === gapResume ? { ...rest, [a.id]: { pct, missing: Array.isArray(missing) ? missing : [] } } : rest;
        setFreshFits(next);
        writeGapFits(resumeFingerprint(gapResume), next);
      }
      // From the rows as they are now, not as they were when the check began:
      // a save from Jobs for you or the lifecycle read that landed during the
      // check stays (debug2).
      setApplications((prev) => prev.map(x => x.id === a.id ? { ...x, fit_pct: pct, fit_missing: missing, job_posting: fitPosting } : x));
    } finally {
      setFitLoading(false);
    }
  };

  useEffect(() => {
    // Back here after signing in, query intact (/agent?welcome=1 after Stripe; L3-20).
    if (!loading && !session) navigate(`/auth?next=${encodeURIComponent(window.location.pathname + window.location.search + window.location.hash)}`, { replace: true });
  }, [loading, session, navigate]);

  /** get-account-data's answer, or the failure it was (S12-155): never a silent zero. */
  const applyAccount = (res: unknown) => {
    const r = res as { data?: Partial<AccountData> & { error?: string } | null; error?: unknown };
    const acc = r?.data;
    if (r?.error || !acc || typeof acc !== "object" || typeof acc.credits !== "number") {
      setAccount(null);
      setAccountFailed(true);
      return;
    }
    setAccountFailed(false);
    // The account guard ran as a backstop in get-account-data (plan CP-H):
    // what it did is said as the sign-in says it (lib/account-guard-notice).
    for (const n of accountGuardNotices(acc, session?.access_token, (k, d) => t(k, d))) {
      toast(n.title, n.description ? { description: n.description } : undefined);
    }
    setAccount({
      credits: acc.credits,
      purchases: Array.isArray(acc.purchases) ? acc.purchases : [],
      passes: Array.isArray(acc.passes) ? acc.passes : [],
      orders: Array.isArray(acc.orders) ? acc.orders : undefined,
      mailboxProven: acc.mailboxProven !== false,
      mailboxProof: acc.mailboxProof && typeof acc.mailboxProof === "object" ? acc.mailboxProof : null,
    });
  };

  /** get-account-data on its own: only Settings and its cards wait for it (X1). A later read wins. */
  /** The reminders read (round 3, F1). A missing column is "not there yet", any other failure is said. */
  const loadReminders = async () => {
    try {
      // Paged past PostgREST's 1,000-row answer (review of round 3); soonest first, the id breaking ties.
      const res = await readUpToCap((from, to) => untyped().from("user_applications")
        .select(REMINDER_READ_COLUMNS).not("remind_on", "is", null)
        .order("remind_on", { ascending: true }).order("id", { ascending: true }).range(from, to));
      const code = (res?.error as { code?: string } | null)?.code;
      if (res?.error) {
        setRemindersFailed(!(code === "42703" || code === "PGRST204" || /remind_on/.test(String((res.error as { message?: string }).message ?? ""))));
        setReminderRows(null);
        return;
      }
      setRemindersFailed(false);
      setReminderRows(Array.isArray(res?.data) ? res.data as ReminderRow[] : []);
    } catch {
      setRemindersFailed(true);
    }
  };
  const loadAccount = async () => {
    const mine = ++accountSeq.current;
    setAccountFetching(true);
    const res = await supabase.functions.invoke("get-account-data").catch(() => ({ data: null, error: true }));
    if (mine !== accountSeq.current) return;
    applyAccount(res);
    setAccountFetching(false);
  };

  const loadAll = useCallback(async () => {
    if (!uid) return;
    setFetching(true);
    // Asked first and alongside, never waited for here: the edge function is
    // the slowest read, and Today showed nothing until it answered (X1).
    void loadAccount();
    void loadReminders();
    const mainReads = Promise.all([
      supabase.from("user_scans").select("*").order("created_at", { ascending: false }).limit(50),
      readTrackerPage(0),
      // matching_* columns postdate the generated DB types — untyped access,
      // same pattern as other fresh columns until Lovable regenerates types.ts.
      (supabase as unknown as { from: (t: string) => any }).from("user_profiles")
        .select("target_score, matching_scan_id, matching_resume_text").eq("user_id", uid).maybeSingle(),
      // Every sent row's stage and date for the week counts (debug F): two
      // short columns, up to the tracker's own 2,000-row cap, so none is missed.
      // Round 3 (M2, M3): with the short columns the Today panels read too.
      // Review of round 3: in two answers of 1,000 (PostgREST's most per
      // response; a .limit(2000) got 1,000), newest applied first, the id
      // breaking ties so no row is read twice or skipped.
      readUpToCap((from, to) => untyped().from("user_applications")
        .select(PIPELINE_COLUMNS).neq("status", "saved")
        .order("applied_at", { ascending: false }).order("id", { ascending: false }).range(from, to)),
    ]);
    // Asked alongside, after the tracker's own page (readTrackedJobIds waits a tick).
    const [[scansRes, appsRes, profileRes, weekRes], trackedIdsRes] = await Promise.all([mainReads, readTrackedJobIds()]);
    // S14X-258: a read that failed is said, and what the page held stays. An
    // empty list here would offer every local scan for re-import and show the
    // empty tracker, so nothing below runs on a failed read.
    const failed = !!scansRes.error || !!appsRes.error;
    setTrackerFailed(failed);
    const cloudScans = scansRes.data?.map(mapScanRow) ?? [];
    const apps = (appsRes.data as unknown as Application[] | null) ?? [];
    if (!failed) {
      // Local scan history from before the account existed, and the résumé this
      // tab scanned last (S12-025): offered on the page, added or saved only
      // when the person says so (lib/account-history-import).
      const offeredScans = localScansToOffer(uid, cloudScans);
      const offeredResume = lastScanResumeToOffer(uid);
      setLocalOffer(offeredScans.length || offeredResume ? { scans: offeredScans, resume: offeredResume } : null);

      setScans(cloudScans);
      setApplications(apps);
      const week = weekRes as PagedRead;
      setGoalRows(!week.error && Array.isArray(week.data)
        ? week.data.map(pipelineRowOf).filter((r): r is PipelineRow => r !== null)
        : null);
      setPipelineCapped(!week.error && week.capped);
      setAllTrackedIds(trackedIdsRes ? new Set(trackedIdsRes) : null);
      // The exact count, never the page's length (S10-069): 150 rows read as
      // "100 tracked" and the oldest fifty were out of reach.
      const total = (appsRes as { count?: number | null }).count;
      setAppsTotal(typeof total === "number" ? Math.max(total, apps.length) : null);
      setAppsOffset(apps.length);
      setAppsMore(typeof total === "number" ? apps.length < total : apps.length === TRACKER_PAGE);
    }
    // A failed read keeps what the page held. It used to read as "no résumé
    // saved": an account whose only résumé was pasted got the new-account page.
    setProfileFailed(!!profileRes.error);
    if (!profileRes.error) {
      const prof = profileRes.data as { target_score?: number; matching_scan_id?: string | null; matching_resume_text?: string | null } | null;
      const pinId = prof?.matching_scan_id ?? null;
      if (!failed && pinId && !prof?.matching_resume_text && !cloudScans.some((s) => s.id === pinId)) {
        const pinRes = await supabase.from("user_scans").select("*").eq("id", pinId).maybeSingle();
        // No row: the scan is gone, and the card says so. An error is a failed read.
        if (pinRes.error) setProfileFailed(true);
        else setOlderPinned(pinRes.data ? mapScanRow(pinRes.data) : null);
      }
      setTargetScore(prof?.target_score ?? null);
      setMatching({ scanId: prof?.matching_scan_id ?? null, text: prof?.matching_resume_text ?? null });
    }
    setFetching(false);
    if (!failed) void checkPostingFreshness(apps);
  }, [uid]);

  // Feature 7: what happened to each tracked posting, from the closure log
  // (get_application_lifecycle), and each employer's fill curve beside it. A
  // measured takedown that stayed down is written to posting_closed_at once
  // and never un-closed; everything else lives in this session only (see the
  // notes below). Best-effort; never blocks the load.
  const checkPostingFreshness = async (apps: Application[]) => {
    const toCheck = apps.filter((a) => a.job_id && !a.posting_closed_at).map((a) => a.job_id as string);
    // Batch the lifecycle facts for these rows' companies (single RPC).
    const tokens = [...new Set(apps.map((a) => (a.job_id ?? "").split(":")[1]).filter(Boolean))].slice(0, 50);
    if (tokens.length) {
      void Promise.resolve((supabase as unknown as { rpc: (f: string, a?: Record<string, unknown>) => Promise<{ data: unknown }> })
        .rpc("get_company_fill_curve", { p_tokens: tokens }))
        .then(({ data }) => {
          if (!Array.isArray(data)) return;
          const map: Record<string, CompanyFillCurve> = {};
          for (const r of data as Array<CompanyFillCurve & { company_token: string }>) {
            // The gate fields ride along with the rate at zero extra backend —
            // and they are the whole point. A rate without `sufficient` and
            // `dated_coverage` beside it is the old chip with a new number.
            // And the employer page's gate fields (S12-185): how the board is
            // read, its watch floor, the multi-site share and the interval,
            // so every chip below asks hiringRecordGate the question the
            // employer page asks before it prints a count or a share.
            const { company_token: _token, ...row } = r;
            map[r.company_token] = row;
          }
          // Merged, not replaced: an older page read later (S10-069) adds its
          // employers without taking away the first page's.
          setAppHealth((prev) => ({ ...prev, ...map }));
        })
        .catch(() => { /* chips are additive */ });
    }
    if (toCheck.length === 0) return;
    try {
      // The MEASURED lifecycle of each posting, not a guess. This used to call
      // action:"exists" and stamp new Date() — the moment the user happened to
      // open this page — as the posting's closure date, so someone returning
      // after three weeks was told it closed the day they came back. The real
      // closed_at has been sitting in job_board_closures keyed by this exact
      // job_id the whole time.
      const { data: lc } = await (supabase as unknown as {
        rpc: (f: string, a?: Record<string, unknown>) => Promise<{ data: unknown }>;
      }).rpc("get_application_lifecycle", { p_job_ids: toCheck });
      if (!Array.isArray(lc)) return;
      const rows = lc as Array<{ job_id: string; outcome: string; closed_at: string | null; days_standing: number | null; relisted: boolean; closed_at_is_observation?: boolean }>;
      const byId = new Map(rows.map((r) => [r.job_id, r]));
      setApplications((prev) => prev.map((a) => {
        const r = a.job_id ? byId.get(a.job_id) : undefined;
        if (!r) return a;
        return {
          ...a,
          posting_closed_at: r.closed_at ?? a.posting_closed_at ?? null,
          posting_checked_at: new Date().toISOString(),
          lifecycle_outcome: r.outcome,
          days_standing: r.days_standing,
          posting_closed_at_is_observation: r.closed_at_is_observation === true,
        };
      }));
      // Persist ONLY measured closures (RLS restricts to the owner's rows).
      // 'not_observed' is never written: a posting we can't account for must
      // not acquire a closure date just because someone loaded the page.
      //
      // AND NOT A DATE WE ALREADY KNOW IS LATE. closed_at_is_observation marks
      // a lap_backfill closure -- the day a big board's first observable lap
      // could finally see the takedown, late by an unknown amount up to the
      // freshness window. This write is IRREVERSIBLE by design: it is gated on
      // `.is("posting_closed_at", null)` precisely so a posting is never
      // un-closed, which means a wrong date written here is wrong forever and
      // no later, better observation can correct it. The screen can render
      // such a closure as a ceiling because it holds the flag; the column
      // cannot, because the flag is not stored beside it. So the row keeps its
      // outcome in this session and acquires no permanent date.
      const appsTable = (supabase as unknown as { from: (t: string) => { update: (v: Record<string, unknown>) => { eq: (c: string, v: string) => { is: (c: string, v: null) => Promise<unknown> } } } }).from("user_applications");
      for (const r of rows) {
        if (!r.closed_at) continue;
        if (r.closed_at_is_observation === true) continue;
        // Only a takedown that stayed down (L13-14): a relisted role, or one
        // the log no longer trusts, must not acquire a date nothing can undo.
        if (r.outcome !== "came_down") continue;
        await appsTable.update({ posting_closed_at: r.closed_at, posting_checked_at: new Date().toISOString() })
          .eq("job_id", r.job_id).is("posting_closed_at", null);
      }
    } catch { /* freshness is a bonus signal — never surface an error for it */ }
  };

  // S10-069: the next page of older rows. A row already on the page (one
  // another tab added moves the rest down) is not shown twice.
  const loadMoreApplications = async () => {
    if (!session || appsLoadingMore) return;
    setAppsLoadingMore(true);
    try {
      const res = await readTrackerPage(appsOffset);
      if (res.error) {
        toast.error(t("accountView.trackerLoadMoreFailed", "Couldn't load your older applications. Try again."));
        return;
      }
      const rows = (res.data as unknown as Application[] | null) ?? [];
      const have = new Set(applications.map((a) => a.id));
      const fresh = rows.filter((r) => !have.has(r.id));
      setApplications((prev) => {
        const held = new Set(prev.map((a) => a.id));
        return [...prev, ...fresh.filter((r) => !held.has(r.id))];
      });
      const nextOffset = appsOffset + rows.length;
      setAppsOffset(nextOffset);
      const total = typeof res.count === "number" ? res.count : null;
      if (total !== null) setAppsTotal(Math.max(total, applications.length + fresh.length));
      // An empty page ends it whatever the count says (rows deleted elsewhere).
      setAppsMore(rows.length > 0 && (total !== null ? nextOffset < total : rows.length === TRACKER_PAGE));
      if (fresh.length) void checkPostingFreshness(fresh);
    } catch {
      toast.error(t("accountView.trackerLoadMoreFailed", "Couldn't load your older applications. Try again."));
    } finally {
      setAppsLoadingMore(false);
    }
  };

  useEffect(() => { loadAll(); }, [loadAll]);

  // Try again after a failed read of credits and orders (S12-155).
  const reloadAccount = () => loadAccount();

  const toggleFixItem = async (scanId: string, index: number) => {
    const scan = scans.find(s => s.id === scanId);
    if (!scan?.fix_plan) return;
    const updated = (scan.fix_plan ?? []).map((f, i) => i === index ? { ...f, done: !f.done } : f);
    setScans((prev) => prev.map(s => s.id === scanId ? { ...s, fix_plan: updated } : s));
    const res = await supabase.from("user_scans").update({ fix_plan: fixPlanToJson(updated) }).eq("id", scanId).select("id");
    if (writeRefused(res)) {
      // Only this tick goes back; another made meanwhile stays.
      const was = scan.fix_plan[index].done;
      setScans((prev) => prev.map(s => s.id === scanId && s.fix_plan
        ? { ...s, fix_plan: s.fix_plan.map((f, i) => i === index ? { ...f, done: was } : f) } : s));
      toast.error(t("accountConnected.actionFailed", "That didn't work. Try again in a minute."));
    }
  };

  // One add at a time: Enter in the role box and a press on Add, or two
  // presses before the answer, made two rows of the same application (debug2).
  const adding = useRef(false);
  const addApplication = async (a: NewApplication): Promise<boolean> => {
    if (!session || adding.current) return false;
    adding.current = true;
    try { return await addApplicationOnce(a); } finally { adding.current = false; }
  };
  /** False when the add was refused: the form keeps what was typed (debug E). */
  const addApplicationOnce = async (a: NewApplication): Promise<boolean> => {
    if (!session) return false;
    const version = newAppScanId === "matching"
      ? defaultVersion
      : [...scans, olderPinned].find((s) => s?.id === newAppScanId) ?? null;
    const { data, error } = await supabase.from("user_applications").insert({
      user_id: session.user.id,
      company: a.company,
      role: a.role,
      status: a.status,
      // The reader's own day: the column's default is the server's UTC date,
      // so a Sunday evening add in the Americas counted in next week's goal.
      applied_at: localDay(),
      scan_id: version?.id ?? null,
      scan_score: version?.ats_score ?? null,
      // What the pasted link was read as, so the row follows its posting as a board save does.
      ...(a.link ? { apply_url: a.link, job_id: a.job?.jobId ?? null, location: a.job?.location ?? null, job_posting: a.job?.posting ?? null } : {}),
    } as never).select().single();
    if ((error as { code?: string } | null)?.code === "23505") {
      // Saved from the board earlier and now added as Applied: that row moves
      // on. It stayed Saved, uncounted in the week, with Today still asking the
      // person to apply. A row already further on is left as it is.
      if (a.status === "applied" && a.job?.jobId) {
        const res = await supabase.from("user_applications")
          .update({ status: "applied", applied_at: localDay(), status_changed_at: new Date().toISOString() } as never)
          .eq("user_id", session.user.id).eq("job_id", a.job.jobId).eq("status", "saved").select();
        if (res.error) {
          toast.error(t("accountPage.statusSaveFailed", "Couldn't save that status — please try again."));
          return false;
        }
        const now = (res.data as unknown as Application[] | null)?.[0];
        if (now) {
          setApplications((prev) => (prev.some((x) => x.id === now.id) ? prev.map((x) => (x.id === now.id ? { ...x, ...now } : x)) : [now, ...prev]));
          if (appFilter && appFilter !== now.status) setAppFilter("");
          setJustAdded(now.id);
          toast.success(t("accountView.trackerMovedApplied", "Moved {{company}} to Applied.", { company: now.company }));
          return true;
        }
      }
      toast(t("accountView.jfyAlreadyTracked", "Already in your tracker."));
      return true;
    }
    if (error || !data) {
      toast.error(isCapRefusal(error)
        ? t("accountView.trackerCapReached", "Your tracker holds its limit of {{n}} applications. Delete old ones to add more.", { n: fmtCount(TRACKER_ROW_CAP, { lng }) })
        : t("accountView.trackerAddFailed", "Couldn't add that application. What you typed is still here: try again."));
      return false;
    }
    // Onto the rows as they are now: a row saved or moved during the insert stays (debug2).
    const row = data as unknown as Application;
    setApplications((prev) => [row, ...prev.filter((x) => x.id !== row.id)]);
    // The new row is the newest: every older one moves down a place (S10-069).
    setAppsOffset((o) => o + 1);
    setAppsTotal((n) => (n === null ? n : n + 1));
    // A posting the board holds gets its state on the row at once.
    if (row.job_id) void checkPostingFreshness([row]);
    // A link that gave its posting gets its fit at once, as a board save does.
    const fitWith = version?.resume_text ?? gapResume;
    if (row.job_posting && fitWith) fitRowNow(row, row.job_posting, fitWith);
    // SAID, AND NEVER HIDDEN (acct round 5, X16): the add made no sound, and a
    // stage filter that did not match hid the new row, so a second Add got
    // "Already in your tracker". The filter steps aside, the row is outlined
    // and scrolled to, and the toast names it with Undo.
    if (appFilter && appFilter !== row.status) setAppFilter("");
    setJustAdded(row.id);
    toast.success(row.role
      ? t("accountView.trackerAdded", "Added {{company}} · {{role}} to your tracker.", { company: row.company, role: row.role })
      : t("accountView.trackerAddedCompany", "Added {{company}} to your tracker.", { company: row.company }), {
      duration: UNDO_MS,
      action: { label: t("accountView.undo", "Undo"), onClick: () => deleteRef.current(row.id) },
    });
    return true;
  };

  /**
   * A stage move. Answers what the row now holds (its stage, the move's stamp
   * and its applied day), or null when the move was refused, so an Undo can
   * check the row still holds THIS move before it puts the old one back
   * (round 3, M7). Works on a row off the page too (M3): Do next and the
   * follow-up queue carry those.
   */
  // applied_at absent: the move did not know the row's day, and a refused undo leaves it as it is.
  type StageMove = { status: string; status_changed_at: string | null; applied_at?: string };
  const updateAppStatus = async (id: string, status: string): Promise<StageMove | null> => {
    const now = new Date().toISOString();
    const before = pipelineRows.find((a) => a.id === id);
    // A saved job moved on was applied to the day it moved (S11-095). The row
    // kept the day it was saved, which "applied this week", the weekly bars
    // and the row's own date all read as the application date. A date column,
    // written in the reader's calendar: an evening move west of UTC is today.
    const moved: { status: string; applied_at?: string } = before?.status === "saved" && status !== "saved"
      ? { status, applied_at: localDay() }
      : { status };
    patchRow(id, () => ({ ...moved, status_changed_at: now }));
    // status_changed_at may lag the migration one publish — status still lands.
    let res = await supabase.from("user_applications").update({ ...moved, status_changed_at: now }).eq("id", id).select("id");
    if (res.error) res = await supabase.from("user_applications").update(moved).eq("id", id).select("id");
    if (writeRefused(res)) {
      // Refused, or no row was changed (the row is gone, or not this
      // account's): revert the optimistic UI and say so, instead of showing a
      // status the DB does not hold (audit 2026-07-25). A later move of the
      // same row stands.
      patchRow(id, (a) => (a.status_changed_at === now && before
        ? { status: before.status, applied_at: before.applied_at, status_changed_at: before.status_changed_at }
        : null));
      toast.error(t("accountPage.statusSaveFailed", "Couldn't save that status — please try again."));
      return null;
    }
    // A row the page holds no copy of answers no applied day, never "" (review of round 3).
    const appliedAt = moved.applied_at ?? before?.applied_at;
    return appliedAt ? { status, status_changed_at: now, applied_at: appliedAt } : { status, status_changed_at: now };
  };

  /**
   * "No response" from Do next (acct 2026-12-24), one tap with Undo: the undo
   * puts back the stage and its date, so the follow-up clock is not restarted.
   */
  const markNoResponse = async (app: Application) => {
    // The applied day too (round 3, L1): an undo puts back every field the move changed.
    const before: StageMove = { status: app.status, status_changed_at: app.status_changed_at ?? null, applied_at: app.applied_at };
    const moved = await updateAppStatus(app.id, "no_response");
    if (!moved) return;
    toast(t("accountView.noResponseMarked", "Marked as no response: {{company}}.", { company: app.company }), {
      duration: UNDO_MS,
      action: { label: t("accountView.undo", "Undo"), onClick: () => { void restoreStatus(app.id, before, moved); } },
    });
  };
  /**
   * UNDO OF A STAGE MOVE (round 3, M7 and L1). The toast's closure held the
   * render of the moment it was made, so a refused undo "put back" the stage
   * from before the move while the database kept the move. Now the move
   * itself (`moved`, as updateAppStatus answered it) is what a refused undo
   * returns to, and the applied day is restored with the stage: Saved →
   * Rejected → Undo no longer leaves the row "applied today".
   */
  const restoreStatus = async (id: string, before: StageMove, moved: StageMove) => {
    patchRow(id, () => before);
    let res = await supabase.from("user_applications").update(before as never).eq("id", id).select("id");
    if (res.error) res = await supabase.from("user_applications").update({ status: before.status, applied_at: before.applied_at } as never).eq("id", id).select("id");
    if (writeRefused(res)) {
      patchRow(id, (a) => (a.status === before.status ? moved : null));
      toast.error(t("accountPage.statusSaveFailed", "Couldn't save that status — please try again."));
    }
  };

  // Jobs for you: the board ids already tracked, the scan's field for the
  // fallback search, and a save made on the card shown in the tracker at once.
  // Every tracked id, not only the page's: the page's rows (adds land there at
  // once) merged with the whole tracker's ids read on load.
  const trackedJobIds = useMemo(() => {
    const ids = new Set(allTrackedIds ?? []);
    for (const a of applications) if (a.job_id) ids.add(a.job_id);
    return ids;
  }, [applications, allTrackedIds]);
  // The board's facts beside each tracker row: one batched read per page load.
  const trackerIntel = useTrackerIntel(applications, appHealth, boardHiringVerdict);
  const matchIndustry = pinnedScan?.industry ?? scansWithText[0]?.industry ?? null;
  const onJobTracked = (row: Record<string, unknown>, opts?: { update?: boolean }) => {
    const id = String(row.id ?? "");
    if (!id) return;
    const added = !gapRowsRef.current.some((a) => a.id === id);
    // The posting's description and fit, landing after the save: they add to
    // the row on the page, and a row deleted meanwhile is not put back (debug2).
    if (opts?.update) {
      if (!added) setApplications((prev) => prev.map((a) => (a.id === id ? { ...a, ...(row as Partial<Application>) } : a)));
      return;
    }
    setApplications((prev) => (prev.some((a) => a.id === id)
      ? prev.map((a) => (a.id === id ? { ...a, ...(row as Partial<Application>) } : a))
      : [row as unknown as Application, ...prev]));
    if (added) {
      setAppsOffset((o) => o + 1);
      setAppsTotal((n) => (n === null ? n : n + 1));
    }
  };

  /**
   * "Yes, I applied" (U3, T7): the row moves Saved → Applied with today's
   * date; a job not yet tracked goes in as Applied. A row already past Saved
   * is left as it is.
   */
  const answerApplied = async (o: ApplyOpen) => {
    const row = (o.rowId ? applications.find((a) => a.id === o.rowId) : undefined)
      ?? (o.jobId ? applications.find((a) => a.job_id === o.jobId) : undefined);
    const done = () => toast.success(t("accountView.applyAskDone", "Marked {{company}} as applied today.", { company: o.company }));
    if (row) {
      applyReturn.close();
      if (row.status !== "saved") return;
      if (await updateAppStatus(row.id, "applied")) { setJustAdded(row.id); done(); }
      return;
    }
    if (!uid) return;
    const failed = () => toast.error(t("accountView.applyAskFailed", "Couldn't mark that as applied. Try again from the tracker."));
    // What the read-back says (acct round 8): only a changed row is "marked".
    const said = (r: Awaited<ReturnType<typeof markTrackedJobApplied>>) => {
      if (r === "applied") done();
      else if (r === "already") toast.info(t("accountView.applyAskAlready", "{{company}} is already past Saved in your tracker, so it stays as it is.", { company: o.company }));
      else if (r === "gone") removed();
      else failed();
    };
    // Goes in as Applied today; a job tracked on a page not loaded here moves on from Saved.
    const insertApplied = async () => {
      if (!o.jobId) { failed(); return; }
      const r = await saveJobToTracker(uid, { id: o.jobId, company: o.company, title: o.title, applyUrl: o.applyUrl, location: o.location ?? null }, { appliedAt: localDay() })
        .catch((): { ok: false } => ({ ok: false }));
      if (!r.ok) { failed(); return; }
      if (r.already) { said(await markTrackedJobApplied(uid, { jobId: o.jobId }, localDay())); return; }
      if (r.row) { onJobTracked(r.row); setJustAdded(String(r.row.id ?? "")); }
      done();
    };
    // DELETED WHILE AWAY (acct round 8): Yes about a row the person removed
    // does not put it back unasked. It says so, and Add again is one tap.
    const removed = () => toast(t("accountView.applyAskRemoved", "You removed {{company}} from your tracker while you were away, so nothing was marked.", { company: o.company }), o.jobId ? {
      action: { label: t("accountView.applyAskAddAgain", "Add it as applied"), onClick: () => void insertApplied() },
    } : undefined);
    applyReturn.close();
    // Asked from a tracker row that is not on this page now: that row, by its id.
    if (o.rowId) { said(await markTrackedJobApplied(uid, { rowId: o.rowId }, localDay())); return; }
    await insertApplied();
  };

  // A Jobs for you save undone from its toast (acct round 5, X6): the row
  // leaves the tracker on the page, and the job may be suggested again.
  // "View in tracker" from Jobs for you lands on the saved row, outlined (acct round 6).
  const viewTrackedRow = (rowId: string) => {
    setAppFilter("");
    navigate("/account#pipeline");
    setJustAdded(rowId);
  };
  const onJobUntracked = (rowId: string, jobId: string) => {
    const had = applications.some((a) => a.id === rowId);
    setApplications((prev) => prev.filter((a) => a.id !== rowId));
    setGoalRows((prev) => (prev ? prev.filter((r) => r.id !== rowId) : prev));
    if (!applications.some((a) => a.id !== rowId && a.job_id === jobId)) setAllTrackedIds((prev) => {
      if (!prev?.has(jobId)) return prev;
      const next = new Set(prev);
      next.delete(jobId);
      return next;
    });
    if (had) {
      setAppsOffset((o) => Math.max(0, o - 1));
      setAppsTotal((n) => (n === null ? n : Math.max(0, n - 1)));
    }
  };

  // WALK 2026-12-19 (round 4): an account with a résumé AND a tracker row has
  // started the job loop; the welcome card stayed for every account with no
  // scan, two steps ticked, over Jobs for you, with three more links to the
  // board. It stops once there is a résumé and a tracked job.
  // Acct round 4 (X2): Jobs for you IS step two, so the card goes the moment
  // there is a résumé to match on; it only ever asks for the résumé.
  const showWelcome = scans.length === 0 && !fetching && !trackerFailed && !profileFailed && !matchingResume;
  const [welcomeDraft, setWelcomeDraft] = useState("");
  // A copy the browser would not do: the text shown, selected, where its button is.
  const [copyFallback, setCopyFallback] = useState<{ key: string; text: string } | null>(null);
  const [welcomeSaving, setWelcomeSaving] = useState(false);
  // One minimum, Jobs for you's own: an 80-99 character paste saved, then JFY asked for a résumé.
  const welcomeLength = welcomeDraft.trim().length;
  const welcomeShort = welcomeLength < MIN_RESUME_CHARS;
  // After a welcome save the card unmounts: scroll to Jobs for you and put
  // focus on its heading, so the keyboard and a screen reader land on the jobs.
  const focusJobsNext = useRef(false);
  useEffect(() => {
    if (!focusJobsNext.current) return;
    const card = document.getElementById("jobs-for-you");
    if (!card) return;
    focusJobsNext.current = false;
    card.scrollIntoView?.({ block: "start" });
    const heading = card.querySelector("h2") as HTMLElement | null;
    if (heading) { heading.tabIndex = -1; heading.focus({ preventScroll: true }); }
  });
  const saveWelcome = async (text: string) => {
    const ok = await saveMatching({ scanId: null, text }, t("accountPage.matchingSaved", "Saved. Matching now uses this résumé."));
    if (ok) focusJobsNext.current = true;
    return ok;
  };
  // The welcome card reads a file itself; its own copy, so the Résumé view's
  // stays separate. A file long enough to match on is used at once.
  const welcomeImport = useResumeFileImport({ onUse: saveWelcome, immediate: true, primary: true });
  const showMyJobs = async () => {
    if (welcomeShort || welcomeSaving) return;
    setWelcomeSaving(true);
    await saveWelcome(welcomeDraft.trim());
    setWelcomeSaving(false);
  };

  // A write the database refused, by an error or by touching no row (a row
  // RLS will not let this account change answers with no error and no rows).
  /** A kit saved on its row (the row's Apply kit or the co-pilot): both see it at once. */
  const setRowKit = (appId: string, kit: unknown) => setApplications((prev) => prev.map((a) => (a.id === appId ? { ...a, kit } : a)));
  const writeRefused = (r: { error?: unknown; data?: unknown }) => !!r.error || (Array.isArray(r.data) && r.data.length === 0);

  // Each of these three shows the change at once and takes it back, saying
  // so, when the write is refused (debug E): it used to stay as if saved.
  /**
   * A row's reminder day, or null to clear it (round 3, F1): shown at once, put
   * back and said when the write is refused. Answers whether it landed.
   */
  const setReminder = async (id: string, day: string | null): Promise<boolean> => {
    const before = reminderList.find((r) => r.id === id)?.remind_on ?? null;
    const put = (v: string | null) => {
      setApplications((prev) => prev.map((a) => (a.id === id && hasReminderColumn(a) ? { ...a, remind_on: v } : a)));
      setReminderRows((prev) => {
        if (!prev) return prev;
        if (prev.some((r) => r.id === id)) return prev.map((r) => (r.id === id ? { ...r, remind_on: v } : r));
        const row = applications.find((a) => a.id === id);
        return v && row ? [...prev, { id, company: row.company, role: row.role, status: row.status, remind_on: v }] : prev;
      });
    };
    put(day);
    const res = await (supabase as unknown as { from: (t: string) => any }).from("user_applications")
      .update({ remind_on: day }).eq("id", id).select("id");
    if (writeRefused(res ?? {})) {
      put(before);
      toast.error(t("accountView.trkRemindSaveFailed", "Couldn't save that reminder, so it is as it was. Try again."));
      return false;
    }
    return true;
  };
  const markFollowedUp = async (id: string) => {
    const now = new Date().toISOString();
    const before = pipelineRows.find((a) => a.id === id)?.followed_up_at ?? null;
    patchRow(id, () => ({ followed_up_at: now }));
    const res = await supabase.from("user_applications").update({ followed_up_at: now }).eq("id", id).select("id");
    if (writeRefused(res)) {
      patchRow(id, () => ({ followed_up_at: before }));
      toast.error(t("accountView.followUpSaveFailed", "Couldn't save that you followed up. Try again."));
    }
  };

  /** `date` is a day ("2026-12-30"), a stored value from lib/interview-time's interviewValue, or "" to clear. */
  const setInterviewDate = async (id: string, date: string) => {
    const v = date || null;
    const before = pipelineRows.find((a) => a.id === id)?.interview_at ?? null;
    patchRow(id, () => ({ interview_at: v }));
    const res = await supabase.from("user_applications").update({ interview_at: v }).eq("id", id).select("id");
    if (writeRefused(res)) {
      patchRow(id, () => ({ interview_at: before }));
      toast.error(t("accountView.interviewSaveFailed", "Couldn't save the interview date. Try again."));
      return false;
    }
    return true;
  };
  /**
   * A ROW MOVED TO INTERVIEWING ASKS WHEN (acct round 6, X9): the date box
   * opens on the row at once, and Skip leaves it. A refused move closes it.
   */
  const moveRow = async (app: Application, status: string) => {
    const ask = status === "interviewing" && !app.interview_at;
    // The ask is on the row: a stage filter that would hide the moved row steps aside.
    if (ask) { setAskInterview(app.id); if (appFilter && appFilter !== status) setAppFilter(""); }
    else if (askInterview === app.id) setAskInterview(null);
    const before: StageMove = { status: app.status, status_changed_at: app.status_changed_at ?? null, applied_at: app.applied_at };
    if (CLOSED_STAGES.has(status) && !CLOSED_STAGES.has(app.status)) refocusRow.current = app.id;
    const moved = await updateAppStatus(app.id, status);
    const ok = !!moved;
    if (!ok && ask) setAskInterview((cur) => (cur === app.id ? null : cur));
    // The re-sort moves the row: it is outlined and scrolled to where it went.
    if (ok && !CLOSED_STAGES.has(status) && status !== app.status) setJustAdded(app.id);
    // A row moved to Rejected or No response folds into Closed: said, with Undo.
    if (ok && CLOSED_STAGES.has(status) && !CLOSED_STAGES.has(app.status)) {
      toast(t("accountView.movedToClosed", "Moved {{company}} to {{stage}}. It is under Closed at the foot of the tracker.", { company: app.company, stage: t(`accountPage.status.${status}`, status) }), {
        duration: UNDO_MS,
        action: { label: t("accountView.undo", "Undo"), onClick: () => { if (moved) void restoreStatus(app.id, before, moved); } },
      });
    }
  };
  /** The ask's answer: a day, and the time of day when one was picked (round 12). */
  const answerInterview = async (app: Application, date: string, time = "") => {
    const v = interviewValue(date, time);
    if (!v) return;
    setAskInterview(null);
    if (await setInterviewDate(app.id, v)) {
      toast.success(t("accountView.ivAskSaved", "Added: interview with {{company}} on {{date}}. It is on Today's Do next.", { company: app.company, date: interviewLabel(v, lng) }));
    }
  };

  /**
   * DELETE WITH UNDO (acct 2026-12-24): the row goes from the page at once and
   * the toast offers Undo for UNDO_MS; only then is the delete sent, so an
   * undo never has to put a row back. A refused delete brings the row back
   * and says so. Leaving the page sends what is waiting.
   */
  const pendingDeletes = useRef(new Map<string, (leaving?: boolean) => Promise<void>>());
  // The member's token, held for a write sent as the tab closes (lib/leave-write).
  const accessToken = session?.access_token ?? null;
  useEffect(() => { setLeaveToken(accessToken); }, [accessToken]);
  useEffect(() => () => setLeaveToken(null), []);
  useEffect(() => () => { for (const send of [...pendingDeletes.current.values()]) void send(); }, []);
  /**
   * A CLOSED TAB SENDS WHAT IS WAITING (round 3, M4). The waiting deletes went
   * out only when the page unmounted, which a closed tab or a phone putting the
   * browser away never does, so the row came back on the next visit. They now
   * go on pagehide and when the page is hidden, as RowNotes' saves do; the
   * Undo toast of a delete sent early is closed, since there is nothing left
   * for it to undo.
   */
  /*
   * REVIEW OF ROUND 3: the close path is a keepalive fetch (lib/leave-write)
   * with the token held below, started inside the event: supabase-js awaited
   * the session first, so a desktop tab close cancelled the delete. And a
   * hidden page counts as leaving only on a touch-first device: a desktop tab
   * switch had ended the Undo window; a closed desktop tab fires pagehide.
   */
  useEffect(() => {
    const flush = () => { for (const send of [...pendingDeletes.current.values()]) void send(true); };
    const onVis = () => { if (document.visibilityState === "hidden" && hiddenMeansLeaving()) flush(); };
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", onVis);
    return () => { window.removeEventListener("pagehide", flush); document.removeEventListener("visibilitychange", onVis); };
  }, []);
  /**
   * SIGNING OUT SENDS WHAT IS WAITING (accounts-tools round 2, L2). A sign-out
   * inside the Undo window unmounted the page after the session was gone, so
   * the delete was refused and an error toast followed the person out. The
   * sign-out now sends every waiting delete first and waits for the answers.
   */
  const flushPendingDeletes = async () => {
    await Promise.allSettled([...pendingDeletes.current.values()].map((send) => send()));
  };
  const deleteApplication = (id: string, why: "delete" | "notInterested" = "delete") => {
    const at = applications.findIndex((a) => a.id === id);
    const row = at >= 0 ? applications[at] : null;
    if (!row || pendingDeletes.current.has(id)) return;
    const goalRow = goalRows?.find((r) => r.id === id) ?? null;
    const reminderRow = reminderRows?.find((r) => r.id === id) ?? null;
    setApplications((prev) => prev.filter(a => a.id !== id));
    setGoalRows((prev) => (prev ? prev.filter((r) => r.id !== id) : prev));
    setReminderRows((prev) => (prev ? prev.filter((r) => r.id !== id) : prev));
    // Untracked: Jobs for you may suggest it again, unless another row still holds it.
    const goneJobId = row.job_id && !applications.some((a) => a.id !== id && a.job_id === row.job_id) ? row.job_id : null;
    if (goneJobId) setAllTrackedIds((prev) => {
      if (!prev?.has(goneJobId)) return prev;
      const next = new Set(prev);
      next.delete(goneJobId);
      return next;
    });
    // One row fewer above the next page (S10-069).
    setAppsOffset((o) => Math.max(0, o - 1));
    setAppsTotal((n) => (n === null ? n : Math.max(0, n - 1)));
    const restore = () => {
      setApplications((prev) => (prev.some((a) => a.id === id) ? prev : [...prev.slice(0, at), row, ...prev.slice(at)]));
      if (goalRow) setGoalRows((prev) => (prev && !prev.some((r) => r.id === id) ? [...prev, goalRow] : prev));
      if (reminderRow) setReminderRows((prev) => (prev && !prev.some((r) => r.id === id) ? [...prev, reminderRow] : prev));
      if (goneJobId) setAllTrackedIds((prev) => (prev ? new Set([...prev, goneJobId]) : prev));
      setAppsOffset((o) => o + 1);
      setAppsTotal((n) => (n === null ? n : n + 1));
    };
    let settled = false;
    let toastId: string | number | undefined;
    const settle = () => { settled = true; clearTimeout(timer); pendingDeletes.current.delete(id); };
    const send = async (leaving = false) => {
      if (settled) return;
      settle();
      if (toastId !== undefined) toast.dismiss(toastId);
      // Leaving: on the wire before the event returns (keepalive), else as before.
      const onLeave = leaving ? writeOnLeave("user_applications", id, "DELETE") : null;
      const res = onLeave ? await onLeave : await supabase.from("user_applications").delete().eq("id", id).select("id");
      if (writeRefused(res)) {
        restore();
        toast.error(t("accountView.deleteFailed", "Couldn't delete that application. It is still in your tracker."));
      }
    };
    const timer = setTimeout(() => { void send(); }, UNDO_MS);
    pendingDeletes.current.set(id, send);
    toastId = toast(why === "notInterested"
      ? t("accountView.notInterestedDone", "Removed {{company}} from your tracker.", { company: row.company })
      : t("accountView.rowDeleted", "Deleted {{company}} from your tracker.", { company: row.company }), {
      duration: UNDO_MS,
      action: { label: t("accountView.undo", "Undo"), onClick: () => { if (settled) return; settle(); restore(); } },
    });
  };

  // The add's Undo runs later, against the rows as they are then.
  const deleteRef = useRef(deleteApplication);
  deleteRef.current = deleteApplication;

  const [labelEditing, setLabelEditing] = useState<string | null>(null);
  const [labelDraft, setLabelDraft] = useState("");

  const exportData = async () => {
    // "All my data" must mean all of it: every table the account can read by
    // its own id, all rows, and the stored CV files (L3-14; lib/account-export).
    const uid = user?.id ?? "";
    // Signed out meanwhile: said as a failure, never "your file is downloading" (debug2).
    if (!uid) throw new Error("signed_out");
    const [records, serverRecords] = await Promise.all([
      collectAccountExport(supabase as unknown as ExportClient, uid),
      // What only the server can read (S14X-100): the documents made for the
      // purchases, Pro grants, keys by prefix, mailbox proofs, the lists the
      // address is on and the activity record (accounts-tools round 2). Named
      // as not included, with why, when it fails.
      collectServerExport((fn, o) => supabase.functions.invoke(fn, o)),
    ]);
    const payload = {
      exportedAt: new Date().toISOString(),
      account: { email: user?.email, memberSince: user?.created_at },
      targetScore,
      ...records,
      // Not read yet, or the read failed: said in the file, never "0 credits" (acct round 3).
      ...(account
        ? { credits: account.credits, purchases: account.purchases }
        : { credits: { notIncluded: true, reason: "your credits and purchases could not be read just now; download again in a minute" } }),
      serverRecords,
      // What only this browser keeps (T10): the offers and counter-offer
      // notes typed into Know your number, by tracker row id.
      keptInThisBrowser: { offers: savedOffersOf(uid) },
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    // T15: the link is in the page while it is clicked (older Firefox needs
    // that), and the file is let go of later, not in the same tick (WebKit
    // could lose a blob revoked at once).
    const a = document.createElement("a");
    a.href = url;
    a.download = "resume-booster-data.json";
    a.style.display = "none";
    document.body.appendChild(a);
    try { a.click(); } finally { a.remove(); }
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
    // What the card says: the parts the file could not hold, and how many
    // activity events it holds when the record is longer than it can (lib/account-export).
    return { gaps: exportGaps(payload), activityCapped: exportActivityCapped(payload) };
  };

  const saveLabel = async (scanId: string) => {
    const label = labelDraft.trim().slice(0, 60) || null;
    const before = scans.find((s) => s.id === scanId)?.label ?? null;
    setScans((prev) => prev.map(s => s.id === scanId ? { ...s, label } : s));
    setLabelEditing(null);
    const res = await supabase.from("user_scans").update({ label }).eq("id", scanId).select("id");
    if (writeRefused(res)) {
      setScans((prev) => prev.map(s => s.id === scanId ? { ...s, label: before } : s));
      toast.error(t("accountConnected.actionFailed", "That didn't work. Try again in a minute."));
    }
  };

  /** The delete; answers the refusal as the card shows it, or null when the account is gone (lib/account-delete). */
  const deleteAccount = async (): Promise<DeleteRefusalView | null> => {
    const { data, error } = await supabase.functions.invoke("delete-account").catch(() => ({ data: null, error: true }));
    if (!error && (data as { success?: boolean })?.success) {
      await signOut();
      navigate("/");
      return null;
    }
    let refusal: DeleteRefusal = null;
    try {
      const ctx = (error as { context?: { clone?: () => { json: () => Promise<unknown> } } } | null)?.context;
      refusal = ((await ctx?.clone?.().json()) as DeleteRefusal) ?? null;
    } catch { /* body unreadable */ }
    return deleteRefusalView(refusal);
  };

  const { view, onLinkClick } = useAccountView(!loading && !!session, !fetching);

  // THE FIRST PAINT IS THE PAGE (acct round 3, X17): the header, the views and
  // a named loading state in the same frame, not a bare spinner that the
  // whole layout then drops in around.
  if (loading || !session) {
    return (
      <div className="min-h-screen bg-background flex flex-col">
        <Header />
        <main className="flex-1 container max-w-3xl pt-16 pb-16">
          <div className="pt-3 mb-2 flex items-center gap-2 text-sm text-muted-foreground" role="status" aria-live="polite" data-account-opening>
            <Loader2 className="w-4 h-4 animate-spin text-primary" aria-hidden="true" />
            {t("accountView.opening", "Opening your account…")}
          </div>
          <AccountNav view={view} />
          <ViewSkeleton view={view} />
        </main>
      </div>
    );
  }

  const latest = scans[0] ?? null;
  /** Copies the document saved with a version; with no clipboard it is shown, selected, to copy by hand. */
  const copyVersion = (s: UserScan, where: "latest" | "history") => (
    <button
      type="button"
      onClick={(e) => {
        e.preventDefault();
        const text = s.resume_text!;
        void copyOrFallback(text,
          t("accountPage.copiedVersion", "Copied: the exact document you saved with this version."),
          t("accountView.followUpCopyFailed", "Couldn't copy — select and copy manually."),
        ).then((ok) => setCopyFallback(ok ? null : { key: `${where}:${s.id}`, text }));
      }}
      className="text-[11px] text-primary shrink-0 hover:underline"
      title={t("accountPage.copyTitle", "You saved the document with this version: copy its text")}
    >
      📄 {t("accountPage.copy", "copy")}
    </button>
  );
  const latestFixPlan = scans.find(s => s.fix_plan && s.fix_plan.length > 0);
  const doneFixes = latestFixPlan?.fix_plan?.filter(f => f.done).length ?? 0;

  const compareScans = compareIds
    .map(id => scans.find(s => s.id === id))
    .filter((s): s is UserScan => !!s)
    .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());

  const toggleCompare = (id: string) => {
    setCompareIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev.slice(-1), id]);
  };

  // Score-over-time chart (oldest → newest)
  const chartScans = [...scans].reverse();
  const W = 560, H = 120;
  const points = chartScans.map((s, i) => {
    const x = chartScans.length > 1 ? (i / (chartScans.length - 1)) * (W - 20) + 10 : W / 2;
    const y = H - 12 - (s.ats_score / 100) * (H - 28);
    return { x, y, score: s.ats_score };
  });

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <Header />
      <main className="flex-1 container max-w-3xl pt-16 pb-16" onClick={onLinkClick}>
        {/* Identity */}
        {/* A HEADING THAT SAYS WHAT THE PAGE IS (acct round 7, X13): the h1
            was the email address and Sign out sat in the corner. The address
            is said quietly; Sign out lives in Settings, full width on a phone. */}
        <div className="mb-2 pt-3">
          {/* THE H1 SAYS WHAT IS WAITING (round 11, X13): the Do next items, as many as Today lists; "Your job search" when nothing is. */}
          <h1 className="text-2xl font-semibold tracking-[-0.02em] text-foreground" data-account-h1>
            {doNext.length === 0
              ? t("accountView.pageTitle", "Your job search")
              : view === "today"
                ? t("accountView.pageTitleToDo", { count: doNext.length, defaultValue: doNext.length === 1 ? "1 thing to do today" : "{{count}} things to do today" })
                : <Link to={accountViewHref("today")} className="hover:underline">{t("accountView.pageTitleToDo", { count: doNext.length, defaultValue: doNext.length === 1 ? "1 thing to do today" : "{{count}} things to do today" })}</Link>}
          </h1>
          <p className="text-xs text-muted-foreground truncate" data-account-identity>
            {user?.email ? <span>{user.email} · </span> : null}
            {t("accountPage.memberSince", "Member since {{when}}", { when: user?.created_at ? fmtDate(user.created_at, { lng }) : t("accountPage.memberToday", "today") })}
          </p>
        </div>

        <AccountNav view={view} />
        {applyReturn.asking && <DidYouApplyPrompt job={applyReturn.asking} onYes={() => answerApplied(applyReturn.asking as ApplyOpen)} onClose={applyReturn.close} />}
        {trackerFailed && (
          <div className="rounded-2xl border border-destructive/30 bg-destructive/[0.03] p-4 mb-6 flex flex-wrap items-center gap-3" role="alert" data-tracker-load-failed>
            <p className="text-sm text-foreground flex-1 min-w-0">{t("accountView.trackerLoadFailed", "We couldn't load your scans and applications. Nothing is lost.")}</p>
            <button type="button" onClick={() => void loadAll()} className="px-3.5 py-2 rounded-lg border border-border text-xs font-semibold text-foreground hover:bg-secondary/40">
              {t("accountView.trackerRetry", "Try again")}
            </button>
          </div>
        )}
        {profileFailed && !trackerFailed && (
          <div className="rounded-2xl border border-destructive/30 bg-destructive/[0.03] p-4 mb-6 flex flex-wrap items-center gap-3" role="alert" data-profile-load-failed>
            <p className="text-sm text-foreground flex-1 min-w-0">{t("accountView.profileLoadFailed", "We couldn't load your matching résumé and target score. Nothing is lost.")}</p>
            <button type="button" onClick={() => void loadAll()} className="px-3.5 py-2 rounded-lg border border-border text-xs font-semibold text-foreground hover:bg-secondary/40">
              {t("accountView.trackerRetry", "Try again")}
            </button>
          </div>
        )}
        {/* FOUR VIEWS (2026-12-21; lib/account-views). The page was one scroll of
            twenty-five cards with the tracker 1,354 pixels down. Each card sits
            in the view of the question it answers, and renders only when it has
            something to say. */}
        <AccountView name="today" current={view}>{() => (<>
        <div id="hq" className="scroll-mt-28" />
        {/* Named, at the cards' own size, while the tracker and profile reads run (X1, X17). */}
        {fetching && !trackerFailed && (
          <div role="status" aria-live="polite" data-today-loading>
            <p className="flex items-center gap-2 text-xs text-muted-foreground mb-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              {t("accountView.todayLoading", "Loading your jobs and tracker…")}
            </p>
            <TodaySkeleton />
          </div>
        )}
        {/* ACC3: ONE synthesized "what should I do right now" — interviews
            first, then quiet applications, then aging saved jobs. Rendered
            only when the pipeline actually needs something. */}
        {doNext.length > 0 && (
          <div className="rounded-2xl border border-primary/30 bg-primary/5 p-4 mb-4">
            <p className="text-[11px] font-semibold text-primary uppercase tracking-wide mb-2">{t("accountPage.doNext", "Do next")}</p>
            <ul className="space-y-2">
              {doNext.map(({ kind, app, n }) => (
                <li key={`${kind}-${app.id}`} className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-foreground">
                  {kind === "interview" && (
                    <span>
                      {!app.role?.trim()
                        ? (n === 0
                          ? t("accountView.doInterviewTodayNoRole", "Interview with {{company}} today", { company: app.company })
                          : t("accountView.doInterviewInNoRole", { count: n, company: app.company, defaultValue: n === 1 ? "Interview with {{company}} tomorrow" : "Interview with {{company}} in {{count}} days" }))
                        : n === 0
                        ? t("accountPage.doInterviewToday", "Interview with {{company}} today — {{role}}", { company: app.company, role: app.role })
                        : t("accountView.doInterviewIn", { count: n, company: app.company, role: app.role, defaultValue: n === 1 ? "Interview with {{company}} tomorrow — {{role}}" : "Interview with {{company}} in {{count}} days — {{role}}" })}
                      <span className="text-xs font-semibold text-primary"> · {interviewLabel(app.interview_at, lng)}</span>
                    </span>
                  )}
                  {/* One tap to the row's prep sheet, as the Upcoming interviews card has (r6 #11). */}
                  {/* Only for a row the page holds: the prep sheet lives on the row (review of round 3). */}
                  {kind === "interview" && app.status === "interviewing" && pageIds.has(app.id) && (
                    <a
                      href={`#${prepAnchorId(app.id)}`}
                      onClick={() => window.dispatchEvent(new CustomEvent(OPEN_PREP_EVENT, { detail: app.id }))}
                      aria-label={t("accountTools.ivCalPrepFor", "Open the interview prep sheet for {{company}}", { company: app.company })}
                      className="inline-flex items-center coarse:min-h-11 text-xs text-primary border border-primary/40 rounded-full px-2 py-0.5 coarse:px-3 hover:bg-primary/10"
                      data-do-prep={app.id}
                    >
                      {t("accountTools.ivCalPrep", "Prep sheet")}
                    </a>
                  )}
                  {kind === "undated" && (
                    <>
                      <span>{t("accountView.doInterviewNoDate", "{{company}} is at Interviewing: when is the interview?", { company: app.company })}</span>
                      {pageIds.has(app.id) && <a
                        href="#pipeline"
                        onClick={() => { setAskInterview(app.id); setJustAdded(app.id); }}
                        className="inline-flex items-center coarse:min-h-11 text-xs text-primary border border-primary/40 rounded-full px-2 py-0.5 coarse:px-3 hover:bg-primary/10"
                        data-do-interview-date={app.id}
                      >
                        {t("accountView.doAddInterviewDate", "Add the date")}
                      </a>}
                    </>
                  )}
                  {kind === "ready" && (
                    <>
                      <span>{app.role?.trim()
                        ? t("accountView.doReady", "Ready to apply: {{role}} at {{company}}. The posting, your résumé and the fit are done.", { company: app.company, role: app.role })
                        : t("accountView.doReadyNoRole", "Ready to apply: {{company}}. The posting, your résumé and the fit are done.", { company: app.company })}</span>
                      {app.apply_url ? (
                        <a href={app.apply_url} target="_blank" rel="noopener noreferrer" onClick={() => applyReturn.arm({ rowId: app.id, jobId: app.job_id, company: app.company, title: app.role ?? "", applyUrl: app.apply_url as string })} className="inline-flex items-center coarse:min-h-11 text-xs text-primary border border-primary/40 rounded-full px-2 py-0.5 coarse:px-3 hover:bg-primary/10" data-track="account-do-next-ready-apply" data-do-ready={app.id}>
                          {t("accountPage.doApplyNow", "Apply now")}
                        </a>
                      ) : (
                        <button type="button" onClick={() => void moveRow(app, "applied")} className="inline-flex items-center coarse:min-h-11 text-xs text-primary border border-primary/40 rounded-full px-2 py-0.5 coarse:px-3 hover:bg-primary/10" data-track="account-do-next-ready-mark-applied" data-do-ready={app.id}>
                          {t("accountView.readyDoMarkApplied", "I applied: mark it")}
                        </button>
                      )}
                    </>
                  )}
                  {kind === "followup" && (
                    <>
                      <span>{app.role?.trim()
                        ? t("accountPage.doFollowUp", "{{company}} has been quiet for {{n}} days — a short follow-up on “{{role}}” keeps it warm", { company: app.company, role: app.role, n })
                        : t("accountView.doFollowUpNoRole", "{{company}} has been quiet for {{n}} days — a short follow-up keeps your application warm", { company: app.company, n })}</span>
                      <button
                        type="button"
                        className="text-xs text-primary border border-primary/40 rounded-full px-2 py-0.5 hover:bg-primary/10"
                        onClick={() => {
                          /* Grounded in stored fields only — company, role,
                             and the day applied (never the last stage change),
                             left out when the row has none; nothing invented
                             (2026-07-25 audit upgrade). */
                          const when = app.applied_at ? fmtDate(app.applied_at, { lng }) : "";
                          // The recruiter by name when the row's notes name them (round 12, lib/follow-up-queue).
                          const { draft } = namedFollowUpDraft((k, d, o) => t(k, d, o) as string, app,
    when ? t("accountView.followUpWhen", " on {{date}}", { date: when }) : "");
                          // No clipboard threw before the failure toast (r3 #8): the draft is shown, selected.
                          void copyOrFallback(draft,
                            t("accountView.followUpCopied", "Follow-up draft copied — paste it into your email."),
                            t("accountView.followUpCopyFailed", "Couldn't copy — select and copy manually."),
                          ).then((ok) => setCopyFallback(ok ? null : { key: `follow-up:${app.id}`, text: draft }));
                        }}
                      >
                        {t("accountView.draftFollowUp", "Copy follow-up draft")}
                      </button>
                      <button
                        type="button"
                        className="text-xs text-primary border border-primary/40 rounded-full px-2 py-0.5 hover:bg-primary/10"
                        onClick={() => markFollowedUp(app.id)}
                      >
                        {t("accountPage.markFollowedUp", "Mark followed up")}
                      </button>
                      {noResponseDue(app) && (
                        <button type="button" className="text-xs text-muted-foreground border border-border rounded-full px-2 py-0.5 hover:text-foreground" onClick={() => void markNoResponse(app)}>
                          {t("accountView.markNoResponse", "Mark no response")}
                        </button>
                      )}
                    </>
                  )}
                  {copyFallback?.key === `follow-up:${app.id}` && <CopyFallback text={copyFallback.text} onClose={() => setCopyFallback(null)} />}
                  {kind === "saved" && (
                    <>
                      <span>{app.role?.trim()
                        ? t("accountPage.doSaved", "Saved {{n}} days ago and not applied yet: {{role}} at {{company}}", { company: app.company, role: app.role, n })
                        : t("accountView.doSavedNoRole", "Saved {{n}} days ago and not applied yet: {{company}}", { company: app.company, n })}</span>
                      {app.apply_url && (
                        <a href={app.apply_url} target="_blank" rel="noopener noreferrer" onClick={() => applyReturn.arm({ rowId: app.id, jobId: app.job_id, company: app.company, title: app.role ?? "", applyUrl: app.apply_url as string })} className="inline-flex items-center coarse:min-h-11 text-xs text-primary border border-primary/40 rounded-full px-2 py-0.5 coarse:px-3 hover:bg-primary/10">
                          {t("accountPage.doApplyNow", "Apply now")}
                        </a>
                      )}
                      <button type="button" className="text-xs text-muted-foreground border border-border rounded-full px-2 py-0.5 hover:text-foreground" onClick={() => deleteApplication(app.id, "notInterested")}>
                        {t("accountView.notInterested", "Not interested")}
                      </button>
                    </>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
        {remindersOn && (
          <AccountCardBoundary name="reminders">
            <RemindersCard rows={reminderList} onPage={pageIds} failed={remindersFailed}
              onDone={(id) => void setReminder(id, null)} onSnooze={(id) => void setReminder(id, dayFromToday(7))} />
          </AccountCardBoundary>
        )}
        <AccountCardBoundary name="interviews"><InterviewsHub applications={pipelineRows} shownAbove={interviewsAbove} onPage={pageIds} /></AccountCardBoundary>
        <AccountCardBoundary name="follow-up-queue"><FollowUpQueue rows={pipelineRows} shownAbove={followUpsAbove} onMarked={markFollowedUp} /></AccountCardBoundary>
        {/* First-visit activation checklist — an empty dashboard should feel
            like a starting line, not a broken page */}
        {showWelcome && (
          <div className="rounded-2xl border border-primary/25 bg-gradient-to-br from-primary/10 to-transparent p-6 mb-6">
            {/* JOB-FIRST (owner 2026-12-19, "create a optimal experience"): a new
                account's first card led with a score and a target; the product
                is finding a job, so the steps are the job loop, each with its
                live state, and the scan is the second way in. */}
            <h2 className="text-lg font-bold text-foreground mb-1">{t("accountView.welcomeJobs", "Welcome! Let's find jobs you can get")}</h2>
            {/* UPLOAD FIRST (acct round 4, X2): most people have a file, not
                text, so the file is the filled main button and the paste box is
                the second way in. The card asks for the résumé and nothing else:
                once there is one it goes, and Jobs for you is the next step. */}
            <p className="text-sm text-muted-foreground mb-4">{t("accountView.welcomeUploadSub", "Add your résumé and we'll show live jobs that fit it, right here. Free.")}</p>
            <div className="mb-4" data-testid="welcome-resume">
              <div className="flex flex-wrap items-center gap-3" data-testid="welcome-upload">
                {welcomeImport.button}
              </div>
              {welcomeImport.panel}
              <label htmlFor="welcome-resume-text" className="block text-sm font-semibold text-foreground mt-5 mb-1.5">
                {t("accountView.welcomeResumeLabel", "Paste your résumé to see jobs that fit it")}
              </label>
              <p id="welcome-resume-hint" className="text-xs text-muted-foreground mb-1.5">{t("accountView.welcomeResumePlaceholder", "Paste the whole résumé: your job titles, dates, skills and where you live.")}</p>
              <textarea
                id="welcome-resume-text"
                aria-describedby={welcomeDraft.trim() && welcomeShort ? "welcome-resume-hint welcome-resume-short" : "welcome-resume-hint"}
                value={welcomeDraft}
                onChange={(e) => setWelcomeDraft(e.target.value)}
                rows={5}
                className="w-full px-3 py-2 rounded-xl bg-background border border-border text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40 coarse:text-base"
              />
              {/* Never a silent disabled button: once something is typed, the
                  line says what is missing and how far there is to go. */}
              {welcomeDraft.trim() !== "" && welcomeShort && (
                <p id="welcome-resume-short" className="text-xs text-muted-foreground mt-1" aria-live="polite" data-testid="welcome-short-hint">
                  {t("accountView.welcomeShortHint", "Add a little more so we can match you: your job titles and skills ({{have}} of {{need}} characters).", { have: fmtCount(welcomeLength, { lng }), need: fmtCount(MIN_RESUME_CHARS, { lng }) })}
                </p>
              )}
              <div className="flex flex-wrap items-center gap-3 mt-2">
                <button
                  type="button"
                  onClick={() => void showMyJobs()}
                  disabled={welcomeShort || welcomeSaving}
                  data-testid="welcome-show-jobs"
                  className="px-5 py-2.5 rounded-xl border border-primary/40 bg-background text-primary text-sm font-semibold hover:bg-primary/10 transition-colors disabled:opacity-50"
                >
                  {welcomeSaving ? t("accountView.welcomeShowJobsSaving", "Finding jobs…") : t("accountView.welcomeShowJobs", "Show my jobs")}
                </button>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
              <Link to="/jobs" className="font-medium text-primary hover:underline">
                {t("accountView.welcomeJobsCta", "Browse live jobs →")}
              </Link>
              <Link to="/resume-checker#upload" className="font-medium text-primary hover:underline">
                {t("accountView.welcomeJobsScan", "Scan my résumé free")}
              </Link>
            </div>
          </div>
        )}

        {/* Postings saved on the job board while signed out, on this
            device: asked here too, so the move does not need a board visit
            (review L4). */}
        {user && <DeviceSavesPrompt className="mb-4" onMoved={() => void loadAll()} />}
        {user && localOffer && (
          <AccountCardBoundary name="local-history"><LocalHistoryOffer
            db={supabase as unknown as { from: (t: string) => any }}
            userId={user.id}
            offeredScans={localOffer.scans}
            offeredResume={localOffer.resume}
            mapRow={mapScanRow}
            onScans={setScans}
          /></AccountCardBoundary>
        )}
        {/* JOBS FOR YOU: live postings for the matching résumé, in its place,
            fit-ranked, each one click from the tracker. Waits for the first
            load so a résumé still loading never reads as "add one". */}
        {/* A failed read is not "add a résumé" (debug D): with no text and a
            failed read the card waits for Try again. */}
        {user && !fetching && (gapResume || (!showWelcome && !trackerFailed && !profileFailed)) && (
          <AccountCardBoundary name="jobs-for-you"><JobsForYouCard
            userId={user.id}
            resumeText={gapResume}
            industry={matchIndustry}
            trackedJobIds={trackedJobIds}
            onTracked={onJobTracked}
            onUntracked={onJobUntracked}
            onViewTracked={viewTrackedRow}
            onApplyOpen={applyReturn.arm}
            onRole={setResumeRole}
          /></AccountCardBoundary>
        )}
        {/* LATE CARDS GO UNDER THE JOBS (acct round 4, X12): saved-search news
            and closed-job replacements each wait on their own reads and appear
            only with something to say; above Jobs for you they pushed its rows
            and Save buttons down after the person had started reading. */}
        {user && <AccountCardBoundary name="search-news" quiet><SavedSearchNews /></AccountCardBoundary>}
        {(() => {
          // Saved-but-never-applied rows are not "applied jobs" (audit), and a
          // posting that came down and went back up is live again (S14X-201).
          const closed = applications.filter((a) => a.status !== "saved" && trackedPostingState(a) === "came_down");
          const rolesKey = [...new Set(closed.map((a) => a.role).filter(Boolean))].slice(0, 3).join("|");
          const trackedIds = [...trackedJobIds].sort().join("|");
          return <AccountCardBoundary name="closed-replacements"><ClosedReplacementsPanel closedCount={closed.length} rolesKey={rolesKey} excludeKey={trackedIds} userId={user?.id ?? null} onTracked={onJobTracked} onApplyOpen={applyReturn.arm} /></AccountCardBoundary>;
        })()}
          {/* Hidden until the first application: a goal of applications means nothing before one (ease audit 2026-12-19). */}
          {user && applications.some((a) => a.status !== "saved") && <AccountCardBoundary name="weekly-goal"><WeeklyGoal userId={user.id} rows={weekRows} /></AccountCardBoundary>}
          {weekRowsCapped && (
            <p className="text-xs text-muted-foreground -mt-2 mb-3" data-week-capped>
              {t("accountView.weekCountCapped", "This week's count reads the {{n}} newest rows on this page; load older applications to count the rest.", { n: fmtCount(applications.length, { lng }) })}
            </p>
          )}
          {pipelineCapped && (
            <p className="text-xs text-muted-foreground -mt-2 mb-3" role="status" data-pipeline-capped>
              {t("accountView.pipelineCapped", "These counts read your {{n}} newest applications, the tracker's limit. Older ones are not counted.", { n: fmtCount(TRACKER_ROW_CAP, { lng }) })}
            </p>
          )}
        </>)}</AccountView>

        <AccountView name="applications" current={view}>{() => (<>
        <div id="pipeline" className="scroll-mt-28" />
        {/* Old links to the retired agent's sections land on the tracker (U9). */}
        <div id="agent" className="scroll-mt-28" />
        <div id="apply-profile" className="scroll-mt-28" />
        <div className="rounded-2xl border border-border bg-card p-5 mb-6">
          <div className="flex items-center gap-2 mb-3">
            <Briefcase className="w-4 h-4 text-primary" />
            <h2 className="font-semibold text-foreground text-sm">{t("accountPage.tracker", "Application tracker")}</h2>
            {/* No "0 tracked" while the rows are still being read (X7). */}
            {!(fetching && applications.length === 0) && (
              <span className="ml-auto text-xs text-muted-foreground" data-tracked-count>{t("accountPage.tracked", "{{count}} tracked", { count: trackedTotal })}</span>
            )}
          </div>
          {/* The Closing soon strip is cut (2026-12-19): its window was censored for 46 of 47 employers. */}
          <AddApplication onAdd={addApplication} />
          {/* One version is no choice: asked from two. Each listed once, the matching résumé chosen (acct 2026-12-24). */}
          {(() => {
            const versions = olderPinned && !scans.some((s) => s.id === olderPinned.id) ? [...scans, olderPinned] : scans;
            if (versions.length + (defaultVersion ? 0 : 1) < 2) return null;
            return (
            <div className="flex items-center gap-2 mb-3">
              <span className="text-[11px] text-muted-foreground shrink-0">{t("accountPage.versionSent", "Résumé version sent:")}</span>
              <select
                value={newAppScanId === "matching" ? defaultVersion?.id ?? "matching" : newAppScanId}
                onChange={(e) => setNewAppScanId(e.target.value === defaultVersion?.id ? "matching" : e.target.value)}
                className="flex-1 min-w-0 px-2 py-1.5 rounded-lg bg-background border border-border text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40 coarse:text-base"
                aria-label={t("accountPage.versionSentLabel", "Résumé version used for this application")}
              >
                {!defaultVersion && matching.text && (
                  <option value="matching">{t("accountPage.matchingPasted", "Pasted résumé ({{n}} characters)", { n: fmtCount(matching.text.length, { lng }) })}</option>
                )}
                {versions.map((s) => (
                  <option key={s.id} value={s.id}>{t("accountPage.versionOption", "{{name}}, score {{score}}", { name: versionName(s, t, lng), score: s.ats_score })}</option>
                ))}
              </select>
            </div>
            );
          })()}
          {/* The skill-gap list lives once, in GapReport below (ease audit 2026-12-19). */}
          {applications.length === 0 && trackerFailed ? null : applications.length === 0 && fetching ? (
            // Still reading: three rows' worth of grey, never "your tracker is empty" (X7).
            <div role="status" aria-live="polite" data-tracker-loading>
              <span className="sr-only">{t("accountView.trackerLoading", "Loading your applications…")}</span>
              <ul className="space-y-2" aria-hidden="true">
                {[0, 1, 2].map((i) => <li key={i}><Skeleton className="h-14 w-full rounded-xl" /></li>)}
              </ul>
            </div>
          ) : applications.length === 0 ? (
            <div className="text-center py-4">
              {/* Your own matches first, on Today (r6 #3, X7): the board is one tap further. */}
              <Link to="/account#jobs-for-you" className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full border border-primary/40 text-primary hover:bg-primary/10 transition-colors" data-testid="tracker-empty-cta">
                {t("accountView.trackerEmptyMatches", "See your best matches on Today — saving one starts your tracker")}
              </Link>
            </div>
          ) : (
            <>
            <div className="flex flex-wrap items-center gap-1.5 mb-3">
              <button type="button" onClick={() => setAppFilter("")} aria-pressed={activeFilter === ""}
                className={`inline-flex items-center coarse:min-h-11 text-[11px] coarse:text-xs px-2.5 py-1 rounded-full border transition-colors ${activeFilter === "" ? "border-primary bg-primary/10 text-primary font-semibold" : "border-border text-muted-foreground hover:text-foreground"}`}>
                {t("accountPage.laneAll", "All")} {trackedTotal}
              </button>
              {APP_STATUSES.filter((st) => (stageTotals[st] ?? 0) > 0).map((st) => (
                <button key={st} type="button" onClick={() => setAppFilter(activeFilter === st ? "" : st)} aria-pressed={activeFilter === st}
                  className={`inline-flex items-center coarse:min-h-11 text-[11px] coarse:text-xs px-2.5 py-1 rounded-full border transition-colors ${activeFilter === st ? "border-primary bg-primary/10 text-primary font-semibold" : "border-border text-muted-foreground hover:text-foreground"}`}>
                  {t(`accountPage.status.${st}`, st)} {stageTotals[st]}
                </button>
              ))}
            </div>
            {(() => {
              // A STAGE CHIP COUNTS THE WHOLE TRACKER, THE LIST HOLDS THE PAGE
              // (round 3, L3): "Interviewing 8" listed 3 rows and said nothing.
              // Now it says how many of the stage are loaded, beside Load older.
              if (!activeFilter || !appsMore) return null;
              const note = stageLoadedNote(applications.filter((a) => a.status === activeFilter).length, stageTotals[activeFilter] ?? 0);
              if (!note) return null;
              return (
                <p className="mb-2 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground" role="status" data-stage-loaded-note>
                  {t("accountView.trkStageLoaded", "Showing {{loaded}} of {{total}} here. The rest are older:", { loaded: fmtCount(note.loaded, { lng }), total: fmtCount(note.total, { lng }) })}
                  <button type="button" onClick={() => void loadMoreApplications()} disabled={appsLoadingMore} className="inline-flex items-center coarse:min-h-11 rounded-full border border-primary/40 px-2.5 py-0.5 text-primary hover:bg-primary/10 disabled:opacity-50">
                    {t("accountView.trackerLoadMore", "Load older applications")}
                  </button>
                </p>
              );
            })()}
            {(() => {
              // Stage order, closed rows folded (acct round 6, X8); a stage
              // chip shows its rows flat, Rejected and No response included.
              const ordered = orderTrackerRows(applications.filter((a) => !activeFilter || a.status === activeFilter));
              const flat = activeFilter !== "" && CLOSED_STAGES.has(activeFilter);
              const live = flat ? [...ordered.live, ...ordered.closed] : ordered.live;
              const closed = flat ? [] : ordered.closed;
              const groupOpen = closedOpen || (!!justAdded && closed.some((r) => r.id === justAdded));
              // Every closed row the account holds, loaded or not (round 12, r6 #13).
              const closedTotal = activeFilter ? closed.length : Math.max(closed.length, [...CLOSED_STAGES].reduce((n, st) => n + (stageTotals[st] ?? 0), 0));
              // The posting's state in a word or two (X14); the sentence behind it is in Details.
              const postingChip = (a: Application): { label: string; tone: string; unchecked?: boolean } | null => {
                if (!a.job_id) return null;
                const outcome = a.lifecycle_outcome;
                const when = a.posting_closed_at ? fmtDate(a.posting_closed_at, { lng }) || null : null;
                if (outcome === "came_down_relisted") return { label: t("accountView.chipReposted", "Reposted"), tone: "border-warning/40 text-warning" };
                if (outcome === "still_standing") return { label: t("accountView.chipOpen", "● Open"), tone: "border-success/40 text-success" };
                if (outcome === "going_down") return { label: t("accountView.chipGoingDown", "May have closed"), tone: "" };
                if (outcome === "not_observed") return { label: t("accountView.chipOffBoard", "Off the board"), tone: "" };
                if (outcome === "came_down" || a.posting_closed_at) {
                  if (!when) return { label: t("accountView.chipClosed", "Closed"), tone: "" };
                  return a.posting_closed_at_is_observation === true
                    ? { label: t("accountView.chipClosedBy", "Closed · by {{when}}", { when }), tone: "" }
                    : { label: t("accountView.chipClosedOn", "Closed {{when}}", { when }), tone: "" };
                }
                return { label: t("accountView.lifecycleNotChecked", "Not checked yet"), tone: "", unchecked: true };
              };
              const renderRow = (a: Application) => {
                // Every control on the row says which job it is (acct round 6, X11).
                const rowName = a.role?.trim()
                  ? t("accountView.rowName", "{{role}} at {{company}}", { role: a.role.trim(), company: a.company })
                  : a.company;
                const version = a.scan_id ? scans.find(s => s.id === a.scan_id) ?? (olderPinned?.id === a.scan_id ? olderPinned : null) : null;
                // The version sent when it holds its text, else the matching résumé (acct 2026-12-24).
                const rowResume = version?.resume_text ?? gapResume;
                    {/* What ACTUALLY happened to this exact posting, from the
                        closure log — not inferred from when the user last
                        loaded this page. The 'not_observed' branch is the
                        point of the whole thing: on a windowed or capped feed
                        we cannot see a takedown, so we say that instead of
                        inventing a date. */}
                const postingLine = a.job_id ? (() => {
                      const outcome = a.lifecycle_outcome;
                      // DAYS_STANDING IS A LOWER BOUND, AND IT IS WORDED AS ONE.
                      //
                      // get_application_lifecycle computes it as
                      // closed_at − COALESCE(posted_at, first_seen) (and
                      // now() − COALESCE(...) for a live row), so on an undated
                      // ATS the origin is OUR first sighting, not the
                      // employer's post date. A role published on 1 June, first
                      // seen by our crawler on 25 August and taken down on 28
                      // August read as "after 3 days posted" — our discovery
                      // time published as the employer's date, per role, which
                      // is the 2.8-day-median incident at row granularity.
                      //
                      // first_seen can only ever be at or after the true post
                      // date, so the number is always a floor on the true
                      // tenure and never an overstatement. Until the RPC
                      // returns the origin basis (it needs a `dated` column
                      // before this page can distinguish the two cases), the
                      // honest rendering is the floor, said as a floor.
                      const days = typeof a.days_standing === "number" ? Math.round(a.days_standing) : null;
                      const when = a.posting_closed_at ? fmtDate(a.posting_closed_at, { lng }) || null : null;
                      // THE DATE IS A CEILING TOO, ON THE ROWS WHERE IT IS ONE.
                      //
                      // The floor wording above covers days_standing and the
                      // first version of this fix stopped there -- the RPC
                      // nulled days_standing for a lap_backfill closure and
                      // returned its closed_at unchanged, so the page went on
                      // printing "Came down on 9/20/2026" for a role that came
                      // down around 25 August. The date is the more prominent
                      // half of that sentence and it was the half we could not
                      // know. closed_at_is_observation says which rows those
                      // are: the day we could finally SEE the takedown, late by
                      // an unknown amount up to the freshness window and never
                      // early, so "on or before" is exactly true.
                      const lateDate = a.posting_closed_at_is_observation === true;
                      if (outcome === "came_down_relisted" && when && lateDate) {
                        return (
                          <p className="text-[11px] text-warning/90 mt-0.5">
                            {t("accountPage.lifecycleRelistedLate", "⟳ Came down on or before {{when}} — the board it is on is only re-read in full every so often, so we saw it late. The same role went back up since.", { when })}
                          </p>
                        );
                      }
                      if (outcome === "came_down" && when && lateDate) {
                        return (
                          <p className="text-[11px] text-muted-foreground/80 mt-0.5">
                            {t("accountPage.lifecycleCameDownLate", "⚠ Came down on or before {{when}} — the board it is on is only re-read in full every so often, so we saw it late and cannot date it more closely. It has not reappeared.", { when })}
                          </p>
                        );
                      }
                      // A closure we measured but deliberately did not persist
                      // (the loader refuses to write a late date to a column it
                      // can never rewrite), reloaded in a later session. The
                      // outcome is still true; only the date is gone.
                      if ((outcome === "came_down" || outcome === "came_down_relisted") && !when) {
                        return (
                          <p className="text-[11px] text-muted-foreground/80 mt-0.5">
                            {t("accountPage.lifecycleCameDownUndated", "⚠ This posting came down. We saw it late enough that we will not put a date on it.")}
                          </p>
                        );
                      }
                      if (outcome === "came_down_relisted" && when) {
                        return (
                          <p className="text-[11px] text-warning/90 mt-0.5">
                            {t("accountPage.lifecycleRelisted", "⟳ Came down {{when}}{{stood}} — and the same role went back up since.", {
                              when, stood: days != null ? t("accountPage.lifecycleStood", ", after at least {{d}} days posted", { d: days }) : "",
                            })}
                          </p>
                        );
                      }
                      if (outcome === "came_down" && when) {
                        return (
                          <p className="text-[11px] text-muted-foreground/80 mt-0.5">
                            {t("accountPage.lifecycleCameDown", "⚠ Came down on {{when}}{{stood}}. It has not reappeared.", {
                              when, stood: days != null ? t("accountPage.lifecycleStood", ", after at least {{d}} days posted", { d: days }) : "",
                            })}
                          </p>
                        );
                      }
                      // Stamped missing on our last read and not yet closed
                      // (L11-08): neither "still posted" nor a date.
                      if (outcome === "going_down") {
                        return (
                          <p className="text-[11px] text-muted-foreground/70 mt-0.5">
                            {t("accountPage.lifecycleGoingDown")}
                          </p>
                        );
                      }
                      if (outcome === "not_observed") {
                        return (
                          <p className="text-[11px] text-muted-foreground/70 mt-0.5">
                            {t("accountPage.lifecycleUnobserved", "This posting is no longer on the board, but we never saw it come down — so we won't guess a date.")}
                          </p>
                        );
                      }
                      if (outcome === "still_standing") {
                        return (
                          <p className="text-[11px] text-success/80 mt-0.5">
                            {days != null
                              ? t("accountPage.lifecycleStanding", "● Still posted — {{d}}+ days", { d: days })
                              : t("accountView.postingOpen", "● Posting still open")}
                          </p>
                        );
                      }
                      // No answer for this row (S14X-203): the read failed, the
                      // day's allowance ran out, or it has not landed yet. Not
                      // an answer is not "still open".
                      // Said once, by the strip's chip (X14).
                      if (!a.posting_closed_at) return null;
                      return (
                        <p className="text-[11px] text-muted-foreground/80 mt-0.5">
                          {t("accountPage.lifecycleCameDownBare", "⚠ Came down on {{when}}.", { when })}
                        </p>
                      );
                    })() : null;
                // THE ROW AT A GLANCE (X14, acct round 8): short chips on the
                // strip, the stage's own date first ("Saved 12 Dec" never reads
                // as an application date), then the posting, the fit and a
                // follow-up. The posting's full, honest sentence is the first
                // line of Details.
                const chip = postingChip(a);
                const tier = fitTier(typeof a.fit_pct === "number" ? a.fit_pct : null);
                const followUpDue = needsFollowUp(a);
                const followedUp = !followUpDue && a.status === "applied" && a.followed_up_at && daysQuiet(a) < QUIET_NUDGE_DAYS ? a.followed_up_at : null;
                return (
                <div key={a.id} id={`app-row-${a.id}`} data-just-added={justAdded === a.id ? "" : undefined} className={`border rounded-lg px-3 py-2 scroll-mt-28 transition-shadow ${justAdded === a.id ? "border-primary ring-2 ring-primary/40" : "border-border/50"}`}>
                  {/* Wraps at 360px: the controls drop under the name instead of squeezing it (ease audit 2026-12-19). */}
                  <div className="flex flex-wrap items-center gap-2" data-testid="tracker-row-strip">
                  <div className="flex-1 min-w-[12rem]">
                    <p className="text-sm font-medium text-foreground truncate">{a.company}{a.role ? <span className="text-muted-foreground font-normal"> · {a.role}</span> : null}</p>
                    <ul className="mt-0.5 flex flex-wrap items-center gap-1" data-row-chips>
                      {a.applied_at && (
                        <li className={CHIP} data-chip="date">
                          {a.status === "saved"
                            ? t("accountView.chipSaved", "Saved {{date}}", { date: fmtDate(a.applied_at, { lng }) })
                            : t("accountView.chipApplied", "Applied {{date}}", { date: fmtDate(a.applied_at, { lng }) })}
                        </li>
                      )}
                      {chip && <li className={`${CHIP} ${chip.tone}`} data-chip="posting" data-lifecycle-unchecked={chip.unchecked ? "" : undefined}>{chip.label}</li>}
                      {tier && (
                        <li className={`${CHIP} ${tier === "strong" ? "border-success/40 text-success" : tier === "possible" ? "border-warning/40 text-warning" : ""}`} data-chip="fit">
                          {tier === "strong" ? t("accountPage.acStrong", "Strong match") : tier === "possible" ? t("accountPage.acPossible", "Possible match") : t("accountPage.acStretch", "Stretch")}
                        </li>
                      )}
                      {/* No "Follow-up due" chip (r8 #15): FollowUpNudge right under the strip says it, with the days, beside its buttons. */}
                      {followedUp && <li className={CHIP} data-chip="followed-up">{t("accountView.chipFollowedUp", "Followed up {{date}}", { date: fmtDate(followedUp, { lng }) })}</li>}
                    </ul>
                    {/* INTERVIEW PREP: renders only for rows at Interviewing. */}
                    <InterviewPrepPanel app={a} resumeText={gapResume} intel={trackerIntel} onPosting={(text) => savePosting(a, text)} />
                    {/* KNOW YOUR NUMBER: stated pay for this role and place, for rows at Offer (preview at Interviewing). */}
                    {user && <NegotiationPanel app={a} userId={user.id} resumeText={gapResume} onPosting={(text) => savePosting(a, text)} />}
                    <AccountCardBoundary name="row-nudge" quiet><FollowUpNudge app={a} onMarked={markFollowedUp} /></AccountCardBoundary>
                    {/* READY TO APPLY (round 11): a Saved row's short to-do, one tap for the next step. Not on a posting that came down. */}
                    {a.status === "saved" && !POSTING_GONE.has(trackedPostingState(a)) && (
                      <AccountCardBoundary name="row-ready" quiet>
                        <ApplyReadyLine
                          rowId={a.id}
                          row={a}
                          hasResume={!!rowResume}
                          kitOffered={pro.active}
                          checking={fittingNow.has(a.id)}
                          applyUrl={a.apply_url}
                          onPaste={() => openRowFit(a)}
                          onCheckFit={() => { if (a.job_posting && rowResume) fitRowNow(a, a.job_posting, rowResume, true); else openRowFit(a); }}
                          onKit={() => openRowDetails(a)}
                          onApplyOpen={() => applyReturn.arm({ rowId: a.id, jobId: a.job_id ?? null, company: a.company, title: a.role ?? "", applyUrl: a.apply_url as string })}
                          onMarkApplied={() => void moveRow(a, "applied")}
                        />
                      </AccountCardBoundary>
                    )}
                    {/* Interview date: only meaningful at the interviewing/offer
                        stages; feeds the Do-next strip's upcoming entries. */}
                    {askInterview === a.id && a.status === "interviewing" && (
                      /* The day AND the time of day in the ask (round 12): it saved on the day's
                         change and closed, and the time box only appeared on the row after. Now
                         Save sends both; the time stays optional. */
                      <form
                        className="mt-1.5 rounded-lg border border-primary/40 bg-primary/5 p-2"
                        role="group"
                        aria-labelledby={`iv-ask-${a.id}-q`}
                        data-testid="interview-ask"
                        onSubmit={(e) => {
                          e.preventDefault();
                          const f = e.currentTarget.elements as unknown as Record<string, HTMLInputElement | undefined>;
                          void answerInterview(a, f[`iv-ask-${a.id}`]?.value ?? "", f[`iv-ask-time-${a.id}`]?.value ?? "");
                        }}
                      >
                        <label id={`iv-ask-${a.id}-q`} htmlFor={`iv-ask-${a.id}`} className="block text-sm font-medium text-foreground">
                          {t("accountView.ivAskQ", "When is the interview with {{company}}?", { company: a.company })}
                        </label>
                        <div className="mt-1.5 flex flex-wrap items-center gap-2">
                          <input
                            id={`iv-ask-${a.id}`}
                            name={`iv-ask-${a.id}`}
                            type="date"
                            required
                            autoFocus
                            className="min-h-11 rounded-lg border border-border bg-background px-3 text-base text-foreground"
                          />
                          <label htmlFor={`iv-ask-time-${a.id}`} className="text-sm text-foreground">{t("accountView.ivAskTime", "Time (optional)")}</label>
                          <input
                            id={`iv-ask-time-${a.id}`}
                            name={`iv-ask-time-${a.id}`}
                            type="time"
                            className="min-h-11 rounded-lg border border-border bg-background px-3 text-base text-foreground"
                          />
                          <button type="submit" className="min-h-11 rounded-lg bg-primary px-3 text-sm font-semibold text-primary-foreground hover:bg-primary/90" data-track="account-interview-ask-save">
                            {t("accountView.ivAskSave", "Save")}
                          </button>
                          <button type="button" onClick={() => setAskInterview(null)} className="min-h-11 px-3 text-sm text-muted-foreground hover:text-foreground" data-track="account-interview-ask-skip">
                            {t("accountView.ivAskSkip", "Skip")}
                          </button>
                        </div>
                        <p className="mt-1 text-[11px] text-muted-foreground">{t("accountView.ivAskWhy", "The date puts it on Today's Do next and in this row's interview prep.")}</p>
                      </form>
                    )}
                    {(a.status === "interviewing" || a.status === "offer") && askInterview !== a.id && (
                      <p className="text-xs text-muted-foreground mt-1 flex flex-wrap items-center gap-1.5">
                        <label htmlFor={`iv-${a.id}`}>{t("accountPage.interviewOn", "Interview date:")}</label>
                        <input
                          id={`iv-${a.id}`}
                          type="date"
                          value={interviewLocalDay(a.interview_at) ?? ""}
                          onChange={(e) => void setInterviewDate(a.id, interviewValue(e.target.value, interviewLocalTime(a.interview_at)) ?? "")}
                          aria-label={t("accountView.ivDateFor", "Interview date for {{name}}", { name: rowName })}
                          className="bg-background border border-border/60 rounded px-2 py-1 text-sm text-foreground coarse:min-h-11 coarse:text-base"
                        />
                        {/* THE TIME OF DAY (round 11, r6 #2): optional; kept as the local instant, read in local time everywhere (lib/interview-time). */}
                        {a.interview_at && (
                          <>
                            <label htmlFor={`iv-time-${a.id}`}>{t("accountView.ivTimeLabel", "Time:")}</label>
                            <input
                              id={`iv-time-${a.id}`}
                              type="time"
                              value={interviewLocalTime(a.interview_at)}
                              onChange={(e) => void setInterviewDate(a.id, interviewValue(interviewLocalDay(a.interview_at) ?? "", e.target.value) ?? "")}
                              aria-label={t("accountView.ivTimeFor", "Time of the interview for {{name}}", { name: rowName })}
                              className="bg-background border border-border/60 rounded px-2 py-1 text-sm text-foreground coarse:min-h-11 coarse:text-base"
                            />
                          </>
                        )}
                      </p>
                    )}
                    {a.status === "interviewing" && a.interview_at
                      && (interviewHasTime(a.interview_at) ? interviewSortMs(a.interview_at) < Date.now() : interviewDayMs(a.interview_at) < Date.now() - 86_400_000) && (
                      /* The interview date has passed — one tap records the
                         outcome, which is what feeds every analytics widget
                         (2026-07-25 audit upgrade). Rejected keeps the
                         interview in the stats via interview_at. */
                      <p className="text-[11px] mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1">
                        <span className="text-muted-foreground">{t("accountView.ivOutcomeQ", "How did the interview go?")}</span>
                        <button onClick={() => void updateAppStatus(a.id, "offer")} className="text-success font-medium hover:underline">
                          {t("accountView.ivOutcomeOffer", "Got an offer")}
                        </button>
                        <button onClick={() => void moveRow(a, "rejected")} className="text-muted-foreground hover:underline">
                          {t("accountView.ivOutcomeNo", "No offer")}
                        </button>
                      </p>
                    )}
                  </div>
                  {a.apply_url && (
                    <a
                      href={a.apply_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={t("accountView.openPostingFor", "Open the posting for {{name}}", { name: rowName })}
                      onClick={() => { if (a.status === "saved") applyReturn.arm({ rowId: a.id, jobId: a.job_id ?? null, company: a.company, title: a.role ?? "", applyUrl: a.apply_url as string }); }}
                      className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-muted-foreground hover:text-primary shrink-0"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                  {NEXT_STATUS[a.status] && (
                    <button
                      type="button"
                      onClick={() => void moveRow(a, NEXT_STATUS[a.status])}
                      title={t("accountPage.advanceTip", "Advance to {{stage}}", { stage: t(`accountPage.status.${NEXT_STATUS[a.status]}`, NEXT_STATUS[a.status]) })}
                      aria-label={t("accountView.moveRowTo", "Move {{name}} to {{stage}}", { name: rowName, stage: t(`accountPage.status.${NEXT_STATUS[a.status]}`, NEXT_STATUS[a.status]) })}
                      className="inline-flex min-h-11 items-center text-xs px-3 py-1 rounded-full border border-border text-muted-foreground hover:text-primary hover:border-primary/50 shrink-0 transition-colors"
                    >
                      ➜ {t(`accountPage.status.${NEXT_STATUS[a.status]}`, NEXT_STATUS[a.status])}
                    </button>
                  )}
                  <select
                    value={a.status}
                    onChange={(e) => void moveRow(a, e.target.value)}
                    className={`min-h-11 coarse:text-base text-xs px-3 py-1 rounded-full border-0 font-semibold cursor-pointer ${STATUS_STYLES[a.status] ?? STATUS_STYLES.applied}`}
                    aria-label={t("accountView.statusFor", "Status for {{name}}", { name: rowName })}
                  >
                    {APP_STATUSES.map(st => <option key={st} value={st}>{t(`accountPage.status.${st}`, st)}</option>)}
                  </select>
                  </div>
                  {/* FOLLOW THE EMPLOYER, ON THE ROW ITSELF (acct round 2): it sat inside
                      the collapsed Details, the only place on the page to follow from. */}
                  {user && <AccountCardBoundary name="row-follow" quiet><FollowButton userId={user.id} token={employerToken(a.job_id)} company={a.company} compact /></AccountCardBoundary>}
                  {/* REMIND ME (round 3, F1): shown once the reminder column exists (the row read carries the key). */}
                  {hasReminderColumn(a) && (
                    <AccountCardBoundary name="row-reminder" quiet>
                      <RowReminder rowName={rowName} remindOn={a.remind_on} onSet={(day) => setReminder(a.id, day)} />
                    </AccountCardBoundary>
                  )}
                  {/* THE EMPLOYER'S RECORD, THE FIT AND THE KIT, ONE TAP AWAY (2026-12-21):
                      a dozen facts on every row hid the ones that need doing. */}
                  {/* DELETE LIVES IN DETAILS (acct round 6, X10): beside the
                      status it was one mis-tap from losing the row. Undo stays. */}
                  <details className="-mt-1" data-row-details>
                    <summary className="inline-flex min-h-11 cursor-pointer items-center text-xs text-primary hover:underline">{t("accountView.rowDetails", "Details")}{typeof a.fit_pct === "number" ? ` · ${t("accountView.rowFitPct", "fit {{pct}}%", { pct: a.fit_pct })}` : fittingNow.has(a.id) ? ` · ${t("accountView.rowFitChecking", "checking your fit…")}` : ""}{a.notes ? ` · ${t("accountView.notesInSummary", "your notes")}` : ""}<span className="sr-only">{` · ${rowName}`}</span></summary>
                    <div className="space-y-1 pt-1">
                      {postingLine}
                      {/* YOUR NOTES (U10): shown only once the notes column exists (the row read carries the key). */}
                      {hasNotesColumn(a) && (
                        <AccountCardBoundary name="row-notes" quiet>
                          <RowNotes key={a.id} appId={a.id} company={a.company} initial={a.notes ?? null}
                            onSaved={(id, notes) => setApplications((prev) => prev.map((r) => (r.id === id ? { ...r, notes } : r)))} />
                        </AccountCardBoundary>
                      )}
                      {(version || a.scan_score) && (
                        <p className="text-[11px] text-muted-foreground">
                          {version
                            ? t("accountView.rowSentVersion", "sent “{{name}}” (score {{score}})", { name: versionName(version, t, lng), score: a.scan_score ?? version.ats_score })
                            : t("accountView.rowAppliedScore", "applied with score {{score}}", { score: a.scan_score })}
                        </p>
                      )}
                    {(() => {
                      const hhToken = (a.job_id ?? "").split(":")[1];
                      const hh = hhToken ? appHealth[hhToken] : undefined;
                      if (!hh) return null;
                      // ROLES, NOT EVENTS (20261008110000): the rule lives in
                      // trackedEmployerChip, which reads the role counts and
                      // shows nothing for a row without them.
                      const chip = trackedEmployerChip(hh);
                      if (chip?.kind === "churn") {
                        return <p className="text-[11px] text-warning/90 mt-0.5">{t("jobsPage.verdictChurnFloor", "{{n}} roles we watched come down came back under the same posting or had another posting with the same title live when they came down", { n: chip.n })}</p>;
                      }
                      if (chip?.kind === "stayed-down") {
                        return <p className="text-[11px] text-success/80 mt-0.5">{t("jobsPage.verdictTakedownsObserved", "we watched {{n}} of its roles come off the board and stay off", { n: chip.n })}</p>;
                      }
                      return null;
                    })()}
                    {/* Reply-window chip: the checkable clock, rebuilt on the
                        fill curve.
                        It used to read "this employer typically fills in ~12d"
                        off median_days_to_close. That median was drawn from a
                        window of [7, 30] days by construction and therefore
                        landed near 15 for every employer on the board — a
                        restatement of our own 30-day retention cap wearing a
                        company's name. It also gated on closed_90d, a count
                        computed over a STRICTLY LARGER population than the
                        median it was gating, so the chip could quote a sample
                        that never fed the number.
                        The gate is now the RPC's own `sufficient` — n at risk
                        >= 25, observed fills >= 5, CI half-width <= 0.15 — and
                        the claim is R(14): the share of this employer's dated
                        roles filled within 14 days, with still-open roles and
                        roles that aged off the board counted as not yet filled
                        instead of deleted. Coverage bands the render; it is
                        deliberately NOT part of the gate. */}
                    {(() => {
                      if (a.status !== "applied" || !a.applied_at) return null;
                      const hhToken = (a.job_id ?? "").split(":")[1];
                      const hh = hhToken ? appHealth[hhToken] : undefined;
                      if (!hh?.sufficient) return null;
                      // THE EMPLOYER PAGE'S GATE FIRST (S12-185): a share that
                      // page refuses (a board read in laps, a read we have not
                      // proven, a share outside its own interval) is not
                      // quoted on the tracker either.
                      const g = hiringRecordGate(hh);
                      if (!g.share14.ok) return null;
                      // AND THE OBSERVATION WINDOW, WHICH `sufficient` DOES NOT
                      // IMPLY. It counts roles at risk, observed fills and
                      // interval width — the sample, never the depth of the
                      // log. Lifetimes run from the employer's own stated
                      // posted_at rather than from our first sighting, so a
                      // role dated 30 days ago that we have watched for 8 is a
                      // live censored observation at t=30 and counts in the
                      // day-14 risk set: a ten-day-deep record can pass every
                      // term of the server gate and this chip would answer a
                      // fourteen-day question out of it. Same floor as /jobs
                      // and /explore, imported from the one declaration.
                      if (typeof hh.tracking_days !== "number"
                        || hh.tracking_days < FILL_RATE_MIN_TRACKING_DAYS) return null;
                      const coverage = hh.dated_coverage;
                      // Below the floor the duration claim is suppressed
                      // outright: a rate computed on under a third of the
                      // employer's roles is not a fact about the employer.
                      if (typeof coverage !== "number" || coverage < FILL_COVERAGE_QUALIFY) return null;
                      const daysIn = Math.floor((Date.now() - new Date(a.applied_at).getTime()) / 86_400_000);
                      if (daysIn < 1) return null;
                      const past = daysIn > FILL_HORIZON_DAYS;
                      // THE SAME SENTENCES THE EMPLOYER PAGE ALLOWS (RC-S12-185).
                      // Past 30 days with a censored median, the honest thing
                      // to say is the censoring itself, and only where the
                      // employer page says it: its median and its "never half
                      // down by day 30" gates both pass. Otherwise the line
                      // quotes the gate's own ceiling, and only while that
                      // ceiling counts fills: where the re-post test is
                      // unreliable it counts every takedown, and "taken down
                      // for good, not re-listed" would not be true of it.
                      const censoredLine = daysIn > 30 && hh.median_censored === true;
                      if (censoredLine && !(g.median.ok && g.neverHalf.ok)) return null;
                      if (!censoredLine && (g.ceilingBasis !== "fills" || typeof g.ceiling14 !== "number")) return null;
                      const pct = Math.round((g.ceiling14 ?? 0) * 100);
                      const line = censoredLine
                        ? t("accountPage.replyWindowFillCensored", "applied {{d}}d ago — more than half of this employer's roles were still up 30 days after being posted", { d: daysIn })
                        : past
                          ? t("accountPage.replyWindowFillPast", "applied {{d}}d ago — past the {{h}}-day mark by which {{pct}}% of this employer's roles had been taken down for good; a follow-up is reasonable", { d: daysIn, h: FILL_HORIZON_DAYS, pct })
                          : t("accountPage.replyWindowFill", "applied {{d}}d ago — {{pct}}% of this employer's roles are taken down for good, not re-listed, within {{h}} days of being posted", { d: daysIn, h: FILL_HORIZON_DAYS, pct });
                      const qualifier = coverage < FILL_COVERAGE_PLAIN
                        ? ` — ${t("accountPage.replyWindowFillCoverage", "across the {{pct}}% of its roles that carry a posting date from the company itself", { pct: Math.round(coverage * 100) })}`
                        : "";
                      return (
                        <p className={`text-[11px] mt-0.5 ${past ? "text-warning/90" : "text-muted-foreground/80"}`}>
                          {line}{qualifier}
                        </p>
                      );
                    })()}
                    {/* The board's facts on this posting and its employer (one
                        batched read for every row, TrackerRowIntel). The
                        follow-up chip is FollowUpNudge, further down the row. */}
                    <AccountCardBoundary name="row-intel" quiet><TrackerRowIntel app={a} intel={trackerIntel} /></AccountCardBoundary>
                    {/* HOW FAST THIS EMPLOYER MOVES: a Saved, still-listed posting and its employer's pace, said only where the record supports it. */}
                    {a.status === "saved" && a.lifecycle_outcome === "still_standing" && employerToken(a.job_id) && (
                      <AccountCardBoundary name="row-window" quiet><CloseWindowLine
                        company={a.company}
                        age={typeof a.days_standing === "number" ? Math.floor(a.days_standing) : null}
                        curve={appHealth[employerToken(a.job_id) as string] as WindowCurve | undefined}
                      /></AccountCardBoundary>
                    )}
                  {rowResume ? (
                    <button
                      type="button"
                      onClick={() => { if (fitOpenId === a.id) setFitOpenId(null); else openRowFit(a); }}
                      aria-expanded={fitOpenId === a.id}
                      aria-controls={fitOpenId === a.id ? `fit-box-${a.id}` : undefined}
                      className={`inline-flex min-h-9 coarse:min-h-11 items-center text-xs px-3 py-1 rounded-full border shrink-0 transition-colors ${a.fit_pct != null ? (a.fit_pct >= 20 ? "border-success/40 text-success" : "border-warning/40 text-warning") : "border-primary/40 text-primary hover:bg-primary/10"}`}
                    >
                      {a.fit_pct != null ? t("accountView.rowFitPct", "fit {{pct}}%", { pct: a.fit_pct }) : t("accountView.rowCheckFit", "check fit")}
                    </button>
                  ) : (
                    /* No résumé yet: say what the fit needs instead of showing nothing (round 11). */
                    <p className="text-[11px] text-muted-foreground">
                      <Link to={accountViewHref("resume")} className="text-primary hover:underline">{t("accountView.fitNeedsResume", "Add your résumé to check your fit for this job")}</Link>
                    </p>
                  )}
                  {(a.job_posting || rowResume) && (
                    <ApplyKitPanel
                      jobPosting={a.job_posting ?? ""}
                      resumeText={gapResume ?? rowResume ?? ""}
                      proActive={pro.active}
                      appId={a.id}
                      savedKit={a.kit}
                      onKit={setRowKit}
                      jobTitle={a.role}
                      jobCompany={a.company}
                      onPosting={(text) => savePosting(a, text)}
                    />
                  )}
                  {fitOpenId === a.id && rowResume && (
                    <div className="mt-2 pt-2 border-t border-border/50" id={`fit-box-${a.id}`}>
                      <p className="text-[11px] text-muted-foreground mb-1.5">
                        {t("accountPage.fitIntro", "Paste the job posting: we check which recognized keywords the version you sent actually covers. Deterministic, no AI.")}
                      </p>
                      <textarea
                        id={`fit-posting-${a.id}`}
                        value={fitPosting}
                        onChange={(e) => setFitPosting(e.target.value)}
                        aria-describedby={fitPosting.trim().length < 100 ? `fit-need-${a.id}` : undefined}
                        rows={3}
                        placeholder={t("accountPage.fitPlaceholder", "Paste the job posting here…")}
                        aria-label={t("accountPage.fitPlaceholder", "Paste the job posting here…")}
                        className="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-foreground mb-1.5 coarse:text-base"
                      />
                      {/* WHY THE BUTTON WAITS (round 11): it needs 100 characters, and said nothing. */}
                      {fitPosting.trim().length < 100 && (
                        <p id={`fit-need-${a.id}`} className="text-[11px] text-muted-foreground mb-1.5">
                          {t("accountView.fitNeedChars", "Paste the whole posting: at least 100 characters ({{n}} so far).", { n: fitPosting.trim().length })}
                        </p>
                      )}
                      <button
                        type="button"
                        onClick={() => runFitCheck(a, rowResume)}
                        disabled={fitLoading || fitPosting.trim().length < 100}
                        className="inline-flex min-h-9 coarse:min-h-11 items-center px-3 py-1.5 rounded-lg bg-primary text-primary-foreground text-xs font-semibold disabled:opacity-50"
                      >
                        {fitLoading ? t("accountPage.fitChecking", "Checking…") : t("accountPage.fitCheck", "Check fit")}
                      </button>
                      {a.fit_pct != null && (a.fit_missing?.length ?? 0) === 0 && (
                        <p className="mt-2 text-[11px] text-success" data-fit-all-covered>{t("accountView.fitAllCovered", "Every keyword we recognize in this posting is in your résumé.")}</p>
                      )}
                      {a.fit_pct != null && (a.fit_missing?.length ?? 0) > 0 && (
                        <div className="mt-2">
                          <p className="text-[11px] text-muted-foreground mb-1">{t("accountPage.fitMissing", "Missing from the version you sent:")}</p>
                          <div className="flex flex-wrap gap-1">
                            {(a.fit_missing ?? []).slice(0, 12).map(k => (
                              <span key={k} className="px-2 py-0.5 rounded-full border border-warning/40 text-warning text-[11px]">{k}</span>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                      <button
                        type="button"
                        onClick={() => deleteApplication(a.id)}
                        aria-label={t("accountView.deleteRow", "Delete from tracker: {{name}}", { name: rowName })}
                        className="mt-1 inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-xs text-muted-foreground hover:text-destructive transition-colors"
                        data-testid="row-delete"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        {t("accountView.deleteRowShort", "Delete from tracker")}
                      </button>
                    </div>
                  </details>
                </div>
                );
              };
              return (
                <>
                  <div className="space-y-1.5" data-tracker-live>{live.map(renderRow)}</div>
                  {closedTotal > 0 && (
                    <details className="mt-2" data-closed-rows open={groupOpen} onToggle={(e) => setClosedOpen((e.currentTarget as HTMLDetailsElement).open)}>
                      <summary className="inline-flex min-h-11 cursor-pointer items-center text-xs font-medium text-muted-foreground hover:text-foreground">
                        {t("accountView.closedRows", "Closed ({{n}})", { n: closedTotal })}
                      </summary>
                      <div className="space-y-1.5 pt-1">{closed.map(renderRow)}</div>
                      {closedTotal > closed.length && (
                        <p className="pt-1 text-[11px] text-muted-foreground" data-closed-more>
                          {t("accountView.closedMoreOlder", { count: closedTotal - closed.length, n: fmtCount(closedTotal - closed.length, { lng }), defaultValue: "{{n}} more are among your older applications: Load older applications shows them." })}
                        </p>
                      )}
                    </details>
                  )}
                </>
              );
            })()}
            {/* The older rows, a page at a time (S10-069). */}
            {appsMore && (
              <div className="mt-2 flex flex-wrap items-center gap-2" data-tracker-more>
                <span className="text-[11px] text-muted-foreground">
                  {t("accountView.trackerShowing", "Showing your newest {{shown}} of {{total}}", { shown: fmtCount(applications.length, { lng }), total: fmtCount(trackedTotal, { lng }) })}
                </span>
                <button
                  type="button"
                  onClick={() => void loadMoreApplications()}
                  disabled={appsLoadingMore}
                  className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full border border-primary/40 text-primary hover:bg-primary/10 disabled:opacity-50 transition-colors"
                >
                  {appsLoadingMore && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
                  {t("accountView.trackerLoadMore", "Load older applications")}
                </button>
              </div>
            )}
            </>
          )}

          {/* Which fit and which résumé version got interviews: read now and then, so folded. */}
          {(appIntel || versionStats.length > 0) && (
          <details className="mt-4" data-outcomes>
            <summary className="inline-flex min-h-8 cursor-pointer items-center text-xs text-primary hover:underline">{versionStats.length > 0 ? t("accountPage.whichResumeTitle", "Which résumé gets interviews") : t("accountPage.appIntelTitle", "Application intelligence")}</summary>
          {appIntel && (
            <div className="rounded-xl border border-primary/30 bg-primary/5 p-3 mb-3">
              <h3 className="text-sm font-semibold text-foreground flex items-center gap-1.5">
                <TrendingUp className="w-4 h-4 text-primary" /> {t("accountPage.appIntelTitle", "Application intelligence")}
              </h3>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                {t("accountPage.appIntelBody", "Interview and offer rate by the fit you applied with, across your {{n}} tracked applications.", { n: appIntel.applied })}
              </p>
              <ul className="mt-2 space-y-1">
                {appIntel.shown.map((tier) => {
                  const { n, adv } = appIntel.tiers[tier];
                  const label = tier === "strong" ? t("accountPage.tierStrong", "Strong match (20%+)") : tier === "possible" ? t("accountPage.tierPossible", "Possible match (10–20%)") : t("accountPage.tierStretch", "Stretch (<10%)");
                  return (
                    <li key={tier} className="flex items-center justify-between text-[12px]">
                      <span className="text-muted-foreground">{label}</span>
                      <span className="text-foreground font-semibold">{Math.round((100 * adv) / n)}% <span className="text-muted-foreground font-normal">({adv}/{n})</span></span>
                    </li>
                  );
                })}
              </ul>
              {appIntel.tiers.strong.n >= 3 && appIntel.tiers.stretch.n >= 3 &&
                (appIntel.tiers.strong.adv / appIntel.tiers.strong.n) > (appIntel.tiers.stretch.adv / appIntel.tiers.stretch.n) && (
                <p className="text-[11px] text-primary font-medium mt-2">
                  {t("accountPage.appIntelAdvice", "Your higher-fit applications convert to interviews more often. Spend your energy where you actually match.")}
                </p>
              )}
            </div>
          )}
          {/* Which resume gets interviews: outcomes grouped by the version sent.
              A saved row was never sent (S11-095): it is not counted. */}
          {versionStats.length > 0 && (
              <div className="mt-4 rounded-xl border border-primary/25 bg-primary/5 p-4">
                <div className="space-y-1.5">
                  {versionStats.map((r) => (
                    <div key={r.scan.id} className="flex items-center gap-2 text-xs">
                      <span className="text-foreground font-medium flex-1 truncate">{versionName(r.scan, t, lng)}</span>
                      <span className="text-muted-foreground shrink-0">{t("accountView.versionSentCount", { count: r.sent, n: fmtCount(r.sent, { lng }), defaultValue: "{{n}} sent" })}</span>
                      <span className={`shrink-0 font-semibold ${r.interviews > 0 ? "text-success" : "text-muted-foreground"}`}>
                        {t("accountPage.versionInterviews", { count: r.interviews, defaultValue: r.interviews === 1 ? "{{count}} interview" : "{{count}} interviews" })}{r.offers > 0 ? ` · ${t("accountPage.versionOffers", { count: r.offers, defaultValue: r.offers === 1 ? "{{count}} offer" : "{{count}} offers" })}` : ""}
                      </span>
                    </div>
                  ))}
                </div>
                <p className="text-[11px] text-muted-foreground mt-2">{t("accountPage.whichResumeNote", "Update application statuses above: this table learns which version of your résumé actually lands interviews.")}</p>
              </div>
          )}
          </details>
          )}
        </div>

        <AccountCardBoundary name="apply-copilot"><ApplyCopilotPanel
          apps={applications}
          // The matching résumé first, as the row's own fit and kit (T6): the
          // version stamp is the newest scan, not the one the person chose.
          resumeFor={(a) => {
            const v = a.scan_id ? scans.find((s) => s.id === a.scan_id) : null;
            return gapResume ?? v?.resume_text ?? null;
          }}
          proActive={pro.active}
          onKit={setRowKit}
          onApplyOpen={(a) => applyReturn.arm({ rowId: a.id, jobId: a.job_id ?? null, company: a.company, title: a.role ?? "", applyUrl: a.apply_url ?? "" })}
        /></AccountCardBoundary>

        {/* COMPANIES YOU FOLLOW: employers followed from a job row or by name, each
            a saved search the digest can mail once its bell is on. */}
        {user && <AccountCardBoundary name="companies"><CompaniesYouFollow userId={user.id} role={resumeRole} verdict={boardHiringVerdict} /></AccountCardBoundary>}

        {sentCount >= STATS_FROM && <AccountCardBoundary name="insights"><ApplicationInsights rows={pipelineRows} loading={fetching} failed={trackerFailed} /></AccountCardBoundary>}
        {/* THE RETIRED APPLY AGENT (U9, acct round 8). While the agent is switched
            off nothing about it is shown here: its bridge card, queue,
            status band, profile and questions went (a past buyer still finds
            all of it on /agent). What stays is the record of what it sent, for
            an account that has one: ApplyQueuePanel renders nothing without
            past rows. The #agent and #apply-profile anchors open the top of
            this view (see the pipeline anchor above). */}
        {user && <div className="mt-6 empty:hidden" data-apply-queue-slot><AccountCardBoundary name="apply-queue"><ApplyQueuePanel userId={user.id} /></AccountCardBoundary></div>}

        </>)}</AccountView>

        <AccountView name="resume" current={view}>{() => (<>
        <div id="resume-tools" className="scroll-mt-28" />
        {/* Matching résumé: the explicit choice every matcher references —
            board fit ranking, threshold digests, and apply-agent grounding.
            Default (nothing pinned) stays what it always was: the latest scan. */}
        <div id="matching-resume" className="rounded-2xl border border-border bg-card p-5 mb-6 scroll-mt-28">
          <div className="flex flex-wrap items-center gap-2">
            <ScanSearch className="w-4 h-4 text-primary" />
            <h2 className="font-semibold text-foreground text-sm">{t("accountPage.matchingResume", "Matching résumé")}</h2>
            <span className="text-xs text-muted-foreground truncate">
              {matching.text
                ? t("accountPage.matchingPasted", "Pasted résumé ({{n}} characters)", { n: fmtCount(matching.text.length, { lng }) })
                : matching.scanId
                ? (() => { const s = pinnedScan; return s ? t("accountPage.matchingPinnedScan", "Pinned: {{name}} · {{date}}", { name: s.label ?? industryName(s.industry, t) ?? t("accountPage.matchingScan", "scan"), date: fmtDate(s.created_at, { lng }) }) : t("accountPage.matchingPinnedGone", "Pinned scan (no longer in your history)"); })()
                : latestResume
                ? t("accountPage.matchingLatest", "Latest scan (default)")
                // Could not be read: the banner says so, and "none yet" would be a guess.
                : profileFailed ? null
                // No scan holds any text: "Latest scan" named a document that does not exist.
                : t("accountView.matchingNone", "None yet: paste your résumé or upload a file")}
            </span>
            <div className="ml-auto flex flex-wrap items-center justify-end gap-x-3 gap-y-1">
              {/* Reset only where there is a scan to go back to; on a pasted résumé it asks (X15). */}
              {(matching.scanId || matching.text) && latestResume && !resetAsk && (
                <button onClick={() => (matching.text ? setResetAsk(true) : resetMatching())} className="inline-flex items-center coarse:min-h-11 text-[11px] text-muted-foreground hover:text-foreground underline" data-testid="matching-reset">
                  {t("accountPage.matchingResetButton", "Reset to latest scan")}
                </button>
              )}
              {/* SEE THE RÉSUMÉ EVERYTHING MATCHES AGAINST (X15): the text in use, in the paste box, ready to change. */}
              {!pasteOpen && (matchingResume ?? matching.text ?? latestResume) && (
                <button
                  type="button"
                  onClick={() => { setPasteDraft(matching.text ?? matchingResume ?? latestResume ?? ""); setPasteOpen(true); }}
                  className="inline-flex items-center coarse:min-h-11 text-[11px] text-primary hover:underline"
                  data-testid="matching-view"
                >
                  {t("accountView.matchingView", "View or edit")}
                </button>
              )}
              {fileImport.button}
              <button onClick={() => { if (!pasteOpen && pasteDraft === (matching.text ?? matchingResume ?? latestResume ?? "")) setPasteDraft(""); setPasteOpen((v) => !v); }} className="inline-flex items-center coarse:min-h-11 text-[11px] text-primary hover:underline">
                {pasteOpen ? t("accountPage.matchingClose", "Close") : t("accountPage.matchingPaste", "Paste a résumé")}
              </button>
            </div>
          </div>
          {fileImport.panel}
          {resetAsk && (
            <div className="mt-2 rounded-lg border border-warning/40 bg-warning/5 p-3" role="group" aria-labelledby="matching-reset-q" data-testid="matching-reset-ask">
              <p id="matching-reset-q" className="text-sm text-foreground">{t("accountView.matchingResetQ", "Stop matching against your pasted résumé? Matching goes back to your latest scan.")}</p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <button type="button" onClick={resetMatching} className="inline-flex min-h-11 items-center rounded-lg border border-border px-3 text-sm font-semibold text-foreground hover:border-foreground/30">
                  {t("accountView.matchingResetYes", "Use my latest scan")}
                </button>
                <button type="button" onClick={() => setResetAsk(false)} className="inline-flex min-h-11 items-center px-3 text-sm text-muted-foreground hover:text-foreground">
                  {t("accountView.matchingResetKeep", "Keep my pasted résumé")}
                </button>
              </div>
            </div>
          )}
          {pasteShort && (
            <p className="text-xs text-warning mt-2" data-testid="matching-paste-short">
              {t("accountView.matchingPasteShort", "This pasted résumé is too short to match jobs ({{have}} of {{need}} characters). Paste the whole résumé or upload the file.", { have: fmtCount(matching.text!.trim().length, { lng }), need: fmtCount(MIN_RESUME_CHARS, { lng }) })}
            </p>
          )}
          <p className="text-[11px] text-muted-foreground mt-1">
            {scansWithText.length > 0
              ? t("accountPage.matchingNote", "The job board's fit ranking and your email match alerts are both grounded in this document. Pin a scan below, or paste the exact résumé you're sending out.")
              // No scan to pin: the note pointed at a list that is not there.
              : t("accountView.matchingNoteNoScan", "Jobs for you, the job board's fit ranking and your match emails all read this résumé. Use the one you're sending out.")}
          </p>
          {latest ? (
            <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-foreground" data-latest-scan>
              {t("accountPage.versionOption", "{{name}}, score {{score}}", { name: versionName(latest, t, lng), score: latest.ats_score })}
              {latest.resume_text && scans.length === 1 && copyVersion(latest, "latest")}
            </p>
          ) : !trackerFailed && !fetching && (
            <Link to="/resume-checker#upload" className="mt-2 inline-block text-xs font-medium text-primary hover:underline">{t("accountPage.scanCta", "Scan my résumé")}</Link>
          )}
          {latest && copyFallback?.key === `latest:${latest.id}` && <CopyFallback text={copyFallback.text} onClose={() => setCopyFallback(null)} />}
          {pasteOpen && (
            <div className="mt-3">
              <textarea
                value={pasteDraft}
                onChange={(e) => setPasteDraft(e.target.value)}
                rows={6}
                placeholder={t("accountPage.matchingPastePlaceholder", "Paste your résumé text here (plain text)…")}
                aria-label={t("accountPage.matchingPastePlaceholder", "Paste your résumé text here (plain text)…")}
                className="w-full rounded-lg border border-border bg-background p-2.5 text-[12px] focus:outline-none focus:ring-2 focus:ring-primary/40 coarse:text-base"
              />
              <button
                onClick={() => {
                  if (pasteDraft.trim().length < 100) { toast.error(t("accountPage.matchingTooShort", "That's too short to match against. Paste the full résumé.")); return; }
                  // The box closes and empties only once the save lands (debug B).
                  // Saved over a scan (pinned or the latest, e.g. after "View or edit"): the toast says the scan is no
                  // longer what matching reads, and Undo goes back to it (r8 #17).
                  const overScan = !matching.text && !!(matching.scanId || latestResume);
                  void saveMatching({ scanId: null, text: pasteDraft.trim() }, overScan
                    ? t("accountView.matchingSavedOverScan", "Saved. Matching now uses your edited text instead of the scan, and a new scan won't replace it until you reset.")
                    : t("accountPage.matchingSaved", "Saved. Matching now uses this résumé."), overScan ? { ...matching } : undefined).then((ok) => {
                    if (!ok) return;
                    setPasteOpen(false);
                    setPasteDraft("");
                  });
                }}
                className="mt-2 text-xs font-semibold text-primary-foreground bg-primary rounded-lg px-3 py-1.5 hover:bg-primary/90"
              >
                {t("accountPage.matchingUse", "Use this résumé for matching")}
              </button>
            </div>
          )}
        </div>

        {/* Fix checklist */}
        {latestFixPlan?.fix_plan && (
          <div className="rounded-2xl border border-border bg-card p-5 mb-6">
            <div className="flex items-center gap-2 mb-1">
              <ListChecks className="w-4 h-4 text-primary" />
              <h2 className="font-semibold text-foreground text-sm">{t("accountPage.fixChecklist", "Your fix checklist")}</h2>
              <span className="ml-auto text-xs px-2 py-0.5 rounded-full bg-primary/10 text-primary font-semibold">
                {t("accountPage.fixDoneCount", "{{done}}/{{total}} done", { done: doneFixes, total: latestFixPlan.fix_plan.length })}
              </span>
            </div>
            <p className="text-xs text-muted-foreground mb-3">{t("accountPage.fixFrom", "From your scan on {{date}}. Check items off as you fix them, then rescan to see the lift.", { date: fmtDate(latestFixPlan.created_at, { lng }) })}</p>
            <div className="space-y-1.5">
              {(latestFixPlan.fix_plan ?? []).map((f, i) => (
                <label key={i} className="flex items-start gap-2.5 p-2.5 rounded-lg border border-border/50 cursor-pointer hover:bg-muted/20 transition-colors">
                  <input
                    type="checkbox"
                    checked={f.done}
                    onChange={() => toggleFixItem(latestFixPlan.id, i)}
                    className="mt-0.5 accent-primary"
                  />
                  <span className={`text-sm ${f.done ? "text-muted-foreground line-through" : "text-foreground"}`}>{f.step}</span>
                </label>
              ))}
            </div>
            {doneFixes === latestFixPlan.fix_plan.length && (
              <Link to="/resume-checker#upload" className="mt-3 inline-block px-4 py-2 rounded-lg bg-success text-success-foreground text-xs font-semibold hover:bg-success/90 transition-colors">
                {t("accountPage.fixAllDone", "All done: rescan to see your new score →")}
              </Link>
            )}
          </div>
        )}

        {skillGap && (
          <AccountCardBoundary name="gap-report"><GapReport
            gaps={skillGap.top}
            withFit={skillGap.withFit}
            resumeText={gapResume}
          /></AccountCardBoundary>
        )}

        {/* YOUR MARKET: the résumé's role and place across live postings (stated pay, work mode, most-asked terms). */}
        {user && !fetching && gapResume && (
          <AccountCardBoundary name="your-market"><YourMarketCard resumeText={gapResume} industry={matchIndustry} /></AccountCardBoundary>
        )}

        {/* Score history + compare: a history starts at two scans. */}
        {scans.length >= 2 && (
        <div className="rounded-2xl border border-border bg-card p-5 mb-6">
          <div className="flex items-center gap-2 mb-3">
            <TrendingUp className="w-4 h-4 text-primary" />
            <h2 className="font-semibold text-foreground text-sm">{t("accountPage.scoreHistory", "Score history")}</h2>
            <span className="ml-auto text-xs text-muted-foreground">{t("accountPage.scanCountMany", "{{count}} scans", { count: scans.length })}</span>
          </div>
            <>
                <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-28 mb-3" role="img" aria-label={t("accountPage.historyAria", "ATS score over time")}>
                  <polyline points={points.map(p => `${p.x},${p.y}`).join(" ")} className="fill-none stroke-primary" strokeWidth={2} />
                  {points.map((p, i) => (
                    <circle key={i} cx={p.x} cy={p.y} r={3} className={p.score >= 70 ? "fill-success" : p.score >= 50 ? "fill-warning" : "fill-destructive"} />
                  ))}
                </svg>
                <p className="text-[11px] text-muted-foreground mb-2 flex items-center gap-1">
                  <GitCompare className="w-3 h-3" /> {t("accountPage.compareHint", "Select two scans to compare them.")}
                </p>
              <div className="space-y-1.5 max-h-56 overflow-y-auto">
                {scans.map((s) => (
                  // A row, not a <label>: a label around the name, Copy and Pin buttons gave the
                  // compare box all of their words as its name, and a tap on them ticked it too (r10).
                  <div key={s.id} data-testid="score-history-row" className={`flex flex-wrap items-center gap-x-3 gap-y-1 text-sm border rounded-lg px-3 py-2 transition-colors ${compareIds.includes(s.id) ? "border-primary/50 bg-primary/5" : "border-border/50 hover:bg-muted/20"}`}>
                    <label className="inline-flex min-h-9 cursor-pointer items-center gap-x-3">
                      <input
                        type="checkbox"
                        checked={compareIds.includes(s.id)}
                        onChange={() => toggleCompare(s.id)}
                        aria-label={t("accountView.compareThisScan", "Compare the scan from {{date}}, score {{score}}", { date: fmtDate(s.created_at, { lng }), score: s.ats_score })}
                        className="accent-primary"
                      />
                      <span className={`font-bold w-8 ${s.ats_score >= 70 ? "text-success" : s.ats_score >= 50 ? "text-warning" : "text-destructive"}`}>{s.ats_score}</span>
                    </label>
                    <span className="text-muted-foreground text-xs flex-1 min-w-[8rem] truncate">
                      {labelEditing === s.id ? (
                        <input
                          autoFocus
                          value={labelDraft}
                          onChange={(e) => setLabelDraft(e.target.value)}
                          onBlur={() => saveLabel(s.id)}
                          onKeyDown={(e) => { if (e.key === "Enter") saveLabel(s.id); if (e.key === "Escape") setLabelEditing(null); }}
                          onClick={(e) => e.preventDefault()}
                          maxLength={60}
                          placeholder={t("accountPage.namePlaceholder", "Name this version…")}
                          aria-label={t("accountPage.namePlaceholder", "Name this version…")}
                          className="w-full bg-background border border-border rounded px-1.5 py-0.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary/40 coarse:text-base"
                        />
                      ) : (
                        <button
                          type="button"
                          onClick={(e) => { e.preventDefault(); setLabelEditing(s.id); setLabelDraft(s.label ?? ""); }}
                          className="text-left hover:text-foreground transition-colors"
                          title={t("accountPage.nameTitle", "Click to name this version")}
                          // With no name and no field the button shows only ✎: say what it does.
                          aria-label={s.label || industryName(s.industry, t) ? undefined : t("accountPage.namePlaceholder", "Name this version…")}
                        >
                          {s.label
                            ? <span className="text-foreground font-medium">{s.label}</span>
                            : <span className="capitalize">{industryName(s.industry, t) ?? ""}</span>}
                          <span className="text-muted-foreground/40 ml-1">✎</span>
                        </button>
                      )}
                    </span>
                    {s.resume_text && copyVersion(s, "history")}
                    {s.resume_text && (
                      <button
                        onClick={(e) => {
                          e.preventDefault();
                          // Both carry Undo (r8 #16): unpinning is Reset by another name, and pinning drops a pasted résumé.
                          if (matching.scanId === s.id) void saveMatching({ scanId: null, text: null }, t("accountPage.matchingReset", "Back to your latest scan."), { ...matching });
                          else void saveMatching({ scanId: s.id, text: null }, t("accountPage.matchingPinned", "Pinned: the board and your alerts now match against this résumé."), { ...matching });
                        }}
                        className={`text-[11px] shrink-0 hover:underline ${matching.scanId === s.id ? "text-success font-semibold" : "text-muted-foreground"}`}
                        title={matching.scanId === s.id ? t("accountPage.matchingOnTitle", "This résumé is used for all matching: click to go back to your latest scan") : t("accountPage.matchingOffTitle", "Use this résumé for job matching and alerts")}
                      >
                        {matching.scanId === s.id ? t("accountPage.matchingOn", "✓ matching") : t("accountPage.matchingOff", "pin for matching")}
                      </button>
                    )}
                    <span className="text-[11px] text-muted-foreground shrink-0">{fmtDate(s.created_at, { lng })}</span>
                  </div>
                ))}
              </div>
              {copyFallback?.key.startsWith("history:") && <CopyFallback text={copyFallback.text} onClose={() => setCopyFallback(null)} />}

              {/* Compare panel */}
              {compareScans.length === 2 && (() => {
                const [a, b] = compareScans;
                const rows = [
                  { label: t("accountPage.compareAts", "ATS score"), a: a.ats_score, b: b.ats_score },
                  { label: t("accountPage.compareProjected", "Projected score"), a: a.projected_score ?? "—", b: b.projected_score ?? "—" },
                  { label: t("accountPage.compareRedFlags", "Red flags"), a: a.red_flag_count ?? "—", b: b.red_flag_count ?? "—", invert: true },
                ];
                return (
                  <div className="mt-3 rounded-xl border border-primary/25 bg-primary/5 p-4">
                    <p className="text-xs font-semibold text-foreground mb-2">
                      {fmtDate(a.created_at, { lng })} → {fmtDate(b.created_at, { lng })}
                    </p>
                    <div className="space-y-1.5">
                      {rows.map((r, i) => {
                        const diff = typeof r.a === "number" && typeof r.b === "number" ? r.b - r.a : null;
                        const good = diff != null && (r.invert ? diff < 0 : diff > 0);
                        const bad = diff != null && (r.invert ? diff > 0 : diff < 0);
                        return (
                          <div key={i} className="flex items-center text-sm">
                            <span className="text-muted-foreground text-xs w-32">{r.label}</span>
                            <span className="text-foreground font-medium">{r.a}</span>
                            <span className="text-muted-foreground mx-2">→</span>
                            <span className="text-foreground font-medium">{r.b}</span>
                            {diff != null && diff !== 0 && (
                              <span className={`ml-2 text-xs font-semibold ${good ? "text-success" : bad ? "text-destructive" : "text-muted-foreground"}`}>
                                ({diff > 0 ? "+" : ""}{diff})
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}
            </>
        </div>
        )}

        </>)}</AccountView>

        <AccountView name="settings" current={view}>{() => (<>
        {/* Who is signed in, and Sign out: moved here from the page's corner (X13).
            Asks before a sign-out deletes a résumé kept only in this browser (S14X-097). */}
        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-2xl border border-border bg-card p-4" data-testid="settings-sign-out">
          <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground">{t("accountSettings.sessions", "Signed in as {{email}}", { email: user?.email ?? "" })}</span>
          <SignOutChoice beforeSignOut={flushPendingDeletes} className="inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-lg border border-border px-4 text-sm font-semibold text-foreground hover:border-foreground/30 transition-colors sm:w-auto">
            <LogOut className="w-4 h-4" /> {t("accountPage.signOut", "Sign out")}
          </SignOutChoice>
        </div>
        <SettingsJumps />
        {/* Pro subscription: the plan, its next charge and Manage or cancel (#plan) */}
        <div className="mb-6 scroll-mt-28" id="plan">
          <AccountCardBoundary name="plan"><ProSubscriptionCard compact /></AccountCardBoundary>
        </div>
        {/* EU/UK 14-day withdrawal: renders nothing while the switch is off. */}
        <AccountCardBoundary name="withdrawal"><WithdrawalPanel /></AccountCardBoundary>

        {/* Credits + purchases (L3-22, L6-12) */}
        <AccountCardBoundary name="credits"><CreditsAndPurchases fetching={accountFetching} account={account} email={user?.email ?? ""} failed={accountFailed} onRetry={() => void reloadAccount()} /></AccountCardBoundary>

        {/* Connected AIs and the mail this account gets (plan CP-H, D12) */}
        <AccountCardBoundary name="settings"><AccountSettingsCards /></AccountCardBoundary>
        {/* Sign-in and security, then the data card: export and delete (S12-060, S12-137, D9) */}
        <AccountCardBoundary name="security"><SecurityCard proven={account ? account.mailboxProven : undefined} proof={account?.mailboxProof ?? null} beforeSignOut={flushPendingDeletes} /></AccountCardBoundary>
        {/* What we recorded about you, read only when opened (accounts-tools round 2, F23) */}
        <AccountCardBoundary name="activity"><MyActivityCard /></AccountCardBoundary>
        <AccountCardBoundary name="data"><DataPrivacyCard onExport={exportData} onDelete={deleteAccount} /></AccountCardBoundary>
        {/* The employer-side product, as one line at the foot: it sat as a
            full promo card between a seeker's credits and their security
            settings (account walk 2026-12-19). */}
        <p className="text-xs text-muted-foreground text-center mt-2 mb-6" data-testid="shortlist-crosslink">
          {t("accountPage.shortlistTitle", "Hiring? Screen candidates with Shortlist")}{" "}
          <Link to="/shortlist" className="text-primary hover:underline">{t("accountPage.shortlistOpen", "Open Shortlist →")}</Link>
        </p>
        </>)}</AccountView>
      </main>
      <Footer />
    </div>
  );
}
