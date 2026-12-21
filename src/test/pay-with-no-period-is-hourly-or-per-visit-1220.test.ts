// @vitest-environment node
/**
 * PAY THAT NAMES NO PERIOD (job-board .114, 2026-12-20). 641 of 651 live US
 * rows whose pay names no period are hourly rates: the board annualised them
 * and stored no period, so the hourly filter missed every one. Nine pay per
 * home-health visit or point, and were stored as $93,600-$147,680 a year.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { extractSalary, parseSalaryStructured } from "../../supabase/functions/_shared/salary-extract";
import { statesTheSameMoney } from "../../supabase/functions/job-board/normalize";

type Row = { title: string; salary: string; salaryMinAnnual: number | null; text: string; label: "hour" | "per-unit" | "year" };
const { rows } = JSON.parse(readFileSync(resolve(__dirname, "fixtures/no-period-pay-corpus-2026-12-19.json"), "utf8")) as { rows: Row[] };
const read = rows.map((r) => ({ r, p: parseSalaryStructured(r.salary, "US", { title: r.title, description: r.text }) }));

describe("the 651-row corpus", () => {
  it("stores every hourly row as hourly, and moves none of their yearly figures", () => {
    const hourly = read.filter(({ r }) => r.label === "hour");
    expect(hourly).toHaveLength(641);
    expect(hourly.filter(({ p }) => p?.period !== "hour" || !p.periodInferred).map(({ r }) => r.salary)).toEqual([]);
    const moved = hourly.filter(({ r, p }) => (p?.annualMin ?? null) !== r.salaryMinAnnual);
    // Two rows' titles or text say part time, which the stored parse did not read; the parser before .114 answered null too.
    expect(moved.every(({ p }) => p?.annualMin === null && !!p.partTimeSignal)).toBe(true);
    expect(moved.length).toBeLessThanOrEqual(2);
  });
  it("puts no per-visit or per-point rate on a yearly scale", () => {
    for (const { r, p } of read.filter(({ r }) => r.label === "per-unit")) {
      expect(p, r.salary).toMatchObject({ period: null, annualMin: null, annualMax: null, perUnit: true });
    }
  });
  it("leaves the dot-thousands year a year", () => {
    for (const { p } of read.filter(({ r }) => r.label === "year")) expect(p).toMatchObject({ period: null, annualMin: 72_000 });
  });
});

describe("the unit stays with the figure", () => {
  it("is mined from either side of it", () => {
    expect(extractSalary("Pay Per Visit/Unit Rate $59.00 - $82.00 Additional Information")).toBe("$59.00 - $82.00 per visit/unit");
    expect(extractSalary("Competitive Pay: $70–$85 per point, paid weekly!")).toBe("$70–$85 per point");
  });
  it("and the parse reads it with no description at hand", () => {
    expect(parseSalaryStructured("$70–$85 per point", "US")).toMatchObject({ min: 70, max: 85, annualMin: null, perUnit: true });
  });
  it("is not read off a schedule in the sentence before", () => {
    for (const t of ["Shifts: 8 hours per shift Pay Range: $22.00 - $28.00", "See 12 patients per visit. Pay: $22.00 - $28.00"]) {
      expect(extractSalary(t)).toBe("$22.00 - $28.00");
      expect(parseSalaryStructured("$22.00 - $28.00", "US", { description: t })).toMatchObject({ period: "hour", annualMin: 45_760 });
    }
  });
});

describe("a day, class or order rate is not an hourly one (2026-12-21)", () => {
  // Served postings read 2026-12-21: each was stored as an hourly rate, the camp job at $218,400 a year.
  it("a day rate is stored as a day rate, read from the description beside the mined figures", () => {
    const camp = "Compensation for this position is $105 - $115 per day, with the starting rate dependent on previous employment.";
    expect(extractSalary(camp)).toBe("$105 - $115");
    expect(parseSalaryStructured("$105 - $115 per day", "US")).toMatchObject({ period: "day", annualMin: 27_300, annualMax: 29_900 });
    const stored = parseSalaryStructured("$105 - $115", "US", { description: camp });
    expect(stored).toMatchObject({ period: "day", annualMin: 27_300, annualMax: 29_900 });
    expect(stored).not.toHaveProperty("periodInferred");
    expect(parseSalaryStructured("$120 - $150", "US", { description: "Daily rate: $120 - $150" })).toMatchObject({ period: "day" });
  });
  it("pay per class or order gets no hour and no yearly figure", () => {
    for (const [text, salary] of [
      ["The compensation range for this role is $40 - $45 per class. The final wage", "$40 - $45"],
      ["The compensation range for this role is $30 - $35/class. The final wage", "$30 - $35"],
      ["Catering Delivery Driver Pay Range: $25–$45+ per order Markets: Oakland, CA", "$25–$45"],
      ["We pay $30 - $40 per 45 minute class", "$30 - $40"],
    ]) {
      expect(parseSalaryStructured(salary, "US", { description: text }), text).toMatchObject({ period: null, annualMin: null, perUnit: true });
      expect(parseSalaryStructured(extractSalary(text), "US"), text).toMatchObject({ period: null, annualMin: null, perUnit: true });
    }
  });
  it("a shift or a licence class beside the figure stays an hourly rate", () => {
    for (const t of ["$25 - $30 per day shift", "$25 - $30/night shift", "$25 - $30 per Class A CDL driver"]) {
      expect(parseSalaryStructured("$25 - $30", "US", { description: t }), t).toMatchObject({ period: "hour", annualMin: 52_000 });
    }
  });
});

describe("what does not change", () => {
  it("a currency the size rule was not measured on is given no period", () => {
    expect(parseSalaryStructured("€18.00 - €22.00", "DE")).toMatchObject({ period: null, annualMin: 37_440 });
  });
  it("a stated period is never marked inferred", () => {
    expect(parseSalaryStructured("$25 - $32 per hour", "US")).not.toHaveProperty("periodInferred");
  });
  it("an inferred hour does not contradict a period the vendor states for the same figures", () => {
    expect(statesTheSameMoney("$150.00", "$150.00 per day", "US")).toBe(true);
  });
});
