/**
 * CLOSED APPLICATION → REPLACEMENTS THAT FIT (account; rebuilt 2026-12-24).
 *
 * When a tracked posting closes (Account stamps posting_closed_at), a dead end
 * becomes the next application: live openings for the same titles, found the
 * way Jobs for you finds its rows. The résumé's own place (fit-terms: its
 * city, else its state or country, the read Jobs for you makes, shared through
 * lib/account-follow-resume) bounds the search; the board's own scorer
 * (job-fit fit-batch, no AI) ranks the candidates against the matching résumé.
 * Each row saves to the tracker in one click, or opens the apply link.
 *
 * READS ONLY WHEN THE CLOSED ROLES CHANGE. The fetch is keyed on the closed
 * titles and the résumé, never on the tracked ids: a save anywhere on the page
 * used to re-run every board read. Tracked jobs are left out when the rows are
 * drawn, so the spares fill their places. The answer is kept for the tab for
 * 30 minutes per résumé and titles; a failed read is not kept.
 *
 * THE BOARD'S ALLOWANCE IS HONOURED. A standing refusal is said (with its
 * reset), never asked again on its own; a read the board refuses is marked
 * for the page as Jobs for you and Companies you follow do.
 */
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { BookmarkCheck, BookmarkPlus, ExternalLink, Loader2, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { invokeJobBoard } from "@/lib/invoke-job-board";
import { withTimeout } from "@/lib/account-reads";
import { boardBudgetRefusal, markBoardBudgetRefused, readBoardBudgetRefusal, useBoardBudgetRefusal } from "@/lib/board-budget";
import { enrichTrackedJob, saveJobToTracker } from "@/lib/account-job-actions";
import { fitTier } from "@/lib/resume-matches";
import { resumeFingerprint } from "@/lib/gap-report";
import { dateTime as fmtDateTime } from "@/lib/format";
import { readMatchingResume, readRoleOf, RESUME_MIN_CHARS, sessionUserId } from "@/lib/account-follow-resume";
import type { ApplyOpen } from "@/lib/apply-return";

export interface Replacement {
  id: string;
  title: string;
  company: string;
  location: string;
  applyUrl: string;
  fit: number | null;
}
export interface ReplacementResult { jobs: Replacement[]; ranked: boolean; place: string | null }

/** Rows shown; candidates scored (one fit-batch call); rows kept so spares replace tracked ones. */
export const REPLACEMENTS_SHOWN = 3;
const CANDIDATES = 20;
const KEPT = 10;
const CACHE_MS = 30 * 60 * 1000;
const cache = new Map<string, { at: number; p: Promise<ReplacementResult> }>();
/** For tests. */
export function clearReplacementsCache(): void { cache.clear(); }

class BoardRefused extends Error {}

type Row = Record<string, unknown>;
const rowsOf = (d: unknown): Row[] => {
  const j = (d as { jobs?: unknown } | null)?.jobs;
  return Array.isArray(j) ? (j as Row[]).filter((x) => x && typeof x === "object") : [];
};

/**
 * Live postings for the closed titles, near the résumé's place, ranked by fit
 * to the résumé. Without a résumé: the titles alone, unranked (as before).
 * Throws BoardRefused when the board refused for its allowance, and a plain
 * error when no title search answered.
 */
export async function findReplacements(resumeText: string | null, roles: ReadonlyArray<string>): Promise<ReplacementResult> {
  const text = (resumeText ?? "").trim();
  const read = text.length >= RESUME_MIN_CHARS ? await readRoleOf(text).catch(() => null) : null;
  const near = read?.metro ?? read?.place ?? null;
  const filter = near?.filter ?? {};
  const wider = read?.place?.wider ?? null;
  let answered = 0;
  let firstErr: unknown = null;
  const list = async (q: string, f: Record<string, unknown>): Promise<Row[] | null> => {
    try {
      const { data, error } = await withTimeout(invokeJobBoard({ body: { action: "list", q, limit: 10, ...f } }));
      if (error && !data) { firstErr ??= error; return null; }
      answered++;
      const rows = rowsOf(data);
      // Found by title first, as Jobs for you keeps them.
      const titled = rows.filter((j) => j.matchScope !== "description");
      return titled.length > 0 ? titled : rows;
    } catch (e) { firstErr ??= e; return null; }
  };
  const perRole = await Promise.all(roles.map(async (role) => {
    const here = await list(role, filter);
    if (here && here.length === 0 && wider) return (await list(role, wider.filter)) ?? [];
    return here ?? [];
  }));
  if (answered === 0) {
    const refused = await readBoardBudgetRefusal(firstErr).catch(() => null);
    if (refused) { markBoardBudgetRefused(refused); throw new BoardRefused(); }
    throw new Error("board");
  }
  const seen = new Set<string>();
  const cands: Replacement[] = [];
  // Interleaved by title, so each closed role gets its best rows in.
  for (let i = 0; cands.length < CANDIDATES && perRole.some((r) => i < r.length); i++) {
    for (const r of perRole) {
      const j = r[i];
      const id = j && typeof j.id === "string" ? j.id : null;
      const applyUrl = j && typeof j.applyUrl === "string" ? j.applyUrl : "";
      if (!id || !applyUrl || seen.has(id)) continue;
      seen.add(id);
      cands.push({ id, title: String(j.title ?? ""), company: String(j.company ?? ""), location: String(j.location ?? ""), applyUrl, fit: null });
      if (cands.length >= CANDIDATES) break;
    }
  }
  const place = near?.label ?? null;
  if (!text || text.length < RESUME_MIN_CHARS || cands.length === 0) return { jobs: cands.slice(0, KEPT), ranked: false, place };
  let fits: Record<string, number | null> | null = null;
  try {
    const { data, error } = await withTimeout(supabase.functions.invoke("job-fit", { body: { action: "fit-batch", resumeText: text, ids: cands.map((c) => c.id) } }));
    const f = (data as { fits?: Record<string, number | null> } | null)?.fits;
    if (!error && f && typeof f === "object") fits = f;
  } catch { /* unranked rows, said as unranked */ }
  if (!fits) return { jobs: cands.slice(0, KEPT), ranked: false, place };
  const ranked = cands
    .map((c) => ({ ...c, fit: typeof fits![c.id] === "number" ? (fits![c.id] as number) : null }))
    .sort((a, b) => (b.fit ?? -1) - (a.fit ?? -1));
  return { jobs: ranked.slice(0, KEPT), ranked: true, place };
}

function cachedReplacements(resumeText: string | null, roles: string[], fresh: boolean): Promise<ReplacementResult> {
  const key = `${resumeText ? resumeFingerprint(resumeText) : "-"}\n${roles.join("|")}`;
  const hit = cache.get(key);
  if (!fresh && hit && Date.now() - hit.at < CACHE_MS) return hit.p;
  const p = findReplacements(resumeText, roles);
  cache.set(key, { at: Date.now(), p });
  p.catch(() => { if (cache.get(key)?.p === p) cache.delete(key); });
  return p;
}

export interface ClosedReplacementsPanelProps {
  closedCount: number;
  /** The closed applications' titles, "|"-joined: the only thing the fetch is keyed on. */
  rolesKey: string;
  /** Tracked board ids, "|"-joined: left out when the rows are drawn, never a reason to read again. */
  excludeKey?: string;
  /** The matching résumé; read by the panel itself when not handed in. */
  resumeText?: string | null;
  userId?: string | null;
  /** A job just saved to the tracker, with what the save wrote. */
  onTracked?: (row: Record<string, unknown>) => void;
  /** The employer's page opened from Apply: the account asks "Did you apply?" on return (U3). */
  onApplyOpen?: (job: ApplyOpen) => void;
}

export function ClosedReplacementsPanel({ closedCount, rolesKey, excludeKey = "", resumeText, userId, onTracked, onApplyOpen }: ClosedReplacementsPanelProps) {
  const { t, i18n } = useTranslation();
  const lng = i18n.language;
  const [result, setResult] = useState<ReplacementResult | null>(null);
  const [state, setState] = useState<"loading" | "ok" | "failed" | "refused">("loading");
  const [attempt, setAttempt] = useState(0);
  const refusal = useBoardBudgetRefusal();
  // The résumé and the account: handed in, or read here once.
  const [own, setOwn] = useState<{ text: string | null; uid: string | null } | null>(null);
  const handed = resumeText !== undefined;
  useEffect(() => {
    if (handed && userId) return;
    let alive = true;
    void (async () => {
      const uid = userId ?? await sessionUserId();
      const text = handed ? null : uid ? await readMatchingResume(uid).catch(() => null) : null;
      if (alive) setOwn({ text, uid });
    })();
    return () => { alive = false; };
  }, [handed, userId]);
  const text = handed ? (resumeText ?? null) : (own?.text ?? null);
  const ready = handed || own !== null;
  const textKey = text ? resumeFingerprint(text) : "";
  const uid = userId ?? own?.uid ?? null;
  const textRef = useRef(text);
  textRef.current = text;

  useEffect(() => {
    const roles = rolesKey ? rolesKey.split("|").filter(Boolean) : [];
    if (roles.length === 0 || closedCount === 0) { setResult(null); setState("ok"); return; }
    if (!ready) return;
    if (boardBudgetRefusal()) { setState("refused"); return; }
    let cancelled = false;
    setState("loading");
    cachedReplacements(textRef.current, roles, attempt > 0).then(
      (r) => { if (!cancelled) { setResult(r); setState("ok"); } },
      (e) => { if (!cancelled) setState(e instanceof BoardRefused ? "refused" : "failed"); },
    );
    return () => { cancelled = true; };
    // excludeKey is deliberately absent: see the header.
  }, [rolesKey, closedCount, textKey, ready, attempt]);

  const [saving, setSaving] = useState<Set<string>>(new Set());
  const [saved, setSaved] = useState<Set<string>>(new Set());
  const savingRef = useRef<Set<string>>(new Set());
  const exclude = new Set(excludeKey ? excludeKey.split("|").filter(Boolean) : []);
  const rows = (result?.jobs ?? []).filter((j) => saved.has(j.id) || !exclude.has(j.id)).slice(0, REPLACEMENTS_SHOWN);

  const save = async (j: Replacement) => {
    if (!uid || savingRef.current.has(j.id) || saved.has(j.id) || exclude.has(j.id)) return;
    savingRef.current.add(j.id);
    setSaving((s) => new Set(s).add(j.id));
    const r = await withTimeout(saveJobToTracker(uid, { id: j.id, company: j.company, title: j.title, applyUrl: j.applyUrl, location: j.location || null }))
      .catch((): { ok: false } => ({ ok: false }));
    savingRef.current.delete(j.id);
    setSaving((s) => { const n = new Set(s); n.delete(j.id); return n; });
    if (!r.ok) { toast.error(t("accountView.jfySaveFailed", "Couldn't save that job. Try again.")); return; }
    setSaved((s) => new Set(s).add(j.id));
    if (r.already) { toast(t("accountView.jfyAlreadyTracked", "Already in your tracker.")); return; }
    toast.success(t("accountView.jfySaved", "Saved to your application tracker."));
    if (r.row) {
      onTracked?.(r.row);
      const cv = textRef.current;
      if (cv) void enrichTrackedJob(uid, j.id, cv).catch(() => ({}));
    }
  };

  if (closedCount === 0 || !rolesKey) return null;
  if (state === "loading" && !result) return null;
  if (state === "ok" && rows.length === 0) return null;

  const blurb = result?.ranked
    ? (result.place
      ? t("settingsCards.follow.repBlurbNear", "Roles like the ones that closed, near {{place}}, ranked by how well your résumé fits.", { place: result.place })
      : t("settingsCards.follow.repBlurbFit", "Roles like the ones that closed, ranked by how well your résumé fits."))
    : t("accountPage.closedBlurb", "Same roles, live on the board right now — don't lose momentum.");

  return (
    <div className="rounded-2xl border border-primary/25 bg-primary/5 p-5 mb-6" data-testid="closed-replacements">
      <div className="flex items-center gap-2 mb-1">
        <RefreshCw className="w-4 h-4 text-primary shrink-0" />
        <h2 className="font-semibold text-foreground text-sm">
          {t("accountPage.closedHeading", "{{count}} of your applied jobs have closed — here are fresh openings", { count: closedCount })}
        </h2>
      </div>
      {state === "refused" ? (
        <p className="text-xs text-muted-foreground" role="status" data-board-refused>
          {refusal?.resetAt
            ? t("accountView.boardRefused", "The job board's allowance for your connection is used up. It resets at {{when}}.", { when: fmtDateTime(refusal.resetAt, { lng }) })
            : t("accountView.boardRefusedNoTime", "The job board's allowance for your connection is used up for now. Try again later.")}
        </p>
      ) : state === "failed" ? (
        <p className="text-xs text-muted-foreground" role="status">
          {t("accountView.jfyError", "The job board didn't answer just now.")}{" "}
          <button type="button" onClick={() => { if (!boardBudgetRefusal()) setAttempt((n) => n + 1); }} className="font-semibold text-primary hover:underline">{t("accountView.jfyRetry", "Try again")}</button>
        </p>
      ) : (
        <>
          <p className="text-[11px] text-muted-foreground mb-3">{blurb}</p>
          <ul className="space-y-1.5" data-testid="closed-replacement-rows">
            {rows.map((j) => {
              const tier = fitTier(j.fit);
              const isTracked = saved.has(j.id) || exclude.has(j.id);
              const busy = saving.has(j.id);
              return (
                <li key={j.id} className="flex flex-wrap items-center gap-2 border border-border/50 rounded-lg px-3 py-2 bg-card">
                  <div className="flex-1 min-w-0">
                    <span className="text-sm font-medium text-foreground truncate block">{j.title}</span>
                    <span className="text-[11px] text-muted-foreground truncate block">
                      {j.company}{j.location ? ` · ${j.location}` : ""}
                    </span>
                  </div>
                  {tier && (
                    <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${tier === "strong" ? "bg-success/10 text-success" : tier === "possible" ? "bg-warning/10 text-warning" : "bg-muted text-muted-foreground"}`} data-rep-fit={tier}>
                      {tier === "strong" ? t("accountView.jfyFitStrong", "Strong fit") : tier === "possible" ? t("accountView.jfyFitPossible", "Possible fit") : t("accountView.jfyFitStretch", "Stretch")}
                    </span>
                  )}
                  {uid && (
                    <button
                      type="button"
                      onClick={() => void save(j)}
                      disabled={busy || isTracked}
                      aria-label={isTracked
                        ? t("accountView.jfyTrackedLabel", "{{title}} is in your tracker", { title: j.title })
                        : t("accountView.jfySaveLabel", "Save {{title}} to your tracker", { title: j.title })}
                      className={`shrink-0 inline-flex items-center gap-1 text-[11px] px-2.5 py-1 rounded-lg font-semibold transition-colors ${isTracked ? "bg-success/10 text-success" : "border border-primary/40 text-primary hover:bg-primary/10"} disabled:cursor-default`}
                    >
                      {busy ? <Loader2 className="w-3 h-3 animate-spin" /> : isTracked ? <BookmarkCheck className="w-3 h-3" /> : <BookmarkPlus className="w-3 h-3" />}
                      {isTracked ? t("accountView.jfyTracked", "In tracker") : t("accountView.jfySave", "Save to tracker")}
                    </button>
                  )}
                  <a
                    href={j.applyUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => onApplyOpen?.({ jobId: j.id, company: j.company, title: j.title, applyUrl: j.applyUrl, location: j.location || null })}
                    className="shrink-0 inline-flex items-center gap-1 text-[11px] px-2.5 py-1 rounded-lg bg-primary text-primary-foreground font-semibold hover:bg-primary/90 transition-colors"
                  >
                    {t("accountPage.closedApply", "Apply")} <ExternalLink className="w-3 h-3" />
                  </a>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}
