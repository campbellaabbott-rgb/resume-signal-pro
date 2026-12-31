// Get found, round 22: the pay-transparency laws table on /pay-transparency,
// and the place split that prints only once a stored reading exists. Every
// row must cite an official page with the day it was read; every number the
// section prints must come from the stored files; no split is drawn that was
// not measured.
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { render } from "@testing-library/react";
import {
  PAY_LAWS_LATEST, PAY_PLACE_READINGS, lawAppliesOn, payLawCounts, payLawRows, payLawsCsv, payLawsCsvPath,
  payLawsHtml, payLawsDatasetLd, payPlaceHtml, payPlaceSplit, payPlaceCsv, type PayPlaceReading,
} from "@/lib/studies/pay-laws-study";
import { PAY_STUDY_LICENCE } from "@/lib/studies/pay-transparency-study";
import { PayTransparencyStudy } from "@/components/studies/PayTransparencyStudy";

const root = join(__dirname, "..", "..");
const shardDir = join(root, "src", "i18n", "shards", "data-study");
const EN = JSON.parse(readFileSync(join(shardDir, "en.json"), "utf8")).dataStudy as Record<string, string>;
const L = PAY_LAWS_LATEST;
const html = payLawsHtml(L, EN);
const text = (h: string) => h.replace(/<style[\s\S]*?<\/style>/g, " ").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();
const ISO = /^\d{4}-\d{2}-\d{2}$/;

// Official government hosts only: a US .gov, a legislature or code site, a
// Canadian provincial government or assembly, or the EU. Never a law firm.
const OFFICIAL = [/\.gov$/, /^code\.dccouncil\.gov$/, /^www2\.gov\.bc\.ca$/, /^www\.princeedwardisland\.ca$/, /^www\.assembly\.nl\.ca$/, /\.europa\.eu$/];

describe("the laws file", () => {
  it("every row cites at least one official page over https, with a title and the day it was read", () => {
    expect(L.laws.length).toBeGreaterThan(0);
    for (const l of L.laws) {
      expect(l.sources.length, l.id).toBeGreaterThan(0);
      for (const s of l.sources) {
        const u = new URL(s.url);
        expect(u.protocol, s.url).toBe("https:");
        expect(OFFICIAL.some((re) => re.test(u.hostname)), s.url).toBe(true);
        expect(s.title.length, s.url).toBeGreaterThan(5);
        expect(s.read, s.url).toMatch(ISO);
        expect(s.read <= L.as_of, s.url).toBe(true);
      }
    }
  });
  it("a row with no start date says why, and a law not yet in force is never counted as in force", () => {
    for (const l of L.laws) {
      if (l.in_force_from === null) expect(l.date_note, l.id).toBeTruthy();
      else expect(l.in_force_from, l.id).toMatch(ISO);
      if (l.status !== "in_force") expect(lawAppliesOn(l, "2099-01-01"), l.id).toBe(false);
      expect(l.requires.length, l.id).toBeGreaterThan(20);
    }
    const de = L.laws.find((l) => l.id === "US-DE")!;
    expect(de.status).toBe("enacted_not_in_force");
    // a start after the as-of day is not in force on it
    expect(lawAppliesOn({ ...L.laws[0], status: "in_force", in_force_from: "2027-01-01" }, L.as_of)).toBe(false);
  });
  it("ids are unique and region codes are country-prefixed ISO 3166-2", () => {
    expect(new Set(L.laws.map((l) => l.id)).size).toBe(L.laws.length);
    for (const l of L.laws) if (l.region) expect(l.region.startsWith(`${l.country}-`), l.id).toBe(true);
  });
});

