/**
 * THE DASHBOARD'S DAYS: midnight in the chosen zone (New York unless the
 * owner switches it), on either side of a clock change, at any hour the test
 * runs and whatever zone the machine is in.
 */
import { describe, expect, it } from "vitest";
import { addDays, dayIn, midnightIn, offsetMinutes, previousOf, rangeFor, validTz } from "@/pages/admin/analytics/range";

describe("midnight in a zone", () => {
  it("New York: EST before 2026-03-08, EDT after; the change day is 23 hours", () => {
    expect(new Date(midnightIn("America/New_York", "2026-03-07")).toISOString()).toBe("2026-03-07T05:00:00.000Z");
    expect(new Date(midnightIn("America/New_York", "2026-03-08")).toISOString()).toBe("2026-03-08T05:00:00.000Z");
    expect(new Date(midnightIn("America/New_York", "2026-03-09")).toISOString()).toBe("2026-03-09T04:00:00.000Z");
    expect(midnightIn("America/New_York", "2026-03-09") - midnightIn("America/New_York", "2026-03-08")).toBe(23 * 3_600_000);
    expect(midnightIn("America/New_York", "2026-11-02") - midnightIn("America/New_York", "2026-11-01")).toBe(25 * 3_600_000);
  });
  it("Berlin, Kolkata (half hour) and UTC", () => {
    expect(new Date(midnightIn("Europe/Berlin", "2026-03-29")).toISOString()).toBe("2026-03-28T23:00:00.000Z");
    expect(new Date(midnightIn("Europe/Berlin", "2026-03-30")).toISOString()).toBe("2026-03-29T22:00:00.000Z");
    expect(new Date(midnightIn("Asia/Kolkata", "2026-06-01")).toISOString()).toBe("2026-05-31T18:30:00.000Z");
    expect(new Date(midnightIn("UTC", "2026-06-01")).toISOString()).toBe("2026-06-01T00:00:00.000Z");
    expect(offsetMinutes("Asia/Kolkata", Date.parse("2026-06-01T00:00:00Z"))).toBe(330);
  });
  it("the day an instant falls on", () => {
    expect(dayIn("America/New_York", Date.parse("2026-03-09T03:59:00Z"))).toBe("2026-03-08");
    expect(dayIn("America/New_York", Date.parse("2026-03-09T04:00:00Z"))).toBe("2026-03-09");
    expect(addDays("2026-02-28", 1)).toBe("2026-03-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });
});

describe("presets", () => {
  // Every hour of a day that holds a clock change, so the answer never depends on when the test runs.
  for (let h = 0; h < 24; h++) {
    const now = Date.parse("2026-03-08T00:00:00Z") + h * 3_600_000 + 17 * 60_000;
    it(`at ${new Date(now).toISOString().slice(11, 16)} UTC on the change day, 7d starts at a New York midnight six days back`, () => {
      const r = rangeFor("7d", "America/New_York", now);
      const today = dayIn("America/New_York", now);
      expect(r.from).toBe(new Date(midnightIn("America/New_York", addDays(today, -6))).toISOString());
      expect(Date.parse(r.to)).toBeGreaterThan(now);
      const t = rangeFor("today", "America/New_York", now);
      expect(dayIn("America/New_York", Date.parse(t.from))).toBe(today);
    });
  }
  it("custom days are whole days in the zone, the last one included", () => {
    expect(rangeFor("custom", "America/New_York", Date.now(), { from: "2026-03-07", to: "2026-03-08" })).toEqual({
      from: "2026-03-07T05:00:00.000Z", to: "2026-03-09T04:00:00.000Z",
    });
  });
  it("the previous period is as long and ends where this one starts", () => {
    const r = { from: "2026-03-07T05:00:00.000Z", to: "2026-03-09T04:00:00.000Z" };
    expect(previousOf(r)).toEqual({ from: "2026-03-05T06:00:00.000Z", to: r.from });
  });
  it("an unknown zone is New York", () => {
    expect(validTz("Mars/Olympus")).toBe("America/New_York");
    expect(validTz("Europe/Paris")).toBe("Europe/Paris");
  });
});
