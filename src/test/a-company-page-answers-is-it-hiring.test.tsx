/**
 * A COMPANY PAGE ANSWERS "IS {X} HIRING?" NARROWLY (SEO audit 2026-11-28,
 * upgrade 7).
 *
 * The lander held the answer -- a dated open-roles count and, per board, a
 * growth verdict -- but never said it as an answer. It now says, in the baked
 * HTML and in the React card, with ONE formatter (src/lib/company/hiring-line.ts):
 *
 *   - always (with a name, a positive count and its date): "{X} lists N open
 *     roles on its own job board, counted <date>.";
 *   - "grew": the hiring record's own rise sentence, both 7-day counts;
 *   - "no-growth": the hiring record's own under-the-bar sentence;
 *   - "unknown", a missing row, a failed or skipped growth read: nothing
 *     about growth at all.
 *
 * Held here: the three states, word for word; a failed, refused or
 * budget-less growth read leaves every page with no growth sentence; a pooled
 * page never prints one board's reading; and the bake's sentence is the
 * React card's.
 */
import { describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { callBudget, companyLanderPage, readLanderGrowth } from "../../scripts/prerender-pages.mjs";
import { type HiringLineGrowthRow, HIRING_LINE_GROWTH_COPY, growthRowsByToken, hiringCountSentence, hiringGrowthSentence, hiringLine } from "@/lib/company/hiring-line";
import { HiringRecordCard, recordAnswerLine, type HiringRecordInput } from "@/components/jobs/company/HiringRecordCard";
import { possessive } from "@/lib/company-display";
import { date as fmtDate } from "@/lib/format";
import SHARD from "@/i18n/shards/company/en.json";

const REC = (SHARD as { companyProfile: { record: Record<string, string> } }).companyProfile.record;
const D = (day: string) => fmtDate(day, { lng: "en" });
const esc = (s: string) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const unesc = (s: string | null) => (s === null ? null : s.replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&"));
const COUNTED = "2026-12-04";
const BAR = 25;

const row = (verdict: string, a: number, b: number, rate: number, reason: string | null = null) => ({
  company_token: "acme", verdict, unknown_reason: reason,
  baseline_day: "2026-11-27", baseline_served: a, latest_day: "2026-12-04", latest_served: b, rate,
});
const GREW = row("grew", 100, 130, 0.3);
const NONE = row("no-growth", 69, 72, 0.0435);
const UNKNOWN = row("unknown", 50, 90, 0.8, "windowed_read");

const line = (growthRow: HiringLineGrowthRow | null, extra: Partial<Parameters<typeof hiringLine>[0]> = {}) =>
  hiringLine({ name: "Acme", openN: 412, countedOn: COUNTED, growth: growthRow ? { verdict: growthRow.verdict, row: growthRow } : null, minRatePct: BAR, lang: "en", ...extra });

/** The page the bake writes for Acme with this line. */
const baked = (hiringLine: string | null, o: Record<string, unknown> = {}) => companyLanderPage({
  token: "acme", name: "Acme", primaryToken: "acme", openN: 412, countedOn: COUNTED, facts: null, boardCompanies: 1000,
  site: "https://example.test", esc, possessive, fmt: (n: number) => n.toLocaleString("en-US"), href: (t: string) => `/jobs/company/${t}`,
  hiringLine, ...o,
});
const bakedLine = (html: string) => unesc(/<p data-hiring-line="">([^<]*)<\/p>/.exec(html)?.[1] ?? null);

/** The card the React page renders for the same figure and reading. */
const card = (growthRow: ReturnType<typeof row> | null): HiringRecordInput => {
  const verdict = growthRow?.verdict === "grew" || growthRow?.verdict === "no-growth" ? growthRow.verdict : "unknown";
  return {
    curve: { open_roles: 412, filled_roles_90d: 0, relisted_roles_90d: 0, tracking_days: 40, observability_bucket: "full_read", sufficient: false, dated_coverage: 0.5 },
    gated: { verdict: "unknown", withheld: null },
    actively: verdict === "grew" ? "positive" : "unknown",
    admitted: verdict === "grew" ? "grew" : null,
    relistCaution: false,
    growth: { verdict, row: growthRow, why: verdict === "unknown" ? "we could only read part of this board" : null },
    bars: { growthMinRatePct: BAR, growthWindowDays: 7, closedWindowDays: 90, shareDays: 14, supportDays: 30 },
    answer: { name: "Acme", value: 412, floor: false, asOf: COUNTED },
  };
};
const reactLine = (input: HiringRecordInput) => render(<HiringRecordCard input={input} />).container.querySelector("[data-hiring-line]")?.textContent ?? null;

describe("the formatter's three states", () => {
  const COUNT = `Acme lists 412 open roles on its own job board, counted ${D(COUNTED)}.`;

  it("grew: the count, then the record's rise sentence with both 7-day counts and what they count", () => {
    expect(line(GREW)).toBe(`${COUNT} A rise of 30% in rows served: 100 on ${D("2026-11-27")}, 130 on ${D("2026-12-04")}. ${REC.growthLabel}`);
  });

  it("no-growth: the count, then the record's own under-the-bar sentence, never a no", () => {
    expect(line(NONE)).toBe(`${COUNT} Not a rise of 25% or more: 69 on ${D("2026-11-27")}, 72 on ${D("2026-12-04")}. ${REC.growthLabel}`);
    expect(HIRING_LINE_GROWTH_COPY.none).toBe(REC.growthNone);
    expect(HIRING_LINE_GROWTH_COPY.grew).toBe(REC.growthGrew);
  });

  it("unknown, whatever the reason, prints the count and nothing about growth", () => {
    for (const r of ["windowed_read", "failed_read", "too_new", "too_small", "series_gap", "excluded", null]) {
      expect(line(row("unknown", 50, 90, 0.8, r))).toBe(COUNT);
    }
    // A word outside the RPC's vocabulary is unknown, never a verdict.
    expect(line(row("shrank", 50, 10, -0.8))).toBe(COUNT);
    expect(line(null)).toBe(COUNT);
    expect(hiringGrowthSentence({ name: "Acme", openN: 412, countedOn: COUNTED, growth: { verdict: "unknown", row: UNKNOWN } })).toBeNull();
  });

  it("a row missing a count or a day is no reading", () => {
    expect(line({ ...GREW, baseline_served: null as unknown as number })).toBe(COUNT);
    expect(line({ ...NONE, latest_day: null as unknown as string })).toBe(COUNT);
    expect(line({ ...GREW, rate: null as unknown as number })).toBe(COUNT);
  });

  it("no name, no positive count or no date: no line at all", () => {
    expect(line(GREW, { name: "" })).toBeNull();
    expect(line(GREW, { openN: 0 })).toBeNull();
    expect(line(GREW, { openN: null })).toBeNull();
    expect(line(GREW, { countedOn: null })).toBeNull();
  });

  it("one role is one role, a floor is a floor, and a pooled page prints no one board's reading", () => {
    expect(hiringCountSentence({ name: "Acme", openN: 1, countedOn: COUNTED })).toBe(`Acme lists 1 open role on its own job board, counted ${D(COUNTED)}.`);
    expect(hiringCountSentence({ name: "Acme", openN: 10000, floor: true, countedOn: COUNTED })).toMatch(/^Acme lists 10,000\+ open roles/);
    expect(line(GREW, { boards: 3 })).toBe(`Acme lists 412 open roles across 3 of its own job boards, counted ${D(COUNTED)}.`);
    expect(line(NONE, { boards: 2 })).not.toMatch(/rise/i);
  });

  it("no output says 'not hiring'", () => {
    for (const r of [GREW, NONE, UNKNOWN, null]) expect(line(r) ?? "").not.toMatch(/not hiring/i);
  });
});

describe("a failed growth read", () => {
  const TOKENS = ["acme", "globex", "acme"];

  it("is one batched call over every token, taken from the budget", async () => {
    const budget = callBudget(1);
    const fetchGrowth = vi.fn(async (t: string[]) => t.map((company_token) => ({ ...GREW, company_token })));
    const r = await readLanderGrowth({ tokens: TOKENS, budget, fetchGrowth });
    expect(fetchGrowth).toHaveBeenCalledTimes(1);
    expect(fetchGrowth.mock.calls[0][0]).toEqual(["acme", "globex"]);
    expect(r.state).toBe("read");
    expect(budget.left).toBe(0);
  });

  it("a refusal, a throw or no budget left reads nothing, and the page prints no growth sentence", async () => {
    const outcomes = [
      await readLanderGrowth({ tokens: TOKENS, budget: callBudget(1), fetchGrowth: async () => null }),
      await readLanderGrowth({ tokens: TOKENS, budget: callBudget(1), fetchGrowth: async () => { throw new Error("timeout"); } }),
      await readLanderGrowth({ tokens: TOKENS, budget: callBudget(0), fetchGrowth: async () => { throw new Error("must not be called"); } }),
    ];
    expect(outcomes.map((o) => o.state)).toEqual(["failed", "failed", "skipped"]);
    for (const o of outcomes) {
      const growth = growthRowsByToken(o.rows).get("acme") ?? null;
      expect(growth).toBeNull();
      const html = baked(line(growth)).content;
      expect(bakedLine(html)).toBe(`Acme lists 412 open roles on its own job board, counted ${D(COUNTED)}.`);
      expect(html).not.toMatch(/rise of|rows served/i);
      expect(html).not.toMatch(/not hiring/i);
    }
  });

  it("the bake logs a skipped or failed read and reserves its one read from boardBudget", () => {
    const bake = readFileSync(resolve(__dirname, "../../scripts/prerender-seo.mjs"), "utf8");
    expect(bake).toMatch(/const growthBudget = callBudget\(boardBudget\.take\(\) \? 1 : 0\);/);
    expect(bake).toMatch(/readLanderGrowth\(\{\s*tokens: growthAsked,\s*budget: growthBudget,/);
    expect(bake).toMatch(/console\.warn\(`\[prerender-seo\] company growth:/);
    expect((bake.match(/rpc\/get_company_growth/g) ?? []).length, "one call site, batched").toBe(1);
  });
});

describe("the bake and the React card print the identical sentence", () => {
  it.each([["grew", GREW], ["no-growth", NONE], ["unknown", UNKNOWN], ["no row", null]] as const)("%s", (_, r) => {
    const fromBake = bakedLine(baked(line(r)).content);
    expect(fromBake).not.toBeNull();
    expect(reactLine(card(r))).toBe(fromBake);
  });

  it("the baked page heads it as the question, and prints it only on an employer's own board", () => {
    const html = baked(line(GREW)).content;
    expect(html).toContain("<h2>Is Acme hiring?</h2>");
    expect(bakedLine(baked(line(GREW), { kind: "usajobs" }).content)).toBeNull();
    expect(bakedLine(baked(line(GREW), { kind: "agency" }).content)).toBeNull();
    expect(bakedLine(baked(line(GREW), { openN: null }).content)).toBeNull();
    expect(bakedLine(baked(null).content)).toBeNull();
    // 'careers' stays out of the title (owner, round b).
    expect(baked(line(GREW)).title).not.toMatch(/careers/i);
  });

  it("the card prints no line without the page's answer, and none to a reader in another language", () => {
    expect(reactLine({ ...card(GREW), answer: null })).toBeNull();
    expect(recordAnswerLine(card(GREW), "de")).toBeNull();
    expect(recordAnswerLine(card(GREW), "en")).toBe(line(GREW));
  });
});