describe("the section", () => {
  it("says it is not legal advice, and links every row's source", () => {
    const t = text(html);
    expect(t).toContain("Not legal advice.");
    expect(t).toContain("the linked text governs");
    for (const l of L.laws) for (const s of l.sources) expect(html).toContain(`href="${s.url.replace(/&/g, "&amp;")}"`);
    const rows = (html.match(/<tr class="align-top/g) ?? []).length;
    expect(rows).toBe(L.laws.length);
  });
  it("counts the summary from the rows", () => {
    const n = payLawCounts(L);
    const posting = L.laws.filter((l) => l.type === "posting" && l.status === "in_force" && (l.in_force_from === null || l.in_force_from <= L.as_of));
    expect(n.postingInForce).toBe(posting.length);
    expect(n.postingUs + n.postingCa).toBe(n.postingInForce);
    expect(text(html)).toContain(`Pay required in the posting itself: ${n.postingInForce} jurisdictions (${n.postingUs} in the US`);
  });
  it("prints no number that is not in the stored laws file, a count of its rows, or a date part", () => {
    const allowed = new Set<string>();
    const raw = JSON.stringify(L);
    for (const m of raw.match(/\d+(\.\d+)?/g) ?? []) { allowed.add(m); allowed.add(m.replace(/^0+(?=\d)/, "")); }
    const n = payLawCounts(L);
    for (const v of [n.postingInForce, n.postingUs, n.postingCa, n.notYet, n.onRequest, L.laws.length]) allowed.add(String(v));
    allowed.add("4.0"); // CC BY 4.0
    // dates print as "Dec 31, 2026": the day and year are parts of stored dates
    const nums = text(html).replace(/https?:\/\/\S+/g, " ").match(/\d[\d,]*(\.\d+)?/g) ?? [];
    const strays = nums.map((x) => x.replace(/,$/, "").replace(/,/g, "")).filter((x) => !allowed.has(x));
    expect(strays).toEqual([]);
  });
  it("draws no place chart and says the split is not measured while no place reading is stored", () => {
    expect(PAY_PLACE_READINGS.length).toBe(0);
    expect(html).not.toContain("<svg");
    expect(text(html)).toContain("that needs a count by state and country that this edition does not have yet");
  });
  it("prints every language without a raw placeholder, the law text marked as English", () => {
    for (const f of readdirSync(shardDir).filter((x) => x.endsWith(".json"))) {
      const S = JSON.parse(readFileSync(join(shardDir, f), "utf8")).dataStudy;
      const h = payLawsHtml(L, S, { lang: f.replace(".json", "") });
      expect(h, f).not.toMatch(/\{\{/);
      expect(h, f).toContain('lang="en"');
      expect(S.lawsLanguageNote, f).toBeTruthy();
    }
  });
  it("orders US rows, then Canada, then the EU", () => {
    const c = payLawRows(L).map((l) => l.country);
    expect(c.indexOf("CA")).toBeGreaterThan(c.lastIndexOf("US"));
    expect(c.indexOf("EU")).toBeGreaterThan(c.lastIndexOf("CA"));
  });
});

describe("the laws CSV and Dataset", () => {
  it("the committed file is exactly what the builder writes, one line per row", () => {
    const file = join(root, "public", payLawsCsvPath(L));
    expect(existsSync(file)).toBe(true);
    expect(readFileSync(file, "utf8")).toBe(payLawsCsv(L));
    expect(payLawsCsv(L).trim().split("\n").length).toBe(1 + L.laws.length);
  });
  it("the Dataset names the CSV, the licence and the as-of day", () => {
    const ld = payLawsDatasetLd(L, "https://resumebooster.work", "https://resumebooster.work/#organization");
    expect(ld.license).toBe(PAY_STUDY_LICENCE);
    expect(ld.temporalCoverage).toBe(L.as_of);
    expect(ld.distribution[0].contentUrl).toBe(`https://resumebooster.work${payLawsCsvPath(L)}`);
  });
});

// A made-up reading, only to prove the place charts once one is stored. Never committed as data.
const PLACE: PayPlaceReading = {
  edition: "2027-01", computed_at: "2027-01-05T03:00:00Z", min_postings: 500,
  regions: [
    { region_code: "US-CO", total: 1000, pay_n: 800, pay_pct: 80 },
    { region_code: "US-WA", total: 3000, pay_n: 2100, pay_pct: 70 },
    { region_code: "US-TX", total: 4000, pay_n: 800, pay_pct: 20 },
    { region_code: "US-FL", total: 2000, pay_n: 600, pay_pct: 30 },
    { region_code: "US-AK", total: 100, pay_n: 10, pay_pct: 10 },
    { region_code: "US-DE", total: 600, pay_n: 60, pay_pct: 10 },
    { region_code: "CA-BC", total: 900, pay_n: 700, pay_pct: 77.8 },
  ],
  countries: [{ country: "US", total: 12000, pay_n: 5000, pay_pct: 41.7 }, { country: "CA", total: 3000, pay_n: 1500, pay_pct: 50 }],
  coverage: { total: 20000, us_total: 12000, us_with_region: 10700, ca_total: 3000, ca_with_region: 900 },
};

describe("the place split (once a reading is stored)", () => {
  it("splits US states by whether a posting law applied on the measured day, drops states under the floor, and pools from counts", () => {
    const sp = payPlaceSplit(PLACE, L);
    expect(sp.withLaw.map((r) => r.key)).toEqual(["US-CO", "US-WA"]);
    // Delaware's law is not in force: it sits with the states without one
    expect(sp.without.map((r) => r.key)).toEqual(["US-FL", "US-TX", "US-DE"]);
    expect(sp.pooledWith).toBe(72.5);
    expect(sp.pooledWithout).toBe(22.1);
  });
  it("draws three labelled charts on a 0-100% scale with the all-US share as the reference, plus a table and CSV", () => {
    const h = payPlaceHtml(PLACE, L, EN);
    const svgs = h.match(/<svg[\s\S]*?<\/svg>/g) ?? [];
    expect(svgs.length).toBe(3);
    for (const s of svgs) expect(s).toContain('role="img"');
    expect(h).toContain("All US 41.7%");
    expect(text(h)).toContain("postings in the 2 states where a posting-pay law applied on the day stated pay 72.5% of the time; postings in the other 3 states, 22.1%");
    expect(text(h)).toContain("does not show that the laws caused it");
    expect(payPlaceCsv(PLACE, L)).toContain(",region,US-CO,1000,800,80,yes,");
    expect(payPlaceCsv(PLACE, L)).toContain(",region,US-DE,600,60,10,no,");
    // once present, the laws section carries it and drops the not-measured line
    const withPlace = payLawsHtml(L, EN, { place: PLACE });
    expect(withPlace).toContain('id="place-2027-01"');
    expect(text(withPlace)).not.toContain("that needs a count by state and country");
  });
  it("prints nothing when the reading has no US total", () => {
    expect(payPlaceHtml({ ...PLACE, countries: [] }, L, EN)).toBe("");
  });
});

describe("the page", () => {
  it("React prints the laws section the bake prints (English)", () => {
    const { container } = render(createElement(PayTransparencyStudy));
    const section = container.querySelector(`section#laws-${L.edition}`);
    expect(section).not.toBeNull();
    expect(text(section!.outerHTML)).toBe(text(html));
  });
});
