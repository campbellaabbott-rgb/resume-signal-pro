// Get found, round 23: the dated listing-age study on /ghost-job-index
// (Measure A only, owner decision GD1). Every number the section prints must
// come from the stored reading or a share computed from it; the date classes
// must be the board's own listing rule; no takedown figure may be stored or
// printed (GD3-GD5); an old date is never called a fake job; the age bands
// print nothing until the owner's reading is stored.
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { render } from "@testing-library/react";
import {
  LISTING_AGE_EDITIONS, LISTING_AGE_LATEST, LISTING_AGE_BAND_READINGS, LISTING_AGE_LICENCE, LISTING_AGE_BAND_EDGES,
  LISTING_AGE_BAND_MIN, LISTING_AGE_WRITER_MAX_DAYS, EMPLOYER_RELATIVE_CAP_DAYS, EMPLOYER_RELATIVE_SOURCES, REPUBLISH_SOURCES,
  DATE_CLASS_LABEL_EN, DATE_CLASS_ORDER, listingAgeHtml, listingAgeCsv, listingAgeCsvPath, listingAgeClasses, listingAgeSystems,
  listingAgeOverall, listingAgeBands, listingAgeBandsHtml, listingAgeBandsCsv, listingAgeDatasetLd, systemDateClass,
  type ListingAgeBandReading, type ListingAgeEdition,
} from "@/lib/studies/listing-age-study";
import { PAY_STUDY_LICENCE } from "@/lib/studies/pay-transparency-study";
import { REDATING_SOURCES } from "@/lib/listing/age";
import { ListingAgeStudy } from "@/components/studies/ListingAgeStudy";
import {
  EMPLOYER_RELATIVE, FEED_DATE_MOVES_ON_EDIT, REPUBLISH_MOVES_DATE, dateClassOf,
} from "../../supabase/functions/public-api/date-classes";
import { workdayPostedDays } from "../../supabase/functions/job-board/normalize";

const root = join(__dirname, "..", "..");
const shardDir = join(root, "src", "i18n", "shards", "data-study");
const EN = JSON.parse(readFileSync(join(shardDir, "en.json"), "utf8")).dataStudy as Record<string, string>;
// Pinned to the December 2026 edition (round 25): its figures are typed below, and a later month must not move them.
const E = LISTING_AGE_EDITIONS.find((x) => x.edition === "2026-12") ?? LISTING_AGE_LATEST;
const html = listingAgeHtml(E, EN);
const text = (h: string) => h.replace(/<style[\s\S]*?<\/style>/g, " ").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();
const r1 = (n: number, of: number) => Math.round((1000 * n) / of) / 10;

// The takedown measure (Measure B) and the relist counts are off public pages (GD3-GD5).
const TAKEDOWN_KEYS = ["closed_90d", "median_days_to_close", "observed_days", "closures", "fill_incidence_14d", "fills_90d", "relist", "takedown"];

describe("the stored reading", () => {
  it("is the date_coverage part of get_stats_cache with its own stamp, and the edition is that month", () => {
    for (const e of LISTING_AGE_EDITIONS) {
      expect(e.source).toBe("get_stats_cache");
      expect(e.edition).toMatch(/^\d{4}-\d{2}$/);
      expect(Number.isFinite(Date.parse(e.reading.date_coverage_computed_at))).toBe(true);
      expect(e.reading.date_coverage_computed_at.slice(0, 7)).toBe(e.edition);
      expect(e.reading.stale_parts).toEqual([]);
      expect(e.reading.ghost_stats.stale_parts ?? []).toEqual([]);
      for (const r of e.reading.date_coverage) {
        expect(r.dated).toBeGreaterThanOrEqual(0);
        expect(r.dated).toBeLessThanOrEqual(r.total);
      }
    }
  });
  it("stores no takedown, closure or relist figure, and the study code reads none", () => {
    const raw = readFileSync(join(root, "src", "data", "studies", `listing-age-${E.edition}.json`), "utf8");
    const keys = JSON.stringify(Object.keys(E.reading.ghost_stats)) + JSON.stringify(Object.keys(E.reading));
    for (const k of TAKEDOWN_KEYS) expect(keys.includes(k), k).toBe(false);
    expect(raw).not.toMatch(/"(closed_90d|median_days_to_close|observed_days|median_days_open)"/);
    const lib = readFileSync(join(root, "src", "lib", "studies", "listing-age-study.ts"), "utf8").replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");
    // (the Dataset description may SAY it counts no takedowns; no field of the ledger is read)
    for (const k of TAKEDOWN_KEYS.filter((x) => x !== "takedown")) expect(lib.includes(k), k).toBe(false);
  });
});

