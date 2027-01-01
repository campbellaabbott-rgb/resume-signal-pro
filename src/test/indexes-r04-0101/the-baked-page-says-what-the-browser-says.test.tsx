// THE CRAWLER'S /hiring-trends SAYS WHAT THE BROWSER'S SAYS, IN EVERY
// LANGUAGE (indexes round 4, 2027-01-01; owner 01-01, "Yes translate now").
//
// Round 3 held the bake's week table to the browser's by state and number.
// The sentences were still two texts: the React page printed one set, half of
// it English in every locale, and the bake printed its own English explainer.
// Now both print the hiringTrends.* keys. This renders the React page in each
// of the nine locales and builds the bake's figure section with that locale's
// strings and number format, over one grid of stamps and rows, and holds every
// shared part equal: the answer, the intro, the stamp, the filling-in note,
// the four tiles, the chart's heading and note, the week table (title,
// caption, headers, each row, each withheld reason), the field table and its
// caption, the method list and links, and How we measure. Only the bake's
// measured-at line (marked data-bake-only) is its own.
//
// Red before this round: the bake printed English in every locale, and its
// answer, tiles and method were other sentences than the browser's.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, waitFor, cleanup, act } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import i18n from "@/i18n";
import { trendsIntlLocale } from "@/lib/trends-copy";
import { fieldWeeks } from "@/lib/field-weeks";
import { weekInsideFence } from "@/lib/hiring-trends-trust";

const rpc = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: (...a: unknown[]) => rpc(...a),
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) }),
    functions: { invoke: async () => ({ data: {} }) },
  },
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: null, session: null }) }));

import HiringTrends, { trendsFieldLabel } from "@/pages/HiringTrends";

vi.setConfig({ testTimeout: 60_000 });
const ROOT = resolve(__dirname, "../../..");
const SRC = readFileSync(resolve(ROOT, "scripts/prerender-seo.mjs"), "utf8");
const build = (() => {
  const a = SRC.indexOf("// >>> DATA-PAGE FIGURE BUILDER START");
  const b = SRC.indexOf("// <<< DATA-PAGE FIGURE BUILDER END");
  return new Function(`${SRC.slice(a, b)}; return dataPageFigures;`)() as (p: unknown) => { trends: { html: string } };
})();
const LOCALES = ["en", "en-GB", "es", "hi", "tl", "de", "fr", "nl", "pt"] as const;
const bundle = (l: string) => JSON.parse(readFileSync(resolve(ROOT, `src/i18n/locales/${l}.json`), "utf8")) as Record<string, Record<string, string>>;

const ROWS = [
  { week_start: "2026-11-30", new_postings: 240000, entry_new: 20000, remote_new: 9000, closed: 100000, closed_flagged: 2000, live_new: 150000 },
  { week_start: "2026-12-07", new_postings: 251194, entry_new: 21992, remote_new: 9716, closed: 106457, closed_flagged: 2452, live_new: 162641 },
  { week_start: "2026-12-14", new_postings: 255561, entry_new: 25790, remote_new: 11286, closed: 809297, closed_flagged: 2870, live_new: 192153 },
  { week_start: "2026-12-21", new_postings: 150566, entry_new: 17223, remote_new: 7124, closed: 160000, closed_flagged: 685110, live_new: 128428 },
  { week_start: "2026-12-28", new_postings: 113937, entry_new: 11908, remote_new: 5456, closed: 43429, closed_flagged: 1414, live_new: 109988 },
];
const EDGE = "2026-12-26T00:00:00+00:00";
const CATS = [
  { category: "other", last7: 30667, prior7: 55000, window_end: EDGE },
  { category: "healthcare", last7: 22455, prior7: 35000, window_end: EDGE },
  { category: "engineering", last7: 11717, prior7: 24000, window_end: EDGE },
  { category: "legal", last7: 14, prior7: 12, window_end: EDGE },
];
const CASES = [
  // Thursday: Dec 21 settled (a held week: flagged majority), changes printed, fields dated.
  { name: "a settled week with a held takedown count", at: "2027-01-01T03:27:00Z", stale: [] as string[], rows: ROWS, cats: CATS },
  // Tuesday: Dec 21 still filling in; a published takedown week with flagged records.
  { name: "a newer week still filling in", at: "2026-12-29T10:27:00Z", stale: [], rows: ROWS.map((r) => (r.week_start === "2026-12-21" ? { ...r, closed: 69934, closed_flagged: 1332 } : r)), cats: CATS },
  // Carried parts; rows from before the field edge.
  { name: "carried parts and a rolling field comparison", at: "2027-01-01T03:27:00Z", stale: ["hiring_trends", "trending_categories"], rows: ROWS.slice(1), cats: CATS.map(({ window_end: _w, ...c }) => c) },
];

