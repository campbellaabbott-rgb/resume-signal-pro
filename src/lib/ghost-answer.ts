/**
 * THE GHOST JOB INDEX'S FIRST-SCREEN ANSWER (indexes round 2, 2026-12-31).
 *
 * The crawler's copy of /ghost-job-index opens on one dated sentence built by
 * the bake's figure builder (GEO-1107-05): "Measured <UTC>, this board holds N
 * open roles ... their median age is M days by the date the employer itself put
 * on them (C% state one)." A browser visit opened on a definition of ghost jobs
 * and four tiles, and on a 375 px phone the median age -- the index's primary
 * measure (listing age, by the employer's own date) -- sat below the fold.
 *
 * This is the same sentence for the browser, in the reader's language, from
 * the same ghost_stats row and its OWN computed_at. The English template is
 * held to the bake's wording by a cross-runtime test. Rules it keeps:
 *   - no stamp, no sentence: a figure the page cannot date is not an answer;
 *   - the window is FRESH_FENCE_DAYS, never a typed "30" (the 90-day window);
 *   - no direction: ghost_stats carries no earlier comparable reading, so the
 *     sentence says no "up" or "down" it could not source; never a grade;
 *   - a CARRIED part is not dated by the row's fresh stamp (review, round 2):
 *     the row's computed_at is new while its stale_parts are from an earlier
 *     run, so a carried median drops out of the sentence and carried counts
 *     withhold it (the "Carried forward" note under the tiles says which);
 *   - numbers print as the tiles and the bake print them: unrounded, in the
 *     reader's locale (indexes round 5; en-US for English, as before).
 */
import { FRESH_FENCE_DAYS } from "@/lib/hiring-trends-trust";

/** The bake's stamp: ISO minute in UTC ("2026-12-31 23:00 UTC"). */
export function utcMinute(iso: string | null | undefined): string | null {
  if (typeof iso !== "string") return null;
  const d = new Date(iso);
  return Number.isFinite(d.getTime()) ? `${d.toISOString().slice(0, 16).replace("T", " ")} UTC` : null;
}

export interface GhostAnswerInput {
  total_open?: number | null;
  median_days_open?: number | null;
  posted_coverage_pct?: number | null;
}

export type GhostAnswer = {
  key: "ghostIndex.answerMedianCoverage" | "ghostIndex.answerMedian" | "ghostIndex.answerNoMedian";
  vars: { when: string; open: string; fence: number; median?: string; coverage?: string };
};

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** The sentence's key and values, or null when the figures cannot carry one. */
export function ghostAnswer(
  stats: GhostAnswerInput | null | undefined,
  computedAt: string | null | undefined,
  carriedParts: readonly string[] = [],
  locale = "en-US",
): GhostAnswer | null {
  const when = utcMinute(computedAt);
  if (!stats || !when || !isNum(stats.total_open) || stats.total_open <= 0) return null;
  if (carriedParts.includes("counts")) return null;
  const n = (v: number) => v.toLocaleString(locale, { maximumFractionDigits: 20 });
  const base = { when, open: n(stats.total_open), fence: FRESH_FENCE_DAYS };
  if (!isNum(stats.median_days_open) || carriedParts.includes("median_days_open")) return { key: "ghostIndex.answerNoMedian", vars: base };
  const median = n(stats.median_days_open);
  if (!isNum(stats.posted_coverage_pct)) return { key: "ghostIndex.answerMedian", vars: { ...base, median } };
  return { key: "ghostIndex.answerMedianCoverage", vars: { ...base, median, coverage: n(stats.posted_coverage_pct) } };
}
