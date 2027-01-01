/**
 * FOLLOWING A COMPANY IS A SAVED SEARCH (account, 2026-12-19).
 *
 * A follow is a user_job_searches row whose filters are an employer scope and
 * nothing else: {company} or {company, companies}, exactly the row the
 * employer page's "Watch" writes. So the existing search digest
 * (send-search-digest, which reads `companies` through companiesOf) can mail
 * the employer's new postings, the Saved searches card lists it, and no new
 * table or column is needed.
 *
 * NO MAIL UNTIL THE PERSON TURNS IT ON. A follow from the account page is
 * saved with digest_opt_in false, the saved-search rule ("we never email
 * without an explicit toggle"); the Companies you follow card carries the
 * bell that turns the existing daily digest on for that employer.
 *
 * ONLY ROLES THAT FIT (2026-12-24). With a matching résumé on the account the
 * bell also sets fit_threshold (FOLLOW_FIT_THRESHOLD, "possible fit" and up),
 * the column the Saved searches card edits. send-search-digest then scores the
 * employer's new postings against that same résumé (pasted, pinned, then the
 * newest scan with text) and mails only the ones that clear it, so a follow of
 * a large employer is not forty unrelated postings a day.
 *
 * A WRITE THAT CHANGED NO ROW DID NOT HAPPEN. An unfollow or a bell is read
 * back (select id) and zero rows is a failure, the account page's own
 * writeRefused rule: a row RLS hid or another tab deleted is never "done".
 *
 * One store for the page: every Follow button and the card read the same
 * rows, from one read, and a follow, an unfollow or a bell is said to the page
 * (SEARCHES_CHANGED_EVENT) so the Saved searches card shows it too.
 */
import { useEffect, useSyncExternalStore } from "react";
import { supabase } from "@/integrations/supabase/client";
import { writeWithDigestLocale } from "@/lib/saved-search-locale";
import { companiesOf, type JobSearchParams } from "@/lib/job-search-params";
import { SEARCHES_CHANGED_EVENT } from "@/lib/account-job-actions";
import { isCollidedToken } from "@/lib/board-collisions";
import { isTimeout, withTimeout } from "@/lib/account-reads";
import { readSavedSearches } from "@/lib/saved-searches-read";

/** The most saved searches an account holds (owner_row_cap): the read takes them all. */
export const FOLLOW_READ_CAP = 100;
/** Companies the card reads board counts for (two counted board reads each). */
export const FOLLOW_CARD_MAX = 8;
/** The fit a followed employer's new posting must reach to be mailed when a résumé is on file ("possible fit" and up). */
export const FOLLOW_FIT_THRESHOLD = 10;
/** The most employers one "Follow the employers you've applied to" tap follows. */
export const FOLLOW_BULK_MAX = 20;

export interface FollowRow {
  id: string;
  name: string;
  params: JobSearchParams;
  last_seen_at: string | null;
  digest_opt_in?: boolean | null;
  digest_cadence?: string | null;
  /** 0 or absent: every new posting is mailed; above 0, only those whose fit reaches it. */
  fit_threshold?: number | null;
}

const EMPLOYER_KEYS = new Set(["company", "companies"]);
const isEmpty = (v: unknown) => v === undefined || v === null || v === false || v === "" || v === 0 || (Array.isArray(v) && v.length === 0);

/** A saved search that is an employer scope and nothing else. */
export function isFollow(params: unknown): params is JobSearchParams {
  if (!params || typeof params !== "object" || Array.isArray(params)) return false;
  const p = params as Record<string, unknown>;
  if (!companiesOf(p as JobSearchParams)) return false;
  return Object.entries(p).every(([k, v]) => EMPLOYER_KEYS.has(k) || isEmpty(v));
}

/** The boards one follow covers, its own board first. */
export const followTokens = (row: Pick<FollowRow, "params">): string[] => companiesOf(row.params) ?? [];

/** The filters a new follow saves: the board, and the employer's other boards when known. */
export function followParams(token: string, boards?: ReadonlyArray<string>): JobSearchParams {
  const all = [token, ...(boards ?? []).filter((b) => b && b !== token)].slice(0, 12);
  return all.length > 1 ? { company: token, companies: all } : { company: token };
}

/** True when some follow already covers this board. */
export const follows = (rows: ReadonlyArray<FollowRow>, token: string | null | undefined): boolean =>
  !!token && rows.some((r) => followTokens(r).includes(token));

