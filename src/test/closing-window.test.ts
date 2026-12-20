/**
 * APPLY BEFORE IT CLOSES (account, 2026-12-19).
 *
 * The employer's usual window is its fill median from the closure log, said
 * only where the employer page would say it and over at least 30 postings the
 * employer dated itself; a censored median is no window. A posting's age is
 * the employer's own date. "Apply this week" marks a posting past the window
 * or within a week of it; the closing-soon strip orders Saved, still-listed
 * rows by how far through their employer's window they are.
 */
import { describe, expect, it } from "vitest";
import { closeWindow, WINDOW_MIN_DATED, type WindowCurve } from "@/lib/closing-window";
import { BOARD_COLLISION_ROWS } from "@/lib/board-collisions";

const CURVE: WindowCurve = {
  observability_bucket: "full_read",
  watched_from: "2026-09-01",
  sufficient: true,
  dated_coverage: 0.8,
  tracking_days: 60,
  fill_rate_14: 0.55,
  fill_rate_14_lo: 0.45,
  fill_rate_14_hi: 0.65,
  median_days_to_fill: 12,
  median_censored: false,
  dated_n: 140,
};

describe("the employer's window", () => {
  it("is the fill median with its sample, rounded to whole days", () => {
    expect(closeWindow(CURVE)).toEqual({ days: 12, sample: 140, coverage: "plain" });
    expect(closeWindow({ ...CURVE, median_days_to_fill: "11.6", dated_n: "90" })).toEqual({ days: 12, sample: 90, coverage: "plain" });
  });

  it("names a part-dated record as such", () => {
    expect(closeWindow({ ...CURVE, dated_coverage: 0.4 })?.coverage).toBe("qualified");
  });

  it("is never stated under the minimum sample of employer-dated postings", () => {
    expect(closeWindow({ ...CURVE, dated_n: WINDOW_MIN_DATED - 1 })).toBeNull();
    expect(closeWindow({ ...CURVE, dated_n: null })).toBeNull();
    expect(closeWindow({ ...CURVE, dated_n: WINDOW_MIN_DATED })?.sample).toBe(WINDOW_MIN_DATED);
  });

  it("is never invented: a censored median, a missing one, or no row is no window", () => {
    expect(closeWindow({ ...CURVE, median_censored: true, median_days_to_fill: null })).toBeNull();
    expect(closeWindow({ ...CURVE, median_days_to_fill: null })).toBeNull();
    expect(closeWindow({ ...CURVE, median_days_to_fill: 0 })).toBeNull();
    expect(closeWindow(null)).toBeNull();
  });

  it("follows the employer page's gate: no window where that page withholds the median", () => {
    expect(closeWindow({ ...CURVE, observability_bucket: "lap_proven" })).toBeNull();
    expect(closeWindow({ ...CURVE, observability_bucket: "lap_pending" })).toBeNull();
    expect(closeWindow({ ...CURVE, watched_from: null })).toBeNull();
    expect(closeWindow({ ...CURVE, sufficient: false })).toBeNull();
    expect(closeWindow({ ...CURVE, dated_coverage: 0.2 })).toBeNull();
    expect(closeWindow({ ...CURVE, tracking_days: 10 })).toBeNull();
    expect(closeWindow({ ...CURVE, fill_rate_14: 0.9 })).toBeNull();
  });
});

// Where a posting sits against the window, and the closing-soon strip, are cut
// (2026-12-19): the account says the employer's pace instead (employer-pace-real-curves).
