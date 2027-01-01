// EACH WEEK HAS ONE STATE AND ONE CHANGE RULE (indexes round 3, 2027-01-01).
// readWeeks is what the headline, the chart and the table all read; these pin
// it to round 1's headline rules, which the page used to apply inline.
import { describe, it, expect } from "vitest";
import { readWeeks, weekSpanLabel, settlesAtMs } from "@/lib/trends-weeks";
import { WEEK_ADMIT_DAYS, FRESH_FENCE_DAYS } from "@/lib/hiring-trends-trust";

const W = (week_start: string, new_postings: number) => ({ week_start, new_postings });
const ROWS = [W("2026-11-30", 240000), W("2026-12-07", 251194), W("2026-12-14", 255561), W("2026-12-21", 150566), W("2026-12-28", 113937)];
const states = (r: ReturnType<typeof readWeeks>) => r.map((x) => x.state);

describe("readWeeks", () => {
  it("Tuesday: the newest is so far, the week that ended Sunday is filling in, the rest settled", () => {
    const r = readWeeks(ROWS, { at: "2026-12-29T10:27:00Z", carried: false, recordDays: 170 });
    expect(states(r)).toEqual(["settled", "settled", "settled", "filling_in", "so_far"]);
    expect(r.map((x) => x.change)).toEqual([null, 5, 2, null, null]);
  });

  it("Thursday: the week that ended Sunday has settled and gets its change", () => {
    const r = readWeeks(ROWS, { at: "2026-12-31T23:27:00Z", carried: false, recordDays: 170 });
    expect(states(r)).toEqual(["settled", "settled", "settled", "settled", "so_far"]);
    expect(r[3].change).toBe(-41);
  });

  it("a carried series never settles its newest ended week", () => {
    const r = readWeeks(ROWS, { at: "2026-12-31T23:27:00Z", carried: true, recordDays: 170 });
    expect(r[3].state).toBe("filling_in");
    expect(r[3].change).toBeNull();
  });

  it("the second-oldest week's change needs the week before it, or a record older than the fence plus a week", () => {
    const rows = ROWS.slice(1);
    const young = readWeeks(rows, { at: "2026-12-31T23:27:00Z", carried: false, recordDays: FRESH_FENCE_DAYS + 7 });
    expect(young[1].change).toBeNull();
    const old = readWeeks(rows, { at: "2026-12-31T23:27:00Z", carried: false, recordDays: FRESH_FENCE_DAYS + 8 });
    expect(old[1].change).toBe(2);
  });

  it("a week before an empty week prints no change against it", () => {
    const r = readWeeks([W("2026-12-07", 50), W("2026-12-14", 0), W("2026-12-21", 90), W("2026-12-28", 10)], { at: "2026-12-31T23:27:00Z", carried: false, recordDays: 170 });
    expect(r[2].change).toBeNull();
  });

  it("an unparseable week is in no state and no comparison", () => {
    const r = readWeeks([W("2026-12-07", 50), W("nonsense", 60), W("2026-12-21", 90), W("2026-12-28", 10)], { at: "2026-12-31T23:27:00Z", carried: false, recordDays: 170 });
    expect(r[1].state).toBe("unknown");
    expect(r[1].change).toBeNull();
    expect(r[2].change).toBeNull();
  });

  it("a live read with no stamp is judged at now", () => {
    const now = Date.parse("2026-12-29T10:27:00Z");
    expect(states(readWeeks(ROWS, { at: null, carried: false, recordDays: null, now }))).toEqual(["settled", "settled", "settled", "filling_in", "so_far"]);
  });
});

describe("week labels", () => {
  it("name a week by its Monday and Sunday, UTC", () => {
    expect(weekSpanLabel("2026-12-21")).toBe("Dec 21 – Dec 27");
  });
  it("carry the year on both ends across New Year", () => {
    expect(weekSpanLabel("2026-12-28")).toBe("Dec 28, 2026 – Jan 3, 2027");
  });
  it("a week stops admitting postings WEEK_ADMIT_DAYS after its Sunday", () => {
    expect(new Date(settlesAtMs("2026-12-21", WEEK_ADMIT_DAYS)).toISOString()).toBe("2026-12-31T00:00:00.000Z");
  });
});