/** A board token one may follow: a real token, never a board name two hiring systems share. */
export const followableToken = (token: string | null | undefined): token is string =>
  typeof token === "string" && token.trim() !== "" && !isCollidedToken(token);

// ── the page's one store ────────────────────────────────────────────────────

/**
 * THE CARD'S BOARD READS, KEPT FOR THE TAB (2026-12-24). Each followed
 * employer costs two counted board reads. They are kept by what they asked
 * (the follow, its boards, the role, its watermark) for ten minutes, and one
 * read in flight answers every card that asks the same, so switching views or
 * a second mount never spends the board allowance again. A failed or refused
 * read is never kept. Cleared with the store (another account, resetFollows).
 */
export const FOLLOW_READ_TTL_MS = 10 * 60 * 1000;
export const followReads = new Map<string, { at: number; p: Promise<unknown> }>();

/** `timedOut`: the failed read was the 15-second timeout, not a refusal (round 12: the card retries only a quick failure). */
export type FollowState = { status: "idle" | "loading" | "ok" | "failed"; rows: FollowRow[]; timedOut?: boolean };
let state: FollowState = { status: "idle", rows: [] };
const listeners = new Set<() => void>();
let readSeq = 0;
/**
 * WHOSE ROWS THE STORE HOLDS (debug 2026-12-20). The store outlives a sign-out:
 * a password sign-in never reloads the page, so the next person on a shared
 * computer was shown the last person's followed companies, and a company the
 * last one followed read as already followed. Another account starts empty.
 */
let owner: string | null = null;
const NOT_READ: FollowState = { status: "loading", rows: [] };
function ownedBy(userId: string): void {
  if (owner === userId) return;
  owner = userId;
  readSeq++;
  inflight.clear();
  followReads.clear();
  set({ status: "idle", rows: [] });
}
const set = (next: FollowState) => { state = next; listeners.forEach((l) => l()); };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const table = () => (supabase as unknown as { from: (t: string) => any }).from("user_job_searches");

/** Reads every saved search and keeps the follows; a failed read says so and keeps what was held. */
export async function loadFollows(): Promise<void> {
  const seq = ++readSeq;
  set({ ...state, status: state.status === "ok" ? "ok" : "loading" });
  try {
    // The page's one read of the saved searches, shared with the other cards (lib/saved-searches-read).
    const { data, error } = await withTimeout(readSavedSearches());
    if (seq !== readSeq) return;
    if (error || !Array.isArray(data)) { set({ status: "failed", rows: state.rows }); return; }
    // A row missing its id or params is skipped, never a crash.
    set({ status: "ok", rows: (data as Array<Partial<FollowRow> | null>).filter((r): r is FollowRow => !!r && typeof r.id === "string" && isFollow(r.params)) });
  } catch (e) {
    if (seq === readSeq) set({ status: "failed", rows: state.rows, timedOut: isTimeout(e) });
  }
}

/** For tests: forget the store. */
export function resetFollows() { readSeq++; owner = null; inflight.clear(); followReads.clear(); state = { status: "idle", rows: [] }; listeners.forEach((l) => l()); }

const announce = () => { try { window.dispatchEvent(new CustomEvent(SEARCHES_CHANGED_EVENT)); } catch { /* no window */ } };

/** This account's follows, read once and again whenever a saved search changes. */
export function useFollows(userId: string | null | undefined): FollowState {
  const snap = useSyncExternalStore(
    (l) => { listeners.add(l); return () => { listeners.delete(l); }; },
    () => state,
    () => state,
  );
  useEffect(() => {
    if (!userId) return;
    ownedBy(userId);
    if (state.status === "idle") void loadFollows();
    const reload = () => { void loadFollows(); };
    window.addEventListener(SEARCHES_CHANGED_EVENT, reload);
    return () => window.removeEventListener(SEARCHES_CHANGED_EVENT, reload);
  }, [userId]);
  return userId && owner === userId ? snap : NOT_READ;
}

/** "full": the account holds its 100 saved searches, and a follow is one. */
export type FollowResult = "followed" | "already" | "failed" | "full";

/** One follow in flight per board: a second click while it saves gets the same answer, never a second row. */
const inflight = new Map<string, Promise<FollowResult>>();

/**
 * Follows one employer: a saved search named `name` with the employer scope,
 * its email off. An employer already followed (by any of its boards) is
 * "already"; a row already holding this name is read, and counts as a follow
 * only when it is this employer's scope.
 */