describe("the date classes are the board's own listing rule", () => {
  it("the study's lists are the listing's and the check answer's, exactly", () => {
    expect([...REDATING_SOURCES].sort()).toEqual([...FEED_DATE_MOVES_ON_EDIT].sort());
    expect([...EMPLOYER_RELATIVE_SOURCES].sort()).toEqual([...EMPLOYER_RELATIVE].sort());
    expect([...REPUBLISH_SOURCES].sort()).toEqual([...REPUBLISH_MOVES_DATE].sort());
  });
  it("every system in the reading gets the class the check answer gives a dated posting from it", () => {
    for (const r of E.reading.date_coverage) expect(systemDateClass(r.source), r.source).toBe(dateClassOf(r.source, "2026-12-01"));
  });
  it("the classes split every still-listed posting exactly once", () => {
    const cls = listingAgeClasses(E);
    const all = listingAgeOverall(E);
    expect(cls.map((c) => c.key)).toEqual([...DATE_CLASS_ORDER]);
    expect(cls.reduce((s, c) => s + c.total, 0)).toBe(all.total);
    expect(all.total).toBe(E.reading.date_coverage.reduce((s, r) => s + r.total, 0));
    expect(all.total - cls.find((c) => c.key === "none")!.total).toBe(all.dated);
  });
  it("the CSV's English class names are the page's", () => {
    for (const k of DATE_CLASS_ORDER) expect(DATE_CLASS_LABEL_EN[k]).toBe(EN[`ageClass_${k}`]);
  });
  it("Workday's \"30+ days\" postings are past the window the collector drops at (its code, not a comment)", () => {
    // "30+ Days Ago" reads as one day past the cap...
    expect(workdayPostedDays("Posted 30+ Days Ago")).toBe(EMPLOYER_RELATIVE_CAP_DAYS + 1);
    expect(workdayPostedDays(`Posted ${EMPLOYER_RELATIVE_CAP_DAYS} Days Ago`)).toBe(EMPLOYER_RELATIVE_CAP_DAYS);
    // ...and the collector drops anything dated before the window, which is the reading's window
    const idx = readFileSync(join(root, "supabase", "functions", "job-board", "index.ts"), "utf8");
    expect((idx.match(/^const FRESH_WINDOW_DAYS = (\d+);/m) ?? [])[1]).toBe(String(E.reading.ghost_stats.open_window_days));
    expect(EMPLOYER_RELATIVE_CAP_DAYS).toBe(E.reading.ghost_stats.open_window_days);
    expect(idx).toMatch(/const freshCutoffMs = Date\.now\(\) - FRESH_WINDOW_DAYS \* 86_400_000;/);
    expect(idx).toMatch(/^\s*if \(isDatedBefore\(posted, freshCutoffMs\)\) \{ agedOutIds\.add\(j\.id\); continue; \}/m);
  });
  it("a system with no dated posting is printed as having no date, not as its system's kind", () => {
    const rows = listingAgeSystems(E).filter((r) => r.dated === 0);
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) expect(r.dateClass).toBe("none");
    expect(listingAgeCsv(E)).toMatch(/,hiring_system,rippling,Rippling,none,/);
  });
});

