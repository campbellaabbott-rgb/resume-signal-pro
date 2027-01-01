/**
 * CHECK FIT, IN PLACE (owner, 2026-12-22: "The check fit button isn't working.
 * It gives an error message and looks like it has a clunky process ... make
 * this as easy as possible, like a couple of clicks").
 *
 * WHAT IT WAS. Check fit verified the posting with its employer, fetched its
 * description from the board, wrote a hand-off and navigated to the generic
 * scanner, which asked for the résumé again, even when the board already held
 * one and was scoring the page with it. Any of four steps could end in the
 * toast "Couldn't load that posting": a board budget refusal, a description
 * the feed did not return, one under the hand-off's 80 characters, or a
 * network failure; and a confirmed closure ended in its own toast.
 *
 * WHAT IT IS. The board's own scorer (job-fit fit-batch) scores the one posting
 * from the stored row, against the résumé the board already finds; the answer
 * is shown where the click was. No verify call (Workday's vendor challenges
 * nearly every check, and a fit score does not need one), no description
 * client-side, no navigation. A posting the scorer holds no description for is
 * scored from the posting's own description through application-fit, the
 * tracker's scorer, which reads the same scoring module.
 *
 * Every function here answers; none throws.
 */
import { track } from "@/lib/analytics/core";
import { supabase } from "@/integrations/supabase/client";
import { resilientCallers } from "@/lib/resilient-edge-function";
import { parseFailureCopy } from "@/lib/parse-failure-copy";
import { readTextFile } from "@/lib/resumeText";
import { BOARD_KEPT_DAYS } from "@/lib/resume-retention";

/** The board's own key for a résumé added on the board (Jobs.tsx resolveFitResume source 0). */
export const BOARD_RESUME_KEY = "rb_board_resume";
/** The scanner's stash of this tab's fresh scan (Jobs.tsx resolveFitResume source 2). */
export const SCAN_RESUME_KEY = "rb_resume_for_fit";
/** job-fit and application-fit refuse a résumé shorter than this. */
export const MIN_RESUME_CHARS = 100;
/** parse-pdf's and parse-docx's own limit (Index.tsx MAX_UPLOAD_SIZE_BYTES). */
export const MAX_RESUME_FILE_BYTES = 10 * 1024 * 1024;

export type FitUnscoredReason = "no_description" | "no_recognised_terms" | "no_resume_terms";
export type FitOutcome =
  | { kind: "score"; pct: number; matched: string[]; missing: string[] }
  | { kind: "unscored"; reason: FitUnscoredReason }
  | { kind: "limited"; window: "1h" | "24h"; resetAt?: number }
  | { kind: "failed"; cause?: FitFailCause };

/**
 * WHY A CHECK FAILED, WHEN IT WAS NOT US (round 10). Walked 2026-12-24 with the
 * network off: the panel said "That's on our side, not your résumé", which was
 * false, and offered the full report, which cannot load offline either. A
 * check that could not reach us ("offline": the browser says it is offline, or
 * the request never left it) or that ran past FIT_CALL_TIMEOUT_MS ("timeout")
 * now says so in one line; no cause is a failure on our side.
 */
export type FitFailCause = "offline" | "timeout";
function failure(e?: unknown): FitOutcome {
  const offline = typeof navigator !== "undefined" && navigator.onLine === false;
  if (offline) return { kind: "failed", cause: "offline" };
  if (e instanceof Error && e.message === TIMED_OUT) return { kind: "failed", cause: "timeout" };
  const name = (e as { name?: unknown } | null | undefined)?.name;
  if (name === "FunctionsFetchError" || e instanceof TypeError) return { kind: "failed", cause: "offline" };
  return { kind: "failed" };
}

/**
 * THE TIME THE FREE CHECKS COME BACK (round 10). "They come back within the
 * hour" left the reader to guess; the refusal now names a clock time. job-fit's
 * window runs from its first call and at most an hour (a day, for a keyed
 * caller's 24h window) past the refusal, so "by" this time is always true.
 */
export function limitResetAt(window: "1h" | "24h", now: number = Date.now()): number {
  return now + (window === "24h" ? 86_400_000 : 3_600_000);
}

/** The board's tiers, its own thresholds (JobCard fitTier, Jobs.tsx). */
export function fitTierOf(pct: number): "strong" | "possible" | "stretch" {
  return pct >= 20 ? "strong" : pct >= 10 ? "possible" : "stretch";
}

