/**
 * APPLY BEFORE IT CLOSES (account, 2026-12-19).
 *
 * How long an employer's postings usually stay up, set against how old this
 * posting is, from two facts only we hold:
 *
 *  - THE WINDOW is the employer's fill median from get_company_fill_curve
 *    (median_days_to_fill): the day by which half of the employer's dated
 *    postings were taken down and not put back up. It is printed only where
 *    the employer page itself would print it (hiringRecordGate's `median`:
 *    a board read to its end, the RPC's own sufficiency, enough employer
 *    dates, 21 days of watching, a share inside its interval), and only over
 *    at least WINDOW_MIN_DATED postings carrying the employer's own date
 *    (dated_n, the sample every duration is computed over). A censored median
 *    (half never came down inside 30 days) is no window: we never invent one.
 *  - THE AGE is the employer's own posted date: days_standing from
 *    get_application_lifecycle (the employer's date or nothing, 20261206110000)
 *    on a tracker row, the board row's postedAt (the employer's date, never our
 *    first sighting) on a Jobs-for-you row. Our discovery date is never an age.
 *
 * Nothing here decides whether to apply. It says where a posting sits against
 * its employer's usual window: "past" (as old as the window or older), "near"
 * (it reaches the window within a week, and is at least half way there), or
 * "early". Past and near carry the "Apply this week" marker.
 */
import { coverageBand, hiringRecordGate, type HiringRecordRow } from "@/lib/hiring-record-gate";
import { employerToken } from "@/lib/tracker-intel";

/** The fewest employer-dated postings a window may be stated over. */
export const WINDOW_MIN_DATED = 30;
/** "Near": the posting reaches the employer's window within this many days. */
export const NEAR_DAYS = 7;
/** How many rows the closing-soon strip lists. */
export const CLOSING_SOON_MAX = 5;

/** One row of get_company_fill_curve, as much as the window reads. */
export type WindowCurve = HiringRecordRow & { dated_n?: number | string | null };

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

/** The employer's usual window, or null when the record does not support one. */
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

export type Urgency = "past" | "near" | "early";

/** Where a posting of this age sits against the window; null without both. */
export function urgency(win: CloseWindow | null, ageDays: number | null | undefined): Urgency | null {
  if (!win || typeof ageDays !== "number" || !Number.isFinite(ageDays) || ageDays < 0) return null;
  if (ageDays >= win.days) return "past";
  if (ageDays + NEAR_DAYS >= win.days && ageDays * 2 >= win.days) return "near";
  return "early";
}

export const applyThisWeek = (u: Urgency | null): boolean => u === "past" || u === "near";

/** The tracker row fields the strip reads. */
export interface ClosingRow {
  id: string;
  company: string;
  role: string;
  status: string;
  job_id?: string | null;
  apply_url?: string | null;
  lifecycle_outcome?: string | null;
  days_standing?: number | null;
}

export interface ClosingEntry<R extends ClosingRow = ClosingRow> {
  row: R;
  age: number;
  win: CloseWindow;
  urgency: "past" | "near";
}

/**
 * The Saved rows to apply to first: still listed, aged from the employer's own
 * date, at an employer with a stated window, past or near it. Most urgent
 * first (age over window), then the shorter window, then the company name.
 */
export function closingSoon<R extends ClosingRow>(
  rows: ReadonlyArray<R>,
  curveOf: (tok: string) => WindowCurve | null | undefined,
  max = CLOSING_SOON_MAX,
): ClosingEntry<R>[] {
  const out: ClosingEntry<R>[] = [];
  for (const row of rows) {
    if (row.status !== "saved" || row.lifecycle_outcome !== "still_standing") continue;
    const age = row.days_standing;
    if (typeof age !== "number" || !Number.isFinite(age)) continue;
    const tok = employerToken(row.job_id);
    if (!tok) continue;
    const win = closeWindow(curveOf(tok));
    const u = urgency(win, age);
    if (!win || (u !== "past" && u !== "near")) continue;
    out.push({ row, age: Math.floor(age), win, urgency: u });
  }
  out.sort((a, b) => (b.age / b.win.days - a.age / a.win.days) || (a.win.days - b.win.days) || a.row.company.localeCompare(b.row.company));
  return out.slice(0, max);
}
