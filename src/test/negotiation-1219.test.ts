/**
 * KNOW YOUR NUMBER, AS DATA (account tools, 2026-12-19).
 *
 * The range is the board's own annualised figures from rows that state one,
 * in the majority currency, with its median; rows in another currency and
 * pay text the board could not annualise are counted and left out. The
 * search is the row's title and the row's place, else the résumé's, else no
 * place; with no title nothing is read. The posting's own pay goes through
 * the board's reader. The ask is a fixed rule, capped at a fifth over the
 * offer and rounded to a figure a person would say. The offer is kept in the
 * browser under the user and the row, and a refused write says false.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  invokes: [] as Array<{ fn: string; body: Record<string, unknown> }>,
  board: [] as Array<Record<string, unknown>>,
  listRes: { jobs: [] } as Record<string, unknown>,
  place: { kind: "near", label: "Austin, TX", filter: { location: "Austin", country: "US" }, wider: null } as unknown,
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    functions: {
      invoke: vi.fn(async (fn: string, { body }: { body: Record<string, unknown> }) => {
        h.invokes.push({ fn, body });
        if (fn === "job-fit" && body.action === "fit-terms") return { data: { terms: ["Data Analyst"], placeSearch: h.place }, error: null };
        return { data: null, error: null };
      }),
    },
  },
}));
vi.mock("@/lib/invoke-job-board", () => ({
  invokeJobBoard: vi.fn(async ({ body }: { body: Record<string, unknown> }) => { h.board.push(body); return { data: h.listRes, error: null }; }),
}));

import {
  annualOf, counterAsk, fetchRolePay, parseAmount, placeIn, positionIn, postingPay, readSavedOffer, roleSearch, roundAsk,
  rowPlace, summarizeRolePay, writeSavedOffer, offerKey, type RangePay,
} from "@/lib/negotiation";
import { marketRowOf, statedPayDetail, type MarketRow } from "@/lib/market-sample";

const RESUME = `Jane Doe\nAustin, TX\nSenior Data Analyst, Acme Freight (2019–2025)\n- Wrote SQL against a 4 TB warehouse to report weekly freight margins\nSkills: SQL, Power BI`;
const row = (i: number, extra: Record<string, unknown> = {}) => ({ id: `gh:co:${i}`, company: "Acme", salaryMinAnnual: null, salaryMaxAnnual: null, salaryCurrency: null, ...extra });
const usd = (i: number, lo: number, hi: number) => row(i, { salaryMinAnnual: lo, salaryMaxAnnual: hi, salaryCurrency: "USD" });
const rowsOf = (raw: Array<Record<string, unknown>>) => raw.map(marketRowOf).filter((r): r is MarketRow => r !== null);
const RANGE: RangePay = { currency: "USD", stated: 10, low: 60000, high: 140000, midLow: 80000, midHigh: 110000, median: 95000 };

beforeEach(() => { h.invokes = []; h.board = []; h.listRes = { jobs: [] }; localStorage.clear(); });

describe("the range", () => {
  it("adds the median stated midpoint and counts other-currency rows out", () => {
    const raw = [usd(1, 60000, 80000), usd(2, 80000, 100000), usd(3, 90000, 110000), usd(4, 100000, 120000), usd(5, 120000, 140000),
      row(6, { salaryMinAnnual: 50000, salaryMaxAnnual: 60000, salaryCurrency: "EUR" }), row(7)];
    const d = statedPayDetail(rowsOf(raw));
    expect(d.stated).toBe(6);
    expect(d.otherCurrency).toBe(1);
    expect(d.pay).toMatchObject({ currency: "USD", stated: 5, low: 60000, high: 140000, median: 100000 });
  });

  it("prints no figure under five stating rows, and still counts them", () => {
    const d = statedPayDetail(rowsOf([usd(1, 1, 2), usd(2, 60000, 70000), usd(3, 60000, 70000), usd(4, 60000, 70000)]));
    expect(d.pay).toBeNull();
    expect(d.stated).toBe(4);
  });

  it("counts pay text the board could not annualise (hourly-only) and leaves it out", () => {
    const raw = [row(1, { salary: "$25 - $30 an hour" }), row(2, { salary: "£400 a day", salaryPeriod: "day" }), usd(3, 50000, 60000), row(4, { salary: "" })];
    const s = summarizeRolePay({ role: "Barista", place: null, search: { q: "Barista" }, at: "2026-12-19T10:00:00Z", rows: rowsOf(raw), raw });
    expect(s.unannualised).toBe(2);
    expect(s.stated).toBe(1);
    expect(s.pay).toBeNull();
    expect(s.sampled).toBe(4);
  });
});

describe("the search", () => {
  it("reads nothing without a title", async () => {
    expect(await roleSearch("  ", "Austin, TX", RESUME)).toBeNull();
    expect(await fetchRolePay(null, "Austin, TX", RESUME)).toBeNull();
    expect(h.invokes).toEqual([]);
    expect(h.board).toEqual([]);
  });

  it("searches the row's own place first, and remote rows search remote roles", async () => {
    expect(rowPlace("Remote - US")).toEqual({ filter: { workMode: "remote" }, label: "Remote - US" });
    expect(rowPlace("  ")).toBeNull();
    const s = await roleSearch("Data Analyst", "Denver, CO", RESUME);
    expect(s).toEqual({ search: { q: "Data Analyst", location: "Denver, CO" }, place: { from: "row", label: "Denver, CO" } });
    expect(h.invokes).toEqual([]);
  });

  it("falls back to the résumé's place, then to no place", async () => {
    expect(await roleSearch("Data Analyst", null, RESUME)).toEqual({ search: { q: "Data Analyst", location: "Austin", country: "US" }, place: { from: "resume", label: "Austin, TX" } });
    h.place = null;
    expect(await roleSearch("Data Analyst", "", RESUME)).toEqual({ search: { q: "Data Analyst" }, place: null });
    expect(await roleSearch("Data Analyst", "", null)).toEqual({ search: { q: "Data Analyst" }, place: null });
    h.place = { kind: "near", label: "Austin, TX", filter: { location: "Austin", country: "US" }, wider: null };
  });

  it("makes one list call of at most 50 rows for the title and place", async () => {
    h.listRes = { jobs: Array.from({ length: 60 }, (_, i) => usd(i, 70000 + i * 1000, 90000 + i * 1000)) };
    const s = await fetchRolePay("Data Analyst", "Denver, CO", RESUME, () => new Date("2026-12-19T12:00:00Z"));
    expect(h.board).toEqual([{ action: "list", limit: 50, q: "Data Analyst", location: "Denver, CO" }]);
    expect(s?.sampled).toBe(50);
    expect(s?.pay?.stated).toBe(50);
    expect(s?.at).toBe("2026-12-19T12:00:00.000Z");
  });
});

describe("the posting's own pay", () => {
  it("reads a yearly range through the board's reader", () => {
    expect(postingPay("Requirements: SQL and dashboards for the freight team.\nPay: $85,000 - $105,000 per year")).toMatchObject({ low: 85000, high: 105000, currency: "USD", period: "year" });
  });
  it("annualises an hourly statement as the board does, and says nothing for no pay", () => {
    expect(postingPay("Shift work at the downtown store, weekends included.\nPay: $25 - $32 per hour")).toMatchObject({ low: 52000, high: 66560, period: "hour" });
    expect(postingPay("A role with no pay stated anywhere in this long posting text at all.")).toBeNull();
    expect(postingPay(null)).toBeNull();
  });
});

describe("the offer", () => {
  it("reads typed amounts people write", () => {
    expect(parseAmount("85,000")).toBe(85000);
    expect(parseAmount("85.000")).toBe(85000);
    expect(parseAmount("85 000")).toBe(85000);
    expect(parseAmount("$85k")).toBe(85000);
    expect(parseAmount("27.50")).toBe(27.5);
    expect(parseAmount("1,234.56")).toBe(1234.56);
    expect(parseAmount("12,00,000")).toBe(1200000);
    expect(parseAmount("85,00")).toBe(85);
    expect(parseAmount("abc")).toBeNull();
    expect(parseAmount("0")).toBeNull();
  });

  it("annualises with the board's multipliers and places it", () => {
    expect(annualOf(40, "hour")).toBe(83200);
    expect(annualOf(7000, "month")).toBe(84000);
    expect(placeIn(50000, RANGE)).toBe("below");
    expect(placeIn(70000, RANGE)).toBe("lower");
    expect(placeIn(95000, RANGE)).toBe("middle");
    expect(placeIn(120000, RANGE)).toBe("upper");
    expect(placeIn(150000, RANGE)).toBe("above");
    expect(positionIn(100000, RANGE)).toBe(0.5);
    expect(positionIn(10, RANGE)).toBe(0);
  });

  it("rounds the ask up to a figure a person would say", () => {
    expect(roundAsk(95_001, "year")).toBe(96_000);
    expect(roundAsk(101_200, "year")).toBe(105_000);
    expect(roundAsk(7_012, "month")).toBe(7_050);
    expect(roundAsk(31.2, "hour")).toBe(31.5);
  });

  it("asks for the median under it, the top of the middle half under that, else 5% more; never over a fifth", () => {
    expect(counterAsk({ amount: 88000, currency: "USD", period: "year" }, RANGE, null)).toMatchObject({ ask: 95000, basis: "market" });
    expect(counterAsk({ amount: 100000, currency: "USD", period: "year" }, RANGE, null)).toMatchObject({ ask: 110000, basis: "market" });
    expect(counterAsk({ amount: 120000, currency: "USD", period: "year" }, RANGE, null)).toMatchObject({ ask: 130000, basis: "market" });
    // Far under the range: capped at 20% over the offer.
    expect(counterAsk({ amount: 50000, currency: "USD", period: "year" }, RANGE, null)).toMatchObject({ ask: 60000 });
    // In the offer's own period.
    expect(counterAsk({ amount: 7000, currency: "USD", period: "month" }, RANGE, null).ask).toBe(7950);
  });

  it("leans on the posting's own top when it is higher, and ignores a range in another currency", () => {
    const own = { text: "$85,000 - $105,000", low: 85000, high: 105000, currency: "USD", period: "year" };
    expect(counterAsk({ amount: 90000, currency: "USD", period: "year" }, { ...RANGE, median: 92000, midHigh: 95000 }, own)).toMatchObject({ ask: 105000, basis: "posting" });
    // Nothing in the offer's currency to lean on: no invented "5% more" figure.
    expect(counterAsk({ amount: 90000, currency: "EUR", period: "year" }, RANGE, own)).toMatchObject({ ask: null, basis: "none" });
  });

  it("is kept under the user and the row, and a refused write says false", () => {
    expect(writeSavedOffer("u1", "r1", { amount: "85000", currency: "USD", period: "year" })).toBe(true);
    expect(localStorage.getItem(offerKey("u1", "r1"))).toContain("85000");
    expect(readSavedOffer("u1", "r1")).toEqual({ amount: "85000", currency: "USD", period: "year" });
    expect(readSavedOffer("u2", "r1")).toBeNull();
    expect(readSavedOffer("u1", "r2")).toBeNull();
    localStorage.setItem(offerKey("u1", "r3"), "{not json");
    expect(readSavedOffer("u1", "r3")).toBeNull();
    const spy = vi.spyOn(localStorage, "setItem").mockImplementation(() => { throw new Error("QuotaExceeded"); });
    try { expect(writeSavedOffer("u1", "r1", { amount: "1", currency: "USD", period: "year" })).toBe(false); } finally { spy.mockRestore(); }
    expect(readSavedOffer("u1", "r1")?.amount).toBe("85000");
  });
});
