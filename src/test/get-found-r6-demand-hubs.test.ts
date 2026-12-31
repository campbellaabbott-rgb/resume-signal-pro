/**
 * DEMAND HUBS FROM A FILTER THE BOARD APPLIES (get-found round 6,
 * 2026-12-30). What is held here:
 *   - the hubs: one address each, routed in src/App.tsx to the hub page, in
 *     the Cloudflare worker's ROUTES, preloading their own chunk, linked from
 *     the footer exactly when they are not waiting on a filter;
 *   - the filters: each is one job-board/filters.ts takes and binds in the
 *     search RPC; the no-degree one is not in filters.ts yet, so its hub
 *     waits on the no-degree wiring and is linked from nowhere;
 *   - the proof: an answer that names the filter in ignoredFilters, or (for a
 *     hub with an echo) does not echo it, is "unfiltered", never a list; a
 *     printed row carries the filter's own value; a capped count is a floor;
 *   - the bar, the state and the ledger cache;
 *   - the head: inside seo-head-guard's budgets, every figure printed by the
 *     body the bake writes, no two hubs sharing a title or description;
 *   - the words in nine locales, the English the module carries;
 *   - the budget: the bake's ceiling stays 750; the hubs' share is taken
 *     from round 5's, and a 429 stops the rest.
 */
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  DEMAND_HUBS, DEMAND_HUBS_LINKED, DEMAND_HUB_COMMON_EN, DEMAND_HUB_DATA_ID, DEMAND_HUB_EN, DEMAND_HUB_MAX_AGE_DAYS, DEMAND_HUB_MIN_OPENINGS, DEMAND_HUB_MIN_ROWS,
  DEMAND_HUB_READS, DEMAND_HUB_ROWS_SHOWN, demandHubAnswerUnfiltered, demandHubBakedScript, demandHubBoardBody, demandHubCountText, demandHubOf, demandHubReadFrom,
  demandHubRouteArmed, demandHubState, inTurnsByEmployer, nextDemandHubCache, parseDemandHubBaked, type DemandHub,
} from "@/data/demand-hubs";
import { FIELD_CITY_PAIRS, FIELD_CITY_READS } from "@/data/field-city-landers";
import { SCBC_LIST, listTokens } from "@/lib/second-chance-list";
import { JOB_HUB_LINKS, APP_FOOTER_LINKS } from "@/lib/site-links";
import { demandHubBoardHead, SERP_TITLE_MAX, type HeadT } from "@/lib/seo/board-heads";
import { headProblems, sharedHeads, STRICT_TITLE_PATHS } from "../../scripts/seo-head-guard.mjs";
import { routeChunkPrefix } from "../../scripts/prerender-preload.mjs";
import { ROUTES } from "../../cloudflare/unknown-path-status/worker.mjs";

const ROOT = resolve(__dirname, "../..");
const read = (rel: string) => readFileSync(resolve(ROOT, rel), "utf8");
const LOCALES = ["en", "en-GB", "de", "es", "fr", "hi", "nl", "pt", "tl"] as const;
type Loc = { jobsPage: Record<string, unknown> & { hubs: Record<string, unknown> }; footer: Record<string, unknown> & { links: Record<string, string> } };
const localeOf = (l: string) => JSON.parse(read(`src/i18n/locales/${l}.json`)) as Loc;
const EN = localeOf("en");
const get = (o: unknown, path: string): unknown => path.split(".").reduce((v, k) => (v && typeof v === "object" ? (v as Record<string, unknown>)[k] : undefined), o);
/** The bake's enT: the en.json value, else the default, {{var}} filled verbatim. */
const enT: HeadT = (key, def, vars = {}) => {
  const found = get(EN, key);
  const tpl = typeof found === "string" ? found : def;
  return tpl.replace(/\{\{\s*(\w+)\s*\}\}/g, (all, name) => (vars[name] !== undefined && vars[name] !== null ? String(vars[name]) : all));
};
const TODAY = "2026-12-31";
const H = (slug: string) => demandHubOf(slug)!;

