/**
 * THE PICKER'S DAYS ARE THE SERVER'S DAYS. The server groups a row into the
 * day `at AT TIME ZONE tz` falls on; the page asks for [midnight of the first
 * day, now) and lays its charts on the same calendar days, so every server day
 * has a slot and no slot is a day the server could not send. The comparison
 * period is the same number of days just before, to the same time of day.
 * Fillers write explicit zeros and never drop a row they were sent.
 */
import { describe, expect, it } from "vitest";
import { addDays, comparisonRange, dayIn, describeDays, midnightIn, PRESETS, presetDays, rangeDays, rangeFor, utcDays } from "@/pages/admin/analytics/range";
import { fillBuckets, fillDays, sum } from "@/pages/admin/analytics/series";

const ZONES = ["America/New_York", "America/Los_Angeles", "UTC", "Europe/London", "Asia/Kolkata", "Asia/Manila"];
// Hours across a spring-forward day, a fall-back day and an ordinary one.
const INSTANTS = [
  ...Array.from({ length: 8 }, (_, h) => Date.parse("2026-03-08T00:17:00Z") + h * 3 * 3_600_000),
  ...Array.from({ length: 8 }, (_, h) => Date.parse("2026-11-01T00:17:00Z") + h * 3 * 3_600_000),
  Date.parse("2026-12-27T15:00:00Z"),
];

describe("preset days", () => {
  for (const tz of ZONES) {
    it(`${tz}: each preset's days start at the range's first midnight, end today, and number the preset's days`, { timeout: 20_000 }, () => {
      for (const now of INSTANTS) {
        for (const p of PRESETS.filter((x) => x !== "custom")) {
          const r = rangeFor(p, tz, now);
          const days = rangeDays(p, tz, now);
          expect(days).toHaveLength(presetDays(p));
          expect(new Date(midnightIn(tz, days[0])).toISOString()).toBe(r.from);
          expect(days[days.length - 1]).toBe(dayIn(tz, now));
          // Every instant in [from, now] falls on one of the days, as the server would group it.
          for (let t = Date.parse(r.from); t <= now; t += 5 * 3_600_000) expect(days).toContain(dayIn(tz, t));
          for (let i = 1; i < days.length; i++) expect(days[i]).toBe(addDays(days[i - 1], 1));
        }
      }
    });
  }

  it("a custom range covers its chosen days, both ends included", () => {
    const now = Date.parse("2026-12-27T15:00:00Z");
    const days = rangeDays("custom", "America/New_York", now, { from: "2026-11-29", to: "2026-12-02" });
    expect(days).toEqual(["2026-11-29", "2026-11-30", "2026-12-01", "2026-12-02"]);
    const r = rangeFor("custom", "America/New_York", now, { from: "2026-11-29", to: "2026-12-02" });
    expect(r.to).toBe(new Date(midnightIn("America/New_York", "2026-12-03")).toISOString());
    expect(describeDays(days)).toBe("Nov 29 – Dec 2, 2026");
    expect(describeDays(["2025-12-30", "2025-12-31", "2026-01-01"])).toBe("Dec 30, 2025 – Jan 1, 2026");
    expect(describeDays(["2026-12-27"])).toBe("Dec 27, 2026");
  });

  it("the UTC days a range touches (for sources grouped by UTC day)", () => {
    expect(utcDays({ from: "2026-12-21T05:00:00.000Z", to: "2026-12-27T15:01:00.000Z" })).toEqual(
      ["2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24", "2026-12-25", "2026-12-26", "2026-12-27"]);
    expect(utcDays({ from: "2026-12-26T05:00:00.000Z", to: "2026-12-27T00:00:00.000Z" })).toEqual(["2026-12-26"]);
  });
});

describe("the comparison period", () => {
  it("7d at 10 am New York compares with the seven days before, up to 10 am", () => {
    const now = Date.parse("2026-12-27T15:00:00Z");
    expect(comparisonRange("7d", "America/New_York", now)).toEqual({ from: "2026-12-14T05:00:00.000Z", to: "2026-12-20T15:01:00.000Z" });
    expect(comparisonRange("today", "America/New_York", now)).toEqual({ from: "2026-12-26T05:00:00.000Z", to: "2026-12-26T15:01:00.000Z" });
  });

  it("across a clock change the previous period still starts at a midnight and runs to the same wall-clock time", () => {
    // 2026-03-10 09:00 EDT; seven days back crosses the spring-forward on 03-08.
    const now = Date.parse("2026-03-10T13:00:00Z");
    const c = comparisonRange("7d", "America/New_York", now);
    expect(c.from).toBe(new Date(midnightIn("America/New_York", "2026-02-25")).toISOString());
    expect(c.from).toBe("2026-02-25T05:00:00.000Z");
    // 9 hours after midnight on 03-03 (EST), plus the minute the live range also adds.
    expect(c.to).toBe("2026-03-03T14:01:00.000Z");
  });

  it("a custom range compares with the same number of whole days just before", () => {
    const c = comparisonRange("custom", "UTC", Date.parse("2026-12-27T15:00:00Z"), { from: "2026-12-10", to: "2026-12-12" });
    expect(c).toEqual({ from: "2026-12-07T00:00:00.000Z", to: "2026-12-10T00:00:00.000Z" });
  });
});

describe("fillers", () => {
  it("fillDays: one row per day, explicit zeros, totals unchanged, a stray day counted not dropped", () => {
    const data = [{ day: "2026-12-21", n: 3 }, { day: "2026-12-23", n: "4" }, { day: "2026-12-30", n: 9 }];
    const f = fillDays(data, ["2026-12-21", "2026-12-22", "2026-12-23"], ["n"]);
    expect(f.rows).toEqual([{ day: "2026-12-21", n: 3 }, { day: "2026-12-22", n: 0, filled: true }, { day: "2026-12-23", n: 4 }]);
    expect(f.outside).toBe(1);
    expect(sum(f.rows, "n")).toBe(7);
  });

  it("fillBuckets: every minute of a window, server timestamps in any offset form", () => {
    const end = Date.parse("2026-12-27T15:00:00Z");
    const f = fillBuckets([{ minute: "2026-12-27T14:58:00+00:00", n: 5 }, { minute: "2026-12-27T09:59:00-05:00", n: 2 }], "minute", end - 5 * 60_000, end + 1, 60_000, ["n"]);
    expect(f.rows.map((r) => [String(r.minute).slice(11, 16), r.n])).toEqual([["14:55", 0], ["14:56", 0], ["14:57", 0], ["14:58", 5], ["14:59", 2], ["15:00", 0]]);
    expect(f.outside).toBe(0);
  });
});
