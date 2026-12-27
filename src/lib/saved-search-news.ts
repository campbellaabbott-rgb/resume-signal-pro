/**
 * WHAT IS NEW FOR EACH SAVED SEARCH SINCE IT WAS LAST OPENED (2026-12-21).
 * Today says it and the saved-search list in Settings badges it; both read it
 * here, so the board is asked once per search per visit to the account.
 */
import { supabase } from "@/integrations/supabase/client";
import { invokeJobBoard } from "@/lib/invoke-job-board";
import { searchToQuery, searchToBoardBody, type JobSearchParams } from "@/lib/job-search-params";
import { writeWithDigestLocale } from "@/lib/saved-search-locale";

/** One board count each, on the newest twenty searches only. */
export const BADGE_COUNTS = 20;

export interface SearchToCount { id: string; params: JobSearchParams; last_seen_at: string }
/**
 * `capped`: the board stopped counting there, so `n` is "at least".
 * `unchecked` (round 12, r8 #13): the board did not answer, so `n` is 0 only
 * as a placeholder. It is never "nothing new": a badge says "couldn't check".
 */
export interface NewCount { n: number; capped: boolean; unchecked?: boolean }

/**
 * WHAT THE BOARD SHOWS WHEN THE SEARCH IS OPENED (S13-118). Searches saved
 * while the board offered its "agent-ready" filter carry sendableOnly, which
 * the board no longer reads from a link (it drops agentOnly), so opening one
 * shows the whole board. The badge counted the narrowed board all the same,
 * a number the page it opens never shows. The count and the link now read
 * the same params: without the narrowing.
 */
export function openedParams(p: JobSearchParams): JobSearchParams {
  const { sendableOnly: _narrowing, ...rest } = p ?? ({} as JobSearchParams);
  return rest;
}

const asked = new Map<string, Promise<NewCount>>();
let holders = 0;
/** Held by each card that shows counts; when the last one goes (the account page is left), the counts are forgotten. */
export function holdNewCounts(): () => void {
  holders++;
  return () => { if (--holders === 0) asked.clear(); };
}

async function ask(row: SearchToCount): Promise<NewCount | null> {
  // The badge counts the board the search's link opens (S13-118).
  const s = { ...row, params: openedParams(row.params) };
  try {
    const { data: res } = await invokeJobBoard({
      // MAPPED, not spread. `...s.params` sent `company` — a key the
      // board does not read — so the employer scope vanished and this
      // badge counted the whole corpus. Watching one employer showed
      // thousands of "new since your last visit".
      // NEW BY THE DIGEST'S RULE (NB-21): newSince counts a posting the
      // employer dated after the watermark OR one the board first saw
      // after it, as the alert mail does. postedAfter read the
      // employer's date alone, so the badge missed postings the mail
      // counted (an older-dated posting the board only just found).
      body: { action: "list", ...searchToBoardBody(s.params as JobSearchParams), countOnly: true, newSince: s.last_seen_at },
    });
    // countCapped means "at least this many" — the badge shows 10,000+
    // rather than passing the board's cap off as an exact figure.
    const r = res as { total?: number; countCapped?: boolean } | null;
    return typeof r?.total === "number" ? { n: r.total, capped: r.countCapped === true } : null;
  } catch { return null; }
}

/** New postings for each of the newest searches; one that could not be counted is `unchecked` (n 0) and is asked again next time. */
export async function newSinceCounts(rows: SearchToCount[]): Promise<Record<string, NewCount>> {
  const counts = await Promise.all(rows.slice(0, BADGE_COUNTS).map(async (row) => {
    const key = `${row.id}|${row.last_seen_at}|${JSON.stringify(row.params ?? {})}`;
    let p = asked.get(key);
    if (!p) {
      p = ask(row).then((c) => { if (!c) asked.delete(key); return c ?? { n: 0, capped: false, unchecked: true }; });
      asked.set(key, p);
    }
    return [row.id, await p] as const;
  }));
  return Object.fromEntries(counts);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- user_job_searches postdates the generated types
const table = () => (supabase as unknown as { from: (t: string) => any }).from("user_job_searches");

/** Opens a saved search on the board: "new since your last visit" starts again from now. */
export function openSavedSearch(s: SearchToCount, lng: string, go: (to: string) => void): void {
  void writeWithDigestLocale(lng, (lang) => table().update({ last_seen_at: new Date().toISOString(), ...lang }).eq("id", s.id)).then(() => {}, () => {});
  go(searchToQuery(openedParams(s.params)));
}
