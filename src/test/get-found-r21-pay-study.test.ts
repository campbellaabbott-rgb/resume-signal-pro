// Get found, round 21: the dated Pay Transparency study edition. Every number
// the section prints must come from the stored reading; the CSV must be what
// the builder writes from it; the charts must read without JS and say what
// they draw; every language carries the same strings.
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { render } from "@testing-library/react";
import {
  PAY_STUDY_EDITIONS, PAY_STUDY_LATEST, PAY_STUDY_LICENCE, PAY_STUDY_CHART_MIN, PAY_STUDY_FINDING_MIN,
  payStudyCsv, payStudyCsvPath, payStudyHtml, payStudyDatasetLd, payStudyFields, payStudySystems, payStudyOverall,
  payStudyChartSvg, type PayStudyEdition,
} from "@/lib/studies/pay-transparency-study";
import { PayTransparencyStudy } from "@/components/studies/PayTransparencyStudy";

const root = join(__dirname, "..", "..");
const shardDir = join(root, "src", "i18n", "shards", "data-study");
const EN = JSON.parse(readFileSync(join(shardDir, "en.json"), "utf8")).dataStudy as Record<string, string>;
// Pinned to the December 2026 edition (round 25): its figures are typed below, and a later month must not move them.
const E = PAY_STUDY_EDITIONS.find((x) => x.edition === "2026-12") ?? PAY_STUDY_LATEST;
const html = payStudyHtml(E, EN);
const text = (h: string) => h.replace(/<style[\s\S]*?<\/style>/g, " ").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();

describe("the stored reading", () => {
  it("is a verbatim RPC answer with its own computed_at, and both breakdowns split the same postings", () => {
    for (const e of PAY_STUDY_EDITIONS) {
      expect(e.source).toBe("get_transparency_cache");
      expect(e.edition).toMatch(/^\d{4}-\d{2}$/);
      expect(Number.isFinite(Date.parse(e.reading.computed_at))).toBe(true);
      // the edition is named for the month its reading was computed in
      expect(e.reading.computed_at.slice(0, 7)).toBe(e.edition);
      const total = e.reading.coverage.overall.total;
      expect(e.reading.pay.overall.total).toBe(total);
      expect(e.reading.pay.categories.reduce((s, c) => s + c.total, 0)).toBe(total);
      expect(e.reading.coverage.by_source.reduce((s, c) => s + c.total, 0)).toBe(total);
      expect(e.reading.coverage.by_source.reduce((s, c) => s + c.pay_n, 0)).toBe(e.reading.coverage.overall.pay_n);
      expect(e.reading.stale_parts ?? []).toEqual([]);
    }
  });
});

describe("the CSV", () => {
  it("each edition's committed file is exactly what the builder writes", () => {
    for (const e of PAY_STUDY_EDITIONS) {
      const file = join(root, "public", payStudyCsvPath(e));
      expect(existsSync(file)).toBe(true);
      expect(readFileSync(file, "utf8")).toBe(payStudyCsv(e));
    }
  });
  it("has one line for all postings, one per field and one per system, and never invents a count the reading lacks", () => {
    const lines = payStudyCsv(E).trim().split("\n");
    expect(lines.length).toBe(1 + 1 + payStudyFields(E).length + payStudySystems(E).length);
    const field = lines.find((l) => l.includes(",field,education,"))!;
    // the reading has no per-field stated count: the cell is blank
    expect(field.split(",")[6]).toBe("");
    expect(lines.every((l, i) => i === 0 || l.endsWith(`,${PAY_STUDY_LICENCE}`))).toBe(true);
  });
});

