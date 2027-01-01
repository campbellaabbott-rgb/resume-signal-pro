/**
 * THE HIRING SYSTEMS WHOSE FEED DATE MOVES, AND THE DAY A ROW MAY PRINT
 * (full debug D2, 2026-12-31). Its own module, with no imports, so the bake
 * (scripts/prerender-seo.mjs bundles src/ with bare esbuild) and posting-page.ts
 * can read the list without importing listing/age.ts, which imports them.
 * listing/age.ts re-exports these; the list is written once, here.
 *
 * On Breezy, Paylocity and UKG the feed's date is rewritten when a posting is
 * edited, and USAJOBS re-dates an open-continuous announcement each time it is
 * reposted (see listing/age.ts for the measurements). A card prints no age for
 * them and the pane hedges the date. The city, town, hub and field x city
 * pages printed "posted <day>" beside these rows, and the baked posting page
 * printed "Posted <day>, as stated by the employer": the date the card refuses
 * to print, stated as the employer's.
 */

/** Hiring systems whose feed date moves when a posting is edited (audit JL2) or reposted (USAJOBS, OD16). */
export const REDATING_SOURCES: readonly string[] = ["breezy", "paylocity", "ukg", "usajobs"];

export function isRedatingSource(source: string | null | undefined): boolean {
  return typeof source === "string" && REDATING_SOURCES.includes(source.trim().toLowerCase());
}

/** The source a posting was read from: its own column, else its id's first segment. */
export function listingSource(job: { id?: unknown; source?: unknown }): string | null {
  if (typeof job.source === "string" && job.source.trim()) return job.source.trim().toLowerCase();
  const head = typeof job.id === "string" ? job.id.split(":")[0] : "";
  return head ? head.toLowerCase() : null;
}

/**
 * The day a short row on a landing page may print beside "posted": the
 * employer's stated UTC day, clamped to today (an employer's "tomorrow" is
 * today, as posting-page.ts postingDatePosted clamps it), and null for a row
 * from a system that moves its date, which prints no posting day at all.
 */
export function rowPostedOn(row: { id?: unknown; source?: unknown; postedAt?: unknown }, now: Date = new Date()): string | null {
  const s = row.postedAt;
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}/.test(s)) return null;
  if (isRedatingSource(listingSource(row))) return null;
  const day = s.slice(0, 10);
  const today = now.toISOString().slice(0, 10);
  return day > today ? today : day;
}