type Invoke = (fn: string, opts: { body: unknown }) => Promise<{ data: unknown; error: unknown }>;
const invokeFn: Invoke = (fn, opts) => supabase.functions.invoke(fn, opts as { body: Record<string, unknown> }) as Promise<{ data: unknown; error: unknown }>;

/**
 * A SCORE THAT NEVER COMES ENDS IN "TRY AGAIN" (round 4). The scoring call had
 * no clock: a function that hung (a cold start, a worker out of resources)
 * left "Scoring your résumé against this posting…" spinning until the
 * platform's own limit, minutes later, with nothing to press. One posting
 * scores in about 1–4 seconds (measured 2026-12-23: 1.2 s and 3.5 s); past
 * FIT_CALL_TIMEOUT_MS the call counts as failed, which says so and offers a
 * retry.
 */
export const FIT_CALL_TIMEOUT_MS = 20_000;
const TIMED_OUT = "fit call timed out";
function inTime<T>(p: Promise<T>, ms: number = FIT_CALL_TIMEOUT_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error(TIMED_OUT)), ms); });
  return Promise.race([p, late]).finally(() => clearTimeout(timer));
}

async function statusAndBody(error: unknown): Promise<{ status: number | null; body: Record<string, unknown> | null }> {
  const ctx = (error as { context?: unknown } | null)?.context as { status?: unknown; clone?: () => unknown; json?: () => Promise<unknown> } | undefined;
  const status = typeof ctx?.status === "number" ? ctx.status : null;
  let body: Record<string, unknown> | null = null;
  try {
    const r = (typeof ctx?.clone === "function" ? ctx.clone() : ctx) as { json?: () => Promise<unknown> } | undefined;
    if (r && typeof r.json === "function") {
      const b = await r.json();
      if (b && typeof b === "object" && !Array.isArray(b)) body = b as Record<string, unknown>;
    }
  } catch { /* not JSON */ }
  return { status, body };
}

const strings = (v: unknown, n: number): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.length > 0).slice(0, n) : [];

/**
 * A REFUSED CLICK IS REMEMBERED, NOT ASKED AGAIN (round 6). job-fit gives the
 * reader's own Check fit (one id; the board's ranking marks its own batches
 * `rank: true`) its own hourly row, apart from the board's ranking. When that row is spent, the next Check fit in this tab
 * says so at once instead of showing "Scoring…" and spending a call that can
 * only be refused, on the board and on the posting page alike. Held for
 * CLICK_LIMIT_HOLD_MS (the server's window ends at most an hour after its
 * first call; one call after the hold finds out whether it has).
 */
export const CLICK_LIMIT_KEY = "rb_fit_click_limited";
export const CLICK_LIMIT_HOLD_MS = 10 * 60_000;
export function clickLimitHeld(now: number = Date.now()): "1h" | "24h" | null {
  return heldClickLimit(now)?.window ?? null;
}
/** The held refusal with the time its checks come back, or null. */
export function heldClickLimit(now: number = Date.now()): { window: "1h" | "24h"; resetAt: number } | null {
  try {
    const v = JSON.parse(sessionStorage.getItem(CLICK_LIMIT_KEY) ?? "null") as { until?: unknown; window?: unknown; resetAt?: unknown } | null;
    if (v && typeof v.until === "number" && now < v.until && v.until - now <= CLICK_LIMIT_HOLD_MS) {
      const window = v.window === "24h" ? "24h" : "1h";
      return { window, resetAt: typeof v.resetAt === "number" && v.resetAt > now ? v.resetAt : limitResetAt(window, now) };
    }
    if (v) sessionStorage.removeItem(CLICK_LIMIT_KEY);
  } catch { /* storage blocked: ask the scorer */ }
  return null;
}
export function holdClickLimit(window: "1h" | "24h", now: number = Date.now(), resetAt: number = limitResetAt(window, now)): void {
  try { sessionStorage.setItem(CLICK_LIMIT_KEY, JSON.stringify({ until: now + CLICK_LIMIT_HOLD_MS, window, resetAt })); } catch { /* the next click asks again */ }
}

/**
 * One posting, scored against one résumé.
 *
 * `description` is asked for only when the scorer holds none for the posting
 * (or holds no row at all): the board pane already has it, the posting page
 * already has it, and the board fetches it from its detail action.
 */
export async function scoreOneJob(args: Parameters<typeof scoreOneJobRaw>[0]): Promise<FitOutcome> {
  const out = await scoreOneJobRaw(args);
  noteFit(args.jobId, out, "board");
  return out;
}

