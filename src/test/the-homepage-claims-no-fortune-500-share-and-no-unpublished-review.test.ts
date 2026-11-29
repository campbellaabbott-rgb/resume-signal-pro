/**
 * THE HOMEPAGE CLAIMS NO FORTUNE 500 SHARE, AND NO UNPUBLISHED REVIEW (ORPH-06).
 *
 * The scanner's ATS explainer (hero.atsExplainerRest, rendered by Hero.tsx)
 * and its tooltip (hero.atsTooltip) ended on a share of the Fortune 500 that
 * uses an ATS, in all nine languages. Nothing in this repository measures or
 * cites it, and the live entry bundle carried it twice. It is gone, and the
 * sentences before it stay.
 *
 * The same review found two benchmarks against "others in your field" that
 * nothing computes: freeResults.metricTooltips.industryBenchmark, read by no
 * card since MetricCardsGrid stopped listing it, and the HowItWorks grid's
 * "Industry Benchmark" check. Both are gone, and the grid's title counts the
 * checks it lists instead of a typed number.
 *
 * The report card's attribution to a country standards review that is not in
 * the repository (ReportInsightCards.tsx) belongs to lane scan-report, which
 * holds that file and asserts it there; this file holds that no locale string
 * cites such a review either.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { createElement as h } from "react";
import { render } from "@testing-library/react";
import { LOCALE_FILES, readMainLocale, stringLeaves } from "./helpers/locale-strings";
import { HowItWorks } from "@/components/HowItWorks";
import { SCAN_CHECKS } from "@/config/scan-checks";

type Tree = Record<string, Record<string, unknown>>;
const locale = (file: string) => readMainLocale(file) as Tree;

/** A share of the Fortune 500, however the language writes it. */
const FORTUNE = /Fortune[\s-]?500/i;
/** A country review cited as a source. */
const REVIEW = /\b52[\s-]?(?:country|countries|Länder|países|pays|landen)\b|standards review/i;

const HOW = readFileSync(resolve(__dirname, "../components/HowItWorks.tsx"), "utf8")
  .replace(/\{\/\*[\s\S]*?\*\/\}/g, " ")
  .replace(/\/\*[\s\S]*?\*\//g, " ")
  .replace(/^\s*\/\/[^\n]*/gm, " ");

describe("no locale string cites a Fortune 500 share or an unpublished review", () => {
  it("the scan reads nine locale files", () => {
    expect(LOCALE_FILES).toHaveLength(9);
  });

  it.each(LOCALE_FILES)("%s: no value names a share of the Fortune 500", (file) => {
    const hits = stringLeaves(locale(file)).filter(([, v]) => FORTUNE.test(v)).map(([k]) => k);
    expect(hits).toEqual([]);
  });

  it.each(LOCALE_FILES)("%s: the ATS explainer and tooltip keep their sentences and end on no figure", (file) => {
    const hero = locale(file).hero as Record<string, string>;
    for (const key of ["atsExplainerRest", "atsTooltip"]) {
      const v = hero[key];
      expect(typeof v, `${file} hero.${key}`).toBe("string");
      expect(v.length, `${file} hero.${key} lost its explanation`).toBeGreaterThan(60);
      expect(v, `${file} hero.${key} still quotes a percentage`).not.toMatch(/\d\s?%/);
    }
  });

  it.each(LOCALE_FILES)("%s: no value cites a country standards review", (file) => {
    const hits = stringLeaves(locale(file)).filter(([, v]) => REVIEW.test(v)).map(([k]) => k);
    expect(hits).toEqual([]);
  });

  it.each(LOCALE_FILES)("%s: no benchmark against others in the field is described", (file) => {
    const tree = locale(file);
    const tips = (tree.freeResults as Record<string, Record<string, unknown>>).metricTooltips;
    expect(tips, `${file} lost every metric tooltip`).toBeTruthy();
    expect("industryBenchmark" in tips, `${file} freeResults.metricTooltips.industryBenchmark`).toBe(false);
    const points = (tree.howItWorks as Record<string, Record<string, unknown>>).points;
    expect("industryBenchmark" in points, `${file} howItWorks.points.industryBenchmark`).toBe(false);
    expect(String((tree.howItWorks as Record<string, unknown>).title), `${file} howItWorks.title types its count`).toMatch(/\{\{checks\}\}/);
  });

  it("teeth: the sentence the nine files carried is caught", () => {
    expect(FORTUNE.test("Over 98% of Fortune 500 companies use them.")).toBe(true);
    expect(FORTUNE.test("Über 98 % der Fortune-500-Unternehmen nutzen sie.")).toBe(true);
    expect(REVIEW.test("From our 52-country standards review (July 2026).")).toBe(true);
  });
});

describe("the HowItWorks grid lists only checks the scan makes, and counts them", () => {
  it("names no industry benchmark, in the grid or in the list of checks it draws", () => {
    expect(HOW).not.toMatch(/industryBenchmark/);
    expect(SCAN_CHECKS as readonly string[]).not.toContain("industryBenchmark");
    expect(SCAN_CHECKS.length).toBeGreaterThan(10);
  });

  it("the title's count is the number of checks the grid shows", () => {
    const { container } = render(h(HowItWorks));
    const title = container.querySelector("h2")?.textContent ?? "";
    const cells = container.querySelectorAll(".grid-cols-3 > div").length;
    expect(cells).toBeGreaterThan(10);
    expect(title).toMatch(new RegExp(`^${cells}-Point`));
    expect(container.textContent).not.toMatch(/Industry Benchmark/);
  });
});
