/**
 * COMPANIES YOU FOLLOW (account, 2026-12-19; finished 2026-12-24).
 *
 * A person follows an employer from a tracker row, a Jobs-for-you row, by
 * name here, or in one tap for every employer they have applied to (read from
 * their own tracker rows). A follow is a saved search with the employer scope
 * (lib/company-follows), so the existing search digest can mail its new
 * postings once the person turns the bell on; with a matching résumé on the
 * account the bell also sets fit_threshold, so the mail carries only the new
 * roles that fit it. Per employer the card shows:
 *
 *  - "Actively hiring" when the board's own verdict is positive (fill curve
 *    and growth, the tracker's hiringSignal). Unknown is never "not hiring".
 *  - The tracker's employer-record chip (trackedEmployerChip, which asks
 *    hiringRecordGate first): roles watched come down and stay down, or the
 *    re-list caution. Nothing where the employer page withholds the record.
 *  - Open postings in the person's line of work: the board's list for the
 *    employer's boards and the résumé's title, read by this card itself
 *    (lib/account-follow-resume, the same fit-terms read Jobs for you makes),
 *    so landing straight on Applications is scoped too. Without a title,
 *    every open posting there.
 *  - New since the last visit: the board's count by the digest's rule
 *    (newSince the search's last_seen_at), as the Saved searches badge counts.
 *  - A layoff filing made public in the last 90 days, through the board's own
 *    chip with its source link. No row is never "no filing": it prints nothing.
 *
 * READS: the follows (one store for the page); one batched fill-curve, growth
 * and layoff read for every followed employer; two counted board reads per
 * employer for the first FOLLOW_CARD_MAX, made only once the role is known,
 * kept for the tab (followReads) and never made while the board's allowance
 * is refused. Every board read is additive.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Activity, Bell, BellOff, Building2, Loader2, Plus, Search, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { invokeJobBoard } from "@/lib/invoke-job-board";
import { searchToBoardBody, searchToQuery, type JobSearchParams } from "@/lib/job-search-params";
import { writeWithDigestLocale } from "@/lib/saved-search-locale";
import { homePostingPath } from "@/lib/home/posting-href";
import { count as fmtCount, dateTime as fmtDateTime } from "@/lib/format";
import { withTimeout } from "@/lib/account-reads";
import { SAVED_SEARCH_LIMIT } from "@/lib/account-job-actions";
import { boardBudgetRefusal, markBoardBudgetRefused, readBoardBudgetRefusal, useBoardBudgetRefusal } from "@/lib/board-budget";
import { employerToken, hiringSignal, type HiringVerdictFn } from "@/lib/tracker-intel";
import { FOLLOW_CARD_MAX, FOLLOW_FIT_THRESHOLD, FOLLOW_READ_TTL_MS, followCompanies, followCompany, followReads, followTokens, follows, followableToken, loadFollows, setFollowMail, unfollow, useFollows, type FollowRow } from "@/lib/company-follows";
import { useHiddenSavedSearches } from "@/lib/saved-search-hidden";
import { readMatchingResume, readRoleOf } from "@/lib/account-follow-resume";
import { trackedEmployerChip, type TrackedEmployerRecord } from "@/lib/tracked-employer-chip";
import { CurvesFailedLine, useFillCurves } from "@/components/account/ClosingSoon";
import { useGrowthVerdicts } from "@/components/account/TrackerRowIntel";
import { LayoffFilingChip, useEmployerLayoffFilings, type LayoffFiling } from "@/components/jobs/LayoffFilingLine";
import type { FillCurve } from "@/lib/board-job";

/** How long the card waits before its one quiet retry of a failed first read (round 12). */
export const FOLLOW_RETRY_MS = 1200;

/** A filing shows when it was made public within this many days. */
export const FOLLOW_LAYOFF_DAYS = 90;

/** True when the filing was made public inside the window (dates are YYYY-MM-DD). */
export function filedWithin(row: Pick<LayoffFiling, "publicDate"> | null | undefined, days = FOLLOW_LAYOFF_DAYS, now = Date.now()): boolean {
  if (!row) return false;
  const at = Date.parse(`${row.publicDate}T00:00:00Z`);
  return Number.isFinite(at) && now - at <= days * 86_400_000 && at <= now + 86_400_000;
}