/** One Check fit, recorded for the owner's analytics (src/lib/analytics): the outcome, never the résumé. */
function noteFit(jobId: string, out: FitOutcome, via: "board" | "pasted"): void {
  track(out.kind === "score" ? "check_fit_scored" : `check_fit_${out.kind}`, {
    tk: "job",
    tid: jobId,
    props: {
      via,
      pct: out.kind === "score" ? out.pct : null,
      tier: out.kind === "score" ? fitTierOf(out.pct) : null,
      reason: out.kind === "unscored" ? out.reason : out.kind === "failed" ? out.cause ?? "server" : out.kind === "limited" ? out.window : null,
      matched: out.kind === "score" ? out.matched.length : null,
      missing: out.kind === "score" ? out.missing.length : null,
    },
  });
}

async function scoreOneJobRaw({
  jobId, resumeText, description, invoke = invokeFn,
}: {
  jobId: string;
  resumeText: string;
  description?: () => Promise<string | null> | string | null;
  invoke?: Invoke;
}): Promise<FitOutcome> {
  if (resumeText.trim().length < MIN_RESUME_CHARS) return { kind: "unscored", reason: "no_resume_terms" };
  let needsDescription = false;
  try {
    // One id and no `rank`: the reader's own click, which job-fit counts apart from the board's ranking.
    const { data, error } = await inTime(invoke("job-fit", { body: { action: "fit-batch", resumeText, ids: [jobId] } }));
    const p = data as { fits?: Record<string, number | null>; unscored?: Record<string, unknown>; missing?: Record<string, unknown>; matched?: Record<string, unknown> } | null;
    if (error || !p?.fits) {
      const { status, body } = error ? await statusAndBody(error) : { status: null, body: null };
      if (status === 429) { const window = body?.window === "24h" ? "24h" : "1h"; return { kind: "limited", window, resetAt: limitResetAt(window) }; }
      return failure(error);
    }
    const pct = p.fits[jobId];
    const why = p.unscored?.[jobId];
    if (typeof pct === "number") {
      return { kind: "score", pct, matched: strings(p.matched?.[jobId], 6), missing: strings(p.missing?.[jobId], 4) };
    }
    if (why === "no_recognised_terms" || why === "no_resume_terms") return { kind: "unscored", reason: why };
    // No stored description, or no row the scorer holds: the posting's own text.
    needsDescription = true;
  } catch (e) {
    return failure(e);
  }
  if (!needsDescription || !description) return { kind: "unscored", reason: "no_description" };
  let text: string | null = null;
  try { text = await inTime(Promise.resolve().then(description)); } catch (e) {
    // A description fetch that never answered is a failure to retry, not a posting without one.
    if (e instanceof Error && e.message === TIMED_OUT) return failure(e);
    text = null;
  }
  if (!text || text.trim().length < MIN_RESUME_CHARS) return { kind: "unscored", reason: "no_description" };
  return scoreAgainstTextRaw({ jobId, resumeText, text, invoke });
}

/**
 * A POSTING'S DESCRIPTION THE READER PASTED (round 3, 2026-12-22). When the
 * board could not get a posting's description (a Workday board that serves
 * none, say), the panel offers the employer's own page and a box to paste it
 * into; the paste is scored at once by application-fit, the tracker's scorer,
 * against the résumé already held. Also the second half of scoreOneJob.
 */
export const MIN_PASTED_DESCRIPTION_CHARS = MIN_RESUME_CHARS;

/**
 * ONE EMPTY READ IS NOT "NO DESCRIPTION" (round 7). The board reads a Workday
 * or Oracle posting's description from the employer's site when it holds
 * none, and that read fails now and then: walked 2026-12-23, three of
 * fourteen Workday postings answered nothing, then their full description
 * seconds or minutes later (one on the third ask, six seconds apart). The panel said "no description, copy and paste it" and the
 * board remembered that for the session. Now, while the panel shows the paste
 * box, it asks again at these moments and scores the description the moment
 * one comes back; a reader who already pasted or typed is left alone.
 */
export const FIT_DESC_RETRY_MS = [3_000, 8_000, 15_000] as const;
export async function scoreAgainstText(args: { jobId: string; resumeText: string; text: string; invoke?: Invoke }): Promise<FitOutcome> {
  const out = await scoreAgainstTextRaw(args);
  noteFit(args.jobId, out, "pasted");
  return out;
}

