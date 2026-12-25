/**
 * JOBS FOR YOU (account, 2026-12-19: "a platform that helps people get jobs").
 *
 * The account page held a résumé, a tracker and saved searches and never
 * showed a single job. This card shows the top live postings for the account's
 * matching résumé, in the place the résumé names, ranked by the same fit
 * scorer the board and the scan report use (lib/resume-matches, which follows
 * LiveMatches step for step). Each row saves to the tracker in one click, as
 * the board's own save does, and opens the posting's page. The footer opens
 * the same search on the board, or saves it with the daily email on.
 *
 * The heading is a claim about the retrieval: "for you" only when the board
 * was searched for the occupation the résumé names; otherwise it says the rows
 * are from the résumé's field, scored against it but not found by it.
 *
 * Each row also follows its employer (Companies you follow, lib/company-follows)
 * in one click. The email button reads the saved searches: when the search on
 * screen already mails daily it says so instead of offering to turn it on.
 *
 * Results are kept for this tab for 30 minutes per résumé and industry (a
 * changed industry is a different field, so it reads again), so reloading the
 * account page does not spend the fit-scoring allowance again.
 *
 * NO WAIT ON THE NEXT VISIT (acct round 3, X1). The last complete list is also
 * kept in this browser per account (lib/jobs-for-you-last): a visit the next
 * day shows it at once, marked "Updating", while the fresh read runs. A first
 * visit shows three skeleton rows at the rows' own height, so nothing jumps.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Bell, BookmarkCheck, BookmarkPlus, ExternalLink, Loader2, Sparkles, ThumbsDown } from "lucide-react";
import { toast } from "sonner";
import { findResumeMatches, fitTier, type ResumeMatch, type ResumeMatchResult } from "@/lib/resume-matches";
import { saveJobToTracker, saveSearchWithAlert, enrichTrackedJob, undoTrackerSave, SAVED_SEARCH_LIMIT, SEARCHES_CHANGED_EVENT } from "@/lib/account-job-actions";
import { readSavedSearches } from "@/lib/saved-searches-read";
import { FollowButton } from "@/components/account/CompaniesYouFollow";
import { searchToQuery } from "@/lib/job-search-params";
import { homePostingPath } from "@/lib/home/posting-href";
import { resumeFingerprint } from "@/lib/gap-report";
import { count as fmtCount, dateTime as fmtDateTime } from "@/lib/format";
import { boardBudgetRefusal, markBoardBudgetRefused, readBoardBudgetRefusal, useBoardBudgetRefusal } from "@/lib/board-budget";
import { withTimeout } from "@/lib/account-reads";
import { employerToken } from "@/lib/tracker-intel";
import { CloseWindowLine, CurvesFailedLine, useFillCurves } from "@/components/account/ClosingSoon";
import { markJfySeen, readJfyHidden, readJfyLast, readJfySeenBase, setJfyHidden, writeJfyLast, type JfyLast } from "@/lib/jobs-for-you-last";
import { Skeleton } from "@/components/ui/skeleton";
import type { ApplyOpen } from "@/lib/apply-return";

/** Rows shown, and matches kept: the spares replace a job tracked since the board was read. */
const SHOWN = 6;
const KEPT = 12;
const CACHE_MS = 30 * 60 * 1000;
export const jobsForYouCacheKey = (text: string, industry: string | null) =>
  `rb:jobs-for-you:${resumeFingerprint(text)}:${(industry ?? "").trim().toLowerCase()}`;

function readCache(text: string, industry: string | null): ResumeMatchResult | null {
  try {
    const raw = sessionStorage.getItem(jobsForYouCacheKey(text, industry));
    if (!raw) return null;
    const v = JSON.parse(raw) as { at: number; result: ResumeMatchResult };
    if (!v || typeof v.at !== "number" || Date.now() - v.at > CACHE_MS) return null;
    return v.result;
  } catch { return null; }
}
function writeCache(text: string, industry: string | null, result: ResumeMatchResult) {
  // A result with unscored rows is not kept: Try again must ask again.
  if (result.fitFailed > 0) return;
  try { sessionStorage.setItem(jobsForYouCacheKey(text, industry), JSON.stringify({ at: Date.now(), result })); } catch { /* full or private */ }
}