export function followCompany(
  userId: string,
  token: string,
  name: string,
  language: string | null | undefined,
  boards?: ReadonlyArray<string>,
  quiet = false,
): Promise<FollowResult> {
  ownedBy(userId);
  const held = inflight.get(token);
  if (held) return held;
  const p = followOnce(userId, token, name, language, boards, quiet).finally(() => inflight.delete(token));
  inflight.set(token, p);
  return p;
}

async function followOnce(
  userId: string,
  token: string,
  name: string,
  language: string | null | undefined,
  boards?: ReadonlyArray<string>,
  quiet = false,
): Promise<FollowResult> {
  if (!followableToken(token)) return "failed";
  if (state.status !== "ok") await loadFollows();
  if (follows(state.rows, token)) return "already";
  const params = followParams(token, boards);
  try {
    const { error } = await withTimeout(writeWithDigestLocale(language, (lang) => table().insert({
      user_id: userId, name, params, digest_opt_in: false, ...lang,
    }))) as { error?: { code?: string } | null };
    if (error && error.code === "23505") {
      const { data } = await withTimeout(table().select("params").eq("user_id", userId).eq("name", name).maybeSingle()) as { data?: unknown };
      const held = (data as { params?: unknown } | null)?.params;
      return isFollow(held) && (companiesOf(held) ?? []).includes(token) ? "already" : "failed";
    }
    if (error && error.code === "54000") return "full";
    if (error) return "failed";
  } catch {
    // No answer in time: the row may have landed, so the page reads the truth again.
    void loadFollows();
    return "failed";
  }
  if (!quiet) announce();
  return "followed";
}

export interface BulkFollowResult { followed: number; already: number; failed: number; full: boolean }

/**
 * Follows several employers in one tap (the employers a person applied to),
 * one row each, one after another so the saved-search cap and the name rule
 * answer per row; the page is told once at the end. Stops at the cap.
 */
export async function followCompanies(
  userId: string,
  items: ReadonlyArray<{ token: string; name: string }>,
  language: string | null | undefined,
): Promise<BulkFollowResult> {
  const out: BulkFollowResult = { followed: 0, already: 0, failed: 0, full: false };
  for (const it of items.slice(0, FOLLOW_BULK_MAX)) {
    const r = await followCompany(userId, it.token, it.name, language, undefined, true);
    if (r === "followed") out.followed++;
    else if (r === "already") out.already++;
    else if (r === "full") { out.full = true; break; }
    else out.failed++;
  }
  if (out.followed > 0) announce();
  return out;
}

type Written = { data?: unknown; error?: { message?: string; code?: string } | null } | null | undefined;
/** Runs a filtered write and reads back the ids it touched, where the client allows it. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const readBack = (q: any): PromiseLike<Written> => (q && typeof q.select === "function" ? q.select("id") : q);
/** Zero rows back is a write that did not happen; an answer that carries no rows at all is judged by its error. */
const changedNoRow = (r: Written): boolean => Array.isArray(r?.data) && r!.data.length === 0;

/** Stops following: the saved search is deleted. A refused delete, or one that removed no row, keeps the row. */
export async function unfollow(id: string): Promise<boolean> {
  try {
    const r = await withTimeout(Promise.resolve(readBack(table().delete().eq("id", id))));
    if (r?.error || changedNoRow(r)) { void loadFollows(); return false; }
  } catch { void loadFollows(); return false; }
  announce();
  return true;
}

/**
 * The employer's email on or off: on is the daily digest, as the employer
 * page's watch mails. `fitThreshold` (on only) also sets the bar a new posting
 * must reach against the matching résumé.
 */
export async function setFollowMail(id: string, on: boolean, language: string | null | undefined, fitThreshold?: number): Promise<boolean> {
  const fit = on && typeof fitThreshold === "number" && fitThreshold > 0 ? { fit_threshold: fitThreshold } : {};
  const patch = on ? { digest_opt_in: true, digest_cadence: "daily" } : { digest_opt_in: false };
  try {
    let r = await withTimeout(writeWithDigestLocale(language, (lang) => readBack(table().update({ ...patch, ...fit, ...lang }).eq("id", id))));
    if (r?.error && /digest_cadence/.test(r.error.message ?? "")) {
      r = await withTimeout(writeWithDigestLocale(language, (lang) => readBack(table().update({ digest_opt_in: on, ...fit, ...lang }).eq("id", id))));
    }
    if (r?.error || changedNoRow(r)) { void loadFollows(); return false; }
  } catch { void loadFollows(); return false; }
  announce();
  return true;
}
