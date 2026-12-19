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
import { applyThisWeek, closeWindow, closingSoon, urgency, WINDOW_MIN_DATED, type ClosingRow, type WindowCurve } from "@/lib/closing-window";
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

describe("where a posting sits against it", () => {
  const win = closeWindow(CURVE)!;
  it("is past at or beyond the window, near within a week and half way, early before", () => {
    expect(urgency(win, 12)).toBe("past");
    expect(urgency(win, 30)).toBe("past");
    expect(urgency(win, 6)).toBe("near");
    expect(urgency(win, 5)).toBe("early");
    expect(urgency(win, 0)).toBe("early");
  });

  it("needs both the window and an employer-stated age", () => {
    expect(urgency(null, 20)).toBeNull();
    expect(urgency(win, null)).toBeNull();
    expect(urgency(win, -1)).toBeNull();
    expect(urgency(win, Number.NaN)).toBeNull();
  });

  it("a short window does not mark a posting on its first days", () => {
    const short = closeWindow({ ...CURVE, median_days_to_fill: 4 })!;
    expect(urgency(short, 1)).toBe("early");
    expect(urgency(short, 2)).toBe("near");
  });

  it("marks past and near only", () => {
    expect(applyThisWeek("past")).toBe(true);
    expect(applyThisWeek("near")).toBe(true);
    expect(applyThisWeek("early")).toBe(false);
    expect(applyThisWeek(null)).toBe(false);
  });
});

describe("the closing-soon strip's rows", () => {
  const row = (id: string, over: Partial<ClosingRow>): ClosingRow => ({
    id, company: id.toUpperCase(), role: "Analyst", status: "saved", job_id: `greenhouse:${id}:1`, lifecycle_outcome: "still_standing", days_standing: 20, ...over,
  });
  const curves: Record<string, WindowCurve> = {
    a: CURVE, // window 12
    b: { ...CURVE, median_days_to_fill: 30 }, // window 30
    c: { ...CURVE, median_days_to_fill: 10 },
  };
  const curveOf = (tok: string) => curves[tok];

  it("orders Saved, still-listed rows by how far through the window they are", () => {
    const rows = [
      row("b", { days_standing: 25 }), // 25/30 near
      row("a", { days_standing: 20 }), // 20/12 past
      row("c", { days_standing: 11 }), // 11/10 past
    ];
    const out = closingSoon(rows, curveOf);
    expect(out.map((e) => e.row.id)).toEqual(["a", "c", "b"]);
    expect(out.map((e) => e.urgency)).toEqual(["past", "past", "near"]);
    expect(out[0].win).toEqual({ days: 12, sample: 140, coverage: "plain" });
  });

  it("leaves out applied rows, postings no longer listed, undated postings, unknown and shared employers, and early ones", () => {
    const shared = BOARD_COLLISION_ROWS[0][0];
    const rows = [
      row("a", { status: "applied" }),
      row("a", { lifecycle_outcome: "came_down" }),
      row("a", { lifecycle_outcome: null }),
      row("a", { days_standing: null }),
      row("z", {}),
      row("s", { job_id: `lever:${shared}:1` }),
      row("b", { days_standing: 3 }),
      row("m", { job_id: null }),
    ];
    expect(closingSoon(rows, (tok) => (tok === shared ? CURVE : curves[tok]))).toEqual([]);
  });

  it("lists at most five", () => {
    const rows = Array.from({ length: 8 }, (_, i) => row("a", { id: `r${i}`, days_standing: 20 + i }));
    expect(closingSoon(rows, curveOf)).toHaveLength(5);
  });
});
