/**
 * THE TWO WEEKS THE FIELD TABLE COMPARES, OR NULL (DS-1.29).
 *
 * The field rows used to end both windows at the moment they were computed,
 * so the later week was still being admitted while the earlier one was
 * finished, and the change read lower at 02:05Z than at 15:30Z of the same
 * day. The rows now end both at a settled edge and say where (window_end,
 * 20261121150000). The table prints its change only when every row names the
 * same edge; a row from before (no window_end) or a set that disagrees is the
 * old, unsettled comparison, and its change is withheld. The labels are UTC
 * calendar days: the later week runs from seven days before the edge to the
 * day before it.
 *
 * ONE RULE, TWO RENDERERS: /hiring-trends in the browser and the bake that
 * crawlers index (and every visitor sees until the app replaces it) both read
 * the weeks from here, so the two can never label the same rows differently.
 * No import: the bake bundles this file as it is.
 */
export interface FieldWindowRow {
  /** Where both windows end: the start of the UTC day three days back, the same on every row. */
  window_end?: string | null;
}

export interface FieldWeeks {
  /** The later week, e.g. "Nov 18 – Nov 24". */
  last: string;
  /** The week before it, e.g. "Nov 11 – Nov 17". */
  prior: string;
  /** The edge both weeks end at, as an ISO instant. */
  edge: string;
}

const DAY_MS = 86_400_000;
// In the reader's locale since indexes round 4 (the same call as
// src/lib/trends-copy.ts trendsUtcDay, written out: this file imports nothing);
// still UTC days.
const utcDay = (ms: number, locale: string) => new Date(ms).toLocaleDateString(locale, { month: "short", day: "numeric", timeZone: "UTC" });

export function fieldWeeks(cats: readonly FieldWindowRow[], locale = "en-US"): FieldWeeks | null {
  if (cats.length === 0) return null;
  const edges = new Set(cats.map((c) => (typeof c?.window_end === "string" ? Date.parse(c.window_end) : NaN)));
  if (edges.size !== 1) return null;
  const e = [...edges][0];
  if (!Number.isFinite(e)) return null;
  return {
    last: `${utcDay(e - 7 * DAY_MS, locale)} – ${utcDay(e - DAY_MS, locale)}`,
    prior: `${utcDay(e - 14 * DAY_MS, locale)} – ${utcDay(e - 8 * DAY_MS, locale)}`,
    edge: new Date(e).toISOString(),
  };
}