async function scoreAgainstTextRaw({
  jobId, resumeText, text, invoke = invokeFn,
}: { jobId: string; resumeText: string; text: string; invoke?: Invoke }): Promise<FitOutcome> {
  if (resumeText.trim().length < MIN_RESUME_CHARS) return { kind: "unscored", reason: "no_resume_terms" };
  if (text.trim().length < MIN_PASTED_DESCRIPTION_CHARS) return { kind: "unscored", reason: "no_description" };
  try {
    const { data, error } = await inTime(invoke("application-fit", { body: { jobPosting: text.trim().slice(0, 20000), resumeText, jobId } }));
    if (error) {
      const { status } = await statusAndBody(error);
      return status === 429 ? { kind: "limited", window: "1h", resetAt: limitResetAt("1h") } : failure(error);
    }
    const d = (data as { success?: boolean; data?: { pct?: unknown; matched?: unknown; missing?: unknown; totalRecognized?: unknown } } | null);
    if (!d?.success || !d.data) return { kind: "failed" };
    if (typeof d.data.pct !== "number") return { kind: "unscored", reason: "no_recognised_terms" };
    return { kind: "score", pct: d.data.pct, matched: strings(d.data.matched, 6), missing: strings(d.data.missing, 4) };
  } catch (e) {
    return failure(e);
  }
}

/**
 * "KEEP IT FOR NEXT TIME", SIGNED OUT (round 2, 2026-12-22). Only after the
 * reader presses it: the résumé text and the moment it was kept, in this
 * browser's local storage, read back for at most KEPT_RESUME_DAYS (the same 7
 * days the site promises for a free scan's copy, src/lib/resume-retention.ts),
 * then removed by the first read after. "Forget it" removes it at once. It is
 * the reader's own feature, not analytics, so the consent banner does not gate
 * it; nothing of it is sent anywhere but the scorer, as before.
 */
export const KEPT_RESUME_KEY = "rb_board_resume_kept";
export const KEPT_RESUME_DAYS = BOARD_KEPT_DAYS;
const KEPT_MS = KEPT_RESUME_DAYS * 86_400_000;