/** Whole days since the employer's own posted date; null without one. */
export function postedDaysAgo(iso: string | null, now: number = Date.now()): number | null {
  if (!iso) return null;
  const d = Math.floor((now - Date.parse(iso)) / 86_400_000);
  return Number.isFinite(d) && d >= 0 ? d : null;
}

export interface JobsForYouCardProps {
  userId: string;
  /** The résumé matching uses (pasted, pinned or latest scan); null when the account has none. */
  resumeText: string | null;
  /** The scan's industry, for the field fallback when no occupation can be read. */
  industry: string | null;
  /** Board posting ids already in the tracker. */
  trackedJobIds: ReadonlySet<string>;
  /** A posting just saved to the tracker, with what the save wrote; `update` when it only adds to a row already sent. */
  onTracked?: (row: Record<string, unknown>, opts?: { update?: boolean }) => void;
  /** The job title read from the résumé (null when none could be read), for Companies you follow. */
  onRole?: (role: string | null) => void;
  /** A save undone from its toast: the tracker row (by id) and the board job it held are gone. */
  onUntracked?: (rowId: string, jobId: string) => void;
  /** "View in tracker": the account page opens the tracker on this row, outlined. */
  onViewTracked?: (rowId: string) => void;
  /** The employer's page opened from Apply or Open: the account asks "Did you apply?" on return (U3). */
  onApplyOpen?: (job: ApplyOpen) => void;
}

/** The kept list's ids and day: the "New" base for an account with no seen list yet. */
function keptIdsOf(userId: string, text: string, industry: string | null): { at: number; ids: string[] } | null {
  if (text.length < 100) return null;
  const l = readJfyLast(userId, text, industry);
  return l ? { at: l.at, ids: l.result.matches.map((m) => m.id) } : null;
}

/**
 * "New" rows first within each run of one fit tier, nothing else moved: the
 * ranking's own order (fit, and a title out of reach for the résumé's years
 * demoted below those in reach) is kept between runs.
 */
export function newFirstWithinTier<M extends { id: string; fit: number | null }>(rows: readonly M[], isNew: (id: string) => boolean): M[] {
  const out: M[] = [];
  let run: M[] = [];
  const flush = () => { out.push(...run.filter((m) => isNew(m.id)), ...run.filter((m) => !isNew(m.id))); run = []; };
  for (const m of rows) {
    if (run.length > 0 && fitTier(run[0].fit) !== fitTier(m.fit)) flush();
    run.push(m);
  }
  flush();
  return out;
}