describe("every number printed comes from the edition", () => {
  it("each figure in the section's text is a reading value, a stated threshold, an axis tick, a date part or the row count", () => {
    const r = E.reading;
    const vals = new Set<string>();
    const add = (n: number) => { vals.add(String(n)); vals.add(n.toLocaleString("en-US")); };
    add(r.coverage.overall.total); add(r.coverage.overall.pay_n); add(r.coverage.overall.pay_pct); add(r.coverage.overall.mode_n); add(r.coverage.overall.mode_pct);
    for (const c of r.pay.categories) { add(c.total); add(c.pay_pct); }
    for (const s of r.coverage.by_source) { add(s.total); add(s.pay_pct); add(s.mode_pct); }
    for (const n of [0, 25, 50, 75, 100, 1, 4.0]) add(n);
    add(PAY_STUDY_CHART_MIN); add(PAY_STUDY_FINDING_MIN);
    add(1 + payStudyFields(E).length + payStudySystems(E).length);
    const d = new Date(r.computed_at).toISOString();
    for (const part of [d.slice(0, 4), d.slice(5, 7), d.slice(8, 10), d.slice(11, 13), d.slice(14, 16)]) vals.add(part);
    const nums = text(html).replace(/https?:\/\/\S+/g, " ").replace(/\d{4}-\d{2}-\d{2}( \d{2}:\d{2})?/g, " ").match(/\d[\d,]*(\.\d+)?/g) ?? ([] as string[]);
    const strays = nums.filter((n) => !vals.has(n) && !vals.has(n.replace(/\.0$/, "")));
    // "4.0" is the licence version (CC BY 4.0)
    expect(strays).toEqual([]);
  });
  it("prints the stored field rows unchanged (no folded, recomputed row)", () => {
    const raw = new Map(E.reading.pay.categories.map((c) => [c.category, c]));
    for (const f of payStudyFields(E)) {
      expect(raw.get(f.key)?.total).toBe(f.total);
      expect(raw.get(f.key)?.pay_pct).toBe(f.payPct);
    }
    expect(payStudyFields(E).length).toBe(E.reading.pay.categories.length);
  });
  it("prints numbers in the reader's convention, and English in the bake", () => {
    const de = JSON.parse(readFileSync(join(shardDir, "de.json"), "utf8")).dataStudy;
    const t = text(payStudyHtml(E, de, { lang: "de" }));
    expect(t).toContain("794.783");
    expect(t).toContain("32,9 %");
    expect(text(html)).toContain("794,783");
  });
  it("says no count rather than a zero when the reading lacks one", () => {
    const e2 = { ...E, reading: { ...E.reading, coverage: { ...E.reading.coverage, overall: { ...E.reading.coverage.overall, pay_n: undefined as unknown as number } } } } as PayStudyEdition;
    expect(text(payStudyHtml(e2, EN))).not.toContain("(0 postings)");
  });
  it("names the field and system findings by picking from the rows, not by hand", () => {
    const named = payStudyFields(E).filter((f) => f.key !== "other" && f.total >= PAY_STUDY_FINDING_MIN);
    const hi = named.reduce((a, b) => (b.payPct > a.payPct ? b : a));
    const lo = named.reduce((a, b) => (b.payPct < a.payPct ? b : a));
    const t = text(html);
    expect(t).toContain(`By field (fields with at least ${PAY_STUDY_FINDING_MIN.toLocaleString("en-US")} postings), ${hi.label} postings state pay most often (${hi.payPct}% of ${hi.total.toLocaleString("en-US")})`);
    expect(t).toContain(`${lo.label} postings least often (${lo.payPct}%`);
    const big = payStudySystems(E).filter((s) => s.total >= PAY_STUDY_FINDING_MIN);
    expect(t).toContain(`from ${big[big.length - 1].payPct}% on ${big[big.length - 1].label}`);
    expect(t).toContain(`to ${big[0].payPct}% on ${big[0].label}`);
  });
  it("dates the section by the reading, and says the live figures above are a different reading", () => {
    const t = text(html);
    expect(t).toContain("Measured 2026-12-31 00:37 UTC");
    expect(t).toContain("unlike the live figures above, it does not change");
    expect(t).toContain(`measured 2026-12-31, https://resumebooster.work/pay-transparency#study-${E.edition}`);
  });
});

