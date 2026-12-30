/**
 * ONE READ OF THE SAVED SEARCHES PER PAGE LOAD, AND PER CHANGE (account debug,
 * 2026-12-19: "each read should happen once per page load").
 *
 * Four cards on /account read user_job_searches: Saved job searches, Emails &
 * alerts, Companies you follow (lib/company-follows) and the setup checklist.
 * Each asked the database on its own, so opening the page read the same rows
 * four times, and every change one card said to the page
 * (rb:saved-searches-changed) made the other three read them again, each
 * separately.
 *
 * They now share one read: every call made in one synchronous run (the
 * cards' first effects run in one commit; a change's listeners run in one
 * dispatch) gets the same request and the same answer. The shared request is
 * let go once that run ends, so a later call always reads afresh: nothing is
 * cached, and a read that never answers holds up only the callers of its own
 * run.
 */
import { supabase } from "@/integrations/supabase/client";

/** The most saved searches one account holds (owner_row_cap): the read takes them all. */
export const SAVED_SEARCHES_READ_CAP = 100;
/** Every column any account card reads, so one read serves them all. */
export const SAVED_SEARCH_COLUMNS = "id,name,params,last_seen_at,digest_opt_in,fit_threshold,digest_cadence";
/** The pause (accounts round 4, 20261230120000); read beside the rest once the column exists. */
export const SAVED_SEARCH_PAUSE_COLUMN = "digest_paused_until";

/**
 * Whether the last read found the pause column. A database without
 * 20261230120000 refuses the read that names it (42703), and the page then
 * reads without it and shows no pause: never a failed list.
 */
let pauseColumn: boolean | null = null;
export function savedSearchPauseColumn(): boolean | null { return pauseColumn; }
const refusedColumn = (e: unknown): boolean => {
  const err = e as { code?: string; message?: string } | null;
  return !!err && (err.code === "42703" || err.code === "PGRST204" || String(err.message ?? "").includes(SAVED_SEARCH_PAUSE_COLUMN));
};

export type SavedSearchesAnswer = { data?: unknown; error?: unknown };

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- user_job_searches postdates the generated types
const table = () => (supabase as unknown as { from: (t: string) => any }).from("user_job_searches");

let shared: Promise<SavedSearchesAnswer> | null = null;

/** The account's saved searches, newest first, up to the cap; shared with every caller of this turn. */
export function readSavedSearches(): Promise<SavedSearchesAnswer> {
  if (shared) return shared;
  let p: Promise<SavedSearchesAnswer>;
  const ask = (cols: string) => Promise.resolve(table().select(cols).order("created_at", { ascending: false }).limit(SAVED_SEARCHES_READ_CAP) as PromiseLike<SavedSearchesAnswer | null | undefined>)
    .then((r) => r ?? { data: null, error: null });
  try {
    p = pauseColumn === false
      ? ask(SAVED_SEARCH_COLUMNS)
      : ask(`${SAVED_SEARCH_COLUMNS},${SAVED_SEARCH_PAUSE_COLUMN}`).then((r) => {
        if (refusedColumn(r.error)) { pauseColumn = false; return ask(SAVED_SEARCH_COLUMNS); }
        if (!r.error) pauseColumn = true;
        return r;
      });
  } catch (e) {
    p = Promise.reject(e);
  }
  shared = p;
  // Let go once this turn's callers have it (a microtask: fake timers in a
  // test do not hold it), so the next read is fresh.
  queueMicrotask(() => { if (shared === p) shared = null; });
  return p;
}

/** For tests: forget a shared read (and what the last one learned about the pause column). */
export function resetSavedSearchesRead(): void { shared = null; pauseColumn = null; }