export function JobsForYouCard({ userId, resumeText, industry, trackedJobIds, onTracked, onRole, onUntracked, onViewTracked, onApplyOpen }: JobsForYouCardProps) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const lng = i18n.language;
  const text = (resumeText ?? "").trim();
  const [fresh, setResult] = useState<ResumeMatchResult | null>(null);
  // The last visit's list, shown while the fresh read runs (X1).
  const [last, setLast] = useState<JfyLast | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [saving, setSaving] = useState<Set<string>>(new Set());
  const [saved, setSaved] = useState<Set<string>>(new Set());
  const [alert, setAlert] = useState<"idle" | "busy" | "on" | "failed">("idle");

  const trackedRef = useRef(trackedJobIds);
  trackedRef.current = trackedJobIds;

  // NOT FOR ME, AND NEW SINCE YESTERDAY (acct round 5, X5): per account, in
  // this browser (lib/jobs-for-you-last). The base is read once per visit,
  // before today's rows are recorded, so the chips hold steady all day.
  const [hidden, setHidden] = useState<ReadonlySet<string>>(() => readJfyHidden(userId));
  const hiddenRef = useRef(hidden);
  hiddenRef.current = hidden;
  const [seenBase, setSeenBase] = useState<ReadonlySet<string> | null>(() => readJfySeenBase(userId, keptIdsOf(userId, text, industry)));
  const seenFor = useRef(userId);
  useEffect(() => {
    if (seenFor.current === userId) return;
    seenFor.current = userId;
    setHidden(readJfyHidden(userId));
    setSeenBase(readJfySeenBase(userId, keptIdsOf(userId, text, industry)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  useEffect(() => {
    if (text.length < 100) { setResult(null); setLast(null); setFailed(false); return; }
    let cancelled = false;
    const cached = attempt === 0 ? readCache(text, industry) : null;
    // Too many of the kept matches tracked since: read again for the next best.
    const left = (cached?.matches ?? []).filter((m) => !trackedRef.current.has(m.id) && !hiddenRef.current.has(m.id)).length;
    if (cached && (left >= SHOWN || cached.matches.length < KEPT)) { setResult(cached); setLast(null); setFailed(false); return; }
    setResult(null);
    setLast(readJfyLast(userId, text, industry));
    setFailed(false);
    // A standing board refusal is said, not asked again (never retried on its own).
    if (boardBudgetRefusal()) { setFailed(true); return; }
    // Each read inside has its own 15-second clock; this one bounds the whole card.
    const skip = new Set([...trackedRef.current, ...hiddenRef.current]);
    withTimeout(findResumeMatches(text, industry, { top: KEPT, skip }), 60_000).then(
      (r) => { if (!cancelled) { setResult(r); setLast(null); writeCache(text, industry, r); writeJfyLast(userId, text, industry, r); } },
      async (e) => {
        const refused = await readBoardBudgetRefusal(e).catch(() => null);
        if (refused) markBoardBudgetRefused(refused);
        if (!cancelled) setFailed(true);
      },
    );
    return () => { cancelled = true; };
  }, [text, industry, attempt, userId]);

  // What is on screen: the fresh list, else the last visit's while it updates.
  const result = fresh ?? last?.result ?? null;
  const updating = !fresh && !!last;

  // The alert button speaks for the search on screen. A new résumé (or a
  // retry that found a different search) is a search with no alert yet, and
  // "Emailing you new matches daily" carried over from the last one was false.
  const searchKey = result?.search ? searchToQuery(result.search) : "";
  const searchKeyRef = useRef(searchKey);
  searchKeyRef.current = searchKey;
  useEffect(() => { setAlert("idle"); }, [searchKey]);
  // AN ALERT ALREADY ON SAYS SO (B11): the saved searches are read (the page's
  // one shared read) and a row with these filters that mails is "on". Read
  // again whenever a saved search changes; a failed read leaves the offer.
  const [mailing, setMailing] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => {
    if (!searchKey) return;
    let alive = true;
    const read = () => {
      let p: Promise<{ data?: unknown }>;
      try { p = readSavedSearches(); } catch { return; }
      void Promise.resolve(p).then((r) => {
        if (!alive || !Array.isArray(r?.data)) return;
        const on = new Set<string>();
        for (const row of r.data as Array<{ params?: unknown; digest_opt_in?: unknown } | null>) {
          if (row && row.digest_opt_in === true && row.params && typeof row.params === "object") {
            try { on.add(searchToQuery(row.params as Parameters<typeof searchToQuery>[0])); } catch { /* odd row */ }
          }
        }
        setMailing(on);
      }, () => {});
    };
    read();
    window.addEventListener(SEARCHES_CHANGED_EVENT, read);
    return () => { alive = false; window.removeEventListener(SEARCHES_CHANGED_EVENT, read); };
  }, [searchKey]);
  const alertShown = alert === "idle" && searchKey && mailing.has(searchKey) ? "on" : alert;

  const refusal = useBoardBudgetRefusal();
  const retry = () => { if (!boardBudgetRefusal()) setAttempt((a) => a + 1); };

  // The title the résumé names, as the board search read it.
  const readRole = result?.retrieval ? (result.retrieval.by === "resume" ? result.retrieval.role : result.retrieval.readRole ?? null) : null;
  const onRoleRef = useRef(onRole);
  onRoleRef.current = onRole;
  useEffect(() => { if (result) onRoleRef.current?.(readRole || null); }, [result, readRole]);

  // A JOB ALREADY TRACKED IS NOT A SUGGESTION (2026-12-21): the next best
  // match takes its place. One saved from this card during the visit keeps
  // its row, marked "In tracker", so nothing moves under the reader's hand.
  // "Not for me" rows leave at once; the next spare (KEPT) takes the place.
  const isNew = (id: string) => !!seenBase && !seenBase.has(id);
  const rows = newFirstWithinTier(
    (result?.matches ?? []).filter((m) => saved.has(m.id) || (!trackedJobIds.has(m.id) && !hidden.has(m.id))),
    isNew,
  ).slice(0, SHOWN);
  const newCount = rows.filter((m) => isNew(m.id) && !saved.has(m.id)).length;
  const shownKey = rows.map((m) => m.id).join("|");
  useEffect(() => { if (shownKey) markJfySeen(userId, shownKey.split("|")); }, [shownKey, userId]);
  const allTracked = !!result && rows.length === 0 && result.fitFailed === 0 && (result.matches.length > 0 || (result.skipped ?? 0) > 0);

  // APPLY BEFORE IT CLOSES: each employer's usual window, one batched read.
  const curves = useFillCurves(rows.map((m) => employerToken(m.id)).filter((x): x is string => !!x));
  const curveOf = curves.curveOf;

  // NO DOUBLE SUBMIT: a second click before the screen re-renders reads the
  // ref, not the state the first click has not yet changed.
  const savingRef = useRef<Set<string>>(new Set());
  const alertBusy = useRef(false);
  const save = async (m: ResumeMatch) => {
    if (savingRef.current.has(m.id) || saving.has(m.id) || saved.has(m.id) || trackedJobIds.has(m.id)) return;
    savingRef.current.add(m.id);
    setSaving((s) => new Set(s).add(m.id));
    const r = await withTimeout(saveJobToTracker(userId, { id: m.id, company: m.company, title: m.title, applyUrl: m.applyUrl, location: m.location || null }))
      .catch((): { ok: false } => ({ ok: false }));
    savingRef.current.delete(m.id);
    setSaving((s) => { const n = new Set(s); n.delete(m.id); return n; });
    if (!r.ok) { toast.error(t("accountView.jfySaveFailed", "Couldn't save that job. Try again.")); return; }
    setSaved((s) => new Set(s).add(m.id));
    if (r.already) { toast(t("accountView.jfyAlreadyTracked", "Already in your tracker.")); return; }
    // NOT A DEAD END (acct round 5, X6): Undo takes the row back out, View
    // opens the tracker, and the row's next button becomes Apply.
    const rowId = r.row ? String(r.row.id ?? "") : "";
    toast.success(t("accountView.jfySaved", "Saved to your application tracker."), {
      duration: 8000,
      ...(rowId ? { action: { label: t("accountView.undo", "Undo"), onClick: () => void undo(m, rowId) } } : {}),
      cancel: { label: t("accountView.jfyViewTracker", "View in tracker"), onClick: () => (onViewTracked && rowId ? onViewTracked(rowId) : navigate("/account#pipeline")) },
    });
    if (r.row) {
      onTracked?.(r.row);
      // The board's follow-on: the description onto the row, then its fit.
      void enrichTrackedJob(userId, m.id, text).then((extra) => {
        // An update to a row already shown, never a second add: a row deleted
        // from the tracker while this ran must not come back (debug2).
        if (Object.keys(extra).length > 0) onTracked?.({ ...r.row, ...extra }, { update: true });
      });
    }
  };

  const undoing = useRef<Set<string>>(new Set());
  const undo = async (m: ResumeMatch, rowId: string) => {
    if (undoing.current.has(rowId)) return;
    undoing.current.add(rowId);
    const out = await withTimeout(undoTrackerSave(userId, rowId)).catch(() => "failed" as const);
    undoing.current.delete(rowId);
    if (out === "failed") { toast.error(t("accountView.jfyUndoFailed", "Couldn't undo that. The job is still in your tracker.")); return; }
    // Moved on from Saved since (another tab, the tracker): an application is never deleted by an Undo.
    if (out === "moved") { toast(t("accountView.jfyUndoMoved", "That job has moved on from Saved, so it stays in your tracker.")); return; }
    setSaved((s) => { const n = new Set(s); n.delete(m.id); return n; });
    onUntracked?.(rowId, m.id);
    toast(t("accountView.jfyUndone", "Taken out of your tracker."));
  };

  const notForMe = (m: ResumeMatch) => {
    setHidden(setJfyHidden(userId, m.id, true));
    toast(t("accountView.jfyHiddenDone", "We won't show {{title}} again.", { title: m.title }), {
      duration: 8000,
      action: { label: t("accountView.undo", "Undo"), onClick: () => setHidden(setJfyHidden(userId, m.id, false)) },
    });
  };

  const emailMe = async () => {
    if (!result?.search || alertBusy.current || alert === "busy" || alert === "on" || (searchKeyRef.current && mailing.has(searchKeyRef.current))) return;
    alertBusy.current = true;
    setAlert("busy");
    const asked = searchKeyRef.current;
    const cat = result.search.category;
    const out = await withTimeout(saveSearchWithAlert(userId, result.search, lng, cat ? t(`jobsPage.categories.${cat}`, cat) : undefined))
      .catch(() => "failed" as const);
    alertBusy.current = false;
    // Answered for a search no longer on screen: the toast says it, the button does not.
    const stale = searchKeyRef.current !== asked;
    if (out === "full") {
      // The cap is not a failure to try again: it says what to do instead.
      if (!stale) setAlert("idle");
      toast.error(t("accountView.savedSearchesFull", "You have {{n}} saved searches, the most an account holds, and a followed company is one of them. Delete one under Saved searches, then try again.", { n: fmtCount(SAVED_SEARCH_LIMIT, { lng }) }));
      return;
    }
    if (out === "failed") {
      if (!stale) setAlert("failed");
      toast.error(t("accountView.jfyAlertFailed", "Couldn't turn on the email. Try again."));
      return;
    }
    if (!stale) setAlert("on");
    toast.success(t("accountView.jfyAlertOn", "Done: new matches like these arrive by email each day. Change it under Saved searches."));
  };

  const shell = (children: ReactNode) => (
    <section id="jobs-for-you" data-testid="jobs-for-you" className="rounded-2xl border border-primary/25 bg-primary/5 p-4 sm:p-5 mb-6 scroll-mt-28">
      {children}
    </section>
  );

  // NO RÉSUMÉ: one line and two ways to add one.
  if (text.length < 100) {
    return shell(
      <>
        <div className="flex items-center gap-2 mb-1">
          <Sparkles className="w-4 h-4 text-primary shrink-0" />
          <h2 className="font-semibold text-foreground text-sm">{t("accountView.jfyTitle", "Jobs for you")}</h2>
        </div>
        <p className="text-sm text-muted-foreground mb-3">{t("accountView.jfyNoResume", "Add your résumé and we'll show live jobs that fit it, where you live, right here.")}</p>
        <div className="flex flex-wrap gap-2">
          <a href="#matching-resume" className="inline-flex items-center rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground hover:bg-primary/90">
            {t("accountView.jfyAddResume", "Add my résumé")}
          </a>
          <Link to="/resume-checker#upload" className="inline-flex items-center rounded-lg border border-border bg-card px-3 py-2 text-xs font-semibold text-foreground hover:bg-muted">
            {t("accountView.jfyScanFirst", "Scan my résumé free")}
          </Link>
        </div>
      </>,
    );
  }

  const retrieval = result?.retrieval ?? null;
  const heading = retrieval === null
    ? t("accountView.jfyTitle", "Jobs for you")
    : retrieval.by === "resume" ? t("accountView.jfyTitle", "Jobs for you") : t("accountView.jfyTitleField", "Jobs in your field");
  const sub = retrieval === null
    ? null
    : retrieval.by === "resume"
      ? (retrieval.place
        ? (retrieval.place.kind === "remote"
          ? t("accountView.jfySubRemote", "Remote {{role}} jobs in {{place}}, ranked by how well your résumé fits.", { role: retrieval.role, place: retrieval.place.label })
          : retrieval.place.widenedFrom
            ? t("accountView.jfySubWidened", "Few {{role}} jobs in {{city}} right now, so these are from all of {{place}}, ranked by how well your résumé fits.", { role: retrieval.role, city: retrieval.place.widenedFrom, place: retrieval.place.label })
            : t("accountView.jfySubNear", "{{role}} jobs near {{place}}, ranked by how well your résumé fits.", { role: retrieval.role, place: retrieval.place.label }))
        : t("accountView.jfySub", "{{role}} jobs, ranked by how well your résumé fits.", { role: retrieval.role }))
      : retrieval.readRole
        ? t("accountView.jfySubNoneForRole", "No live {{role}} jobs right now, so these are from your field: scored against your résumé, not found by it.", { role: retrieval.readRole })
        : t("accountView.jfySubField", "We couldn't read a job title from your résumé, so these are from your field: scored against it, not found by it.");
  const boardHref = result?.search ? searchToQuery(result.search) : "/jobs";

  return shell(
    <>
      <div className="flex items-center gap-2 mb-1">
        <Sparkles className="w-4 h-4 text-primary shrink-0" />
        <h2 className="font-semibold text-foreground text-sm">{heading}</h2>
        {result?.boardTotal ? (
          <span className="ml-auto text-xs text-muted-foreground">{t("accountView.jfyTotal", "{{n}} live", { n: fmtCount(result.boardTotal, { lng }) })}</span>
        ) : null}
      </div>
      {sub && <p className="text-xs text-muted-foreground mb-2">{sub}</p>}
      {newCount > 0 && (
        <p className="text-xs font-semibold text-primary mb-2" data-jfy-new-count={newCount}>
          {t("accountView.jfyNewCount", { count: newCount, n: fmtCount(newCount, { lng }), defaultValue: "{{n}} new since yesterday" })}
        </p>
      )}
      {/* THE EMAIL SWITCH IS IN THE HEADER (acct round 5, X6): under six rows it sat two screens down on a phone. */}
      {result?.search && (
        <button
          type="button"
          onClick={() => void emailMe()}
          disabled={alertShown === "busy" || alertShown === "on"}
          aria-pressed={alertShown === "on"}
          data-jfy-alert={alertShown}
          className="mb-3 inline-flex min-h-11 items-center gap-1.5 rounded-full border border-primary/40 bg-card px-3 py-1.5 text-xs font-semibold text-primary hover:bg-primary/10 disabled:cursor-default"
        >
          {alertShown === "busy" ? <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" /> : <Bell className="w-3.5 h-3.5" aria-hidden="true" />}
          {alertShown === "on" ? t("accountView.jfyAlertDone", "Emailing you new matches daily") : t("accountView.jfyEmailMe", "Email me new matches like these")}
        </button>
      )}

      {failed && refusal && !updating ? (
        <p className="py-2 text-sm text-muted-foreground" role="status" data-board-refused>
          {refusal.resetAt
            ? t("accountView.boardRefused", "The job board's allowance for your connection is used up. It resets at {{when}}.", { when: fmtDateTime(refusal.resetAt, { lng }) })
            : t("accountView.boardRefusedNoTime", "The job board's allowance for your connection is used up for now. Try again later.")}
        </p>
      ) : failed && !updating ? (
        <div className="py-2" role="status">
          <p className="text-sm text-muted-foreground mb-2">{t("accountView.jfyError", "The job board didn't answer just now.")}</p>
          <button type="button" onClick={retry} className="text-xs font-semibold text-primary hover:underline">{t("accountView.jfyRetry", "Try again")}</button>
        </div>
      ) : result === null ? (
        // Three rows at the rows' own height, so the list lands without moving the page (X1).
        <div className="mb-3" role="status" aria-live="polite" data-jfy-skeleton>
          <p className="flex items-center gap-2 text-xs text-muted-foreground mb-2">
            <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
            {t("accountView.jfyLoading", "Finding live jobs for your résumé…")}
          </p>
          <ul className="space-y-2" aria-hidden="true">
            {[0, 1, 2].map((i) => (
              <li key={i} className="rounded-xl border border-border bg-card px-3 py-2 sm:flex sm:items-center sm:gap-3">
                <div className="min-w-0 flex-1 space-y-1.5">
                  <Skeleton className="h-4 w-3/4" />
                  <Skeleton className="h-3 w-1/2" />
                </div>
                <div className="mt-2 sm:mt-0 flex gap-2">
                  <Skeleton className="h-9 w-28" />
                  <Skeleton className="h-9 w-16" />
                </div>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <>
          {updating && (
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground mb-2" role="status" aria-live="polite" data-jfy-updating={failed ? "failed" : "running"}>
              {failed ? (
                <>
                  <span>{refusal
                    ? t("accountView.jfyUpdateRefused", "We couldn't update these: the job board's allowance for your connection is used up. They are from {{when}}.", { when: fmtDateTime(last!.at, { lng }) })
                    : t("accountView.jfyUpdateFailed", "We couldn't update these just now. They are from {{when}}.", { when: fmtDateTime(last!.at, { lng }) })}</span>
                  {!refusal && <button type="button" onClick={retry} className="font-semibold text-primary hover:underline">{t("accountView.jfyRetry", "Try again")}</button>}
                </>
              ) : (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  {t("accountView.jfyUpdating", "Updating: these are from {{when}}.", { when: fmtDateTime(last!.at, { lng }) })}
                </>
              )}
            </p>
          )}
          {allTracked && (
            <p className="text-sm text-muted-foreground py-2" data-jfy-all-tracked>{t("accountView.jfyAllTracked", "The best matches right now are all in your tracker.")}</p>
          )}
          {!allTracked && rows.length === 0 && result.fitFailed === 0 && (
            <p className="text-sm text-muted-foreground py-2">{t("accountView.jfyEmpty", "No live matches right now. New jobs arrive through the day: search the board, or get them by email.")}</p>
          )}
          {rows.length > 0 && (
            <ul className="space-y-2 mb-3" data-testid="jobs-for-you-rows">
              {rows.map((m) => {
                const tier = fitTier(m.fit);
                const days = postedDaysAgo(m.postedAt);
                const isTracked = trackedJobIds.has(m.id) || saved.has(m.id);
                const busy = saving.has(m.id);
                const page = homePostingPath(m.id);
                return (
                  <li key={m.id} className="rounded-xl border border-border bg-card px-3 py-2 sm:flex sm:items-center sm:gap-3">
                    <div className="min-w-0 flex-1">
                    <div className="flex items-start gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-foreground leading-snug">
                          {page ? (
                            <Link to={page} className="hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 rounded" data-jfy-title>{m.title}</Link>
                          ) : m.applyUrl ? (
                            <a href={m.applyUrl} target="_blank" rel="noopener noreferrer" onClick={() => onApplyOpen?.({ jobId: m.id, company: m.company, title: m.title, applyUrl: m.applyUrl, location: m.location || null })} className="hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 rounded" data-jfy-title>{m.title}</a>
                          ) : m.title}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {m.company}
                          {m.location ? ` · ${m.location}` : ""}
                          {days !== null ? ` · ${days === 0 ? t("accountView.jfyPostedToday", "posted today") : t("accountView.jfyPostedDays", { count: days, n: fmtCount(days, { lng }), defaultValue: "posted {{n}}d ago" })}` : ""}
                        </p>
                      </div>
                      {/* First seen since yesterday (X5). */}
                      {isNew(m.id) && !isTracked && (
                        <span className="shrink-0 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary" data-jfy-new>
                          {t("accountView.jfyNew", "New")}
                        </span>
                      )}
                      {/* The label alone, as the board prints it: 20 is already a strong fit, and "20%" read as a bad score. */}
                      {tier && (
                        <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${tier === "strong" ? "bg-success/10 text-success" : tier === "possible" ? "bg-warning/10 text-warning" : "bg-muted text-muted-foreground"}`}>
                          {tier === "strong"
                            ? t("accountView.jfyFitStrong", "Strong fit")
                            : tier === "possible"
                              ? t("accountView.jfyFitPossible", "Possible fit")
                              : t("accountView.jfyFitStretch", "Stretch")}
                        </span>
                      )}
                    </div>
                    {(() => { const tok = employerToken(m.id); return tok ? <CloseWindowLine company={m.company} age={days} curve={curveOf(tok)} /> : null; })()}
                    </div>
                    {/* One filled button on the card, "See all on the board"; each row's actions are outlined (ease audit 2026-12-19). */}
                    <div className="mt-2 sm:mt-0 flex flex-wrap shrink-0 items-center gap-2" data-testid="jfy-row-actions">
                      <button
                        type="button"
                        onClick={() => void save(m)}
                        disabled={busy || isTracked}
                        aria-label={isTracked
                          ? t("accountView.jfyTrackedLabel", "{{title}} is in your tracker", { title: m.title })
                          : t("accountView.jfySaveLabel", "Save {{title}} to your tracker", { title: m.title })}
                        className={`inline-flex min-h-11 items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${isTracked ? "bg-success/10 text-success" : "border border-primary/40 text-primary hover:bg-primary/10"} disabled:cursor-default`}
                      >
                        {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : isTracked ? <BookmarkCheck className="w-3.5 h-3.5" /> : <BookmarkPlus className="w-3.5 h-3.5" />}
                        {isTracked ? t("accountView.jfyTracked", "In tracker") : t("accountView.jfySave", "Save to tracker")}
                      </button>
                      {/* Saved: the next step is the application itself, the row's one filled button (X6). */}
                      {isTracked && m.applyUrl ? (
                        <a
                          href={m.applyUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => onApplyOpen?.({ jobId: m.id, company: m.company, title: m.title, applyUrl: m.applyUrl, location: m.location || null })}
                          aria-label={t("accountView.jfyApplyLabel", "Apply for {{title}} at {{company}} (opens the employer's page)", { title: m.title, company: m.company })}
                          className="inline-flex min-h-11 items-center gap-1 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90"
                          data-jfy-apply
                        >
                          {t("accountView.jfyApply", "Apply")} <ExternalLink className="w-3 h-3" aria-hidden="true" />
                        </a>
                      ) : page ? (
                        <Link to={page} className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-border px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-muted">
                          {t("accountView.jfyOpen", "Open")}
                        </Link>
                      ) : m.applyUrl ? (
                        <a href={m.applyUrl} target="_blank" rel="noopener noreferrer" onClick={() => onApplyOpen?.({ jobId: m.id, company: m.company, title: m.title, applyUrl: m.applyUrl, location: m.location || null })} className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-border px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-muted">
                          {t("accountView.jfyOpen", "Open")} <ExternalLink className="w-3 h-3" />
                        </a>
                      ) : null}
                      <FollowButton userId={userId} token={employerToken(m.id)} company={m.company} />
                      {!isTracked && (
                        <button
                          type="button"
                          onClick={() => notForMe(m)}
                          aria-label={t("accountView.jfyNotForMeLabel", "Not for me: hide {{title}} at {{company}}", { title: m.title, company: m.company })}
                          className="inline-flex min-h-11 items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted"
                          data-jfy-not-for-me
                        >
                          <ThumbsDown className="w-3.5 h-3.5" aria-hidden="true" />
                          {t("accountView.jfyNotForMe", "Not for me")}
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          {rows.length > 0 && curves.failed && <CurvesFailedLine onRetry={curves.retry} />}
          {result.fitFailed > 0 && result.fitLimit && (
            <p className="text-xs text-warning mb-3" data-fit-limited="">
              {t("accountView.jfyFitLimited", "We've ranked as many jobs as we can for now, so some aren't ranked yet. The board shows them all.")}
            </p>
          )}
          {result.fitFailed > 0 && !result.fitLimit && (
            <p className="text-xs text-warning mb-3">
              {t("accountView.jfyFitFailed", { count: result.fitFailed, n: fmtCount(result.fitFailed, { lng }), defaultValue: result.fitFailed === 1 ? "{{n}} job couldn't be scored just now." : "{{n}} jobs couldn't be scored just now." })}{" "}
              <button type="button" onClick={retry} className="underline hover:text-foreground">{t("accountView.jfyRetry", "Try again")}</button>
            </p>
          )}
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            <Link to={boardHref} className="inline-flex min-h-10 items-center justify-center rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90">
              {t("accountView.jfySeeAll", "See all on the board")}
            </Link>
          </div>
        </>
      )}
    </>,
  );
}