/** The name a follow is saved under: the employer page's watch name, so the two are one row in English. */
export function useFollowName() {
  const { t } = useTranslation();
  return (company: string) => t("accountView.followName", "New roles at {{company}}", { company });
}

/** Follow / Following, for a tracker row or a Jobs-for-you row. Nothing for a shared board name. */
export function FollowButton({ userId, token, company, compact = false }: { userId: string; token: string | null | undefined; company: string; compact?: boolean }) {
  const { t, i18n } = useTranslation();
  const { rows, status } = useFollows(userId);
  const nameOf = useFollowName();
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  if (!followableToken(token) || !company.trim()) return null;
  const on = follows(rows, token);
  const go = async () => {
    if (on || busy || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    const r = await followCompany(userId, token, nameOf(company), i18n.language);
    busyRef.current = false;
    setBusy(false);
    if (r === "full") { toast.error(t("accountView.savedSearchesFull", "You have {{n}} saved searches, the most an account holds, and a followed company is one of them. Delete one under Saved searches, then try again.", { n: fmtCount(SAVED_SEARCH_LIMIT, { lng: i18n.language }) })); return; }
    if (r === "failed") { toast.error(t("accountView.followFailed", "Couldn't follow {{company}}. Try again.", { company })); return; }
    toast.success(r === "already"
      ? t("accountView.followAlready", "You already follow {{company}}.", { company })
      : t("accountView.followDone", "Following {{company}}. See it under Companies you follow; turn on its email there if you want new roles mailed.", { company }));
  };
  return (
    <button
      type="button"
      onClick={() => void go()}
      disabled={busy || on || status === "loading"}
      /* The visible words first in the name (round 11, WCAG 2.5.3: a voice user says "Follow company"). Disabled once on, so the state is in the name, not aria-pressed. */
      aria-label={on ? t("accountView.followingLabel", "Following: {{company}}", { company }) : t("accountView.followLabel", "Follow company: {{company}}", { company })}
      className={compact
        ? `mt-1 inline-flex items-center gap-1 text-xs font-medium transition-colors disabled:cursor-default ${on ? "text-success" : "text-primary hover:underline"}`
        : `inline-flex min-h-11 items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors disabled:cursor-default ${on ? "border-success/30 bg-success/10 text-success" : "border-border text-foreground hover:bg-muted"}`}
      data-follow={on ? "on" : "off"}
    >
      {busy ? <Loader2 className={compact ? "w-3 h-3 animate-spin" : "w-3.5 h-3.5 animate-spin"} /> : on ? <Building2 className={compact ? "w-3 h-3" : "w-3.5 h-3.5"} /> : <Plus className={compact ? "w-3 h-3" : "w-3.5 h-3.5"} />}
      {on ? t("accountView.following", "Following") : t("accountView.follow", "Follow company")}
    </button>
  );
}

/** The employers a person applied to (any tracker row past Saved) that they do not follow yet, first rows first. */
export function appliedEmployers(
  apps: ReadonlyArray<{ job_id?: unknown; company?: unknown; status?: unknown }>,
  followed: ReadonlyArray<FollowRow>,
): Array<{ token: string; company: string }> {
  const out: Array<{ token: string; company: string }> = [];
  const seen = new Set<string>();
  for (const a of apps) {
    if (!a || a.status === "saved") continue;
    const tok = employerToken(typeof a.job_id === "string" ? a.job_id : null);
    const company = typeof a.company === "string" ? a.company.trim() : "";
    if (!followableToken(tok) || !company || seen.has(tok) || follows(followed, tok)) continue;
    seen.add(tok);
    out.push({ token: tok, company });
  }
  return out;
}

/** One tap: follow every employer on the tracker the person has applied to. Read from their own rows. */
function FollowApplied({ userId, rows }: { userId: string; rows: ReadonlyArray<FollowRow> }) {
  const { t, i18n } = useTranslation();
  const nameOf = useFollowName();
  const [apps, setApps] = useState<Array<{ job_id?: unknown; company?: unknown; status?: unknown }>>([]);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const r = await withTimeout(Promise.resolve((supabase as unknown as { from: (t: string) => any }) // eslint-disable-line @typescript-eslint/no-explicit-any
          .from("user_applications").select("job_id, company, status").eq("user_id", userId).order("created_at", { ascending: false }).limit(300)));
        if (alive && Array.isArray((r as { data?: unknown } | null)?.data)) setApps((r as { data: typeof apps }).data);
      } catch { /* the one-tap offer is additive: nothing shows */ }
    })();
    return () => { alive = false; };
  }, [userId]);
  const todo = appliedEmployers(apps, rows);
  if (todo.length === 0) return null;
  const go = async () => {
    if (busy || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    const r = await followCompanies(userId, todo.map((x) => ({ token: x.token, name: nameOf(x.company) })), i18n.language);
    busyRef.current = false;
    setBusy(false);
    if (r.full) toast.error(t("accountView.savedSearchesFull", "You have {{n}} saved searches, the most an account holds, and a followed company is one of them. Delete one under Saved searches, then try again.", { n: fmtCount(SAVED_SEARCH_LIMIT, { lng: i18n.language }) }));
    else if (r.failed > 0) toast.error(t("settingsCards.follow.bulkSome", { count: r.failed, n: fmtCount(r.failed, { lng: i18n.language }), defaultValue: "Followed {{done}}; {{n}} couldn't be followed. Try again.", done: fmtCount(r.followed, { lng: i18n.language }) }));
    else toast.success(t("settingsCards.follow.bulkDone", { count: r.followed + r.already, n: fmtCount(r.followed + r.already, { lng: i18n.language }), defaultValue: "Following {{n}} employers." }));
  };
  return (
    <button type="button" onClick={() => void go()} disabled={busy} data-follow-applied={todo.length}
      className="mt-3 inline-flex min-h-9 coarse:min-h-11 items-center gap-1.5 rounded-lg border border-primary/40 px-3 py-1.5 text-xs font-semibold text-primary hover:bg-primary/10 disabled:cursor-default">
      {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
      {t("settingsCards.follow.bulk", { count: todo.length, n: fmtCount(todo.length, { lng: i18n.language }), defaultValue: "Follow the {{n}} employers you've applied to" })}
    </button>
  );
}

interface SuggestHit { name: string; tokens: string[]; open_roles?: number | string | null }
type Rpc = (fn: string, args?: Record<string, unknown>) => Promise<{ data?: unknown; error?: unknown } | undefined>;

/** Follow by name: the board's own employer lookup (get_company_suggest), 3+ letters, debounced. */
function FollowByName({ userId }: { userId: string }) {
  const { t, i18n } = useTranslation();
  const nameOf = useFollowName();
  const { rows } = useFollows(userId);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<SuggestHit[]>([]);
  const [state, setState] = useState<"idle" | "ok" | "error">("idle");
  const [busy, setBusy] = useState<string | null>(null);
  const busyRef = useRef(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const s = q.trim();
    if (s.length < 3) { setHits([]); setState("idle"); return; }
    let alive = true;
    const id = setTimeout(() => {
      void withTimeout((supabase as unknown as { rpc: Rpc }).rpc("get_company_suggest", { p_q: s }))
        .then((r) => {
          if (!alive) return;
          // A failed lookup is not "we don't carry them".
          if (r?.error || !Array.isArray(r?.data)) { setHits([]); setState("error"); return; }
          setHits((r.data as SuggestHit[]).filter((h) => Array.isArray(h?.tokens) && h.tokens.some(followableToken)).slice(0, 6));
          setState("ok");
        })
        .catch(() => { if (alive) { setHits([]); setState("error"); } });
    }, 250);
    return () => { alive = false; clearTimeout(id); };
  }, [q, attempt]);
  const pick = async (h: SuggestHit) => {
    const boards = h.tokens.filter(followableToken);
    if (!boards.length || busy || busyRef.current) return;
    busyRef.current = true;
    setBusy(h.name);
    const r = await followCompany(userId, boards[0], nameOf(h.name), i18n.language, boards);
    busyRef.current = false;
    setBusy(null);
    if (r === "full") { toast.error(t("accountView.savedSearchesFull", "You have {{n}} saved searches, the most an account holds, and a followed company is one of them. Delete one under Saved searches, then try again.", { n: fmtCount(SAVED_SEARCH_LIMIT, { lng: i18n.language }) })); return; }
    if (r === "failed") { toast.error(t("accountView.followFailed", "Couldn't follow {{company}}. Try again.", { company: h.name })); return; }
    toast.success(r === "already" ? t("accountView.followAlready", "You already follow {{company}}.", { company: h.name }) : t("accountView.followDoneHere", "Following {{company}}.", { company: h.name }));
    setQ("");
  };
  return (
    <div className="mt-3">
      <label className="relative block">
        <span className="sr-only">{t("accountView.followSearchPh", "Follow a company: type its name")}</span>
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t("accountView.followSearchPh", "Follow a company: type its name")}
          className="w-full rounded-lg border border-border bg-background py-2 pl-9 pr-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/40 coarse:text-base"
        />
      </label>
      {state === "error" && (
        <p className="mt-2 text-xs text-muted-foreground" role="status">
          {t("accountView.followSearchError", "The company lookup didn't answer just now. Try again in a moment.")}{" "}
          <button type="button" onClick={() => setAttempt((n) => n + 1)} className="font-semibold text-primary hover:underline">{t("accountView.jfyRetry", "Try again")}</button>
        </p>
      )}
      {state === "ok" && hits.length === 0 && <p className="mt-2 text-xs text-muted-foreground" role="status">{t("accountView.followSearchNone", "No employer by that name on our board yet.")}</p>}
      {hits.length > 0 && (
        <ul className="mt-2 divide-y divide-border rounded-lg border border-border bg-card" data-testid="follow-hits">
          {hits.map((h) => {
            const on = h.tokens.some((tok) => follows(rows, tok));
            const open = Number(h.open_roles);
            return (
              <li key={h.name} className="flex items-center gap-2 px-3 py-2">
                <span className="min-w-0 flex-1 text-sm text-foreground truncate">{h.name}</span>
                {Number.isFinite(open) && open > 0 && <span className="shrink-0 text-xs text-muted-foreground">{t("accountView.followHitOpen", "{{n}} open", { n: fmtCount(open, { lng: i18n.language }) })}</span>}
                <button
                  type="button"
                  onClick={() => void pick(h)}
                  disabled={on || busy !== null}
                  className={`inline-flex min-h-9 coarse:min-h-11 shrink-0 items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold disabled:cursor-default ${on ? "bg-success/10 text-success" : "bg-primary text-primary-foreground hover:bg-primary/90"}`}
                >
                  {busy === h.name ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
                  {on ? t("accountView.following", "Following") : t("accountView.followShort", "Follow")}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

interface BoardRow { id?: unknown; company?: unknown; title?: unknown }
interface CompanyReads { total: number | null; capped: boolean; jobs: BoardRow[]; fresh: { n: number; capped: boolean } | null; failed: boolean; refused: boolean }
type Invoked = { data?: unknown; error?: unknown } | null | undefined;

/**
 * The two board reads for one employer: open in the person's line of work,
 * and new since the last visit. Each has a 15-second clock. A board refusal
 * (its allowance used) is marked for the page and never retried on its own;
 * a failure offers Try again. An answer for a role, a follow or a watermark
 * the card no longer shows is dropped. `ready` false (the role still being
 * read) asks nothing yet, so the card never reads once without the role and
 * again with it. The same question within FOLLOW_READ_TTL_MS is answered from
 * followReads; Try again (attempt > 0) asks afresh.
 */
async function readCompany(row: FollowRow, role: string | null): Promise<CompanyReads> {
  const companies = followTokens(row);
  const [openRes, freshRes] = await Promise.allSettled([
    withTimeout(invokeJobBoard({ body: { action: "list", companies, q: role || undefined, limit: 3 } })),
    row.last_seen_at
      ? withTimeout(invokeJobBoard({ body: { action: "list", ...searchToBoardBody(row.params), countOnly: true, newSince: row.last_seen_at } }))
      : Promise.resolve(null),
  ]);
  const errOf = (r: PromiseSettledResult<Invoked>) => (r.status === "rejected" ? r.reason : r.value?.error);
  const openErr = errOf(openRes as PromiseSettledResult<Invoked>);
  const refused = (await readBoardBudgetRefusal(openErr).catch(() => null)) ?? (await readBoardBudgetRefusal(errOf(freshRes as PromiseSettledResult<Invoked>)).catch(() => null));
  if (refused) markBoardBudgetRefused(refused);
  const open = openRes.status === "fulfilled" && !openErr ? (openRes.value as Invoked)?.data as { total?: unknown; countCapped?: unknown; jobs?: unknown } | null : null;
  const fresh = freshRes.status === "fulfilled" && freshRes.value && !(freshRes.value as Invoked)?.error ? (freshRes.value as Invoked)?.data as { total?: unknown; countCapped?: unknown } | null : null;
  return {
    total: typeof open?.total === "number" ? open.total : null,
    capped: open?.countCapped === true,
    jobs: Array.isArray(open?.jobs) ? (open!.jobs as BoardRow[]).filter((j) => j && typeof j === "object").slice(0, 3) : [],
    fresh: typeof fresh?.total === "number" ? { n: fresh.total, capped: fresh.countCapped === true } : null,
    failed: !open,
    refused: !!refused,
  };
}

function useCompanyReads(row: FollowRow, role: string | null, attempt: number, ready = true): CompanyReads | null {
  const [out, setOut] = useState<CompanyReads | null>(null);
  const ask = `${row.id}\n${followTokens(row).join(",")}\n${role ?? ""}\n${row.last_seen_at ?? ""}`;
  useEffect(() => {
    let cancelled = false;
    setOut(null);
    if (!ready) return;
    if (boardBudgetRefusal()) { setOut({ total: null, capped: false, jobs: [], fresh: null, failed: true, refused: true }); return; }
    const hit = followReads.get(ask);
    let p: Promise<CompanyReads>;
    if (attempt === 0 && hit && Date.now() - hit.at < FOLLOW_READ_TTL_MS) p = hit.p as Promise<CompanyReads>;
    else {
      p = readCompany(row, role);
      followReads.set(ask, { at: Date.now(), p });
      // A failed or refused answer is not kept: the next card, or Try again, asks again.
      void p.then((r) => { if ((r.failed || r.refused) && followReads.get(ask)?.p === p) followReads.delete(ask); }, () => { if (followReads.get(ask)?.p === p) followReads.delete(ask); });
    }
    p.then((r) => { if (!cancelled) setOut(r); }, () => { if (!cancelled) setOut({ total: null, capped: false, jobs: [], fresh: null, failed: true, refused: false }); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ask, attempt, ready]);
  return out;
}

/**
 * The role this card scopes "open jobs" to: the one the page hands down (Jobs
 * for you's read) when it has one, else the card's own read of the matching
 * résumé. `ready` is false until one of them has answered.
 */
function useCardRole(userId: string, given: string | null | undefined): { role: string | null; ready: boolean; hasResume: boolean } {
  const [own, setOwn] = useState<{ role: string | null; hasResume: boolean } | null>(null);
  useEffect(() => {
    let alive = true;
    setOwn(null);
    void readMatchingResume(userId)
      .then(async (text) => {
        if (!text) return { role: null, hasResume: false };
        const r = await readRoleOf(text).catch(() => ({ role: "" }));
        return { role: r.role || null, hasResume: true };
      })
      .catch(() => ({ role: null, hasResume: false }))
      .then((v) => { if (alive) setOwn(v); });
    return () => { alive = false; };
  }, [userId]);
  const role = given || own?.role || null;
  return { role, ready: !!given || own !== null, hasResume: own?.hasResume === true || !!given };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const searches = () => (supabase as unknown as { from: (t: string) => any }).from("user_job_searches");

function FollowedCompany({ row, role, ready = true, hasResume = false, hiring, record, filing }: {
  row: FollowRow; role: string | null; ready?: boolean; hasResume?: boolean; hiring: boolean;
  record?: TrackedEmployerRecord | null; filing: LayoffFiling | null | undefined;
}) {
  const { t, i18n } = useTranslation();
  const lng = i18n.language;
  const navigate = useNavigate();
  const [attempt, setAttempt] = useState(0);
  const reads = useCompanyReads(row, role, attempt, ready);
  const chip = trackedEmployerChip(record);
  const refusal = useBoardBudgetRefusal();
  const [mail, setMail] = useState(row.digest_opt_in === true);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  useEffect(() => { setMail(row.digest_opt_in === true); }, [row.digest_opt_in]);
  const fromBoard = reads?.jobs.find((j) => typeof j.company === "string" && j.company.trim())?.company;
  const name = typeof fromBoard === "string" ? fromBoard : (row.name || followTokens(row)[0] || "");
  const roleParams: JobSearchParams = role ? { ...row.params, q: role } : row.params;
  const n = (x: number, capped: boolean) => `${fmtCount(x, { lng })}${capped ? "+" : ""}`;
  // Opening the new postings moves the watermark, as the Saved searches card does.
  const openNew = () => {
    void writeWithDigestLocale(lng, (lang) => searches().update({ last_seen_at: new Date().toISOString(), ...lang }).eq("id", row.id)).then(() => {}, () => {});
    navigate(searchToQuery(row.params));
  };
  const toggleMail = async () => {
    if (busy || busyRef.current) return;
    busyRef.current = true;
    const next = !mail;
    setBusy(true);
    setMail(next);
    // With a résumé on file the daily mail carries only the new roles that fit it.
    const ok = await setFollowMail(row.id, next, lng, next && hasResume ? FOLLOW_FIT_THRESHOLD : undefined);
    busyRef.current = false;
    setBusy(false);
    if (!ok) { setMail(!next); toast.error(t("accountView.digestSaveFailed", "Couldn't save that change to your email alert, so it is back as it was. Try again.")); }
  };
  const drop = async () => {
    if (busy || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    const ok = await unfollow(row.id);
    busyRef.current = false;
    setBusy(false);
    if (!ok) toast.error(t("accountView.unfollowFailed", "Couldn't stop following. It is still saved: try again."));
  };
  return (
    <li className="rounded-xl border border-border bg-card px-3 py-2.5" data-followed={followTokens(row)[0]}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <p className="min-w-0 flex-1 text-sm font-semibold text-foreground truncate">{name}</p>
        {hiring && (
          <span className="inline-flex items-center gap-1 text-xs font-medium text-success whitespace-nowrap" data-follow-hiring
            title={t("accountView.intelHiringTip", "From this employer's own job board, as our board reads it: roles we watched come down and stay down over the last 90 days, or more roles listed than a week earlier. A role coming down is not proof of a hire.")}>
            <Activity className="w-3 h-3 shrink-0" />
            {t("accountView.intelHiring", "Actively hiring")}
          </span>
        )}
        {filedWithin(filing) && <span className="text-xs" data-follow-layoff><LayoffFilingChip row={filing} /></span>}
      </div>
      {chip?.kind === "stayed-down" && (
        <p className="mt-0.5 text-xs text-success" data-follow-record="stayed-down">{t("jobsPage.verdictTakedownsObserved", "we watched {{n}} of its roles come off the board and stay off", { n: chip.n })}</p>
      )}
      {chip?.kind === "churn" && (
        <p className="mt-0.5 text-xs text-warning" data-follow-record="churn">{t("jobsPage.verdictChurnFloor", "{{n}} roles we watched come down came back under the same posting or had another posting with the same title live when they came down", { n: chip.n })}</p>
      )}
      {reads === null ? (
        <p className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground" role="status"><Loader2 className="w-3 h-3 animate-spin" />{t("accountView.followReading", "Reading their board…")}</p>
      ) : reads.refused ? (
        <p className="mt-1 text-xs text-muted-foreground" role="status" data-board-refused>
          {refusal?.resetAt
            ? t("accountView.boardRefused", "The job board's allowance for your connection is used up. It resets at {{when}}.", { when: fmtDateTime(refusal.resetAt, { lng }) })
            : t("accountView.boardRefusedNoTime", "The job board's allowance for your connection is used up for now. Try again later.")}
        </p>
      ) : reads.failed ? (
        <p className="mt-1 text-xs text-muted-foreground" role="status">
          {t("accountView.followReadFailed", "Their board didn't answer just now.")}{" "}
          <button type="button" onClick={() => setAttempt((n) => n + 1)} className="font-semibold text-primary hover:underline">{t("accountView.jfyRetry", "Try again")}</button>
        </p>
      ) : (
        <>
          <p className="mt-1 text-xs text-muted-foreground">
            <Link to={searchToQuery(roleParams)} className="font-medium text-primary hover:underline">
              {role
                ? t("accountView.followOpenRole", "{{n}} open {{role}} jobs", { n: n(reads.total ?? 0, reads.capped), role })
                : t("accountView.followOpenAll", "{{n}} open jobs", { n: n(reads.total ?? 0, reads.capped) })}
            </Link>
            {reads.fresh && reads.fresh.n > 0 && (
              <>
                {" · "}
                <button type="button" onClick={openNew} className="font-medium text-foreground hover:underline" data-follow-new>
                  {t("accountView.followNew", "{{n}} new since your last visit", { n: n(reads.fresh.n, reads.fresh.capped) })}
                </button>
              </>
            )}
          </p>
          {reads.jobs.length > 0 && (
            <ul className="mt-1.5 space-y-1">
              {reads.jobs.map((j) => {
                const id = typeof j.id === "string" ? j.id : null;
                const title = typeof j.title === "string" ? j.title : null;
                const page = id ? homePostingPath(id) : null;
                return title ? (
                  <li key={id ?? title} className="text-xs text-foreground truncate">
                    {page ? <Link to={page} className="hover:underline">{title}</Link> : title}
                  </li>
                ) : null;
              })}
            </ul>
          )}
        </>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => void toggleMail()} disabled={busy} aria-pressed={mail}
          className={`inline-flex min-h-9 coarse:min-h-11 items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-semibold disabled:cursor-default ${mail ? "border-primary/40 bg-primary/10 text-primary" : "border-border text-foreground hover:bg-muted"}`}>
          {mail ? <Bell className="w-3.5 h-3.5" /> : <BellOff className="w-3.5 h-3.5" />}
          {mail ? t("accountView.followMailOn", "Emailing you new roles daily") : t("accountView.followMailOff", "Email me their new roles")}
        </button>
        {mail && typeof row.fit_threshold === "number" && row.fit_threshold > 0 && (
          <span className="text-xs text-muted-foreground" data-follow-fit-only>{t("settingsCards.follow.mailFitOnly", "Only roles that fit your résumé")}</span>
        )}
        <button type="button" onClick={() => void drop()} disabled={busy}
          aria-label={t("accountView.unfollowLabel", "Unfollow: {{company}}", { company: name })}
          className="inline-flex min-h-9 coarse:min-h-11 items-center gap-1 rounded-lg px-2 py-1.5 text-xs text-muted-foreground hover:text-foreground disabled:cursor-default">
          <X className="w-3.5 h-3.5" /> {t("accountView.unfollow", "Unfollow")}
        </button>
      </div>
    </li>
  );
}

/** `verdict` is the board page's own hiring verdict, handed in by the account page (a component cannot import the board page). */
export function CompaniesYouFollow({ userId, role: givenRole, verdict }: { userId: string; role?: string | null; verdict: HiringVerdictFn }) {
  const { t } = useTranslation();
  const { status, rows: followed, timedOut } = useFollows(userId);
  // A follow deleted under Saved searches leaves this list at once, not when its Undo runs out (acct round 3).
  const hidden = useHiddenSavedSearches();
  const rows = useMemo(() => (hidden.size ? followed.filter((r) => !hidden.has(r.id)) : followed), [followed, hidden]);
  const { role, ready, hasResume } = useCardRole(userId, givenRole);
  const shown = rows.slice(0, FOLLOW_CARD_MAX);
  const leads = shown.map((r) => followTokens(r)[0]).filter((x): x is string => !!x);
  const curves = useFillCurves(leads);
  const curveOf = curves.curveOf;
  const growthOf = useGrowthVerdicts(leads);
  const layoffOf = useEmployerLayoffFilings(leads);
  /*
   * ONE QUIET RETRY BEFORE THE ERROR (round 12). The first read of the page
   * can lose to the other reads the Applications view sends at the same
   * moment (withTimeout), and "We couldn't load the companies you follow"
   * showed though Try again then loaded at once. A first failure with
   * nothing held asks once more by itself after a short wait, still saying
   * "Loading"; only a second failure shows the error and its Try again.
   * A read that already waited out the 15-second timeout is not asked again
   * by itself: the error and Try again show at once.
   */
  const retried = useRef(false);
  const [retrying, setRetrying] = useState(false);
  useEffect(() => {
    if (status !== "failed" || rows.length > 0 || retried.current || timedOut) return;
    retried.current = true;
    setRetrying(true);
    const tm = setTimeout(() => { void loadFollows().finally(() => setRetrying(false)); }, FOLLOW_RETRY_MS);
    return () => { clearTimeout(tm); setRetrying(false); };
  }, [status, rows.length, timedOut]);
  return (
    <section id="companies" data-testid="companies-you-follow" className="rounded-2xl border border-border bg-card p-4 sm:p-5 mb-6 scroll-mt-28">
      <div className="flex items-center gap-2 mb-1">
        <Building2 className="w-4 h-4 text-primary shrink-0" />
        <h2 className="font-semibold text-foreground text-sm">{t("accountView.followTitle", "Companies you follow")}</h2>
        {rows.length > 0 && <span className="ml-auto text-xs text-muted-foreground">{t("accountView.followCount", "{{count}} followed", { count: rows.length })}</span>}
      </div>
      <p className="text-xs text-muted-foreground">{t("accountView.followSub", "Employers you want to work for: whether they are hiring, what is open in your line of work, what is new since you last looked, and any layoff filing in the last 90 days.")}</p>
      {status === "failed" && rows.length === 0 && !retrying && (retried.current || timedOut) ? (
        <div className="mt-3" role="status">
          <p className="text-sm text-muted-foreground mb-2">{t("accountView.followLoadFailed", "We couldn't load the companies you follow. Nothing is lost.")}</p>
          <button type="button" onClick={() => void loadFollows()} className="text-xs font-semibold text-primary hover:underline">{t("accountView.jfyRetry", "Try again")}</button>
        </div>
      ) : status !== "ok" && rows.length === 0 ? (
        <p className="mt-3 flex items-center gap-2 text-sm text-muted-foreground" role="status"><Loader2 className="w-4 h-4 animate-spin" />{t("accountView.followLoading", "Loading the companies you follow…")}</p>
      ) : rows.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground" data-follow-empty>{t("accountView.followEmpty", "You don't follow any company yet. Follow one to see its open jobs in your field and get its new postings by email: type its name below.")}</p>
      ) : (
        <ul className="mt-3 space-y-2">
          {shown.map((r) => {
            const lead = followTokens(r)[0];
            return (
              <FollowedCompany
                key={r.id}
                row={r}
                role={role}
                ready={ready}
                hasResume={hasResume}
                record={lead ? (curveOf(lead) as TrackedEmployerRecord | null | undefined) : null}
                hiring={lead ? hiringSignal(curveOf(lead) as Partial<FillCurve> | null | undefined, growthOf(lead) ?? null, verdict) === "positive" : false}
                filing={lead ? layoffOf(lead) : undefined}
              />
            );
          })}
        </ul>
      )}
      {rows.length > 0 && curves.failed && <CurvesFailedLine onRetry={curves.retry} what="hiring" />}
      {rows.length > FOLLOW_CARD_MAX && (
        <p className="mt-2 text-xs text-muted-foreground">{t("accountView.followMore", "{{n}} more under Saved searches.", { n: rows.length - FOLLOW_CARD_MAX })}</p>
      )}
      {status === "ok" && <FollowApplied userId={userId} rows={rows} />}
      <FollowByName userId={userId} />
    </section>
  );
}