describe("the CSV", () => {
  it("each edition's committed file is exactly what the builder writes", () => {
    for (const e of LISTING_AGE_EDITIONS) {
      const file = join(root, "public", listingAgeCsvPath(e));
      expect(existsSync(file)).toBe(true);
      expect(readFileSync(file, "utf8")).toBe(listingAgeCsv(e));
    }
  });
  it("has one line for all, one per class and one per system, each under the licence", () => {
    const lines = listingAgeCsv(E).trim().split("\n");
    expect(lines.length).toBe(1 + 1 + DATE_CLASS_ORDER.length + listingAgeSystems(E).length);
    expect(lines.every((l, i) => i === 0 || l.endsWith(`,${LISTING_AGE_LICENCE}`))).toBe(true);
  });
});

// Per locale (review M3). Prose is checked with the SVG removed (axis ticks live only there) and the
// measured stamps removed; the only date part allowed in prose is the edition's year.
const LANGS = ["en", "en-GB", "de", "es", "fr", "hi", "nl", "pt", "tl"];
const allowed = (lang: string, nums: number[]) => {
  const tag = lang === "en" ? "en-US" : lang;
  const f0 = new Intl.NumberFormat(tag);
  const f1 = new Intl.NumberFormat(tag, { maximumFractionDigits: 1 });
  const set = new Set<string>();
  // grouping marks as Intl prints them (a no-break space in fr, a dot in de)
  for (const n of nums) for (const v of [String(n), f0.format(n), f1.format(n)]) set.add(v);
  return set;
};
// Tags become cell breaks (never a plain space a grouping mark could be confused with); no-break spaces are kept.
const strip = (h: string) => h.replace(/<style[\s\S]*?<\/style>/g, " | ").replace(/<svg[\s\S]*?<\/svg>/g, " | ").replace(/<[^>]+>/g, " | ").replace(/&amp;/g, "&").replace(/https?:\/\/[^\s|]+/g, " ").replace(/\d{4}-\d{2}-\d{2}( \d{2}:\d{2})?( UTC)?/g, " ").replace(/CC BY 4\.0/g, " ");
const numsIn = (t: string) => t.match(/\d{1,3}(?:[\u00a0\u202f.,]\d{2,3})+(?:[.,]\d)?(?!\d)|\d+(?:[.,]\d+)?/g) ?? ([] as string[]);

describe("every number printed comes from the edition", () => {
  it("each figure in every language is a reading value, a share computed from it, a declared constant or the row count", () => {
    const r = E.reading;
    const total = r.date_coverage.reduce((s, x) => s + x.total, 0);
    const dated = r.date_coverage.reduce((s, x) => s + x.dated, 0);
    const nums: number[] = [total, dated, r1(dated, total)];
    for (const x of r.date_coverage) nums.push(x.total, x.dated, r1(x.dated, x.total));
    // class totals, recomputed here from the reading and the check answer's own classifier
    const byClass = new Map<string, number>();
    for (const x of r.date_coverage) {
      const c = dateClassOf(x.source, "2026-12-01");
      byClass.set(c, (byClass.get(c) ?? 0) + x.dated);
      byClass.set("none", (byClass.get("none") ?? 0) + x.total - x.dated);
    }
    for (const n of byClass.values()) nums.push(n, r1(n, total));
    nums.push(r.ghost_stats.open_window_days as number, EMPLOYER_RELATIVE_CAP_DAYS, 1 + DATE_CLASS_ORDER.length + listingAgeSystems(E).length, Number(r.date_coverage_computed_at.slice(0, 4)));
    for (const lang of LANGS) {
      const S = JSON.parse(readFileSync(join(shardDir, `${lang}.json`), "utf8")).dataStudy;
      const ok = allowed(lang, nums);
      const strays = numsIn(strip(listingAgeHtml(E, S, { lang: lang === "en" ? "en-US" : lang }))).filter((n) => !ok.has(n));
      expect(strays, lang).toEqual([]);
    }
  });
  it("the chart's axis carries only its fixed ticks", () => {
    const svg = (html.match(/<svg[\s\S]*?<\/svg>/) ?? [""])[0];
    const ticks = [...svg.matchAll(/text-anchor="middle" font-size="11" fill="currentColor" fill-opacity="0.7">([^<]+)</g)].map((m) => m[1]);
    expect(ticks).toEqual(["0%", "25%", "50%", "75%", "100%"]);
  });
  it("names the employer-date share and the Workday share from the rows", () => {
    const t = text(html);
    const cls = listingAgeClasses(E);
    const own = cls.find((c) => c.key === "employer")!;
    const rel = cls.find((c) => c.key === "employer_relative")!;
    expect(t).toContain(`${own.pct}% (${own.total.toLocaleString("en-US")} postings) carry the employer's own posting date`);
    expect(t).toContain(`${rel.pct}% (${rel.total.toLocaleString("en-US")}) come from Workday`);
    expect(t).toContain(`Measured 2026-12-31 02:00 UTC across ${listingAgeOverall(E).total.toLocaleString("en-US")} postings`);
  });
  it("numbers follow the reader's convention", () => {
    const de = JSON.parse(readFileSync(join(shardDir, "de.json"), "utf8")).dataStudy;
    const t = text(listingAgeHtml(E, de, { lang: "de" }));
    expect(t).toContain(listingAgeOverall(E).total.toLocaleString("de"));
  });
});