const SC_TOKENS = listTokens(SCBC_LIST);
/** A board row carrying every hub's own value, so each test changes only what it tests. */
const row = (i: number, over: Record<string, unknown> = {}) => ({
  id: `greenhouse:acme${i % 4}:${3000 + i}`, title: `Associate ${i}`, company: `Acme ${i % 4}`, token: `acme${i % 4}`,
  location: "Remote - USA", country: "US", postedAt: "2026-12-31T08:00:00Z",
  workMode: "remote", employmentType: "part_time", experienceBand: "entry", ...over,
});
const answer = (n: number, extra: Record<string, unknown> = {}, over: (i: number) => Record<string, unknown> = () => ({})) => ({
  jobs: Array.from({ length: n }, (_, i) => row(i, over(i))),
  total: 10000, countCapped: true,
  filterCoverage: { workMode: 0.271, experience: 0.384, employmentType: 0.213, country: 0.966 }, filterCoverageAt: "2026-12-31T01:08:57.653Z",
  ...extra,
});

describe("the hubs", () => {
  it("are five addresses, each one the hub page draws", () => {
    expect(DEMAND_HUBS.map((h) => h.path)).toEqual(["/jobs/remote", "/jobs/entry-level", "/jobs/part-time", "/jobs/second-chance", "/jobs/no-degree"]);
    for (const h of DEMAND_HUBS) expect(demandHubOf(h.slug)).toBe(h);
    expect(demandHubOf("remote/")).toBe(H("remote"));
    expect(demandHubOf("/jobs/remote")).toBe(H("remote"));
    expect(demandHubOf("felon-friendly")).toBeNull();
    expect(demandHubOf(undefined)).toBeNull();
  });

  it("are routed in src/App.tsx to the hub page, known to the worker, and preload their own chunk", () => {
    const app = read("src/App.tsx");
    expect(app).toMatch(/const DemandHubJobs = lazy\(\(\) => import\("\.\/pages\/DemandHubJobs"\)\);/);
    for (const h of DEMAND_HUBS) {
      expect(demandHubRouteArmed(app, h), h.path).toBe(true);
      expect(ROUTES as readonly string[], h.path).toContain(h.path);
      expect(routeChunkPrefix(h.path), h.path).toBe("DemandHubJobs");
      expect(STRICT_TITLE_PATHS.test(h.path), h.path).toBe(true);
    }
    // The routes come before the field route, and the field and city pages keep their own chunks.
    expect(app.indexOf('path="/jobs/remote"')).toBeLessThan(app.indexOf('path="/jobs/field/:category"'));
    expect(routeChunkPrefix("/jobs/field/healthcare")).toBe("Jobs");
    expect(routeChunkPrefix("/jobs/field/healthcare/chicago-il")).toBe("FieldCityJobs");
  });

  it("arm only on a route line with the hub page and the hub's own slug", () => {
    const r = H("remote");
    expect(demandHubRouteArmed('<Route path="/jobs/remote" element={<DemandHubJobs slug="remote" />} />', r)).toBe(true);
    expect(demandHubRouteArmed('<Route path="/jobs/remote" element={<DemandHubJobs slug="part-time" />} />', r)).toBe(false);
    expect(demandHubRouteArmed('<Route path="/jobs/remote" element={<Jobs />} />', r)).toBe(false);
    expect(demandHubRouteArmed("", r)).toBe(false);
  });

  it("are linked from every page's footer exactly when they are not waiting on a filter", () => {
    expect(JOB_HUB_LINKS.map((l) => l.to)).toEqual(DEMAND_HUBS_LINKED.map((h) => h.path));
    expect(DEMAND_HUBS_LINKED.map((h) => h.slug)).not.toContain("no-degree");
    for (const l of JOB_HUB_LINKS) expect(APP_FOOTER_LINKS).toContain(l);
    expect(APP_FOOTER_LINKS.map((l) => l.to)).not.toContain("/jobs/no-degree");
    expect(read("src/components/Footer.tsx")).toMatch(/JOB_HUB_LINKS\.map\(/);
    // And from nowhere else in the app before its filter is live.
    for (const f of ["src/pages/DemandHubJobs.tsx", "src/lib/site-links.ts", "src/pages/EntryLevelIndex.tsx"]) expect(read(f).includes('"/jobs/no-degree"'), f).toBe(false);
  });
});

describe("the filters are the board's own", () => {
  const filters = read("supabase/functions/job-board/filters.ts");
  const bound = filters.slice(filters.indexOf("const RPC_BOUND_FILTERS"), filters.indexOf("]);", filters.indexOf("const RPC_BOUND_FILTERS")));
  it("each live hub sends a filter normalizeFilters reads and the search RPC binds", () => {
    for (const [slug, key, bodyKey] of [["remote", "workMode", "workMode"], ["entry-level", "experience", "experience"], ["part-time", "employmentType", "employmentType"], ["second-chance", "companies", "companies"]] as const) {
      const h = H(slug);
      expect(h.filterKey).toBe(key);
      expect(Object.keys(h.filter)).toEqual([bodyKey]);
      expect(filters, slug).toContain(`body.${bodyKey}`);
      expect(bound, `${key} is RPC-bound`).toContain(`"${key}"`);
      expect(h.waitsOn, slug).toBeUndefined();
    }
    expect(filters).toMatch(/"part_time"/);
    expect(read("supabase/functions/_shared/board-domains.ts")).toMatch(/EXPERIENCE_BANDS = \["entry"/);
  });

  it("the no-degree filter is not in the board yet, so its hub waits on the wiring and needs the board's echo", () => {
    const nd = H("no-degree");
    // Gated twice, unconditionally: by the wiring file and by the board's echo.
    expect(nd.waitsOn).toBe("src/lib/no-degree-filter.ts");
    expect(nd.echo).toEqual({ field: "degreeFilter", value: "no_degree" });
    if (!filters.includes("degreeFilter")) expect(existsSync(resolve(ROOT, nd.waitsOn!)), "the wiring file is here but the board does not echo the filter").toBe(false);
    const bake = read("scripts/prerender-seo.mjs");
    expect(bake).toMatch(/\(!h\.waitsOn \|\| existsSync\(join\(root, h\.waitsOn\)\)\)/);
  });

  it("sends one request per hub: US postings, newest first, the hub's filter, more rows than it prints", () => {
    for (const h of DEMAND_HUBS) {
      const b = demandHubBoardBody(h);
      expect(b).toMatchObject({ action: "list", country: "US", sort: "newest", includeFacets: false, ...h.filter });
      expect(Number(b.limit)).toBeGreaterThan(DEMAND_HUB_ROWS_SHOWN);
      expect(Number(b.limit)).toBeLessThanOrEqual(200);
    }
    expect(demandHubBoardBody(H("second-chance")).companies).toEqual(SC_TOKENS);
  });

  it("the live board's own search carries the same filter, and none is offered where the address cannot carry it", () => {
    expect(H("remote").searchHref).toBe("/jobs?mode=remote&country=US");
    expect(H("entry-level").searchHref).toBe("/jobs?experience=entry&country=US");
    expect(H("part-time").searchHref).toBe("/jobs?country=US&etype=part_time");
    // The board's address carries 12 employers; the list has more.
    expect(SC_TOKENS.length).toBeGreaterThan(12);
    expect(H("second-chance").searchHref).toBeNull();
    expect(H("no-degree").searchHref).toBeNull();
  });
});

describe("an answer is printed only when the board applied the filter", () => {
  it("prints a capped count as a floor, with the coverage the board measured and its day", () => {
    const r = demandHubReadFrom(H("remote"), 200, answer(30))!;
    expect(r).toMatchObject({ total: 10000, atLeast: true, coverage: 0.271, coverageOn: "2026-12-31" });
    expect(r.rows.length).toBe(DEMAND_HUB_ROWS_SHOWN);
    expect(demandHubCountText(r, (n) => n.toLocaleString("en-US"))).toBe("10,000+");
    expect(demandHubCountText({ total: 1210, atLeast: false }, (n) => n.toLocaleString("en-US"))).toBe("1,210");
  });

  it("an exact count is a count; a withheld or missing count is no read; a refusal is no read", () => {
    expect(demandHubReadFrom(H("remote"), 200, answer(20, { total: 812, countCapped: undefined }))).toMatchObject({ total: 812, atLeast: false });
    expect(demandHubReadFrom(H("remote"), 200, answer(20, { total: null, countCapped: undefined, countUnavailable: true }))).toBeNull();
    expect(demandHubReadFrom(H("remote"), 200, answer(20, { total: null, countCapped: undefined, countUnavailable: true, totalAtLeast: 400 }))).toMatchObject({ total: 400, atLeast: true });
    expect(demandHubReadFrom(H("remote"), 429, answer(20))).toBeNull();
    expect(demandHubReadFrom(H("remote"), 200, { total: 5 })).toBeNull();
  });

  it("an answer that names the filter (or the country) as ignored is unfiltered, never a list", () => {
    for (const h of DEMAND_HUBS.filter((x) => !x.echo)) {
      const a = answer(20, { ignoredFilters: [h.filterKey] });
      expect(demandHubReadFrom(h, 200, a), h.slug).toBeNull();
      expect(demandHubAnswerUnfiltered(h, 200, a), h.slug).toBe(true);
      expect(demandHubAnswerUnfiltered(h, 200, answer(20, { ignoredFilters: ["country"] })), h.slug).toBe(true);
      // Another filter dropped is not this hub's.
      expect(demandHubAnswerUnfiltered(h, 200, answer(20, { ignoredFilters: ["salaryFloor"] })), h.slug).toBe(false);
    }
    expect(demandHubAnswerUnfiltered(H("remote"), 429, answer(20, { ignoredFilters: ["workMode"] })), "a refusal is not an unfiltered answer").toBe(false);
    expect(demandHubAnswerUnfiltered(H("remote"), 200, { ignoredFilters: ["workMode"], total: null }), "a dropped filter with no rows still is").toBe(true);
  });

  it("no degree: an answer without the board's echo is unfiltered, as the live board answers today (12-31: no echo, no ignoredFilters)", () => {
    const nd = H("no-degree");
    const silent = answer(25, {}, () => ({ workMode: null, employmentType: null, experienceBand: null }));
    expect(demandHubAnswerUnfiltered(nd, 200, silent)).toBe(true);
    expect(demandHubReadFrom(nd, 200, silent)).toBeNull();
    expect(demandHubAnswerUnfiltered(nd, 200, { ...silent, degreeFilter: "no_degree_or_unstated" })).toBe(true);
    const echoed = { ...silent, degreeFilter: "no_degree" };
    expect(demandHubAnswerUnfiltered(nd, 200, echoed)).toBe(false);
    expect(demandHubReadFrom(nd, 200, echoed)?.rows.length).toBe(DEMAND_HUB_ROWS_SHOWN);
    // A row the board marks as needing a degree is never printed.
    expect(demandHubReadFrom(nd, 200, { ...answer(3, {}, () => ({ degreeReq: "degree" })), degreeFilter: "no_degree" })?.rows).toEqual([]);
  });

  it("prints only rows that carry the hub's own value, in the US", () => {
    const mixed = answer(20, {}, (i) => (i % 2 ? { workMode: i % 4 === 1 ? "hybrid" : null, employmentType: "full_time", experienceBand: "mid" } : {}));
    for (const slug of ["remote", "part-time", "entry-level"]) {
      const r = demandHubReadFrom(H(slug), 200, mixed)!;
      expect(r.rows.length, slug).toBe(10);
    }
    expect(demandHubReadFrom(H("remote"), 200, answer(4, {}, (i) => (i === 0 ? { country: "CA" } : {})))!.rows.length).toBe(3);
    const sc = H("second-chance");
    const scRows = answer(6, {}, (i) => (i < 4 ? { token: SC_TOKENS[i], id: `workday:${SC_TOKENS[i]}:R${i}` } : {}));
    expect(demandHubReadFrom(sc, 200, scRows)!.rows.map((r) => r.token)).toEqual(SC_TOKENS.slice(0, 4));
  });

  it("takes turns between employers, so one employer's burst cannot fill the page", () => {
    const burst = answer(40, {}, (i) => (i < 30 ? { token: "acme1", company: "Acme 1", id: `greenhouse:acme1:${i}` } : { token: `acme${(i % 3) + 2}`, id: `greenhouse:acme${(i % 3) + 2}:${i}` }));
    const r = demandHubReadFrom(H("remote"), 200, burst)!;
    expect(r.rows.slice(0, 4).map((x) => x.token)).toEqual(["acme1", "acme2", "acme3", "acme4"]);
    expect(inTurnsByEmployer([{ token: "a" }, { token: "a" }, { token: "b" }])).toEqual([{ token: "a" }, { token: "b" }, { token: "a" }]);
    // Duplicates and untitled rows are dropped.
    expect(demandHubReadFrom(H("remote"), 200, { ...answer(0), jobs: [row(1), row(1), row(2, { title: " " })] })!.rows.length).toBe(1);
  });
});

describe("the bar, the state and the ledger", () => {
  const r = (n: number, total: number) => ({ total, atLeast: false, rows: Array.from({ length: n }, (_, i) => ({ id: `x${i}`, title: "t", company: "", token: null, place: "", postedOn: null })), coverage: null, coverageOn: null });
  it("indexes only a recent read with enough openings and rows; each way of missing it fails on its own", () => {
    expect(demandHubState({ at: TODAY, ...r(DEMAND_HUB_MIN_ROWS, DEMAND_HUB_MIN_OPENINGS) }, TODAY)).toBe("indexed");
    expect(demandHubState({ at: TODAY, ...r(DEMAND_HUB_MIN_ROWS - 1, 10000) }, TODAY)).toBe("thin");
    expect(demandHubState({ at: TODAY, ...r(25, DEMAND_HUB_MIN_OPENINGS - 1) }, TODAY)).toBe("thin");
    expect(demandHubState({ at: "2026-12-20", ...r(25, 10000) }, TODAY)).toBe("stale");
    expect(demandHubState({ at: "2027-01-05", ...r(25, 10000) }, TODAY)).toBe("stale");
    expect(demandHubState(null, TODAY)).toBe("uncounted");
    expect(demandHubState({ unfilteredAt: TODAY }, TODAY)).toBe("unfiltered");
    // A later unfiltered answer beats an older read; a later read beats an older unfiltered answer.
    expect(demandHubState({ at: "2026-12-30", unfilteredAt: TODAY, ...r(25, 10000) }, TODAY)).toBe("unfiltered");
    expect(demandHubState({ at: TODAY, unfilteredAt: "2026-12-30", ...r(25, 10000) }, TODAY)).toBe("indexed");
  });

  it("carries a young read, replaces it on an unfiltered answer, and drops an old one", () => {
    const [a, b, c] = DEMAND_HUBS;
    const prior = { [a.path]: { at: "2026-12-29", ...r(20, 900) }, [b.path]: { at: "2026-12-29", ...r(20, 900) }, [c.path]: { at: "2026-12-01", ...r(20, 900) } };
    const next = nextDemandHubCache(prior, new Map(), new Set([b.path]), TODAY);
    expect(next[a.path]).toMatchObject({ at: "2026-12-29", total: 900 });
    expect(next[b.path]).toEqual({ unfilteredAt: TODAY });
    expect(next[c.path]).toBeUndefined();
    const fresh = nextDemandHubCache(next, new Map([[b.path, r(25, 10000)]]), new Set(), TODAY);
    expect(fresh[b.path]).toMatchObject({ at: TODAY, total: 10000 });
    expect(demandHubState(fresh[b.path], TODAY)).toBe("indexed");
    expect(nextDemandHubCache({ "/jobs/nope": { at: TODAY, ...r(25, 1) } }, new Map(), new Set(), TODAY)).toEqual({});
    expect(DEMAND_HUB_MAX_AGE_DAYS).toBe(7);
  });
});

describe("the head of every hub", () => {
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const plus = (n: number) => `${(Math.floor((n * 0.93) / (n >= 1000 ? 100 : 10)) * (n >= 1000 ? 100 : 10)).toLocaleString("en-US")}+`;
  /** The indexed page as the bake writes it, from the same keys, reduced to what the guard reads. */
  const page = (h: DemandHub, total: number, atLeast: boolean, t: HeadT = enT) => {
    const exact = `${total.toLocaleString("en-US")}${atLeast ? "+" : ""}`;
    const en = DEMAND_HUB_EN[h.key];
    const head = demandHubBoardHead({ key: h.key, t, defaults: en, n: atLeast ? exact : plus(total), exact, countsDay: t("jobsPage.cityLanderCounted", "counted {{day}}", { day: TODAY }) });
    const html = `<html><head><title>${esc(head.title)}</title><meta name="description" content="${esc(head.description)}"></head><body><div id="root">
      <h1>${esc(t(`jobsPage.hubs.${h.key}.h1`, en.h1))}</h1>
      <p>${esc(t(`jobsPage.hubs.${h.key}.countLine`, en.countLine, { exact, day: TODAY }))}</p>
      ${atLeast ? `<p>${esc(t("jobsPage.hubs.floor", DEMAND_HUB_COMMON_EN.floor, { cap: total.toLocaleString("en-US"), exact }))}</p>` : ""}
      <ul><li><a href="/x" rel="nofollow">Associate</a></li></ul></div></body></html>`;
    return { head, html };
  };

  it("holds the guard's budgets and figures for every hub, at a floor, a small count and a large one", () => {
    const bad: string[] = [];
    for (const h of DEMAND_HUBS) {
      for (const [total, atLeast] of [[10000, true], [DEMAND_HUB_MIN_OPENINGS, false], [1210, false], [9876, false]] as const) {
        const { head, html } = page(h, total, atLeast);
        expect(head.title.length, head.title).toBeLessThanOrEqual(SERP_TITLE_MAX);
        bad.push(...headProblems(h.path, html).map((x: string) => `${h.path} @${total}: ${x}`));
      }
    }
    expect(bad).toEqual([]);
    expect(page(H("remote"), 10000, true).head.title).toBe("10,000+ Remote Jobs in the US");
  });

  it("a hub with no count claims none", () => {
    for (const h of DEMAND_HUBS) {
      const bare = demandHubBoardHead({ key: h.key, t: enT, defaults: DEMAND_HUB_EN[h.key] });
      expect(bare.title).toBe(DEMAND_HUB_EN[h.key].seoTitle);
      expect(bare.description).not.toMatch(/\d{2,}/);
      expect(bare.description.length).toBeLessThanOrEqual(160);
    }
  });

  it("gives no two hubs one title or one description", () => {
    const pages = DEMAND_HUBS.map((h) => [h.path, page(h, 10000, true).html] as [string, string]);
    expect(sharedHeads(pages, "title")).toEqual([]);
    expect(sharedHeads(pages, "description")).toEqual([]);
  });

  it("in every locale, a counted title fits the snippet budget", () => {
    for (const l of LOCALES) {
      const loc = localeOf(l);
      const t: HeadT = (key, def, vars = {}) => {
        const found = get(loc, key);
        const tpl = typeof found === "string" ? found : def;
        return tpl.replace(/\{\{\s*(\w+)\s*\}\}/g, (all, name) => (vars[name] !== undefined && vars[name] !== null ? String(vars[name]) : all));
      };
      for (const h of DEMAND_HUBS) {
        expect(page(h, 10000, true, t).head.title.length, `${l} ${h.slug}`).toBeLessThanOrEqual(SERP_TITLE_MAX);
        expect(demandHubBoardHead({ key: h.key, t, defaults: DEMAND_HUB_EN[h.key] }).title.length, `${l} ${h.slug} bare`).toBeLessThanOrEqual(SERP_TITLE_MAX);
      }
    }
  });
});

describe("the baked read the React page prints", () => {
  const rd = demandHubReadFrom(H("remote"), 200, answer(18, {}, (i) => (i === 0 ? { title: "Remote </script><script>alert(1)</script>" } : {})))!;
  it("round-trips through the head script, and no row text can close it", () => {
    const html = demandHubBakedScript({ path: "/jobs/remote", state: "indexed", at: TODAY, read: rd });
    expect(html.startsWith(`<script type="application/json" id="${DEMAND_HUB_DATA_ID}">`)).toBe(true);
    expect(html.match(/<\/script>/g)?.length).toBe(1);
    const text = html.replace(/^<script[^>]*>/, "").replace(/<\/script>$/, "");
    expect(parseDemandHubBaked(text, "/jobs/remote")).toEqual({ path: "/jobs/remote", state: "indexed", at: TODAY, read: rd });
  });
  it("is not this page's when it names another address, a state it cannot be, or a printable state with no read", () => {
    const text = (o: unknown) => JSON.stringify(o);
    expect(parseDemandHubBaked(text({ path: "/jobs/part-time", state: "indexed", at: TODAY, read: rd }), "/jobs/remote")).toBeNull();
    expect(parseDemandHubBaked(text({ path: "/jobs/remote", state: "great", at: TODAY, read: rd }), "/jobs/remote")).toBeNull();
    expect(parseDemandHubBaked(text({ path: "/jobs/remote", state: "indexed", at: null, read: null }), "/jobs/remote")).toBeNull();
    expect(parseDemandHubBaked(text({ path: "/jobs/no-degree", state: "unfiltered", at: null, read: null }), "/jobs/no-degree")).toEqual({ path: "/jobs/no-degree", state: "unfiltered", at: null, read: null });
  });
});

describe("the words, in nine locales", () => {
  const holes = (s: string) => [...s.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((m) => m[1]).sort();
  const keys = [
    ...Object.keys(DEMAND_HUB_COMMON_EN).map((k) => `hubs.${k}`),
    ...Object.entries(DEMAND_HUB_EN).flatMap(([hub, words]) => Object.keys(words).map((k) => `hubs.${hub}.${k}`)),
  ];
  it("the main locale says exactly what the module's English says", () => {
    for (const [k, v] of Object.entries(DEMAND_HUB_COMMON_EN)) expect(get(EN.jobsPage, `hubs.${k}`), k).toBe(v);
    for (const h of DEMAND_HUBS) expect(EN.jobsPage.hubs[h.key], h.key).toEqual(DEMAND_HUB_EN[h.key]);
    expect(EN.footer.jobsByType).toBe("Jobs by type");
    for (const l of JOB_HUB_LINKS) expect(get(EN, l.key), l.key).toBe(l.fallback);
  });

  it("states each in every locale with the same placeholders, and translates it", () => {
    const sameInEnglish = new Set(["hubs.secondChance.seoTitle"]);
    for (const l of LOCALES) {
      const loc = localeOf(l);
      for (const k of keys) {
        const v = get(loc.jobsPage, k);
        const e = get(EN.jobsPage, k) as string;
        expect(typeof v, `${l} ${k}`).toBe("string");
        expect(holes(v as string), `${l} ${k}`).toEqual(holes(e));
        if (!l.startsWith("en") && !sameInEnglish.has(k)) expect(v, `${l} ${k} is still English`).not.toBe(e);
      }
      for (const link of JOB_HUB_LINKS) expect(typeof get(loc, link.key), `${l} ${link.key}`).toBe("string");
      expect(typeof loc.footer.jobsByType, l).toBe("string");
    }
  });

  it("the second-chance words say it is about the company, name a background check, and never a forbidden phrase", () => {
    for (const l of LOCALES) {
      const all = JSON.stringify(localeOf(l).jobsPage.hubs).toLowerCase();
      for (const banned of ["felon-friendly", "felon friendly", "hires felons", "guaranteed", "no background check", "verified fair-chance"]) expect(all, `${l}: ${banned}`).not.toContain(banned);
    }
    expect(DEMAND_HUB_EN.secondChance.means).toMatch(/about the company, not any one job/);
    expect(DEMAND_HUB_EN.secondChance.means).toMatch(/background check may still apply/);
    expect(DEMAND_HUB_EN.secondChance.means).toContain("{{checked}}");
  });
});

describe("the budget and the bake", () => {
  const bake = read("scripts/prerender-seo.mjs");
  it("the ceiling stays 750: the hubs' reads come out of round 5's share, which still re-reads every pair within three bakes", () => {
    expect(bake).toMatch(/const BAKE_BOARD_CALL_BUDGET = 750;/);
    expect(FIELD_CITY_READS + DEMAND_HUB_READS).toBe(29);
    expect(DEMAND_HUB_READS).toBeGreaterThanOrEqual(DEMAND_HUBS.length);
    expect(Math.ceil(FIELD_CITY_PAIRS.length / FIELD_CITY_READS)).toBeLessThanOrEqual(3);
    expect(bake).toMatch(/const boardBudget = callBudget\(BAKE_BOARD_CALL_BUDGET - LANDER_OPENINGS_READS - D\.FIELD_CITY_READS - D\.DEMAND_HUB_READS - D\.CITY_PAGE_READS - D\.TOWN_PAGE_READS - D\.CITY_HUB_READS\);/);  // rounds 19-20: the town and city x hub pages too
    expect(bake).toMatch(/const demandHubBudget = callBudget\(D\.DEMAND_HUB_READS\);/);
  });

  it("each read is counted, a 429 stops the rest, an unfiltered answer is recorded, and the cache rides the ledger", () => {
    // Round 18: a 429 earlier in the bake (boardRefusal) stops it too.
    expect(bake).toMatch(/if \(refused \|\| boardRefusal\.by \|\| !demandHubBudget\.take\(\)\) \{ unread\+\+; continue; \}/);
    expect(bake).toMatch(/if \(r\.status === 429\) refused = true;/);
    expect(bake).toMatch(/if \(D\.demandHubAnswerUnfiltered\(hub, r\.status, j\)\) \{ unfiltered\.add\(hub\.path\); continue; \}/);
    expect(bake).toMatch(/demandHubs: demandHubCache,/);
    expect(bake).toMatch(/let demandHubCache = ledgerIn && ledgerIn\.demandHubs/);
  });

  it("writes a hub only once routed, noindex below the bar, with the read handed to React, and no job markup", () => {
    expect(bake).toMatch(/const armedHubs = D\.DEMAND_HUBS\.filter\(\(h\) => D\.demandHubRouteArmed\(appSourceH, h\)/);
    const block = bake.slice(bake.indexOf("const armedHubs"), bake.indexOf("[prerender-seo] demand hubs:"));
    expect(block).toMatch(/\.\.\.\(state === "indexed" \? \{\} : \{ robots: "noindex, follow" \}\)/);
    expect(block).toMatch(/headData: D\.demandHubBakedScript\(\{ path: hub\.path, state,/);
    expect(block).toMatch(/"@type": "CollectionPage"/);
    expect(block).toMatch(/breadcrumbLd\(/);
    expect(block).toMatch(/rel="nofollow"/);
    expect(block).not.toMatch(/JobPosting|postingJsonLd/);
    // The sitemap ratchet leaves the hubs out of its standing count.
    expect(bake).toMatch(/!D\.DEMAND_HUBS\.some\(\(h\) => u\.endsWith\(h\.path\)\)/);
  });

  it("the React page sends the same request and marks noindex only on a definite verdict", () => {
    const tsx = read("src/pages/DemandHubJobs.tsx");
    expect(tsx).toMatch(/invokeJobBoard<unknown>\(\{ body: demandHubBoardBody\(hub\) \}\)/);
    expect(tsx).toMatch(/const noIndex = \(loaded\.state === "read" && state === "thin"\) \|\| loaded\.state === "unfiltered";/);
    expect(tsx).toMatch(/preferBakedHead/);
  });
});