const norm = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim();
const texts = (root: ParentNode, sel: string) => [...root.querySelectorAll(sel)].map((e) => norm(e.textContent));
/** The parts both pages print, read the same way from either document. */
function parts(root: ParentNode, kind: "react" | "bake") {
  const tiles = [...root.querySelectorAll("[data-trends-tiles] > *")].map((t) => [texts(t, "[data-v]"), texts(t, "[data-l]"), texts(t, "[data-s]")]);
  const weeks = root.querySelector("[data-trends-weeks]");
  const table = weeks?.tagName === "TABLE" ? weeks : weeks?.querySelector("table");
  const section = kind === "react" ? table?.parentElement?.parentElement : weeks;
  const fields = root.querySelector("[data-trends-fields]");
  return {
    answer: texts(root, "[data-trends-answer]"),
    intro: texts(root, "[data-trends-intro]"),
    counted: texts(root, "[data-trends-counted]"),
    asOf: texts(root, "[data-trends-as-of]"),
    fillingIn: texts(root, "[data-trends-filling-in]"),
    tiles,
    chartTitle: texts(root, "[data-trends-chart-title]"),
    chartNote: texts(root, "[data-trends-chart-note]"),
    tableTitle: section ? texts(section, "h3") : [],
    caption: table ? texts(table, "caption") : [],
    heads: table ? texts(table, "thead th") : [],
    rows: table ? [...table.querySelectorAll("tbody tr")].map((tr) => [...texts(tr, "th span"), ...texts(tr, "td")]) : [],
    withheld: texts(root, "[data-trends-withheld] li"),
    fieldsTitle: fields ? texts(fields, "h2") : [],
    fieldRows: fields ? (kind === "react"
      ? [...fields.querySelectorAll("a")].map((a) => texts(a, ":scope > span"))
      : [...fields.querySelectorAll("tbody tr")].map((tr) => texts(tr, "td"))) : [],
    fieldCaption: texts(root, "[data-field-caption]"),
    methodTitle: texts(root, "[data-trends-method-title]"),
    method: texts(root, "[data-trends-method] li"),
    links: kind === "react" ? texts(root, "[data-trends-links] a") : texts(root, "[data-trends-links] a"),
    howSummary: kind === "react" ? texts(root, "details summary") : texts(root, "[data-trends-how] h2"),
    howTerms: kind === "react" ? texts(root, "details dt") : texts(root, "[data-trends-how] dt"),
    howMethods: kind === "react" ? texts(root, "details dd") : texts(root, "[data-trends-how] dd"),
  };
}

async function reactParts(lng: string, c: (typeof CASES)[number]) {
  i18n.addResourceBundle(lng, "translation", bundle(lng), true, true);
  await act(async () => { await i18n.changeLanguage(lng); });
  rpc.mockImplementation((fn: string) => Promise.resolve({ data: fn === "get_stats_cache"
    ? { computed_at: c.at, stale_parts: c.stale, ghost_stats: { closed_90d: 1_462_394, observed_days: 170 }, hiring_trends: c.rows, trending_categories: c.cats } : [] }));
  render(<HelmetProvider><MemoryRouter><HiringTrends /></MemoryRouter></HelmetProvider>);
  await waitFor(() => expect(document.querySelector("[data-trends-weeks] tbody tr")).not.toBeNull());
  return parts(document.body, "react");
}
function bakeParts(lng: string, c: (typeof CASES)[number]) {
  const loc = trendsIntlLocale(lng);
  const t = i18n.getFixedT(lng);
  const html = build({
    stats: { computed_at: c.at, stale_parts: c.stale, ghost_stats: { closed_90d: 1_462_394, observed_days: 170 }, hiring_trends: c.rows, trending_categories: c.cats },
    transparency: null, freshness: null,
    fieldWeeks: (cats: never[], l: string) => fieldWeeks(cats, l),
    fieldLabel: (slug: string) => trendsFieldLabel(t as unknown as (k: string) => string, slug),
    trendsCopy: bundle(lng).hiringTrends, trendsLocale: loc,
  }).trends.html;
  return { html, parts: parts(new DOMParser().parseFromString(`<body>${html}</body>`, "text/html").body, "bake") };
}

