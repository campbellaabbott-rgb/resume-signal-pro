/**
 * "JOBS IN <CITY>" PAGES (get-found round 16): /jobs/in/<city-st>.
 *
 * Held here:
 *   - the 22 metros (round 5's twelve, same slugs, plus ten counted on 12-31),
 *     the route, the worker mirror, the preload chunk, the strict title budget;
 *   - the two requests are the ones the 12-31 proof reads sent;
 *   - a read is printed only when the board confirmed the place (no ignored
 *     filter, its searched places name the city), and only its rows whose
 *     stated place is one of those places, in the US; field counts only from
 *     the board's own facet answer for the same place and country;
 *   - the bar, the states, the rotation and the ledger cache;
 *   - the baked read round-trips and refuses foreign links;
 *   - the heads fit the strict budget for every city; the words are in 9 locales;
 *   - the call budget: 16 a bake from the posting block's share, ceiling 750;
 *   - the real bake, offline and seeded: indexed pages are in the sitemap,
 *     self-canonical, one H1, dated; a thin, an unconfirmed and an uncounted
 *     city are noindex, off the sitemap and linked from nowhere; the field x
 *     city pages and the demand hubs link only indexed city pages; the crawl
 *     graph stays clean (no orphan, nothing past 3 clicks).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
  CITY_PAGES, CITY_PAGE_EN, CITY_PAGE_METROS, CITY_PAGE_MIN_OPENINGS, CITY_PAGE_MIN_ROWS, CITY_PAGE_READS, CITY_PAGE_READS_PER_CITY, CITY_PAGE_ROUTE,
  CITY_PAGE_SLUGS, cityAnswerUnfiltered, cityRowInState, cityTownNames, cityFieldPairs, cityFieldsFrom, cityPageBakedScript, cityPageFacetBody, cityPageListBody, cityPageOf,
  cityPageRouteArmed, cityPageState, cityReadFrom, cityReadOrder, nextCityCache, parseCityPageBaked, type CityRead,
} from "@/data/city-pages";
import { FIELD_CITY_METROS, FIELD_CITY_PAIRS, parseFieldCityBaked } from "@/data/field-city-landers";
import { parseDemandHubBaked } from "@/data/demand-hubs";
import { cityBoardHead } from "@/lib/seo/board-heads";
import { BOARD_CATEGORY_SLUGS } from "@/lib/job-board-categories";
import { CITY_PAGE_SLUGS as WORKER_CITY_SLUGS, hasRoute } from "../../cloudflare/unknown-path-status/worker.mjs";
import { STRICT_TITLE_MAX, STRICT_TITLE_PATHS } from "../../scripts/seo-head-guard.mjs";
import { routeChunkPrefix } from "../../scripts/prerender-preload.mjs";
import { judgeBake, pageFacts } from "../../scripts/crawl-graph-guard.mjs";
import { FOOTER_CITY_DATA_ID, FOOTER_CITY_MAX, parseFooterCities } from "@/lib/footer-cities";

const ROOT = resolve(__dirname, "../..");
const LOCALES = ["en", "en-GB", "es", "de", "fr", "pt", "nl", "hi", "tl"];
const CHICAGO = cityPageOf("chicago-il")!;
const DALLAS = cityPageOf("dallas-tx")!;

const CHICAGO_SEARCHED = ["Chicago", "Naperville", "Schaumburg"];
const listRow = (i: number, extra: Record<string, unknown> = {}) => ({
  id: `greenhouse:acmehealth:${3000 + i}`, title: `Nurse ${i}`, company: "Acme Health", token: "acmehealth",
  location: i % 2 ? "Naperville, IL" : "Chicago, IL", country: "US", postedAt: "2026-12-30T08:00:00Z", ...extra,
});
const listBody = (jobs: unknown[], extra: Record<string, unknown> = {}) => ({ total: 7766, jobs, locationSearched: CHICAGO_SEARCHED, ...extra });
const sig = (location: string, more: Record<string, unknown> = {}) => JSON.stringify({ q: "", location, country: "US", category: null, ...more });
const facetBody = (cats: Record<string, number>, extra: Record<string, unknown> = {}) => ({ categories: cats, facetSource: "filters", appliedSignature: sig("Chicago, IL"), ...extra });

describe("the metros, the route and the address", () => {
  it("are round 5's twelve with their slugs, then ten more (round 17 adds 36 more), every slug unique and mirrored by the worker", () => {
    expect(CITY_PAGE_METROS).toHaveLength(58);
    expect(CITY_PAGE_METROS.slice(0, 12).map((m) => m.slug)).toEqual(FIELD_CITY_METROS.map((m) => m.slug));
    expect(new Set(CITY_PAGE_SLUGS).size).toBe(58);
    expect([...WORKER_CITY_SLUGS]).toEqual([...CITY_PAGE_SLUGS]);
    for (const m of CITY_PAGE_METROS) {
      expect(m.location).toBe(`${m.city}, ${m.state}`);
      expect(m.slug).toMatch(/^[a-z0-9-]+-[a-z]{2}$/);
      // Springfield stays out; round 17 admitted Washington, Portland and Columbus on reads that search only their own state's spellings.
      expect(m.city).not.toMatch(/^Springfield$/);
    }
  });

  it("is routed by App.tsx to CityJobs, preloads its own chunk, holds the strict title budget and answers 404 for any other city", () => {
    const app = readFileSync(join(ROOT, "src/App.tsx"), "utf8");
    expect(cityPageRouteArmed(app)).toBe(true);
    expect(cityPageRouteArmed(app.replace(`path="${CITY_PAGE_ROUTE}"`, 'path="/jobs/at/:city"'))).toBe(false);
    for (const c of CITY_PAGES) {
      expect(routeChunkPrefix(c.path), c.path).toBe("CityJobs");
      expect(STRICT_TITLE_PATHS.test(c.path), c.path).toBe(true);
      expect(hasRoute(c.path), c.path).toBe(true);
    }
    expect(hasRoute("/jobs/in/gotham-ny")).toBe(false);
    expect(cityPageOf("CHICAGO-IL/")).toBe(CHICAGO);
    expect(cityPageOf("gotham-ny")).toBeNull();
    // No collision with the field x city pages: a different address shape.
    expect(routeChunkPrefix("/jobs/field/healthcare/chicago-il")).toBe("FieldCityJobs");
  });
});

describe("the two requests", () => {
  it("are the ones the 12-31 proof reads sent: US postings at the place, newest first; and the board's field facet for the same place", () => {
    expect(cityPageListBody(CHICAGO)).toEqual({ action: "list", location: "Chicago, IL", country: "US", sort: "newest", limit: 60, includeFacets: false });
    expect(cityPageFacetBody(CHICAGO)).toEqual({ action: "list", facetCounts: true, location: "Chicago, IL", country: "US", limit: 1, includeFacets: false });
  });
});

describe("a read is printed only for the places the board says it searched", () => {
  it("keeps the rows in the searched places and the US, drops the rest, and takes turns between employers", () => {
    const jobs = [
      ...Array.from({ length: 30 }, (_, i) => listRow(i)),
      listRow(90, { location: "Gary, IN" }),
      listRow(91, { country: "CA", location: "Chicago, IL" }),
      listRow(0),
      listRow(92, { title: "  " }),
      ...Array.from({ length: 4 }, (_, i) => listRow(100 + i, { company: "Other Co", token: "otherco", id: `lever:otherco:${i}` })),
      listRow(200, { company: "Staffco", token: "staffco", id: "lever:staffco:1", agency: true }),
      listRow(201, { company: "Staffco", token: "staffco", id: "lever:staffco:2", agency: true }),
    ];
    const read = cityReadFrom(CHICAGO, 200, listBody(jobs), { status: 200, body: facetBody({ healthcare: 1210, operations: 1036, other: 2000, sales: 9 }), on: "2026-12-31" })!;
    expect(read.total).toBe(7766);
    expect(read.atLeast).toBe(false);
    expect(read.sampled).toBe(36);
    expect(read.rows).toHaveLength(25);
    expect(read.rows.some((r) => r.place === "Gary, IN")).toBe(false);
    expect(read.rows.some((r) => r.id === "greenhouse:acmehealth:3091")).toBe(false);
    // Turns: the second row is the next employer's newest.
    expect(read.rows[1].company).toBe("Other Co");
    expect(read.towns).toEqual(["Naperville", "Schaumburg"]);
    // An agency's rows are printed but never counted as an employer's.
    expect(read.employers).toEqual([{ token: "acmehealth", name: "Acme Health", n: 30 }, { token: "otherco", name: "Other Co", n: 4 }]);
    // "other" and a field under 10 are not listed.
    expect(read.fields).toEqual([{ slug: "healthcare", n: 1210 }, { slug: "operations", n: 1036 }]);
    expect(read.fieldsOn).toBe("2026-12-31");
  });

  it("a bare searched name never admits a namesake in another state, and a row with no posting page is not printed (review M1, L4)", () => {
    const denver = cityPageOf("denver-co")!;
    const body = { total: 4422, locationSearched: ["Denver", "Boulder", "Lone Tree"], jobs: [
      listRow(1, { location: "Boulder City, NV" }), listRow(2, { location: "Lone Tree, Iowa" }), listRow(3, { location: "Denver, NC" }),
      listRow(4, { location: "Boulder, CO" }), listRow(5, { location: "Denver, Colorado, United States" }), listRow(6, { location: "CO - Denver" }), listRow(7, { location: "Denver" }),
      listRow(8, { location: "Denver, CO", id: "not-a-posting-id" }),
    ] };
    const read = cityReadFrom(denver, 200, body, null, (id) => (id.split(":").length === 3 ? `/jobs/posting/${id.replace(/:/g, "/")}` : null))!;
    expect(read.rows.map((r) => r.place).sort()).toEqual(["Boulder, CO", "CO - Denver", "Denver", "Denver, Colorado, United States"]);
    expect(cityRowInState("Brooklyn, New York", "NY")).toBe(true);
    expect(cityRowInState("TX - Dallas", "TX")).toBe(true);
    expect(cityRowInState("Winston-Salem, NC", "NC")).toBe(true);
    expect(cityRowInState("Charlotte, MI", "NC")).toBe(false);
    // Review 2: a multi-place row keeps every metro it names; a lower-case word is not a state.
    expect(cityRowInState("San Francisco, California; Seattle, Washington", "CA")).toBe(true);
    expect(cityRowInState("Austin, TX or Denver, CO", "CO")).toBe(true);
    expect(cityRowInState("Boston (Co-op)", "MA")).toBe(true);
  });

  it("confirms a city only by its whole name, and names each nearby town once (review L8, L6)", () => {
    const charlotte = cityPageOf("charlotte-nc")!;
    const jobs = [listRow(1, { location: "Charlotte, NC" })];
    expect(cityAnswerUnfiltered(charlotte, 200, { total: 9, jobs, locationSearched: ["Charlottesville"] })).toBe(true);
    expect(cityAnswerUnfiltered(charlotte, 200, { total: 9, jobs, locationSearched: ["NC - Charlotte", "Charlotte, NC"] })).toBe(false);
    expect(cityAnswerUnfiltered(charlotte, 200, { total: 9, jobs, locationSearched: ["Charlotte (NC)"] })).toBe(false);
    expect(cityTownNames(["Round Rock", "Bastrop, TX", "Bastrop, Texas", "TX - Bastrop", "Winston-Salem", "Highlands Ranch"])).toEqual(["Round Rock", "Bastrop", "Winston-Salem", "Highlands Ranch"]);
  });

  it("an ignored filter, or searched places that do not name the city, is unfiltered: no read", () => {
    const jobs = Array.from({ length: 30 }, (_, i) => listRow(i));
    for (const body of [listBody(jobs, { ignoredFilters: ["location"] }), listBody(jobs, { locationSearched: ["Evanston"] }), listBody(jobs, { locationSearched: undefined })]) {
      expect(cityReadFrom(CHICAGO, 200, body)).toBeNull();
      expect(cityAnswerUnfiltered(CHICAGO, 200, body)).toBe(true);
    }
    expect(cityAnswerUnfiltered(CHICAGO, 200, listBody(jobs))).toBe(false);
    expect(cityAnswerUnfiltered(CHICAGO, 429, listBody(jobs, { ignoredFilters: ["location"] }))).toBe(false);
  });

  it("a capped count is a floor; a withheld count, a refusal or no rows is no read", () => {
    const jobs = Array.from({ length: 30 }, (_, i) => listRow(i));
    expect(cityReadFrom(CHICAGO, 200, listBody(jobs, { total: 10000, countCapped: true }))).toMatchObject({ total: 10000, atLeast: true });
    expect(cityReadFrom(CHICAGO, 200, listBody(jobs, { total: null, countUnavailable: true }))).toBeNull();
    expect(cityReadFrom(CHICAGO, 429, listBody(jobs))).toBeNull();
    expect(cityReadFrom(CHICAGO, 200, { total: 5, locationSearched: CHICAGO_SEARCHED })).toBeNull();
  });

  it("field counts only from the board's own filter facet for this place and country, uncapped", () => {
    const cats = { healthcare: 500 };
    expect(cityFieldsFrom(CHICAGO, 200, facetBody(cats))).toEqual([{ slug: "healthcare", n: 500 }]);
    expect(cityFieldsFrom(CHICAGO, 200, facetBody(cats, { appliedSignature: sig("Dallas, TX") }))).toBeNull();
    expect(cityFieldsFrom(CHICAGO, 200, facetBody(cats, { appliedSignature: JSON.stringify({ location: "Chicago, IL", country: null }) }))).toBeNull();
    expect(cityFieldsFrom(CHICAGO, 200, facetBody(cats, { appliedSignature: sig("Chicago, IL", { category: "healthcare" }) }))).toBeNull();
    expect(cityFieldsFrom(CHICAGO, 200, facetBody(cats, { countCapped: true }))).toBeNull();
    expect(cityFieldsFrom(CHICAGO, 200, facetBody(cats, { facetSource: "withheld" }))).toBeNull();
    expect(cityFieldsFrom(CHICAGO, 200, facetBody(cats, { ignoredFilters: ["country"] }))).toBeNull();
    expect(cityFieldsFrom(CHICAGO, 500, facetBody(cats))).toBeNull();
    const many = Object.fromEntries(BOARD_CATEGORY_SLUGS.map((s, i) => [s, 100 + i]));
    expect(cityFieldsFrom(CHICAGO, 200, facetBody(many))).toHaveLength(8);
    // A read whose facet failed still prints, with no field counts.
    const read = cityReadFrom(CHICAGO, 200, listBody(Array.from({ length: 30 }, (_, i) => listRow(i))), { status: 200, body: facetBody(cats, { countCapped: true }), on: "2026-12-31" })!;
    expect(read.fields).toBeNull();
    expect(read.fieldsOn).toBeNull();
  });
});

const entry = (total: number, rows: number, at: string, more: Record<string, unknown> = {}) => ({
  at, total, atLeast: false, rows: Array.from({ length: rows }, (_, i) => ({ id: `x:y:${i}`, title: "t", company: "c", token: "y", place: "Chicago, IL", postedOn: null })),
  towns: [], employers: [], sampled: rows, fields: null, fieldsOn: null, ...more,
});

describe("the bar, the states and the rotation", () => {
  it("indexes only at least 500 openings and 20 printed rows within 7 days", () => {
    const today = "2026-12-31";
    expect([CITY_PAGE_MIN_OPENINGS, CITY_PAGE_MIN_ROWS]).toEqual([500, 20]);
    expect(cityPageState(entry(500, 20, today), today)).toBe("indexed");
    expect(cityPageState(entry(499, 25, today), today)).toBe("thin");
    expect(cityPageState(entry(5000, 19, today), today)).toBe("thin");
    expect(cityPageState(entry(5000, 25, "2026-12-23"), today)).toBe("stale");
    expect(cityPageState(entry(5000, 25, "2026-12-24"), today)).toBe("indexed");
    expect(cityPageState(null, today)).toBe("uncounted");
    expect(cityPageState({ triedAt: today }, today)).toBe("uncounted");
    expect(cityPageState({ ...entry(5000, 25, "2026-12-30"), unfilteredAt: today }, today)).toBe("unfiltered");
    expect(cityPageState({ ...entry(5000, 25, today), unfilteredAt: "2026-12-30" }, today)).toBe("indexed");
  });

  it("reads 20 cities a bake (round 17), never asked first, then the longest since asked; all 58 within three bakes", () => {
    expect(CITY_PAGE_READS / CITY_PAGE_READS_PER_CITY).toBe(20);
    const seen = new Set<string>();
    let cache: Record<string, unknown> = {};
    for (const day of ["2026-12-29", "2026-12-30", "2026-12-31"]) {
      const order = cityReadOrder(cache as never);
      expect(order).toHaveLength(20);
      const reads = new Map<string, CityRead>(order.map((c) => [c.path, entry(1000, 25, day) as unknown as CityRead]));
      order.forEach((c) => seen.add(c.path));
      cache = nextCityCache(cache as never, reads, day);
    }
    expect(seen.size).toBe(58);
    // An ask with no count waits behind the rest.
    const tried = nextCityCache(cache as never, new Map(), "2026-12-31", new Set([CHICAGO.path]));
    expect(cityReadOrder(tried).map((c) => c.path)).not.toContain(CHICAGO.path);
  });

  it("carries the prior field counts with their own day when a fresh read has none, drops a stale read, and an unconfirmed answer replaces a read", () => {
    const prior = { [CHICAGO.path]: entry(7000, 25, "2026-12-28", { fields: [{ slug: "healthcare", n: 1200 }], fieldsOn: "2026-12-28" }), [DALLAS.path]: entry(3000, 25, "2026-12-20") };
    const fresh = entry(7766, 25, "x") as unknown as CityRead;
    const next = nextCityCache(prior as never, new Map([[CHICAGO.path, { ...fresh, fields: null, fieldsOn: null }]]), "2026-12-31");
    expect(next[CHICAGO.path]).toMatchObject({ at: "2026-12-31", total: 7766, fields: [{ slug: "healthcare", n: 1200 }], fieldsOn: "2026-12-28" });
    expect(next[DALLAS.path]).toBeUndefined();
    const unf = nextCityCache(prior as never, new Map(), "2026-12-31", new Set(), new Set([CHICAGO.path]));
    expect(unf[CHICAGO.path]).toEqual({ unfilteredAt: "2026-12-31" });
    expect(cityPageState(unf[CHICAGO.path], "2026-12-31")).toBe("unfiltered");
  });
});

describe("the baked read", () => {
  it("round-trips, cannot close its script, and keeps only this city's pairs, other city pages and employer board links", () => {
    const read = cityReadFrom(CHICAGO, 200, listBody(Array.from({ length: 30 }, (_, i) => listRow(i, i === 0 ? { title: "Nurse </script><b>x" } : {}))), { status: 200, body: facetBody({ healthcare: 1210 }), on: "2026-12-31" })!;
    const html = cityPageBakedScript({
      path: CHICAGO.path, state: "indexed", at: "2026-12-31", read,
      pairs: ["/jobs/field/healthcare/chicago-il", "/jobs/field/healthcare/dallas-tx", "/evil"],
      cities: ["/jobs/in/dallas-tx", CHICAGO.path, "/jobs/in/gotham-ny"],
      employers: [{ name: "Acme Health", n: 30, href: "/jobs/company/acmehealth", follow: true }, { name: "Dotted", n: 3, href: "/jobs/company/acme.io/", follow: true }, { name: "X", n: 2, href: "https://evil.example/", follow: true }, { name: "Y", n: 2, href: "/jobs?company=yco", follow: false }],
    });
    expect(html).not.toContain("</script><b>");
    const text = /<script[^>]*>([\s\S]*)<\/script>/.exec(html)![1];
    const b = parseCityPageBaked(text, CHICAGO.path)!;
    expect(b.read!.rows[0].title).toBe("Nurse </script><b>x");
    expect(b.read!.fields).toEqual([{ slug: "healthcare", n: 1210 }]);
    expect(b.pairs).toEqual(["/jobs/field/healthcare/chicago-il"]);
    expect(b.cities).toEqual(["/jobs/in/dallas-tx"]);
    // A dotted token's company page keeps the slash the host needs (review M2).
    expect(b.employers.map((e) => e.href)).toEqual(["/jobs/company/acmehealth", "/jobs/company/acme.io/", "/jobs?company=yco"]);
    expect(parseCityPageBaked(text, DALLAS.path)).toBeNull();
    expect(parseCityPageBaked("{", CHICAGO.path)).toBeNull();
  });
});

describe("the heads", () => {
  const enT = (_k: string, d: string, vars: Record<string, unknown> = {}) => d.replace(/\{\{\s*(\w+)\s*\}\}/g, (a, k) => (vars[k] !== undefined && vars[k] !== null ? String(vars[k]) : a));
  it("fit the strict title budget and the description budget for every city, with and without a count", () => {
    for (const c of CITY_PAGES) {
      const place = `${c.metro.city}, ${c.metro.state}`;
      for (const o of [{}, { n: "10,000+", exact: "10,000+", countsDay: "counted 2026-12-31", fields: ["Healthcare & Clinical", "Operations & Logistics"] }, { n: "700+", exact: "723", countsDay: "counted 2026-12-31", fields: ["Operations & Logistics"] }]) {
        const h = cityBoardHead({ place, t: enT, defaults: CITY_PAGE_EN, ...o });
        expect(h.title.length, `${c.path} ${h.title}`).toBeLessThanOrEqual(STRICT_TITLE_MAX);
        expect(h.title).toContain(place);
        expect(h.description.length, `${c.path} ${h.description}`).toBeLessThanOrEqual(160);
        expect(h.description.length).toBeGreaterThanOrEqual(50);
        if ("exact" in o) expect(h.description).toContain(String(o.exact));
      }
    }
    expect(cityBoardHead({ place: "Chicago, IL", t: enT, defaults: CITY_PAGE_EN, n: "7,600+" }).title).toBe("7,600+ Jobs in Chicago, IL");
  });
});

describe("the words, in nine languages", () => {
  const strings = (lang: string) => JSON.parse(readFileSync(join(ROOT, "src/i18n/locales", `${lang}.json`), "utf8")).jobsPage.cityPage as Record<string, string>;
  const ph = (s: string) => [...s.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort().join();
  it("the main locale is the module's English, and every language has every key with the same placeholders", () => {
    expect(strings("en")).toEqual({ ...CITY_PAGE_EN });
    for (const lang of LOCALES) {
      const s = strings(lang);
      expect(Object.keys(s).sort(), lang).toEqual(Object.keys(CITY_PAGE_EN).sort());
      for (const [k, v] of Object.entries(CITY_PAGE_EN)) {
        expect(typeof s[k], `${lang}.${k}`).toBe("string");
        expect(ph(s[k]), `${lang}.${k}`).toBe(ph(v));
        expect(s[k], `${lang}.${k}`).not.toMatch(/usajobs|gemini|copilot|perplexity/i);
      }
      if (!lang.startsWith("en")) expect(s.countLine, lang).not.toBe(CITY_PAGE_EN.countLine);
    }
  });
});

describe("the call budget", () => {
  it("is 40 a bake (round 17), its own counted share, under the unchanged 750, read before any posting page is written", () => {
    const bake = readFileSync(join(ROOT, "scripts/prerender-seo.mjs"), "utf8");
    expect(bake).toMatch(/const BAKE_BOARD_CALL_BUDGET = 750;/);
    expect(bake).toMatch(/const cityPageBudget = callBudget\(D\.CITY_PAGE_READS\);/);
    const at = bake.indexOf("const askBoard = async (body) => {");
    expect(at).toBeGreaterThan(0);
    const fn = bake.slice(at, bake.indexOf("};", at));
    expect(fn).toMatch(/if \(refused \|\| boardRefusal\.by \|\| !cityPageBudget\.take\(\)\) return null;[\s\S]*fetch\(/);
    expect(fn).toMatch(/"x-rb-budget": "build"/);
    expect(bake.indexOf("const cityPageRun = await")).toBeLessThan(bake.indexOf("const lander = landerFor(job.token);"));
  });
});

// ---- The real bake, offline, seeded ----

const fixtureRows = (n: number, place = "Chicago, IL") => Array.from({ length: n }, (_, i) => ({ id: `greenhouse:acme3:${700300 + i}`, title: `Fixture opening ${i}`, company: "Acme Fixture", token: "acme3", place, postedOn: "2026-12-29" }));
let OUT = "";
let LOG = "";
let TODAY = "";
const THIN = "/jobs/in/detroit-mi";
const UNFILTERED = "/jobs/in/raleigh-nc";
const UNCOUNTED = "/jobs/in/minneapolis-mn";
const OFF = [THIN, UNFILTERED, UNCOUNTED];
const dist = (p: string) => join(OUT, "dist", p);
const htmlOf = (path: string) => readFileSync(dist(`${path.replace(/^\//, "")}.html`), "utf8");
const robotsOf = (path: string) => htmlOf(path).match(/<meta name="robots" content="([^"]*)"/)?.[1] ?? "";

beforeAll(() => {
  OUT = mkdtempSync(join(tmpdir(), "city-pages-"));
  mkdirSync(join(OUT, "dist"), { recursive: true });
  copyFileSync(join(ROOT, "index.html"), join(OUT, "dist", "index.html"));
  TODAY = new Date().toISOString().slice(0, 10);
  const fieldCities: Record<string, unknown> = {};
  for (const p of FIELD_CITY_PAIRS) fieldCities[p.path] = p.field === "design" ? { at: TODAY, total: 20, rows: fixtureRows(10), towns: [] } : { at: TODAY, total: 300, rows: fixtureRows(20), towns: [] };
  const demandHubs = Object.fromEntries(["/jobs/remote", "/jobs/entry-level", "/jobs/part-time", "/jobs/second-chance"].map((h) => [h, { at: TODAY, total: 10000, atLeast: true, rows: fixtureRows(25), coverage: null, coverageOn: null }]));
  const cityPages: Record<string, unknown> = {};
  for (const c of CITY_PAGES) {
    if (c.path === UNCOUNTED) continue;
    if (c.path === UNFILTERED) { cityPages[c.path] = { unfilteredAt: TODAY }; continue; }
    const place = `${c.metro.city}, ${c.metro.state}`;
    cityPages[c.path] = {
      at: TODAY, total: c.path === THIN ? 300 : 2000, atLeast: false, rows: fixtureRows(25, place), towns: c.path === CHICAGO.path ? ["Naperville"] : [],
      // Round 17: where the rows are (Chicago only: the others were searched alone).
      places: c.path === CHICAGO.path ? [{ name: "Chicago", n: 40 }, { name: "Naperville", n: 12 }] : [],
      employers: [{ token: "acme3", name: "Acme Fixture", n: 25 }], sampled: 60,
      fields: [{ slug: "healthcare", n: 600 }, { slug: "sales", n: 300 }, { slug: "design", n: 40 }], fieldsOn: TODAY,
    };
  }
  const committed = JSON.parse(readFileSync(join(ROOT, "public/prerender-ledger.json"), "utf8"));
  writeFileSync(join(OUT, "ledger-in.json"), JSON.stringify({ ...committed, fieldCities, demandHubs, cityPages }));
  LOG = execFileSync("node", [join(ROOT, "scripts/prerender-seo.mjs")], {
    cwd: ROOT,
    env: { ...process.env, PRERENDER_OUT: OUT, PRERENDER_OFFLINE: "1", PRERENDER_LEDGER_IN: join(OUT, "ledger-in.json"), VITE_SUPABASE_URL: "", VITE_SUPABASE_PUBLISHABLE_KEY: "" },
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    maxBuffer: 64 * 1024 * 1024,
  });
}, 300_000);
afterAll(() => {
  if (OUT && OUT.startsWith(tmpdir())) rmSync(OUT, { recursive: true, force: true });
});

describe("the offline bake, seeded", () => {
  it("wrote every city page in the state its read put it in, and made no read offline", () => {
    expect(LOG).toMatch(/city pages: 58 written, 55 indexed \(at least 500 openings and 20 rows\), 1 below the bar, 0 stale, 1 never counted, 1 place not confirmed \(noindex, off the sitemap\); read 0 of 0 asked in 0 board call\(s\) of 40/);
    for (const c of CITY_PAGES) expect(robotsOf(c.path), c.path).toBe(OFF.includes(c.path) ? "noindex, follow" : "index, follow");
  });

  it("an indexed city page: one H1, a dated count, self-canonical, in the sitemap daily, its trail in markup, and the links the bake chose", () => {
    const html = htmlOf(CHICAGO.path);
    expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
    expect(html).toContain("<h1>Jobs in Chicago, IL</h1>");
    expect(html).toContain(`2,000 live openings in Chicago, IL, counted ${TODAY}.`);
    expect(html).toContain("Naperville");
    // Round 17: where the newest rows are, by the towns the board searched with the city.
    expect(html).toContain("<h2>Where the newest 60 openings are</h2>");
    expect(html).toContain("<li>Chicago: 40</li><li>Naperville: 12</li>");
    expect(htmlOf("/jobs/in/dallas-tx")).not.toContain("Where the newest");
    expect(html).toMatch(/<link rel="canonical" href="https:\/\/resumebooster\.work\/jobs\/in\/chicago-il"/);
    expect(html).toMatch(/<title>[^<]*Jobs in Chicago, IL[^<]*<\/title>/);
    const sm = readFileSync(dist("sitemap.xml"), "utf8");
    expect(sm).toMatch(/<loc>https:\/\/resumebooster\.work\/jobs\/in\/chicago-il<\/loc>[\s\S]{0,200}<changefreq>daily<\/changefreq>/);
    for (const p of OFF) expect(sm, p).not.toContain(`${p}<`);
    expect(html).toMatch(/"@type":"CollectionPage"/);
    expect(html).toMatch(/"@type":"BreadcrumbList"/);
    // Fields: healthcare links its own indexed page in the city; design's pair is under its bar, so the live board.
    expect(html).toContain('<a href="/jobs/field/healthcare/chicago-il">Healthcare &amp; Clinical: 600</a>');
    expect(html).not.toContain('href="/jobs/field/design/chicago-il"');
    expect(html).toMatch(/<a href="\/jobs\?[^"]*category=design[^"]*">Design: 40<\/a>/);
    expect(html).toContain("Employers with the most of the newest 60 openings");
    expect(html).toMatch(/<a href="\/jobs\?company=acme3" rel="nofollow">Acme Fixture: 25 of them<\/a>/);
    expect(html).toContain("The newest 25, taking turns between employers");
    expect(html).toMatch(/<li><a href="\/jobs\/posting\/greenhouse\/acme3\/700300" rel="nofollow">Fixture opening 0<\/a>/);
    expect(html).toContain('<a href="/jobs/in/dallas-tx">Jobs in Dallas, TX</a>');
    for (const p of OFF) expect(html, p).not.toContain(`href="${p}"`);
    const script = /<script type="application\/json" id="rb-city-page-read">([\s\S]*?)<\/script>/.exec(html)![1];
    const b = parseCityPageBaked(script, CHICAGO.path)!;
    expect(b.state).toBe("indexed");
    expect(b.read!.total).toBe(2000);
    expect(b.read!.places).toEqual([{ name: "Chicago", n: 40 }, { name: "Naperville", n: 12 }]);
    expect(b.pairs).toEqual(cityFieldPairs(CHICAGO).filter((p) => p.field !== "design").map((p) => p.path));
    expect(b.cities).toHaveLength(54);
    expect(b.employers).toEqual([{ name: "Acme Fixture", n: 25, href: "/jobs?company=acme3", follow: false }]);
  });

  it("a new metro (no field x city pages) links its fields to the live board", () => {
    const html = htmlOf("/jobs/in/nashville-tn");
    expect(html).not.toContain('href="/jobs/field/healthcare/nashville');
    expect(html).toMatch(/<a href="\/jobs\?[^"]*category=healthcare[^"]*">Healthcare &amp; Clinical: 600<\/a>/);
  });

  it("a thin, an unconfirmed and an uncounted city keep their own file, noindex, and print nothing they cannot stand behind", () => {
    expect(htmlOf(THIN)).toContain("Openings matching Detroit, MI when this page was counted");
    expect(htmlOf(UNFILTERED)).toContain("The board did not confirm it searched Raleigh, NC");
    expect(htmlOf(UNFILTERED)).not.toMatch(/rel="nofollow">Fixture opening/);
    expect(htmlOf(UNCOUNTED)).toContain("have not been counted recently");
    for (const p of OFF) expect(htmlOf(p), p).not.toContain('"@type":"CollectionPage"');
  });

  it("the field x city pages and the demand hubs link only indexed city pages, as their baked reads say", () => {
    const pair = htmlOf("/jobs/field/healthcare/chicago-il");
    expect(pair).toContain('<a href="/jobs/in/chicago-il">All jobs in Chicago, IL</a>');
    const pairRead = parseFieldCityBaked(/<script type="application\/json" id="rb-field-city-read">([\s\S]*?)<\/script>/.exec(pair)![1], "/jobs/field/healthcare/chicago-il")!;
    expect(pairRead.city).toBe("/jobs/in/chicago-il");
    const hub = htmlOf("/jobs/remote");
    expect(hub).toContain("<h2>Jobs by city</h2>");
    expect(hub).toContain('<a href="/jobs/in/nashville-tn">Jobs in Nashville, TN</a>');
    for (const p of OFF) expect(hub, p).not.toContain(`href="${p}"`);
    const hubRead = parseDemandHubBaked(/<script type="application\/json" id="rb-demand-hub-read">([\s\S]*?)<\/script>/.exec(hub)![1], "/jobs/remote")!;
    expect(hubRead.cities).toHaveLength(55);
  });

  it("the crawl graph is clean: no orphan, nothing past 3 clicks, no link to a noindex page; every indexed city page is reached", () => {
    const v = judgeBake(join(OUT, "dist"));
    expect(v.failures).toEqual([]);
    for (const c of CITY_PAGES.filter((x) => !OFF.includes(x.path))) expect(v.depth.get(c.path), c.path).toBeLessThanOrEqual(3);
    for (const p of OFF) expect(v.inlinks.get(p)?.size ?? 0, p).toBe(0);
  });

  // Round 18: the footer's "Jobs by city" row and the field pages' city list.
  const footerOf = (html: string) => /<footer[\s\S]*?<\/footer>/.exec(html)![0];
  const footerCityHrefs = (html: string) => [...footerOf(html).matchAll(/<a href="(\/jobs\/in\/[^"]+)"/g)].map((m) => m[1]);
  const headCities = (html: string) => parseFooterCities(new RegExp(`<script type="application/json" id="${FOOTER_CITY_DATA_ID}">([\\s\\S]*?)</script>`).exec(html)?.[1]);
  it("every page's footer links the indexed city pages, the first FOOTER_CITY_MAX, never a noindex one, and its head carries the same row for the app (round 18)", () => {
    const indexed = CITY_PAGES.filter((c) => !OFF.includes(c.path)).map((c) => c.path);
    const want = indexed.slice(0, FOOTER_CITY_MAX);
    expect(FOOTER_CITY_MAX).toBe(15);
    for (const path of ["/jobs", "/jobs/remote", "/jobs/field/healthcare", CHICAGO.path, "/companies", "/resume-checker"]) {
      const html = htmlOf(path);
      expect(footerCityHrefs(html), path).toEqual(want);
      expect(footerOf(html), path).toContain('<nav aria-label="Jobs by city"');
      expect(footerOf(html), path).toContain('<a href="/jobs/in/chicago-il" class="hover:text-foreground">Chicago, IL</a>');
      for (const p of OFF) expect(footerOf(html), p).not.toContain(`href="${p}"`);
      // The head's row is the footer's row, label for label: what the app renders over it.
      expect(headCities(html).map((c) => c.to), path).toEqual(want);
      expect(headCities(html)[0], path).toEqual({ to: "/jobs/in/new-york-ny", label: "New York, NY" });
    }
    // The fallback shell (every address the app serves without a baked file) carries the row too.
    const shell = readFileSync(dist("index.html"), "utf8");
    expect(headCities(shell).map((c) => c.to)).toEqual(want);
    // A translated page's footer names the row in its own language.
    const fr = readFileSync(dist("fr/normes-cv/france.html"), "utf8");
    const frLoc = JSON.parse(readFileSync(join(ROOT, "src/i18n/locales/fr.json"), "utf8"));
    expect(footerOf(fr)).toContain(`<span>${frLoc.footer.jobsByCity}</span>`);
  });

  it("every field page lists every indexed city page, and none that is noindex (round 18)", () => {
    const indexed = CITY_PAGES.filter((c) => !OFF.includes(c.path));
    for (const slug of BOARD_CATEGORY_SLUGS) {
      const html = htmlOf(`/jobs/field/${slug}`);
      const main = /<main[\s\S]*?<\/main>/.exec(html)![0];
      expect(main, slug).toContain("<h2>Jobs by city</h2>");
      for (const c of indexed) expect(main, `${slug} ${c.path}`).toContain(`<a href="${c.path}">Jobs in ${c.metro.city}, ${c.metro.state}</a>`);
      for (const p of OFF) expect(html, `${slug} ${p}`).not.toContain(`href="${p}"`);
    }
  });

  it("no page carries more followed links than its ceiling with the city rows added (round 18)", () => {
    const v = judgeBake(join(OUT, "dist"));
    expect(v.failures.filter((f: string) => /followed links/.test(f)), "pages over the link ceiling").toEqual([]);
    const field = pageFacts(htmlOf("/jobs/field/healthcare"));
    expect(field.followed.size).toBeLessThanOrEqual(250);
  });

  it("carries the city reads in the ledger it writes", () => {
    const ledger = JSON.parse(readFileSync(dist("prerender-ledger.json"), "utf8"));
    expect(Object.keys(ledger.cityPages).sort()).toEqual(CITY_PAGES.filter((c) => c.path !== UNCOUNTED).map((c) => c.path).sort());
    expect(ledger.cityPages[UNFILTERED]).toEqual({ unfilteredAt: TODAY });
  });
});
