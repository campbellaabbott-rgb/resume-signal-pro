/**
 * HOW FAST THIS EMPLOYER MOVES (account, 2026-12-19; was "Apply before it closes").
 *
 * The first version printed each employer's fill median as a window and
 * marked postings "Apply this week". Read against 47 real fill curves, the
 * median is censored for all but one employer (half its postings never come
 * down inside 30 days), so the window was dark for nearly everyone. What the
 * closure log does support is the employer's pace, said only where its own
 * interval allows (employerPace): a fast taker-down with a young posting, or
 * an employer whose postings mostly stay up past a month.
 *
 * The age is the employer's own posted date (days_standing on a tracker row,
 * the board row's postedAt on a Jobs-for-you row); our discovery date is
 * never an age. Nothing here decides whether to apply.
 */
import { coverageBand, hiringRecordGate, type HiringRecordRow } from "@/lib/hiring-record-gate";

/** The fewest employer-dated postings a window may be stated over. */
export const WINDOW_MIN_DATED = 30;

/** One row of get_company_fill_curve, as much as the window reads. */
export type WindowCurve = HiringRecordRow & {
  dated_n?: number | string | null;
  /** The postings the fourteen-day share was computed over. */
  n_at_risk_14?: number | string | null;
  /** The postings the thirty-day share was computed over. */
  n_at_risk_30?: number | string | null;
  still_open_30?: number | string | null;
  still_open_30_hi?: number | string | null;
};

export interface CloseWindow {
  /** Half of the employer's dated postings were taken down, and not re-listed, by this day. */
  days: number;
  /** The postings with the employer's own date the median was computed over. */
  sample: number;
  /** "qualified": under 60% of the employer's postings carry its own date; the copy says so. */
  coverage: "plain" | "qualified";
}

const num = (v: unknown): number => {
  if (typeof v === "number") return Number.isFinite(v) ? v : NaN;
  if (typeof v === "string" && v.trim() !== "") { const n = Number(v); return Number.isFinite(n) ? n : NaN; }
  return NaN;
};

/**
 * The employer's usual window, or null when the record does not support one.
 * NOT PRINTED ANY MORE (2026-12-19): the median is censored for all but one of
 * 47 employers read (closing-window-real-curves), so the account says the
 * employer's pace instead (employerPace below). Kept as the employer page's
 * own median gate, pinned by that test.
 */
export function closeWindow(row: WindowCurve | null | undefined): CloseWindow | null {
  if (!row) return null;
  if (!hiringRecordGate(row).median.ok) return null;
  if (row.median_censored === true) return null;
  const median = num(row.median_days_to_fill);
  if (!(median > 0)) return null;
  const sample = num(row.dated_n);
  if (!(sample >= WINDOW_MIN_DATED)) return null;
  const band = coverageBand(num(row.dated_coverage));
  if (band === "none") return null;
  return { days: Math.max(1, Math.round(median)), sample: Math.round(sample), coverage: band };
}

/** The fourteen-day line needs the LOWER bound of the share at or above this. */
export const PACE_FAST_MIN_LO = 0.2;
/** ...and a posting younger than this, by the employer's own date. */
export const PACE_FAST_MAX_AGE = 14;
/** The thirty-day line needs this share still up at day 30, with its lower bound past a half. */
export const PACE_SLOW_MIN_STILL_OPEN = 0.6;

export type EmployerPace =
  /** "{{company}} takes down about 1 in {{oneIn}} of its postings within 14 days — this one is {{age}} days old." */
  | { kind: "fast"; oneIn: number; age: number; sample: number; days: number }
  /** "Most of {{company}}'s postings stay up past a month — no rush, but don't wait for it." */
  | { kind: "slow"; sample: number; days: number };

/**
 * HOW FAST THIS EMPLOYER MOVES (2026-12-19), from the closure log only:
 *
 *  - fast: the fourteen-day share is printable (hiringRecordGate share14), its
 *    LOWER bound is at least 20%, the posting is under 14 days old by the
 *    employer's own date, and "1 in N" (N the share's nearest whole inverse)
 *    sits inside the share's interval. Toast 25% [23%, 27%] is "1 in 4".
 *  - slow: the thirty-day share is printable (share30), at least 60% of the
 *    postings were still up at day 30, and the lower bound is past a half.
 *
 * Nothing otherwise: no window is ever invented, and a lap-read board is dark.
 * `age` is whole days since the employer's own date, or null without one.
 */
export function employerPace(row: WindowCurve | null | undefined, age: number | null | undefined): EmployerPace | null {
  if (!row) return null;
  const gate = hiringRecordGate(row);
  const days = Math.round(num(row.tracking_days));
  const rate = num(row.fill_rate_14), lo = num(row.fill_rate_14_lo), hi = num(row.fill_rate_14_hi);
  const n14 = num(row.n_at_risk_14);
  if (gate.share14.ok && lo >= PACE_FAST_MIN_LO && rate > 0 && n14 > 0 && days > 0
      && typeof age === "number" && Number.isFinite(age) && age >= 0 && age < PACE_FAST_MAX_AGE) {
    const oneIn = Math.round(1 / rate);
    const said = 1 / oneIn;
    if (oneIn >= 2 && said >= lo && (!Number.isFinite(hi) || said <= hi)) {
      return { kind: "fast", oneIn, age: Math.floor(age), sample: Math.round(n14), days };
    }
  }
  const up = num(row.still_open_30), upLo = num(row.still_open_30_lo), n30 = num(row.n_at_risk_30);
  if (gate.share30.ok && up >= PACE_SLOW_MIN_STILL_OPEN && upLo > 0.5 && n30 > 0 && days > 0) {
    return { kind: "slow", sample: Math.round(n30), days };
  }
  return null;
}