beforeEach(() => {
  rpc.mockReset();
  vi.useFakeTimers({ toFake: ["Date"] });
});
afterEach(async () => {
  cleanup();
  vi.useRealTimers();
  await i18n.changeLanguage("en");
});

describe("the baked /hiring-trends and the browser's say the same thing", () => {
  for (const lng of LOCALES) {
    it.each(CASES.map((c) => [c.name, c] as const))(`in ${lng}: %s`, async (_n, c) => {
      // The browser reads an hour after the stamp, before the week it calls filling in settles.
      vi.setSystemTime(new Date(Date.parse(c.at) + 3_600_000));
      const browser = await reactParts(lng, c);
      // The browser draws the weeks inside the fence at the stamp; the bake is handed what the SQL returns (round 3's rule).
      const { parts: baked } = bakeParts(lng, { ...c, rows: c.rows.filter((w) => weekInsideFence(w.week_start, c.at)) });
      // Not vacuous: each case prints an answer, four tiles, every week and the method.
      expect(browser.answer).toHaveLength(1);
      expect(browser.tiles).toHaveLength(4);
      expect(browser.rows).toHaveLength(c.rows.filter((w) => weekInsideFence(w.week_start, c.at)).length);
      expect(browser.method).toHaveLength(5);
      expect(browser.fieldRows).toHaveLength(c.cats.length);
      expect(baked).toEqual(browser);
    });
  }

  it("the sentences are the locale's own, not English, outside English", async () => {
    vi.setSystemTime(new Date("2027-01-01T04:27:00Z"));
    const en = bakeParts("en", CASES[0]).parts;
    for (const lng of LOCALES.filter((l) => !l.startsWith("en"))) {
      const p = bakeParts(lng, CASES[0]).parts;
      for (const k of ["answer", "intro", "counted", "chartNote", "caption", "fieldCaption", "method", "howMethods"] as const) {
        expect(p[k], `${lng} ${k}`).not.toEqual(en[k]);
      }
    }
  });

  it("numbers and days follow the locale; weeks stay UTC weeks", () => {
    vi.setSystemTime(new Date("2027-01-01T04:27:00Z"));
    const de = bakeParts("de", CASES[0]).parts;
    expect(de.answer[0]).toContain("150.566");
    expect(de.answer[0]).toContain("21. Dez. – 27. Dez.");
    expect(de.answer[0]).toContain("41 %");
    expect(de.rows[0][0]).toBe("28. Dez. 2026 – 3. Jan. 2027");
    const hi = bakeParts("hi", CASES[0]).parts;
    expect(hi.answer[0]).toContain("1,50,566");
    const en = bakeParts("en", CASES[0]).parts;
    expect(en.answer[0]).toBe("In the week of Dec 21 – Dec 27, employers dated 150,566 new roles on their own boards — 41% fewer than the week before (Dec 14 – Dec 20).");
  });

  it("the served page's heading and title are the same keys", () => {
    const block = SRC.slice(SRC.indexOf('path: "/hiring-trends"') - 400, SRC.indexOf('path: "/hiring-trends"') + 1500);
    expect(block).toMatch(/const TRENDS_COPY = D\.EN_LOCALE\.hiringTrends;/);
    expect(block).toMatch(/title: TRENDS_COPY\.seoTitle/);
    expect(block).toMatch(/<h1>\$\{esc\(TRENDS_COPY\.h1\)\}<\/h1>/);
    expect(SRC).toMatch(/trendsCopy: D\.EN_LOCALE\.hiringTrends,/);
  });
});
