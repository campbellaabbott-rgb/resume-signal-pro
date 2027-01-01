// @vitest-environment node
/**
 * PAY WITH NO PERIOD (account round 3, 2026-12-19).
 *
 * "$30.32-$41.68" on a marketing coordinator posting was shown against a
 * yearly offer as "the lowest pay this posting itself states", $63,066: the
 * posting states no year, the board's reader put the figure on a yearly scale
 * as an hourly rate by its size, and the panel never said so.
 *
 * The real corpus (src/test/fixtures/no-period-pay-corpus-2026-12-19.json):
 * 651 live US postings whose stored pay names no period and whose every
 * figure is under 200, from 77 searches across hourly-shaped and salaried
 * roles, each with the posting's own words around the figure. 641 are hourly
 * rates (often under a "Salary Range:" label); 9 pay per home-health visit or
 * point; one writes thousands with a dot ("$72.000 - $108.000"), which the
 * board's reader already takes as a year; none states thousands without a k. So the size rule is right, and
 * the two things to fix are saying it, and not annualising a per-visit rate.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { postingPay, paidPerUnit } from "@/lib/negotiation";

type Row = { id: string; title: string; salary: string; salaryMinAnnual: number | null; text: string; label: "hour" | "per-unit" | "year" };
const corpus = JSON.parse(readFileSync(resolve(__dirname, "../fixtures/no-period-pay-corpus-2026-12-19.json"), "utf8")) as { rows: Row[] };

describe("the no-period corpus", () => {
  const rows = corpus.rows;
  const read = rows.map((r) => ({ r, p: postingPay(`Job posting.\n${r.text}`) }));

  it("is at least 300 real rows, both kinds present", () => {
    expect(rows.length).toBeGreaterThanOrEqual(300);
    expect(rows.filter((r) => r.label === "per-unit").length).toBeGreaterThan(0);
  });

  it("reads every hourly row as an hourly rate and says it was read by size", () => {
    const wrong = read.filter(({ r, p }) => r.label === "hour" && p && p.low !== null && !(p.period === "hour"))
      .map(({ r, p }) => `${r.salary} | ${r.title} → ${JSON.stringify(p)}`);
    expect(wrong, wrong.join("\n")).toEqual([]);
    const hourly = read.filter(({ r, p }) => r.label === "hour" && p?.period === "hour" && p.low !== null);
    // The pay reader finds a figure in nearly every window; what it reads is an hourly rate.
    expect(hourly.length / rows.filter((r) => r.label === "hour").length).toBeGreaterThan(0.9);
    expect(hourly.filter(({ p }) => p!.hourlyBySize).length).toBeGreaterThan(hourly.length * 0.5);
  });

  it("never puts a per-visit or per-point rate on a yearly scale", () => {
    const wrong = read.filter(({ r, p }) => r.label === "per-unit" && p && p.low !== null).map(({ r, p }) => `${r.salary} | ${r.title} → ${JSON.stringify(p)}`);
    expect(wrong, wrong.join("\n")).toEqual([]);
    expect(read.filter(({ r, p }) => r.label === "per-unit" && p?.perUnit).length).toBe(rows.filter((r) => r.label === "per-unit").length);
  });

  it("leaves a dot-thousands year a year", () => {
    for (const { r, p } of read.filter(({ r }) => r.label === "year")) {
      expect(p, r.salary).toMatchObject({ low: 72_000, high: 108_000 });
      expect(p!.hourlyBySize, r.salary).toBeUndefined();
      expect(p!.period, r.salary).not.toBe("hour");
    }
  });

  it("calls no hourly row per-unit", () => {
    const wrong = read.filter(({ r, p }) => r.label === "hour" && p?.perUnit).map(({ r }) => `${r.salary} | ${r.text}`);
    expect(wrong, wrong.join("\n")).toEqual([]);
  });
});

describe("the posting the audit found", () => {
  it("says the marketing coordinator's figures are an hourly rate read by size", () => {
    expect(postingPay("Marketing Coordinator, Dallas TX.\nPay range: $30.32-$41.68\nBenefits: medical.")).toEqual({
      text: "$30.32-$41.68", low: 63_066, high: 86_694, currency: "USD", period: "hour", hourlyBySize: true,
    });
  });
  it("a stated period is not marked as read by size", () => {
    const hourly = postingPay("Shift work at the downtown store, weekends included.\nPay: $25 - $32 per hour");
    expect(hourly).toMatchObject({ period: "hour", low: 52_000 });
    expect(hourly).not.toHaveProperty("hourlyBySize");
    expect(postingPay("Requirements: SQL and dashboards for the freight team.\nPay: $85,000 - $105,000 per year")).toMatchObject({ period: "year" });
  });
  it("reads per-unit words on either side of the figure", () => {
    expect(paidPerUnit("Pay Per Visit/Unit Rate $59.00 - $82.00 Additional", "$59.00 - $82.00")).toBe(true);
    expect(paidPerUnit("Competitive Pay: $70–$85 per point, paid weekly!", "$70–$85")).toBe(true);
    expect(paidPerUnit("Salary Range: $34.00 - $48.00 **Sign on bonus available", "$34.00 - $48.00")).toBe(false);
    expect(paidPerUnit("Scheduled Weekly Hours: 36 Starting Pay Rate Range $18.20 - $21.83", "$18.20 - $21.83")).toBe(false);
  });
});