describe("what the section says about age", () => {
  const t = text(html);
  it("says an old listing is not proof of a fake job, and a new date not proof of a new one", () => {
    expect(t).toContain("An old listing is not proof of a fake job.");
    expect(t).toContain("A recent date is not proof of a new job either.");
  });
  it("names its date basis: the employer's date, never our first sighting", () => {
    expect(t).toContain("We never use the day we first saw a posting");
    expect(t).toContain("Our own first-seen date is never counted as one.");
  });
  it("gives no verdict and no takedown count, and never calls anything a ghost", () => {
    expect(t.replace(/https?:\/\/\S+/g, " ")).not.toMatch(/\bghost/i);
    expect(t).not.toMatch(/\b(closed|filled|came back|relisted|taken down in)\b/i);
    expect(t).toContain("counts no postings taken down");
    // "fake" appears only in the sentence that denies it (the bands add one more, also a denial)
    expect((t.match(/fake/gi) ?? []).length).toBe(1);
  });
});

describe("the chart and tables", () => {
  const svgs = html.match(/<svg[\s\S]*?<\/svg>/g) ?? [];
  it("one labelled inline SVG on a 0-100% scale with no reference line, then a table of every class and one of every system", () => {
    expect(svgs.length).toBe(1);
    const s = svgs[0];
    expect(s).toContain('role="img"');
    const ids = (s.match(/aria-labelledby="([^"]+)"/) ?? [])[1]?.split(" ") ?? [];
    for (const id of ids) expect(s).toContain(`id="${id}"`);
    expect(s).not.toContain("stroke-dasharray");
    expect(s).toContain(">0%<");
    expect(s).toContain(">100%<");
    const tables = html.match(/<table[\s\S]*?<\/table>/g) ?? [];
    expect(tables.length).toBe(2);
    expect((tables[0].match(/<tr>/g) ?? []).length - 1).toBe(DATE_CLASS_ORDER.length);
    expect((tables[1].match(/<tr>/g) ?? []).length - 1).toBe(listingAgeSystems(E).length);
  });
  it("each bar's tooltip names the class, its share and its count", () => {
    const own = listingAgeClasses(E)[0];
    expect(svgs[0]).toContain(`<title>Employer's own date: ${own.pct}% (${own.total.toLocaleString("en-US")} postings)</title>`.replace(/'/g, "'"));
  });
});

describe("the age bands wait for the owner's reading", () => {
  const reading = (over: Partial<ListingAgeBandReading> = {}): ListingAgeBandReading => ({
    edition: "2027-01", computed_at: "2027-01-05T10:00:00Z", max_days: 90, window_days: 30, min_postings: 500,
    long_open_last_write: "2027-01-05T09:00:00Z",
    board_read_max_days: 3, stale_rows_in_postings: 0,
    boards: { greenhouse: { read: 90, all: 100 }, workable: { read: 50, all: 50 }, ashby: { read: 40, all: 40 }, personio: { read: 10, all: 10 } },
    systems: [
      { source: "greenhouse", dated: 2000, d0_30: 1400, d31_60: 400, d61_90: 200 },
      { source: "workable", dated: 1000, d0_30: 900, d31_60: 60, d61_90: 40 },
      { source: "ashby", dated: 800, d0_30: 700, d31_60: 80, d61_90: 20 },
      { source: "personio", dated: 100, d0_30: 90, d31_60: 5, d61_90: 5 },
    ],
    ...over,
  });
  it("none is stored, so the page prints no band", () => {
    expect(LISTING_AGE_BAND_READINGS.length).toBe(0);
    expect(html).not.toContain("data-bands");
  });
  it("a stored reading draws: the pooled share is of the employer-date systems only, Ashby shown but not pooled, small systems left out", () => {
    const b = listingAgeBandsHtml(reading(), EN);
    const t = text(b);
    // greenhouse 600/2000 + workable 100/1000 = 700/3000
    expect(t).toContain("700 of 3,000 dated listings (23.3%)");
    expect(t).toContain("Ashby moves a posting's date");
    expect(t).not.toContain("Personio");
    expect(listingAgeBands(reading())!.map((r) => r.key)).toEqual(["greenhouse", "ashby", "workable"]);
    expect(t).toContain("a long-listed role is not a fake one");
    expect(t).toContain("leaves out talent-pool and open-application listings");
    expect(t).toContain("boards read in the last 3 days");
    // every number in the bands part is a fixture value, a share of it, an edge or a date part
    const ok = allowed("en", [700, 3000, 23.3, 2000, 1400, 400, 200, 600, 30, 1000, 900, 60, 40, 100, 10, 800, 700, 80, 20, 12.5, 0, 31, 61, 90, 2027, 3]);
    const strays = numsIn(strip(b)).filter((n) => !ok.has(n));
    expect(strays).toEqual([]);
    expect(listingAgeBandsCsv(reading()).trim().split("\n").length).toBe(4);
    expect(LISTING_AGE_BAND_MIN).toBe(500);
  });
  it("prints nothing when the older-roles writer had stopped, the windows differ, or the bands do not add up", () => {
    const late = new Date(Date.parse("2027-01-05T10:00:00Z") - (LISTING_AGE_WRITER_MAX_DAYS + 1) * 86_400_000).toISOString();
    expect(listingAgeBandsHtml(reading({ long_open_last_write: late }), EN)).toBe("");
    expect(listingAgeBandsHtml(reading({ long_open_last_write: null }), EN)).toBe("");
    expect(listingAgeBandsHtml(reading({ window_days: 45 }), EN)).toBe("");
    expect(listingAgeBandsHtml(reading({ max_days: 120 }), EN)).toBe("");
    // counted without the board's per-board read gate, or with a large unswept backlog: refused
    expect(listingAgeBandsHtml(reading({ board_read_max_days: 7 }), EN)).toBe("");
    expect(listingAgeBandsHtml(reading({ stale_rows_in_postings: 100 }), EN)).toBe("");
    // a system whose boards were mostly not read lately is left out; with none left to pool, nothing prints
    const thin = reading({ boards: { greenhouse: { read: 50, all: 100 }, workable: { read: 50, all: 50 }, ashby: { read: 40, all: 40 }, personio: { read: 10, all: 10 } } });
    expect(listingAgeBands(thin)!.map((r) => r.key)).toEqual(["ashby", "workable"]);
    expect(listingAgeBandsHtml(reading({ boards: undefined as unknown as ListingAgeBandReading["boards"] }), EN)).toBe("");
    const bad = reading({ systems: [{ source: "greenhouse", dated: 2000, d0_30: 1400, d31_60: 400, d61_90: 100 }, { source: "workable", dated: 1000, d0_30: 900, d31_60: 60, d61_90: 40 }] });
    expect(listingAgeBandsHtml(bad, EN)).toBe("");
    expect([...LISTING_AGE_BAND_EDGES]).toEqual([30, 60, 90]);
  });
  it("the band edges are the board's: the search window and the older-roles table's limit", () => {
    expect(LISTING_AGE_BAND_EDGES[0]).toBe(E.reading.ghost_stats.open_window_days);
    const lo = readFileSync(join(root, "supabase", "functions", "job-board", "long-open.ts"), "utf8");
    expect(lo).toContain(`export const LONG_OPEN_MAX_DAYS = ${LISTING_AGE_BAND_EDGES[2]};`);
  });
});

describe("the citation and the Dataset", () => {
  it("names a free CSV that exists, the data pages' licence, and the reading's own day", () => {
    const ld = listingAgeDatasetLd(E, "https://resumebooster.work", "https://resumebooster.work/#organization");
    expect(ld.license).toBe(PAY_STUDY_LICENCE);
    expect(ld.dateCreated).toBe(E.reading.date_coverage_computed_at.slice(0, 10));
    expect(ld.distribution[0].contentUrl).toBe(`https://resumebooster.work${listingAgeCsvPath(E)}`);
    expect(existsSync(join(root, "public", listingAgeCsvPath(E)))).toBe(true);
    expect(ld.description).toContain("counts no takedowns");
    expect(html).toContain(`href="${listingAgeCsvPath(E)}"`);
    expect(text(html)).toContain(`“Listing-age study, December 2026 edition”, measured 2026-12-31, https://resumebooster.work/ghost-job-index#study-${E.edition}`);
  });
  it("prints nothing rather than a gap when the edition lacks its figures", () => {
    const broken = { ...E, reading: { ...E.reading, date_coverage: [] } } as ListingAgeEdition;
    expect(listingAgeHtml(broken, EN)).toBe("");
    const noWindow = { ...E, reading: { ...E.reading, ghost_stats: { ...E.reading.ghost_stats, open_window_days: null } } } as ListingAgeEdition;
    expect(listingAgeHtml(noWindow, EN)).toBe("");
  });
});

describe("the strings", () => {
  it("every language carries every age key with the same placeholders and renders whole", () => {
    const files = readdirSync(shardDir).filter((f) => f.endsWith(".json"));
    expect(files.length).toBe(9);
    const ph = (s: string) => (s.match(/\{\{\w+\}\}/g) ?? []).sort().join(",");
    const ageKeys = Object.keys(EN).filter((k) => k.startsWith("age"));
    expect(ageKeys.length).toBeGreaterThan(40);
    for (const f of files) {
      const S = JSON.parse(readFileSync(join(shardDir, f), "utf8")).dataStudy as Record<string, string>;
      for (const k of ageKeys) {
        expect(typeof S[k], `${f} ${k}`).toBe("string");
        expect(S[k].length, `${f} ${k}`).toBeGreaterThan(0);
        expect(ph(S[k]), `${f} ${k}`).toBe(ph(EN[k]));
      }
      const h = listingAgeHtml(E, S, { lang: f.replace(".json", "") });
      expect(h).not.toMatch(/\{\{/);
      expect(h.length).toBeGreaterThan(1000);
    }
  });
});

describe("the page", () => {
  it("React prints the same section the bake prints (English)", () => {
    const { container } = render(createElement(ListingAgeStudy));
    // The page shows the NEWEST edition (round 25): compared with the builder's own output for it, whatever month that is.
    const section = container.querySelector(`section#study-${LISTING_AGE_LATEST.edition}`);
    expect(section).not.toBeNull();
    expect(text(section!.outerHTML)).toBe(text(listingAgeHtml(LISTING_AGE_LATEST, EN)));
  });
  it("/ghost-job-index mounts the section", () => {
    const src = readFileSync(join(root, "src", "pages", "GhostJobIndex.tsx"), "utf8");
    expect(src).toContain("<ListingAgeStudy />");
  });
});