describe("the charts", () => {
  const svgs = html.match(/<svg[\s\S]*?<\/svg>/g) ?? [];
  it("are two inline SVGs, each a labelled image with a title and description, followed by a table of every row", () => {
    expect(svgs.length).toBe(2);
    for (const s of svgs) {
      const ids = (s.match(/aria-labelledby="([^"]+)"/) ?? [])[1]?.split(" ") ?? [];
      expect(s).toContain('role="img"');
      expect(ids.length).toBe(2);
      for (const id of ids) expect(s).toContain(`id="${id}"`);
    }
    const tables = html.match(/<table[\s\S]*?<\/table>/g) ?? [];
    expect(tables.length).toBe(2);
    expect((tables[0].match(/<tr>/g) ?? []).length - 1).toBe(payStudyFields(E).length);
    expect((tables[1].match(/<tr>/g) ?? []).length - 1).toBe(payStudySystems(E).length);
  });
  it("draw every bar from zero on a fixed 0-100% scale, so a share is never stretched", () => {
    const one = payStudyChartSvg("t", [{ key: "a", label: "A", total: 10, payPct: 50, payN: null, modePct: null, modeN: null }, { key: "b", label: "B", total: 10, payPct: 0, payN: null, modePct: null, modeN: null }], 25, "T", "D", EN);
    // label column 210 + plot 400: 50% ends at 410, every bar starts at 210
    expect(one).toMatch(/<path class="rb-study-bar" d="M210,[\d.]+H406/);
    expect(one).toContain(">0%<");
    expect(one).toContain(">100%<");
    // a zero share draws no bar but keeps its row and its value
    expect((one.match(/rb-study-bar" d=/g) ?? []).length).toBe(1);
    expect(one).toContain(">0%</text>");
  });
  it("leave small systems off the chart and say so, while the table and CSV keep them", () => {
    const small = payStudySystems(E).filter((s) => s.total < PAY_STUDY_CHART_MIN);
    expect(small.length).toBeGreaterThan(0);
    {
      expect(svgs[1]).not.toContain(`>${small[0].label}<`);
      expect(text(html)).toContain(`${small.length} hiring system`);
      expect(payStudyCsv(E)).toContain(`,hiring_system,${small[0].key},`);
    }
  });
  it("carry a per-row tooltip that names the row, its share and its postings", () => {
    const f = payStudyFields(E)[0];
    expect(svgs[0]).toContain(`<title>${f.label.replace(/&/g, "&amp;")}: ${f.payPct}% of ${f.total.toLocaleString("en-US")} postings state pay</title>`);
  });
});

describe("the citation and the Dataset", () => {
  it("names a free CSV that exists, a licence, and the reading's own day", () => {
    const ld = payStudyDatasetLd(E, "https://resumebooster.work", "https://resumebooster.work/#organization");
    expect(ld.license).toBe(PAY_STUDY_LICENCE);
    // one licence: the bake's DATA_LICENSE (owner decision SEO-F24)
    const bake = readFileSync(join(root, "scripts", "prerender-seo.mjs"), "utf8");
    expect((bake.match(/const DATA_LICENSE = "([^"]+)"/) ?? [])[1]).toBe(PAY_STUDY_LICENCE);
    expect(ld.dateCreated).toBe(E.reading.computed_at.slice(0, 10));
    expect(ld.distribution[0].contentUrl).toBe(`https://resumebooster.work${payStudyCsvPath(E)}`);
    expect(existsSync(join(root, "public", payStudyCsvPath(E)))).toBe(true);
    expect(html).toContain(`href="${payStudyCsvPath(E)}"`);
    expect(html).toContain(`rel="license"`);
  });
  it("prints nothing rather than a gap when the edition lacks its figures", () => {
    const broken = { ...E, reading: { ...E.reading, coverage: { ...E.reading.coverage, by_source: [] } } } as PayStudyEdition;
    expect(payStudyHtml(broken, EN)).toBe("");
  });
  it("prints the overall line from the same reading as the head figure", () => {
    expect(payStudyOverall(E).payPct).toBe(E.reading.pay.overall.pay_pct);
  });
});

describe("the strings", () => {
  it("every language has every key, with the same placeholders", () => {
    const files = readdirSync(shardDir).filter((f) => f.endsWith(".json"));
    expect(files.sort()).toEqual(["de.json", "en-GB.json", "en.json", "es.json", "fr.json", "hi.json", "nl.json", "pt.json", "tl.json"]);
    const ph = (s: string) => (s.match(/\{\{\w+\}\}/g) ?? []).sort().join(",");
    for (const f of files) {
      const S = JSON.parse(readFileSync(join(shardDir, f), "utf8")).dataStudy as Record<string, string>;
      expect(Object.keys(S).sort(), f).toEqual(Object.keys(EN).sort());
      for (const k of Object.keys(EN)) expect(ph(S[k]), `${f} ${k}`).toBe(ph(EN[k]));
      expect(payStudyHtml(E, S, { lang: f.replace(".json", "") })).not.toMatch(/\{\{/);
    }
  });
});

describe("the page", () => {
  it("React prints the same section the bake prints (English)", () => {
    const { container } = render(createElement(PayTransparencyStudy));
    // The page shows the NEWEST edition (round 25): compared with the builder's own output for it, whatever month that is.
    const section = container.querySelector(`section#study-${PAY_STUDY_LATEST.edition}`);
    expect(section).not.toBeNull();
    expect(text(section!.outerHTML)).toBe(text(payStudyHtml(PAY_STUDY_LATEST, EN)));
  });
  it("the page mounts the section", () => {
    const src = readFileSync(join(root, "src", "pages", "PayTransparencyIndex.tsx"), "utf8");
    expect(src).toContain("<PayTransparencyStudy />");
  });
});
