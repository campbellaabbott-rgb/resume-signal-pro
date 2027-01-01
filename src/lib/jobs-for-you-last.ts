/**
 * THE LAST JOBS FOR YOU LIST, KEPT FOR THE NEXT VISIT (acct round 3, X1).
 *
 * Jobs for you kept its result for one tab for 30 minutes (sessionStorage), so
 * every visit the next day, or in a new tab, waited on the board and the fit
 * scorer with a spinner, up to a minute, before any job showed. The last
 * complete list is now kept in this browser per account, with when it was
 * read and which résumé and field it was read for. The next visit shows it at
 * once, marked as updating, while the fresh read runs; the fresh list then
 * takes its place.
 *
 * Only a complete list is kept (every row scored), and only for the same
 * résumé and field: another résumé's matches are never shown as this one's.
 * Sign-out clears it with the other résumé copies (LOCAL_RESUME_COPY_PREFIXES).
 */
import type { ResumeMatchResult } from "@/lib/resume-matches";
import { resumeFingerprint } from "@/lib/gap-report";
import { LOCAL_RESUME_COPY_PREFIXES } from "@/lib/local-resume-copies";

/** Older than this is not shown at all: postings close. */
export const JFY_LAST_MAX_MS = 7 * 24 * 60 * 60 * 1000;

export const jfyLastKey = (userId: string) => `${LOCAL_RESUME_COPY_PREFIXES.jobsForYou}${userId}`;
const forWhat = (text: string, industry: string | null) => `${resumeFingerprint(text.trim())}:${(industry ?? "").trim().toLowerCase()}`;

export interface JfyLast { at: number; result: ResumeMatchResult }

/** The last list read for this account, résumé and field; null when there is none, or it is another résumé's or too old. */
export function readJfyLast(userId: string, text: string, industry: string | null, now = Date.now()): JfyLast | null {
  try {
    const raw = localStorage.getItem(jfyLastKey(userId));
    if (!raw) return null;
    const v = JSON.parse(raw) as { at?: unknown; for?: unknown; result?: ResumeMatchResult } | null;
    if (!v || typeof v.at !== "number" || v.for !== forWhat(text, industry)) return null;
    if (now - v.at > JFY_LAST_MAX_MS || v.at > now + 60_000) return null;
    if (!v.result || !Array.isArray(v.result.matches)) return null;
    return { at: v.at, result: v.result };
  } catch { return null; }
}

/** Keeps a complete list; a list with unscored rows is not kept. */
export function writeJfyLast(userId: string, text: string, industry: string | null, result: ResumeMatchResult, now = Date.now()): void {
  if (result.fitFailed > 0) return;
  try { localStorage.setItem(jfyLastKey(userId), JSON.stringify({ at: now, for: forWhat(text, industry), result })); } catch { /* full or private */ }
}

/**
 * WHAT IS NEW SINCE YESTERDAY, AND WHAT IS "NOT FOR ME" (acct round 5, X5).
 *
 * Coming back the next day, Jobs for you looked exactly the same: nothing
 * marked what arrived, and a job the person had no use for held a slot every
 * day. Two small per-account lists of board job ids, kept in this browser:
 *
 *  - seen: `base` is every id shown before today, `today` the ids shown today.
 *    The day rolls `today` into `base`. A row is "New" when its id is not in
 *    `base`, so a reload the same day keeps the chip and the count steady. A
 *    first visit ever has no base, so nothing is called new. An account with
 *    a kept list from before this existed (readJfyLast) starts its base there.
 *  - hidden: ids the person marked "Not for me". They never show again for
 *    this account in this browser; Undo takes one back.
 *
 * Only ids are kept (no titles, no résumé), capped so the lists stay small.
 */
const SEEN_CAP = 600;
const HIDDEN_CAP = 300;
export const jfySeenKey = (userId: string) => `rb_jfy_seen_${userId}`;
export const jfyHiddenKey = (userId: string) => `rb_jfy_hidden_${userId}`;

/** The reader's own calendar day, as YYYY-MM-DD. */
export const localDayOf = (ms: number): string => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

interface SeenStore { day: string; base: string[]; today: string[] }
const ids = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

function readSeenRaw(userId: string): SeenStore | null {
  try {
    const raw = localStorage.getItem(jfySeenKey(userId));
    if (!raw) return null;
    const v = JSON.parse(raw) as Partial<SeenStore> | null;
    if (!v || typeof v.day !== "string") return null;
    return { day: v.day, base: ids(v.base), today: ids(v.today) };
  } catch { return null; }
}

/**
 * The ids seen before today (the base "New" is read against), with the store
 * rolled to today. `kept` is the kept list's ids and day, for an account with
 * no seen list yet. Null base: nothing was ever seen here, so nothing is new.
 */
export function readJfySeenBase(userId: string, kept: { at: number; ids: string[] } | null, now = Date.now()): ReadonlySet<string> | null {
  const today = localDayOf(now);
  const s = readSeenRaw(userId);
  if (s) {
    if (s.day === today) return s.base.length > 0 || s.today.length > 0 ? new Set(s.base) : null;
    const base = [...new Set([...s.base, ...s.today])].slice(-SEEN_CAP);
    try { localStorage.setItem(jfySeenKey(userId), JSON.stringify({ day: today, base, today: [] })); } catch { /* full or private */ }
    return base.length > 0 ? new Set(base) : null;
  }
  if (kept && kept.ids.length > 0 && localDayOf(kept.at) !== today) {
    const base = kept.ids.slice(-SEEN_CAP);
    try { localStorage.setItem(jfySeenKey(userId), JSON.stringify({ day: today, base, today: [] })); } catch { /* full or private */ }
    return new Set(base);
  }
  return null;
}

/** Records ids shown today. */
export function markJfySeen(userId: string, shown: readonly string[], now = Date.now()): void {
  if (shown.length === 0) return;
  const today = localDayOf(now);
  const s = readSeenRaw(userId);
  const cur: SeenStore = s && s.day === today ? s : { day: today, base: s ? [...new Set([...s.base, ...s.today])].slice(-SEEN_CAP) : [], today: [] };
  const add = shown.filter((id) => !cur.today.includes(id));
  if (add.length === 0 && s?.day === today) return;
  cur.today = [...cur.today, ...add].slice(-SEEN_CAP);
  try { localStorage.setItem(jfySeenKey(userId), JSON.stringify(cur)); } catch { /* full or private */ }
}

/** The ids this account marked "Not for me" in this browser. */
export function readJfyHidden(userId: string): ReadonlySet<string> {
  try {
    const raw = localStorage.getItem(jfyHiddenKey(userId));
    return new Set(raw ? ids(JSON.parse(raw)) : []);
  } catch { return new Set(); }
}

/** Hides (or, with hide false, brings back) one job id for this account. */
export function setJfyHidden(userId: string, jobId: string, hide: boolean): ReadonlySet<string> {
  const cur = [...readJfyHidden(userId)].filter((x) => x !== jobId);
  const next = hide ? [...cur, jobId].slice(-HIDDEN_CAP) : cur;
  try { localStorage.setItem(jfyHiddenKey(userId), JSON.stringify(next)); } catch { /* full or private */ }
  return new Set(next);
}
