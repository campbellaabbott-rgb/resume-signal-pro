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
import { withTimeout } from "@/lib/account-reads";
import { readSavedSearches } from "@/lib/saved-searches-read";

/** The most saved searches an account holds (owner_row_cap): the read takes them all. */
export const FOLLOW_READ_CAP = 100;
/** Companies the card reads board counts for (two counted board reads each). */
export const FOLLOW_CARD_MAX = 8;

export interface FollowRow {
  id: string;
  name: string;
  params: JobSearchParams;
  last_seen_at: string | null;
  digest_opt_in?: boolean | null;
  digest_cadence?: string | null;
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

export type FollowState = { status: "idle" | "loading" | "ok" | "failed"; rows: FollowRow[] };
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
  } catch {
    if (seq === readSeq) set({ status: "failed", rows: state.rows });
  }
}

/** For tests: forget the store. */
export function resetFollows() { readSeq++; owner = null; inflight.clear(); state = { status: "idle", rows: [] }; listeners.forEach((l) => l()); }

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
): Promise<FollowResult> {
  ownedBy(userId);
  const held = inflight.get(token);
  if (held) return held;
  const p = followOnce(userId, token, name, language, boards).finally(() => inflight.delete(token));
  inflight.set(token, p);
  return p;
}

async function followOnce(
  userId: string,
  token: string,
  name: string,
  language: string | null | undefined,
  boards?: ReadonlyArray<string>,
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
  announce();
  return "followed";
}

/** Stops following: the saved search is deleted. A refused delete keeps the row. */
export async function unfollow(id: string): Promise<boolean> {
  try {
    const r = await withTimeout(table().delete().eq("id", id));
    if ((r as { error?: unknown } | null)?.error) return false;
  } catch { void loadFollows(); return false; }
  announce();
  return true;
}

/** The employer's email on or off: on is the daily digest, as the employer page's watch mails. */
export async function setFollowMail(id: string, on: boolean, language: string | null | undefined): Promise<boolean> {
  const patch = on ? { digest_opt_in: true, digest_cadence: "daily" } : { digest_opt_in: false };
  try {
    let { error } = await withTimeout(writeWithDigestLocale(language, (lang) => table().update({ ...patch, ...lang }).eq("id", id))) as { error?: { message?: string } | null };
    if (error && /digest_cadence/.test(error.message ?? "")) {
      ({ error } = await withTimeout(writeWithDigestLocale(language, (lang) => table().update({ digest_opt_in: on, ...lang }).eq("id", id))) as { error?: { message?: string } | null });
    }
    if (error) return false;
  } catch { void loadFollows(); return false; }
  announce();
  return true;
}
