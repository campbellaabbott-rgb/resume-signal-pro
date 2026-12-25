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
