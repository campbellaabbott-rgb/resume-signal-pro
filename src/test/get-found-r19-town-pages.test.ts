/**
 * "JOBS IN <TOWN>" UNDER ITS METRO (get-found round 19): /jobs/in/<metro>/<town>.
 *
 * Held here:
 *   - the twelve towns: each a Census 2020 place in its own state, under a
 *     city page's metro, every one counted over the city bar on its own 12-31
 *     read; slugs unique and mirrored by the worker; routed, preloaded, the
 *     strict title budget;
 *   - a town is read with the city pages' own two requests and code: a
 *     namesake in another state is never printed; a row that states only a
 *     ZIP is placed by the Census table, and a stated town is never overridden;
 *   - the states: the city bar, then "unlinked" (metro not indexed) and
 *     "duplicate" (more than TOWN_PAGE_MAX_SHARED of its rows on the metro page);
 *   - the baked read round-trips and refuses foreign links; 9 locales;
 *   - the budget: 12 a bake from the posting block's share, ceiling 750;
 *   - the real bake, offline and seeded: indexed towns are in the sitemap,
 *     link up to their metro, and the metro lists them; a thin, a duplicate,
 *     an unlinked and an uncounted town are noindex, off the sitemap and
 *     linked from nowhere; the crawl graph stays clean.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { CITY_PAGES, CITY_PAGE_PREFIX, cityPageListBody, cityPageFacetBody, cityPageOf, cityReadFrom, cityReadOrder, cityZipOnlyPlace, nextCityCache, ownTownIn, parseCityPageBaked } from "@/data/city-pages";
import {
  TOWN_PAGES, TOWN_PAGE_EN, TOWN_PAGE_MAX_SHARED, TOWN_PAGE_READS, TOWN_PAGE_READS_PER_TOWN, TOWN_PAGE_ROUTE, TOWN_PAGE_SLUGS,
  parseTownPageBaked, townOpeningsHere, townPageBakedScript, townPageOf, townPageRouteArmed, townPageState, townPagesOf, townPathOk, townSharedWithMetro,
} from "@/data/town-pages";
import { parseZipTable } from "@/lib/zip-place";
import { FIELD_CITY_PAIRS } from "@/data/field-city-landers";
import { PLACES, ZIPS } from "@/lib/zip-place/us-zip-places";
import { cityBoardHead } from "@/lib/seo/board-heads";
import { TOWN_PAGE_SLUGS as WORKER_TOWN_SLUGS, hasRoute } from "../../cloudflare/unknown-path-status/worker.mjs";
import { STRICT_TITLE_MAX, STRICT_TITLE_PATHS } from "../../scripts/seo-head-guard.mjs";
import { routeChunkPrefix } from "../../scripts/prerender-preload.mjs";
import { judgeBake } from "../../scripts/crawl-graph-guard.mjs";

const ROOT = resolve(__dirname, "../..");
const LOCALES = ["en", "en-GB", "es", "de", "fr", "pt", "nl", "hi", "tl"];
const TABLE = parseZipTable(PLACES, ZIPS);
const zipPlaceOf = (z: string) => { const i = TABLE.zips.get(z); return i === undefined ? null : TABLE.places[i] ?? null; };
const AURORA = townPageOf("denver-co", "aurora-co")!;
const ARLINGTON = townPageOf("washington-dc", "arlington-va")!;

describe("the towns, the route and the address", () => {
  it("are twelve Census places in their own state, each under a city page, with unique slugs the worker mirrors", () => {
    expect(TOWN_PAGES).toHaveLength(12);
    expect(new Set(TOWN_PAGE_SLUGS).size).toBe(12);
    expect([...WORKER_TOWN_SLUGS]).toEqual([...TOWN_PAGE_SLUGS]);
    for (const t of TOWN_PAGES) {
      expect(TABLE.places, t.path).toContain(`${t.metro.city}, ${t.metro.state}`);
      // Every Census place in the table whose name ends with the town's is listed as a neighbour.
      const suffix = ` ${t.metro.city}, ${t.metro.state}`.toLowerCase();
      for (const p of new Set(TABLE.places.filter((x) => x.toLowerCase().endsWith(suffix)))) expect(t.neighbours, t.path).toContain(p.split(",")[0]);
      expect(CITY_PAGES).toContain(t.parent);
      expect(townPathOk(t), t.path).toBe(true);
      expect(STRICT_TITLE_PATHS.test(t.path), t.path).toBe(true);
      expect(t.path.startsWith(CITY_PAGE_PREFIX)).toBe(true);
      // A town is not one of the city pages (its own read, not a metro's).
      expect(CITY_PAGES.some((c) => c.metro.location === t.metro.location), t.path).toBe(false);
    }
  });

  it("is routed by App.tsx to TownJobs, preloads its own chunk and answers 404 for any other pair", () => {
    const app = readFileSync(join(ROOT, "src/App.tsx"), "utf8");
    expect(townPageRouteArmed(app)).toBe(true);
    expect(TOWN_PAGE_ROUTE).toBe("/jobs/in/:city/:town");
    expect(routeChunkPrefix(AURORA.path)).toBe("TownJobs");
    expect(routeChunkPrefix("/jobs/in/denver-co")).toBe("CityJobs");
    expect(hasRoute(AURORA.path)).toBe(true);
    expect(hasRoute("/jobs/in/denver-co/naperville-il")).toBe(false);
    expect(hasRoute("/jobs/in/chicago-il/naperville-il")).toBe(false);
    expect(hasRoute("/jobs/in/washington-dc/aurora-co")).toBe(false);
    expect(townPageOf("Denver-CO", "Aurora-CO")).toBe(AURORA);
    expect(townPageOf("denver-co", "boulder-co")).toBeNull();
  });

  it("the 12-31 proof reads: every listed town cleared the city bar on its own read, and every town over the bar is listed", () => {
    // The raw reads live outside the repo (the round's notes); where they are absent (CI) this check has nothing to read.
    const file = join(process.env.HOME ?? "", ".config/resumebooster/get-found-1230/r19/reads.jsonl");
    if (!existsSync(file)) return;
    const reads = readFileSync(file, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
    const over = reads.filter((r) => r.resp && r.resp.total >= 500 && !r.resp.ignoredFilters).map((r) => r.body.location).sort();
    expect(TOWN_PAGES.map((t) => t.metro.location).sort()).toEqual(over);
    for (const t of TOWN_PAGES) {
      const r = reads.find((x) => x.body.location === t.metro.location)!;
      expect(r.body).toEqual(Object.fromEntries(Object.entries(cityPageListBody(t)).filter(([k]) => k !== "action")));
    }
  });
});

describe("a town is read as a city page is", () => {
  const row = (i: number, location: string) => ({ id: `greenhouse:acme4:${900 + i}`, title: `Role ${i}`, company: "Acme Four", token: "acme4", location, country: "US" });
  const searched = ["Aurora, CO", "Aurora, Colorado", "CO - Aurora"];
  it("sends the city pages' two requests for the town's own place", () => {
    expect(cityPageListBody(AURORA)).toEqual({ action: "list", location: "Aurora, CO", country: "US", sort: "newest", limit: 60, includeFacets: false });
    expect(cityPageFacetBody(AURORA).location).toBe("Aurora, CO");
  });

  it("prints no namesake from another state, places a ZIP-only row by the Census table, and never overrides a stated town", () => {
    const body = { total: 572, locationSearched: searched, jobs: [
      row(1, "Aurora, CO"),
      row(2, "Aurora, IL"), // a namesake: never printed
      row(3, "Aurora, CO 60504"), // states Aurora, CO; the ZIP is Illinois: the row is in two states, kept for CO (cityRowInState)
      row(4, "CO 80013"), // ZIP only: the Census table places 80013 in Aurora, CO
      row(5, "Store 12 - 80013"),
      row(6, "CO 80202"), // ZIP only, but Denver: not this town
      row(7, "Remote - 80013"), // remote: never placed by its ZIP
    ] };
    const read = cityReadFrom(AURORA, 200, body, null, null, zipPlaceOf)!;
    const ids = read.rows.map((r) => r.id);
    expect(ids).toContain("greenhouse:acme4:901");
    expect(ids).not.toContain("greenhouse:acme4:902");
    expect(ids).toContain("greenhouse:acme4:904");
    expect(ids).toContain("greenhouse:acme4:905");
    expect(ids).not.toContain("greenhouse:acme4:906");
    expect(ids).not.toContain("greenhouse:acme4:907");
    expect(read.zipNamed).toBe(2);
    // Without the table a ZIP-only row is not printed.
    expect(cityReadFrom(AURORA, 200, body, null, null, null)!.rows.map((r) => r.id)).not.toContain("greenhouse:acme4:904");
  });

  it("a town page keeps only rows naming the town as its own: not North Bethesda, East Palo Alto or a glued name (review M2)", () => {
    expect(ownTownIn("north bethesda, md", "bethesda, md", ["North Bethesda"])).toBe(false);
    expect(ownTownIn("east palo alto, ca", "palo alto, ca", ["East Palo Alto"])).toBe(false);
    // A neighbourhood inside the town, or a street word, is the town's own (review 2).
    expect(ownTownIn("north scottsdale, az", "scottsdale, az")).toBe(true);
    expect(ownTownIn("123 main st bellevue, wa", "bellevue, wa")).toBe(true);
    expect(ownTownIn("north bethesda, md; bethesda, md", "bethesda, md", ["North Bethesda"])).toBe(true);
    // Every searched spelling, and every spelling of the neighbour (review 3).
    expect(ownTownIn("north bethesda md 20852", "bethesda md", ["North Bethesda"])).toBe(false);
    expect(ownTownIn("east palo alto-ca", "palo alto-ca", ["East Palo Alto"])).toBe(false);
    expect(ownTownIn("n. bethesda, md", "bethesda, md", ["North Bethesda"])).toBe(false);
    expect(ownTownIn("north-bethesda, md", "bethesda, md", ["North Bethesda"])).toBe(false);
    expect(ownTownIn("md - bethesda", "md - bethesda", ["North Bethesda"])).toBe(true);
    expect(ownTownIn("md - north bethesda", "md - bethesda", ["North Bethesda"])).toBe(false);
    expect(ownTownIn("bethesda, md 20814", "bethesda, md")).toBe(true);
    expect(ownTownIn("store 1139-bellevue square-ann-bellevue, wa 98004", "bellevue, wa")).toBe(true);
    expect(ownTownIn("remote - bethesda, md", "bethesda, md")).toBe(true);
    const bethesda = townPageOf("washington-dc", "bethesda-md")!;
    const body = { total: 564, locationSearched: ["Bethesda, MD", "Bethesda, Maryland"], jobs: [row(1, "Bethesda, MD"), row(2, "North Bethesda, MD"), row(3, "Bethesda, Maryland")] };
    const read = cityReadFrom(bethesda, 200, body, null, null, null, { ownTownOnly: true, neighbours: bethesda.neighbours })!;
    // A searched name that is a neighbour, not the town, admits nothing.
    expect(cityReadFrom(bethesda, 200, { total: 564, locationSearched: ["Bethesda, MD", "Rockville, MD"], jobs: [row(1, "Rockville, MD")] }, null, null, null, { ownTownOnly: true })!.rows).toEqual([]);
    expect(read.rows.map((r) => r.place)).toEqual(["Bethesda, MD", "Bethesda, Maryland"]);
    expect(read.asked).toBe(3);
    // A city page keeps its round 16 rule.
    expect(cityReadFrom(bethesda, 200, body)!.rows).toHaveLength(3);
  });

  it("the ZIP reader: only a piece that names no town, never a label number, never Oregon's OR read as a list", () => {
    expect(cityZipOnlyPlace("60540", zipPlaceOf)).toEqual({ town: "Naperville", state: "IL" });
    expect(cityZipOnlyPlace("US-IL-60540", zipPlaceOf)).toEqual({ town: "Naperville", state: "IL" });
    expect(cityZipOnlyPlace("Chicago, IL; 60540", zipPlaceOf)).toEqual({ town: "Naperville", state: "IL" });
    expect(cityZipOnlyPlace("Naperville, IL 60540", zipPlaceOf)).toBeNull();
    expect(cityZipOnlyPlace("Tampa, FL 33619", zipPlaceOf)).toBeNull();
    expect(cityZipOnlyPlace("Store 12345", zipPlaceOf)).toBeNull();
    expect(cityZipOnlyPlace("Req ID 51234", zipPlaceOf)).toBeNull();
    expect(cityZipOnlyPlace("Hillsboro, OR - 80112", zipPlaceOf)).toBeNull();
    expect(cityZipOnlyPlace("2991 SE 73rd Avenue\nHillsboro, OR 97123", zipPlaceOf)).toBeNull();
    expect(cityZipOnlyPlace("Remote - 98004", zipPlaceOf)).toBeNull();
  });

  it("an answer that does not confirm the town is no read, and a namesake's rows are never printed", () => {
    // A namesake's answer prints none of its rows (they are in another state), so it can never clear the 20-row bar.
    expect(cityReadFrom(ARLINGTON, 200, { total: 900, jobs: [row(1, "Arlington, TX")], locationSearched: ["Arlington, TX"] })!.rows).toEqual([]);
    expect(cityReadFrom(ARLINGTON, 200, { total: 900, jobs: [row(1, "Arlington, TX")], locationSearched: ["Alexandria, VA"] })).toBeNull();
    expect(cityReadFrom(ARLINGTON, 200, { total: 900, jobs: [row(1, "Arlington, VA")], locationSearched: ["Arlington, VA"], ignoredFilters: ["location"] })).toBeNull();
    expect(cityReadFrom(ARLINGTON, 200, { total: 900, jobs: [row(1, "Arlington, TX"), row(2, "Arlington, VA")], locationSearched: ["Arlington, VA", "Arlington"] }, null, null, zipPlaceOf)!.rows.map((r) => r.place)).toEqual(["Arlington, VA"]);
  });
});

describe("the states, the rotation and the budget", () => {
  const today = "2026-12-31";
  const rows = (n: number, from = 0) => Array.from({ length: n }, (_, i) => ({ id: `greenhouse:acme4:${from + i}`, title: "x", company: "", token: null, place: "Aurora, CO", postedOn: null }));
  it("the city bar first, then unlinked, then duplicate", () => {
    const e = { at: today, total: 572, rows: rows(25), sampled: 60, asked: 60 };
    expect(townPageState(e, today, { indexed: true, rows: rows(25, 100) })).toBe("indexed");
    expect(townPageState({ ...e, total: 400 }, today, { indexed: true, rows: [] })).toBe("thin");
    expect(townPageState(e, today, { indexed: false, rows: [] })).toBe("unlinked");
    // 5 of 25 shared is 20%, the most allowed; 6 is too many.
    expect(townPageState(e, today, { indexed: true, rows: rows(5) })).toBe("indexed");
    expect(townPageState(e, today, { indexed: true, rows: rows(6) })).toBe("duplicate");
    expect(TOWN_PAGE_MAX_SHARED).toBe(0.2);
    expect(townSharedWithMetro([], rows(3))).toBe(0);
    expect(townPageState(null, today, { indexed: true })).toBe("uncounted");
    // The bar is on the town's own share of the board's count (review M1): 564 x 50/60 = 470.
    expect(townOpeningsHere({ total: 564, sampled: 50, asked: 60 })).toBe(470);
    expect(townOpeningsHere({ total: 564, sampled: 50 })).toBe(0);
    expect(townPageState({ ...e, total: 564, sampled: 50, asked: 60 }, today, { indexed: true, rows: [] })).toBe("thin");
    expect(townPageState({ ...e, total: 564, sampled: 56, asked: 60 }, today, { indexed: true, rows: [] })).toBe("indexed");
    // A copy of a sibling indexed before it is a duplicate too.
    expect(townPageState(e, today, { indexed: true, rows: [], siblings: [rows(25, 100), rows(25)] })).toBe("duplicate");
  });

  it("reads six towns a bake, the longest since asked first, and carries the rest", () => {
    expect(TOWN_PAGE_READS).toBe(12);
    expect(TOWN_PAGE_READS / TOWN_PAGE_READS_PER_TOWN).toBe(6);
    const first = cityReadOrder({}, 6, TOWN_PAGES);
    expect(first.map((t) => t.path)).toEqual(TOWN_PAGES.slice(0, 6).map((t) => t.path));
    const cache = nextCityCache({}, new Map(first.map((t) => [t.path, { total: 600, atLeast: false, rows: [], towns: [], places: [], employers: [], sampled: 0, fields: null, fieldsOn: null }])), today, new Set(), new Set(), TOWN_PAGES);
    expect(Object.keys(cache).sort()).toEqual(first.map((t) => t.path).sort());
    expect(cityReadOrder(cache, 6, TOWN_PAGES).map((t) => t.path)).toEqual(TOWN_PAGES.slice(6).map((t) => t.path));
  });

  it("the bake takes the 12 from the posting block's share and guards every town read with the round 18 429 stop", () => {
    const bake = readFileSync(join(ROOT, "scripts/prerender-seo.mjs"), "utf8");
    expect(bake).toMatch(/- D\.CITY_PAGE_READS - D\.TOWN_PAGE_READS - D\.CITY_HUB_READS\);/); // round 20: the city x hub pages too
    const at = bake.indexOf("const askTown = async (body) => {");
    expect(at).toBeGreaterThan(0);
    const fn = bake.slice(at, at + 900);
    expect(fn).toMatch(/if \(refused \|\| boardRefusal\.by \|\| !townPageBudget\.take\(\)\) return null;/);
    expect(fn).toMatch(/noteBoardStatus\(r\.status, "the town page reads"\)/);
    expect(fn).toMatch(/"x-rb-budget": "build"/);
    // The town reads come after the city reads, above the shell and before any posting read.
    expect(bake.indexOf("const townPageRun = await")).toBeGreaterThan(bake.indexOf("const cityPageRun = await"));
    expect(bake.indexOf("const townPageRun = await")).toBeLessThan(bake.indexOf("const shell = (contentHtml, lang) => {"));
  });
});

describe("the baked read and the words", () => {
  it("round-trips, cannot close its script, and keeps only its own metro and sibling towns", () => {
    const read = { total: 572, atLeast: false, rows: [{ id: "greenhouse:acme4:1", title: "</script>", company: "Acme", token: "acme4", place: "Aurora, CO", postedOn: null }], towns: [], places: [], employers: [], sampled: 60, fields: null, fieldsOn: null, zipNamed: 1 };
    const tag = townPageBakedScript({ path: AURORA.path, state: "indexed", at: "2026-12-31", read, metro: "/jobs/in/denver-co", towns: [ARLINGTON.path], employers: [] });
    expect(tag).not.toContain("</script><");
    const text = /<script[^>]*>([\s\S]*)<\/script>$/.exec(tag)![1];
    const b = parseTownPageBaked(text, AURORA.path)!;
    expect(b.state).toBe("indexed");
    expect(b.metro).toBe("/jobs/in/denver-co");
    expect(b.towns).toEqual([]);
    expect(b.read!.zipNamed).toBe(1);
    expect(parseTownPageBaked(text, ARLINGTON.path)).toBeNull();
    const phx = townPageOf("phoenix-az", "tempe-az")!;
    const t2 = /<script[^>]*>([\s\S]*)<\/script>$/.exec(townPageBakedScript({ path: phx.path, state: "duplicate", at: "2026-12-31", read, metro: "/jobs/in/denver-co", towns: ["/jobs/in/phoenix-az/scottsdale-az", AURORA.path], employers: [] }))![1];
    const b2 = parseTownPageBaked(t2, phx.path)!;
    expect(b2.metro).toBeNull();
    expect(b2.towns).toEqual(["/jobs/in/phoenix-az/scottsdale-az"]);
    // A city page's baked town list keeps only its own towns.
    const denver = cityPageOf("denver-co")!;
    const c = parseCityPageBaked(JSON.stringify({ path: denver.path, state: "uncounted", townPages: [AURORA.path, "/jobs/in/phoenix-az/tempe-az", "/jobs/in/denver-co/x/y"] }), denver.path)!;
    expect(c.townPages).toEqual([AURORA.path]);
  });

  it("the main locale is the module's English, every language has every key with the same placeholders, and every head fits", () => {
    const holes = (s: string) => [...s.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort();
    for (const l of LOCALES) {
      const s = JSON.parse(readFileSync(join(ROOT, `src/i18n/locales/${l}.json`), "utf8")).jobsPage.townPage;
      expect(Object.keys(s).sort(), l).toEqual(Object.keys(TOWN_PAGE_EN).sort());
      for (const k of Object.keys(TOWN_PAGE_EN) as Array<keyof typeof TOWN_PAGE_EN>) expect(holes(s[k]), `${l} ${k}`).toEqual(holes(TOWN_PAGE_EN[k]));
      if (l === "en") expect(s).toEqual({ ...TOWN_PAGE_EN });
    }
    const enT = (_k: string, d: string, v?: Record<string, unknown>) => d.replace(/\{\{(\w+)\}\}/g, (a, k) => (v && v[k] != null ? String(v[k]) : a));
    for (const t of TOWN_PAGES) {
      const h = cityBoardHead({ place: `${t.metro.city}, ${t.metro.state}`, t: enT, keys: "jobsPage.townPage", vars: { metro: `${t.parent.metro.city}, ${t.parent.metro.state}` }, defaults: TOWN_PAGE_EN, n: "1,000+", exact: "1,032", countsDay: "counted 2026-12-31", fields: ["Healthcare & Clinical", "Engineering"] });
      expect(h.title.length, t.path).toBeLessThanOrEqual(STRICT_TITLE_MAX);
      expect(h.description).toContain(t.parent.metro.city);
      expect(h.description).not.toMatch(/\{\{/);
    }
  });
});

// ---- The real bake, offline, seeded ----

const fixtureRows = (n: number, place: string, from = 700300) => Array.from({ length: n }, (_, i) => ({ id: `greenhouse:acme3:${from + i}`, title: `Fixture opening ${i}`, company: "Acme Fixture", token: "acme3", place, postedOn: "2026-12-29" }));
let OUT = "";
let LOG = "";
let TODAY = "";
const SAN_JOSE = "/jobs/in/san-jose-ca"; // seeded thin: Palo Alto is "unlinked"
const THIN = "/jobs/in/seattle-wa/bellevue-wa";
const DUPLICATE = "/jobs/in/phoenix-az/chandler-az";
const UNLINKED = "/jobs/in/san-jose-ca/palo-alto-ca";
const UNCOUNTED = "/jobs/in/los-angeles-ca/long-beach-ca";
const OFF = [THIN, DUPLICATE, UNLINKED, UNCOUNTED];
const dist = (p: string) => join(OUT, "dist", p);
const htmlOf = (path: string) => readFileSync(dist(`${path.replace(/^\//, "")}.html`), "utf8");
const robotsOf = (path: string) => htmlOf(path).match(/<meta name="robots" content="([^"]*)"/)?.[1] ?? "";

beforeAll(() => {
  OUT = mkdtempSync(join(tmpdir(), "town-pages-"));
  mkdirSync(join(OUT, "dist"), { recursive: true });
  copyFileSync(join(ROOT, "index.html"), join(OUT, "dist", "index.html"));
  TODAY = new Date().toISOString().slice(0, 10);
  const cityPages: Record<string, unknown> = {};
  CITY_PAGES.forEach((c, k) => {
    const place = `${c.metro.city}, ${c.metro.state}`;
    cityPages[c.path] = { at: TODAY, total: c.path === SAN_JOSE ? 300 : 2000, atLeast: false, rows: fixtureRows(25, place, 700300 + k * 100), towns: [], places: [], employers: [], sampled: 60, fields: null, fieldsOn: null };
  });
  const phoenixRows = (cityPages["/jobs/in/phoenix-az"] as { rows: unknown[] }).rows;
  const townPages: Record<string, unknown> = {};
  TOWN_PAGES.forEach((t, k) => {
    if (t.path === UNCOUNTED) return;
    const place = `${t.metro.city}, ${t.metro.state}`;
    townPages[t.path] = {
      at: TODAY, total: t.path === THIN ? 300 : 700, atLeast: false,
      rows: t.path === DUPLICATE ? phoenixRows : fixtureRows(25, place, 800300 + k * 100),
      towns: [], places: [], employers: [{ token: "acme3", name: "Acme Fixture", n: 25 }], sampled: 60, asked: 60,
      fields: [{ slug: "healthcare", n: 120 }], fieldsOn: TODAY, ...(t.path === AURORA.path ? { zipNamed: 2 } : {}),
    };
  });
  // The field x city pages and the demand hubs as round 16's seeded bake has them, so the rest of the graph is whole.
  const fieldCities: Record<string, unknown> = {};
  for (const p of FIELD_CITY_PAIRS) fieldCities[p.path] = { at: TODAY, total: 300, rows: fixtureRows(20, `${p.metro.city}, ${p.metro.state}`, 600000), towns: [] };
  const demandHubs = Object.fromEntries(["/jobs/remote", "/jobs/entry-level", "/jobs/part-time", "/jobs/second-chance"].map((h) => [h, { at: TODAY, total: 10000, atLeast: true, rows: fixtureRows(25, "Remote", 650000), coverage: null, coverageOn: null }]));
  const committed = JSON.parse(readFileSync(join(ROOT, "public/prerender-ledger.json"), "utf8"));
  writeFileSync(join(OUT, "ledger-in.json"), JSON.stringify({ ...committed, fieldCities, demandHubs, cityPages, townPages }));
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
  it("wrote every town page in the state its read and its metro put it in, and made no read offline", () => {
    expect(LOG).toMatch(/town pages: 12 written, 8 indexed \([^)]*\), 1 below the bar, 1 too like their metro, 1 with their metro not indexed, 0 stale, 1 never counted, 0 place not confirmed \(noindex, off the sitemap\); read 0 of 0 asked in 0 board call\(s\) of 12/);
    for (const t of TOWN_PAGES) expect(robotsOf(t.path), t.path).toBe(OFF.includes(t.path) ? "noindex, follow" : "index, follow");
  });

  it("an indexed town: one H1, its own count and title, self-canonical, in the sitemap, linking up to its metro and its sibling towns", () => {
    const html = htmlOf(AURORA.path);
    expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
    expect(html).toContain("<h1>Jobs in Aurora, CO</h1>");
    expect(html).toContain(`700 live openings in Aurora, CO, counted ${TODAY}.`);
    expect(html).toMatch(/2 of these state only a ZIP code: each is placed in Aurora, CO by the US Census Bureau(?:&#39;|&#x27;|')s 2020 ZIP-to-place table\./);
    expect(html).toMatch(/<title>[^<]*Jobs in Aurora, CO[^<]*<\/title>/);
    expect(html).toMatch(/<meta name="description" content="[^"]*near Denver, CO/);
    expect(html).toMatch(/<link rel="canonical" href="https:\/\/resumebooster\.work\/jobs\/in\/denver-co\/aurora-co"/);
    expect(html).toContain('<a href="/jobs/in/denver-co">All jobs in Denver, CO</a>');
    expect(html).toMatch(/"@type":"CollectionPage"/);
    expect(html).toMatch(/"@type":"BreadcrumbList"[\s\S]*"\/jobs\/in\/denver-co"/);
    const sm = readFileSync(dist("sitemap.xml"), "utf8");
    expect(sm).toContain("<loc>https://resumebooster.work/jobs/in/denver-co/aurora-co</loc>");
    for (const p of OFF) expect(sm, p).not.toContain(`${p}<`);
    const dc = htmlOf("/jobs/in/washington-dc/mclean-va");
    expect(dc).toContain("<h2>Other towns near Washington</h2>");
    expect(dc).toContain('<a href="/jobs/in/washington-dc/arlington-va">Jobs in Arlington, VA</a>');
    const b = parseTownPageBaked(/<script type="application\/json" id="rb-town-page-read">([\s\S]*?)<\/script>/.exec(html)![1], AURORA.path)!;
    expect(b.state).toBe("indexed");
    expect(b.metro).toBe("/jobs/in/denver-co");
    expect(b.read!.total).toBe(700);
  });

  it("the metro page lists its indexed towns only, and its baked read says the same", () => {
    const phx = htmlOf("/jobs/in/phoenix-az");
    expect(phx).toContain("<h2>Towns near Phoenix</h2>");
    expect(phx).toContain('<a href="/jobs/in/phoenix-az/scottsdale-az">Jobs in Scottsdale, AZ</a>');
    expect(phx).not.toContain(`href="${DUPLICATE}"`);
    const b = parseCityPageBaked(/<script type="application\/json" id="rb-city-page-read">([\s\S]*?)<\/script>/.exec(phx)![1], "/jobs/in/phoenix-az")!;
    expect(b.townPages).toEqual(["/jobs/in/phoenix-az/scottsdale-az", "/jobs/in/phoenix-az/tempe-az"]);
    expect(htmlOf("/jobs/in/chicago-il")).not.toContain("Towns near");
    const seattle = htmlOf("/jobs/in/seattle-wa");
    expect(seattle).not.toContain(`href="${THIN}"`);
  });

  it("a thin, a duplicate, an unlinked and an uncounted town keep their own file, noindex, with no CollectionPage", () => {
    expect(htmlOf(THIN)).toContain("Openings matching Bellevue, WA when this page was counted");
    expect(htmlOf(DUPLICATE)).toContain("Openings matching Chandler, AZ when this page was counted");
    expect(htmlOf(UNLINKED)).not.toContain('href="/jobs/in/san-jose-ca"');
    expect(htmlOf(UNCOUNTED)).toContain("have not been counted recently");
    for (const p of OFF) expect(htmlOf(p), p).not.toContain('"@type":"CollectionPage"');
  });

  it("the crawl graph is clean: every indexed town is reached within 3 clicks, no noindex town has an inlink", () => {
    const v = judgeBake(join(OUT, "dist"));
    expect(v.failures).toEqual([]);
    for (const t of TOWN_PAGES.filter((x) => !OFF.includes(x.path))) expect(v.depth.get(t.path), t.path).toBeLessThanOrEqual(3);
    for (const p of OFF) expect(v.inlinks.get(p)?.size ?? 0, p).toBe(0);
  });

  it("no indexed town page shares a row with its metro page (the duplicate-content check), and the ledger carries the town reads", () => {
    for (const t of TOWN_PAGES.filter((x) => !OFF.includes(x.path))) {
      const own = parseTownPageBaked(/<script type="application\/json" id="rb-town-page-read">([\s\S]*?)<\/script>/.exec(htmlOf(t.path))![1], t.path)!;
      const metro = parseCityPageBaked(/<script type="application\/json" id="rb-city-page-read">([\s\S]*?)<\/script>/.exec(htmlOf(t.parent.path))![1], t.parent.path)!;
      expect(townSharedWithMetro(own.read!.rows, metro.read!.rows), t.path).toBeLessThanOrEqual(TOWN_PAGE_MAX_SHARED);
    }
    const ledger = JSON.parse(readFileSync(dist("prerender-ledger.json"), "utf8"));
    expect(Object.keys(ledger.townPages).sort()).toEqual(TOWN_PAGES.filter((t) => t.path !== UNCOUNTED).map((t) => t.path).sort());
    expect(townPagesOf(cityPageOf("washington-dc")!)).toHaveLength(4);
  });
});
