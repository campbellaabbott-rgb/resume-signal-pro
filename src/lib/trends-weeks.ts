/**
 * WHAT EACH WEEK OF /hiring-trends IS, AND WHICH CHANGES MAY BE PRINTED
 * (indexes round 3, 2027-01-01).
 *
 * Round 1 taught the headline that a week which has ended is still filling in
 * until WEEK_ADMIT_DAYS after its Sunday, and that the newest row is the week
 * still in progress. Those rules lived inline in the page, for the headline
 * alone. Round 3 prints every week in a table, so the rules are one function
 * that the headline, the chart and the table all read:
 *
 *   - the newest row is the current week, counted only "so far";
 *   - an ended week is "settled" once weekSettled says so at the rows' own
 *     stamp (now, for a live read), and "filling_in" before that;
 *   - a CARRIED series was counted at a time we do not know, so its newest
 *     ended week is never called settled (review, round 1);
 *   - a row whose week does not parse is "unknown", and is in no comparison.
 *
 * A week's change against the week before prints only between two settled
 * weeks, and only when the earlier of the two was fully observed: its own
 * previous week already held counted postings, or the closure record (the
 * series' epoch) is older than the fence plus a week, so every drawn week
 * postdates it. A ratio against a partly observed week once read +19,000%.
 */
import { FRESH_FENCE_DAYS, weekSettled } from "@/lib/hiring-trends-trust";
import { trendsUtcDay } from "@/lib/trends-copy";

export type WeekState = "settled" | "filling_in" | "so_far" | "unknown";

export interface WeekLike {
  week_start: string;
  new_postings: number;
}

export interface WeekRead<W extends WeekLike> {
  week: W;
  state: WeekState;
  /** Whole-percent change against the week before, or null when it may not be printed. */
  change: number | null;
}

const DAY = 86_400_000;
const mondayMs = (weekStart: unknown): number =>
  typeof weekStart === "string" ? Date.parse(`${weekStart.slice(0, 10)}T00:00:00Z`) : NaN;

export function readWeeks<W extends WeekLike>(
  weeks: readonly W[],
  opts: { at: string | null; carried: boolean; recordDays: number | null; now?: number },
): WeekRead<W>[] {
  const now = opts.now ?? Date.now();
  const last = weeks.length - 1;
  const newestEnded = weeks.length > 1 ? last - 1 : -1;
  const states: WeekState[] = weeks.map((w, i) => {
    if (!Number.isFinite(mondayMs(w.week_start))) return "unknown";
    if (i === last) return "so_far";
    if (opts.carried && i === newestEnded) return "filling_in";
    return weekSettled(w.week_start, opts.at, now) ? "settled" : "filling_in";
  });
  const recordMature = typeof opts.recordDays === "number" && Number.isFinite(opts.recordDays)
    && opts.recordDays > FRESH_FENCE_DAYS + 7;
  const positive = (w: W | undefined) => !!w && typeof w.new_postings === "number" && w.new_postings > 0;
  return weeks.map((w, i) => {
    let change: number | null = null;
    const prev = i > 0 ? weeks[i - 1] : undefined;
    if (states[i] === "settled" && i > 0 && states[i - 1] === "settled" && positive(prev)
      && (positive(i > 1 ? weeks[i - 2] : undefined) || recordMature)
      && typeof w.new_postings === "number" && Number.isFinite(w.new_postings)) {
      change = Math.round((100 * (w.new_postings - prev!.new_postings)) / prev!.new_postings);
    }
    return { week: w, state: states[i], change };
  });
}

/** The UTC day (ms) a week stops admitting postings, or NaN for an unparseable week. */
export const settlesAtMs = (weekStart: unknown, admitDays: number): number =>
  mondayMs(weekStart) + (7 + admitDays) * DAY;

/** A week's Monday and Sunday, UTC: "Dec 21 – Dec 27". The year is added to
 *  both ends when the week crosses into a new one ("Dec 28, 2026 – Jan 3, 2027"),
 *  so a week near New Year is never ambiguous in a screenshot or a citation. */
export function weekSpanLabel(weekStart: string, locale = "en-US"): string {
  const start = mondayMs(weekStart);
  if (!Number.isFinite(start)) return String(weekStart);
  const end = start + 6 * DAY;
  const crosses = new Date(start).getUTCFullYear() !== new Date(end).getUTCFullYear();
  // In the reader's locale since indexes round 4 ("21. Dez. – 27. Dez."); the
  // days are still UTC days.
  return `${trendsUtcDay(start, locale, crosses)} – ${trendsUtcDay(end, locale, crosses)}`;
}

/** The field table prints a change only where the EARLIER week held at least
 *  this many postings: a percentage over a handful reads as a surge. The
 *  caption states this rule; it used to say the minimum applied to the later
 *  week, which is not what the code checks (indexes round 3). */
export const FIELD_CHANGE_MIN_PRIOR = 20;