/** The résumé kept on this device, or null (none, expired, unreadable). Never throws. */
export function keptResume(now: number = Date.now()): string | null {
  try {
    const raw = localStorage.getItem(KEPT_RESUME_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as { text?: unknown; at?: unknown };
    const at = typeof v.at === "number" ? v.at : NaN;
    if (typeof v.text === "string" && v.text.trim().length >= MIN_RESUME_CHARS && now - at < KEPT_MS && at <= now) return v.text.trim();
    localStorage.removeItem(KEPT_RESUME_KEY);
  } catch { /* blocked or damaged: nothing kept */ }
  return null;
}

/** Keep a résumé on this device for KEPT_RESUME_DAYS. false when the browser refuses. */
export function keepOnDevice(text: string, now: number = Date.now()): boolean {
  try {
    localStorage.setItem(KEPT_RESUME_KEY, JSON.stringify({ text: text.trim(), at: now }));
    return true;
  } catch { return false; }
}

/** "Forget it": the kept copy and this tab's copy, both. */
export function forgetKeptResume(): void {
  try { localStorage.removeItem(KEPT_RESUME_KEY); } catch { /* nothing kept */ }
  try { sessionStorage.removeItem(BOARD_RESUME_KEY); } catch { /* nothing kept */ }
}

/** The résumé kept in this tab for the board, or on this device, or null. */
export function heldBoardResume(): string | null {
  try {
    const dropped = (sessionStorage.getItem(BOARD_RESUME_KEY) ?? "").trim();
    if (dropped.length >= MIN_RESUME_CHARS) return dropped;
    const kept = keptResume();
    if (kept) return kept;
    const stashed = sessionStorage.getItem(SCAN_RESUME_KEY) ?? "";
    if (stashed.length >= MIN_RESUME_CHARS) return stashed;
  } catch { /* storage blocked */ }
  return null;
}

/** Keep a résumé in this tab, where the board looks first. Tab-only: nothing leaves the browser. */
export function keepBoardResume(text: string): void {
  try { sessionStorage.setItem(BOARD_RESUME_KEY, text); } catch { /* blocked: this page's memory still has it */ }
}

/**
 * The résumé the board would rank with, for a page that is not the board (the
 * posting page): the same sources in the same order as Jobs.tsx's
 * resolveFitResume — this tab's drop, the résumé kept on this device, the
 * account's pinned matching résumé, this tab's scan, the account's latest scan.
 */
export async function lookupFitResume(userId: string | null): Promise<string | null> {
  try {
    const dropped = (sessionStorage.getItem(BOARD_RESUME_KEY) ?? "").trim();
    if (dropped.length >= MIN_RESUME_CHARS) return dropped;
  } catch { /* blocked */ }
  const kept = keptResume();
  if (kept) return kept;
  const db = supabase as unknown as { from: (t: string) => any };
  if (userId) {
    try {
      const { data: prof } = await db.from("user_profiles").select("matching_scan_id, matching_resume_text").eq("user_id", userId).maybeSingle();
      const pinned = ((prof?.matching_resume_text as string | null) ?? "").trim();
      if (pinned.length >= MIN_RESUME_CHARS) return pinned;
      if (prof?.matching_scan_id) {
        const { data: scan } = await db.from("user_scans").select("resume_text").eq("id", prof.matching_scan_id).maybeSingle();
        const t = ((scan?.resume_text as string | null) ?? "").trim();
        if (t.length >= MIN_RESUME_CHARS) return t;
      }
    } catch { /* fall through */ }
  }
  try {
    const stashed = sessionStorage.getItem(SCAN_RESUME_KEY);
    if (stashed && stashed.length >= MIN_RESUME_CHARS) return stashed;
  } catch { /* blocked */ }
  if (userId) {
    try {
      const { data } = await db.from("user_scans").select("resume_text").not("resume_text", "is", null).order("created_at", { ascending: false }).limit(1);
      const text = data?.[0]?.resume_text;
      if (typeof text === "string" && text.length >= MIN_RESUME_CHARS) return text;
    } catch { /* none */ }
  }
  return null;
}

/**
 * "Keep it for next time", signed in: the account's matching résumé, the row
 * Account.tsx's "Use this résumé for matching" and the morning queue write
 * (user_profiles.matching_resume_text, 50,000 characters), which the board's
 * resolveFitResume reads on every device. false when the save did not land.
 */
export async function saveMatchingResume(userId: string, text: string): Promise<boolean> {
  try {
    const db = supabase as unknown as { from: (t: string) => any };
    const now = new Date().toISOString();
    const { error } = await db.from("user_profiles").upsert({
      user_id: userId,
      matching_resume_text: text.trim().slice(0, 50000),
      matching_resume_updated_at: now,
      updated_at: now,
    });
    return !error;
  } catch { return false; }
}

/** The account's matching résumé text, trimmed, or null. */
export async function accountMatchingResume(userId: string): Promise<string | null> {
  try {
    const db = supabase as unknown as { from: (t: string) => any };
    const { data } = await db.from("user_profiles").select("matching_resume_text").eq("user_id", userId).maybeSingle();
    const t = ((data?.matching_resume_text as string | null) ?? "").trim();
    return t.length >= MIN_RESUME_CHARS ? t : null;
  } catch { return null; }
}

/**
 * "Sign in with Google to keep it on every device": what comes back with the
 * reader. The posting, the answer the panel showed, and the wish to save; the
 * résumé itself stays in this tab's own copy (rb_board_resume), which the
 * sign-in's same-tab redirect keeps. Read once, within 15 minutes.
 */
export const FIT_RETURN_KEY = "rb_fit_return";
export type FitReturn = { jobId: string; outcome: FitOutcome; at: number };
export function stashFitReturn(jobId: string, outcome: FitOutcome, now: number = Date.now()): void {
  try { sessionStorage.setItem(FIT_RETURN_KEY, JSON.stringify({ jobId, outcome, at: now })); } catch { /* the sign-in still returns to the posting */ }
}
export function takeFitReturn(now: number = Date.now()): FitReturn | null {
  try {
    const raw = sessionStorage.getItem(FIT_RETURN_KEY);
    if (!raw) return null;
    sessionStorage.removeItem(FIT_RETURN_KEY);
    const v = JSON.parse(raw) as Partial<FitReturn>;
    if (typeof v.jobId !== "string" || typeof v.at !== "number" || now - v.at > 15 * 60_000 || !v.outcome || typeof (v.outcome as { kind?: unknown }).kind !== "string") return null;
    return { jobId: v.jobId, outcome: v.outcome as FitOutcome, at: v.at };
  } catch { return null; }
}

type T = (key: string, fallbackOrOptions?: unknown, options?: Record<string, unknown>) => string;
export type ReadResult = { text: string } | { error: { title: string; description: string } };

/**
 * A résumé file read to text exactly as the scanner reads it: the 10 MB limit
 * before anything uploads, parse-pdf / parse-docx through the scanner's
 * callers with their retries, the scanner's refusal copy for a damaged, locked,
 * scanned or old file, and a .txt read in the encoding it was saved in.
 * Neither parser keeps the file.
 */
export async function readResumeFile(file: File, t: T): Promise<ReadResult> {
  const tr = t as unknown as (key: string, options?: Record<string, unknown>) => string;
  if (file.size > MAX_RESUME_FILE_BYTES) {
    return { error: { title: tr("homepage.toast.fileTooLarge"), description: tr("homepage.toast.fileTooLargeDescription") } };
  }
  const name = file.name.toLowerCase();
  const kind = file.type === "application/pdf" || name.endsWith(".pdf") ? "pdf"
    : file.type === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" || name.endsWith(".docx") ? "docx"
    : file.type === "text/plain" || name.endsWith(".txt") ? "txt" : null;
  if (!kind) return { error: { title: tr("homepage.toast.unsupportedFileType"), description: tr("homepage.toast.unsupportedFileTypeDescription") } };
  const generic = kind === "docx"
    ? { title: tr("homepage.toast.docParsingFailed"), description: tr("homepage.toast.docParsingFailedDescription") }
    : { title: tr("homepage.toast.pdfParsingFailed"), description: tr("homepage.toast.pdfParsingFailedDescription") };
  try {
    let text = "";
    if (kind === "txt") {
      const read = await readTextFile(file);
      if (read.garbled) return { error: { title: tr("ingestParsers.refusal.txtUnreadable"), description: tr("ingestParsers.refusal.txtUnreadableDescription") } };
      text = read.text;
    } else {
      const form = new FormData();
      form.append("file", file);
      const result = kind === "pdf" ? await resilientCallers.parsePdf(form) : await resilientCallers.parseDocx(form);
      if (result.error) {
        const copy = parseFailureCopy(tr, result.errorBody);
        return { error: copy ?? { title: result.error.title ?? generic.title, description: result.error.description ?? generic.description } };
      }
      const data = result.data as { success?: boolean; text?: string } | null;
      if (!data?.success || !data.text) return { error: parseFailureCopy(tr, data as Record<string, unknown> | null) ?? generic };
      text = data.text;
    }
    text = text.trim();
    if (text.length < MIN_RESUME_CHARS) return { error: { title: tr("fitCheck.tooShortTitle"), description: tr("fitCheck.tooShort") } };
    return { text };
  } catch {
    return { error: generic };
  }
}

/**
 * "TAILOR MY RÉSUMÉ FOR THIS" ON THE POSTING PAGE, IN PLACE (round 2). It used
 * to send the reader to the board's Prepare, whose answers panel starts its
 * own AI draft on open. Now the page asks generate-tailored-resume alone, with
 * the same body the board's tailor button sends; the function's own sign-in
 * rule and daily allowance answer it. A signed-out press is kept in this tab
 * across the sign-in (stashTailorHere) and runs once the reader is back.
 */
export const PENDING_TAILOR_KEY = "rb_posting_tailor";
export function stashTailorHere(jobId: string, now: number = Date.now()): void {
  try { sessionStorage.setItem(PENDING_TAILOR_KEY, JSON.stringify({ jobId, at: now })); } catch { /* the sign-in still returns here */ }
}
/** True once, within 30 minutes, for the posting the press was kept for. */
export function takeTailorHere(jobId: string, now: number = Date.now()): boolean {
  try {
    const v = JSON.parse(sessionStorage.getItem(PENDING_TAILOR_KEY) ?? "null") as { jobId?: unknown; at?: unknown } | null;
    if (!v || v.jobId !== jobId) return false;
    sessionStorage.removeItem(PENDING_TAILOR_KEY);
    return typeof v.at === "number" && now - v.at >= 0 && now - v.at < 30 * 60_000;
  } catch { return false; }
}
export async function tailorResume(
  { resumeText, title, company, description, language, boardPass, invoke = invokeFn }:
  { resumeText: string; title: string; company: string; description: string | null; language: string; boardPass?: string; invoke?: Invoke },
): Promise<{ content: Record<string, unknown> } | { error: unknown }> {
  try {
    const { data, error } = await invoke("generate-tailored-resume", {
      body: { resumeText, jobTitle: title, jobCompany: company, jobDescription: description || `${title} at ${company}.`, language, boardPass },
    });
    const d = data as ({ success?: boolean } & Record<string, unknown>) | null;
    if (error || !d?.success) return { error: error ?? new Error("not tailored") };
    return { content: d };
  } catch (e) {
    return { error: e };
  }
}
