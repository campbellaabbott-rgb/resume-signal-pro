/**
 * "<HUB> JOBS IN <CITY>" (get-found round 20): /jobs/<hub>/<city-st>.
 *
 * Held here:
 *   - the 26 pairs: live hubs only (no degree waits), each on a city page,
 *     every one over the bar on its own 12-31 read, and every 12-31 pair over
 *     the bar is listed; slugs unique and mirrored by the worker; routed,
 *     preloaded, the strict title budget;
 *   - one request: the city page's own list request plus the hub's filter;
 *     both proofs (place confirmed, filter applied) or no read; only rows with
 *     the hub's own value, in the city's state, are printed;
 *   - the states: the bar (openings here, rows, employers), then "unlinked"
 *     (city page or national hub not indexed) and "duplicate" (more than 20%
 *     of rows on the city page, the national hub, or a bigger pair of the city);
 *   - the baked read round-trips and refuses foreign links; 9 locales; second
 *     chance keeps its rules; no page names USAJOBS;
 *   - the budget: 13 a bake from the posting block's share, ceiling 750, the
 *     round 18 429 guard;
 *   - the real bake, offline and seeded: indexed pairs are in the sitemap, link
 *     up to their city page and national hub, and both list them; a thin, a
 *     duplicate, an unlinked and an uncounted pair are noindex, off the
 *     sitemap and linked from nowhere; the crawl graph stays clean.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { CITY_PAGES, cityPageListBody, cityPageOf, cityReadOrder, parseCityPageBaked } from "@/data/city-pages";
import { DEMAND_HUBS, DEMAND_HUB_MIN_OPENINGS, demandHubOf, parseDemandHubBaked } from "@/data/demand-hubs";
import {
  CITY_HUB_COMMON_EN, CITY_HUB_EN, CITY_HUB_HUBS, CITY_HUB_MAX_SHARED, CITY_HUB_MIN_EMPLOYERS, CITY_HUB_MIN_OPENINGS, CITY_HUB_MIN_ROWS,
  CITY_HUB_PAGES, CITY_HUB_PAGE_SLUGS, CITY_HUB_READS, cityHubAnswerUnfiltered, cityHubListBody, cityHubPageBakedScript, cityHubPageOf,
  cityHubPageState, cityHubPagesOfCity, cityHubPagesOfHub, cityHubReadFrom, cityHubRoute, cityHubRouteArmed, cityHubStates, parseCityHubPageBaked,
} from "@/data/city-hub-pages";
import { townOpeningsHere, townSharedWithMetro } from "@/data/town-pages";
import { SCBC_LIST, listTokens } from "@/lib/second-chance-list";
import { FIELD_CITY_PAIRS } from "@/data/field-city-landers";
import { cityBoardHead } from "@/lib/seo/board-heads";
import { CITY_HUB_PAGE_SLUGS as WORKER_PAIR_SLUGS, ROUTES, hasRoute } from "../../cloudflare/unknown-path-status/worker.mjs";
import { STRICT_TITLE_MAX, STRICT_TITLE_PATHS } from "../../scripts/seo-head-guard.mjs";
import { routeChunkPrefix } from "../../scripts/prerender-preload.mjs";
import { judgeBake } from "../../scripts/crawl-graph-guard.mjs";

const ROOT = resolve(__dirname, "../..");
const LOCALES = ["en", "en-GB", "es", "de", "fr", "pt", "nl", "hi", "tl"];
const REMOTE_CHI = cityHubPageOf("remote", "chicago-il")!;
const SC_NY = cityHubPageOf("second-chance", "new-york-ny")!;

describe("the pairs, the routes and the addresses", () => {
  it("are 26 live-hub pairs on city pages, with unique slugs the worker mirrors", () => {
    expect(CITY_HUB_PAGES).toHaveLength(26);
    expect(new Set(CITY_HUB_PAGE_SLUGS).size).toBe(26);
    expect([...WORKER_PAIR_SLUGS]).toEqual([...CITY_HUB_PAGE_SLUGS]);
    for (const p of CITY_HUB_PAGES) {
      expect(p.hub.waitsOn, p.path).toBeUndefined();
      expect(CITY_PAGES).toContain(p.city);
      expect(p.metro).toBe(p.city.metro);
      expect(p.path).toBe(`${p.hub.path}/${p.city.metro.slug}`);
      expect(STRICT_TITLE_PATHS.test(p.path), p.path).toBe(true);
    }
    expect(CITY_HUB_HUBS.map((h) => h.slug)).toEqual(["remote", "entry-level", "part-time", "second-chance"]);
    expect(CITY_HUB_PAGES.some((p) => p.hub.slug === "no-degree")).toBe(false);
  });

  it("is routed by App.tsx to CityHubJobs for each hub, preloads its own chunk and answers 404 for any other pair", () => {
    const app = readFileSync(join(ROOT, "src/App.tsx"), "utf8");
    for (const h of CITY_HUB_HUBS) {
      expect(cityHubRouteArmed(app, h), h.slug).toBe(true);
      expect(ROUTES).toContain(cityHubRoute(h));
    }
    expect(cityHubRouteArmed(app, demandHubOf("no-degree")!)).toBe(false);
    expect(routeChunkPrefix(REMOTE_CHI.path)).toBe("CityHubJobs");
    expect(routeChunkPrefix("/jobs/remote")).toBe("DemandHubJobs");
    expect(routeChunkPrefix("/jobs/in/chicago-il")).toBe("CityJobs");
    expect(hasRoute(REMOTE_CHI.path)).toBe(true);
    expect(hasRoute("/jobs/remote/boise-id")).toBe(false);
    expect(hasRoute("/jobs/part-time/new-york-ny")).toBe(false);
    expect(hasRoute("/jobs/no-degree/chicago-il")).toBe(false);
    expect(hasRoute("/jobs/in/chicago-il")).toBe(true);
    expect(hasRoute("/jobs/remote")).toBe(true);
    expect(cityHubPageOf("Remote", "Chicago-IL")).toBe(REMOTE_CHI);
    expect(cityHubPageOf("part-time", "denver-co")).toBeNull();
  });

  it("the 12-31 proof reads: each pair's read is its own request, every listed pair cleared the bar, every pair over it is listed", () => {
    // The raw reads live outside the repo (the round's notes); where they are absent (CI) this check has nothing to read.
    const file = join(process.env.HOME ?? "", ".config/resumebooster/get-found-1230/r20/reads.jsonl");
    if (!existsSync(file)) return;
    const reads = readFileSync(file, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)).filter((r) => !String(r.label).endsWith("national"));
    expect(reads).toHaveLength(36);
    const over: string[] = [];
    for (const r of reads) {
      const hub = DEMAND_HUBS.find((h) => h.slug === String(r.label).split(" ")[0])!;
      const city = CITY_PAGES.find((c) => c.metro.location === r.body.location)!;
      const p = { metro: city.metro, path: `${hub.path}/${city.metro.slug}`, hub, city };
      expect(r.resp.ignoredFilters, r.label).toBeUndefined();
      expect(cityHubAnswerUnfiltered(p, 200, r.resp), r.label).toBe(false);
      expect(r.body, r.label).toEqual(Object.fromEntries(Object.entries(cityHubListBody(p)).filter(([k]) => k !== "action")));
      const read = cityHubReadFrom(p, 200, r.resp)!;
      const e = { at: "2026-12-31", ...read };
      if (cityHubPageState(e, "2026-12-31", { cityIndexed: true, hubIndexed: true }) !== "thin") over.push(p.path);
    }
    expect(CITY_HUB_PAGES.map((p) => p.path).sort()).toEqual(over.sort());
  });
});

describe("one request, both proofs", () => {
  const row = (i: number, location: string, extra: Record<string, unknown> = {}) => ({ id: `greenhouse:acme${i % 7}:${900 + i}`, title: `Role ${i}`, company: `Acme ${i % 7}`, token: `acme${i % 7}`, location, country: "US", workMode: "remote", ...extra });
  const searched = ["Chicago", "Naperville"];
  it("sends the city page's list request with the hub's own filter", () => {
    expect(cityHubListBody(REMOTE_CHI)).toEqual({ ...cityPageListBody(REMOTE_CHI.city), workMode: "remote" });
    expect(cityHubListBody(cityHubPageOf("entry-level", "chicago-il")!)).toMatchObject({ location: "Chicago, IL", experience: ["entry"] });
    expect(cityHubListBody(cityHubPageOf("part-time", "chicago-il")!)).toMatchObject({ location: "Chicago, IL", employmentType: "part_time" });
    expect(cityHubListBody(SC_NY)).toMatchObject({ location: "New York, NY", companies: listTokens(SCBC_LIST) });
  });

  it("prints only rows with the hub's value, in the city's state, at a searched place; counts the rest out of the bar", () => {
    const body = { total: 300, locationSearched: searched, jobs: [
      row(1, "Chicago, IL"),
      row(2, "Chicago, IL", { workMode: "hybrid" }), // not remote: never printed
      row(3, "Naperville, Illinois"),
      row(4, "Chicago, OH"), // a namesake in another state
      row(5, "Remote - US"), // no searched place
    ] };
    const read = cityHubReadFrom(REMOTE_CHI, 200, body)!;
    expect(read.rows.map((r) => r.id).sort()).toEqual(["greenhouse:acme1:901", "greenhouse:acme3:903"]);
    expect(read.asked).toBe(5);
    expect(read.sampled).toBe(2);
    expect(townOpeningsHere(read)).toBe(120);
    // Second chance: only the coalition's own boards.
    const sc = cityHubReadFrom(SC_NY, 200, { total: 90, locationSearched: ["New York, NY"], jobs: [row(1, "New York, NY", { token: "target~wd5~targetcareers" }), row(2, "New York, NY")] })!;
    expect(sc.rows.map((r) => r.token)).toEqual(["target~wd5~targetcareers"]);
  });

  it("an answer that did not confirm the place or apply the filter is no read, and is 'unfiltered'", () => {
    const ok = { total: 300, locationSearched: searched, jobs: [row(1, "Chicago, IL")] };
    expect(cityHubReadFrom(REMOTE_CHI, 200, ok)).not.toBeNull();
    for (const bad of [{ ...ok, ignoredFilters: ["workMode"] }, { ...ok, ignoredFilters: ["location"] }, { ...ok, locationSearched: ["Naperville"] }]) {
      expect(cityHubReadFrom(REMOTE_CHI, 200, bad)).toBeNull();
      expect(cityHubAnswerUnfiltered(REMOTE_CHI, 200, bad)).toBe(true);
    }
    expect(cityHubAnswerUnfiltered(REMOTE_CHI, 200, ok)).toBe(false);
    expect(cityHubReadFrom(REMOTE_CHI, 429, ok)).toBeNull();
  });
});

describe("the states, the rotation and the budget", () => {
  const today = "2026-12-31";
  const rows = (n: number, from = 0, employers = 6) => Array.from({ length: n }, (_, i) => ({ id: `greenhouse:acme${i % employers}:${from + i}`, title: "x", company: "", token: `acme${i % employers}`, place: "Chicago, IL", postedOn: null }));
  const ctx = { cityIndexed: true, hubIndexed: true, cityRows: rows(25, 500), hubRows: rows(25, 700) };
  const e = { at: today, total: 300, rows: rows(25), sampled: 60, asked: 60 };
  it("the bar (openings here, rows, employers), then unlinked, then duplicate", () => {
    expect(CITY_HUB_MIN_OPENINGS).toBe(2 * DEMAND_HUB_MIN_OPENINGS);
    expect(CITY_HUB_MIN_ROWS).toBe(20);
    expect(CITY_HUB_MIN_EMPLOYERS).toBe(5);
    expect(CITY_HUB_MAX_SHARED).toBe(0.2);
    expect(cityHubPageState(e, today, ctx)).toBe("indexed");
    expect(cityHubPageState({ ...e, total: 99 }, today, ctx)).toBe("thin");
    // 120 counted, but only half the returned rows are here: 60.
    expect(cityHubPageState({ ...e, total: 120, sampled: 30 }, today, ctx)).toBe("thin");
    expect(cityHubPageState({ ...e, rows: rows(19) }, today, ctx)).toBe("thin");
    expect(cityHubPageState({ ...e, rows: rows(25, 0, 4) }, today, ctx)).toBe("thin");
    expect(cityHubPageState(e, today, { ...ctx, cityIndexed: false })).toBe("unlinked");
    expect(cityHubPageState(e, today, { ...ctx, hubIndexed: false })).toBe("unlinked");
    // 5 of 25 shared is 20%, the most allowed; 6 is too many, with either page.
    expect(cityHubPageState(e, today, { ...ctx, cityRows: rows(5) })).toBe("indexed");
    expect(cityHubPageState(e, today, { ...ctx, cityRows: rows(6) })).toBe("duplicate");
    expect(cityHubPageState(e, today, { ...ctx, hubRows: rows(6) })).toBe("duplicate");
    expect(cityHubPageState(null, today, ctx)).toBe("uncounted");
    expect(cityHubPageState({ ...e, at: "2026-12-01" }, today, ctx)).toBe("stale");
    expect(cityHubPageState({ unfilteredAt: today }, today, ctx)).toBe("unfiltered");
  });

  it("judges a city's pairs largest first, so of two that share rows the bigger one stays", () => {
    const remote = cityHubPageOf("remote", "chicago-il")!;
    const entry = cityHubPageOf("entry-level", "chicago-il")!;
    const cache = { [remote.path]: { ...e, total: 400 }, [entry.path]: { ...e, total: 1300 } };
    const states = cityHubStates(cache, today, () => ctx, [remote, entry]);
    expect(states.get(entry.path)).toBe("indexed");
    expect(states.get(remote.path)).toBe("duplicate");
    // Different rows: both stay.
    const both = cityHubStates({ ...cache, [remote.path]: { ...e, total: 400, rows: rows(25, 300) } }, today, () => ctx, [remote, entry]);
    expect([both.get(remote.path), both.get(entry.path)]).toEqual(["indexed", "indexed"]);
  });

  it("reads 13 pairs a bake, the longest since asked first, so all 26 within two bakes", () => {
    expect(CITY_HUB_READS).toBe(13);
    const first = cityReadOrder({}, 13, CITY_HUB_PAGES);
    expect(first).toHaveLength(13);
    const seen = Object.fromEntries(first.map((p) => [p.path, { at: today, total: 1, rows: [] }]));
    expect(new Set([...first, ...cityReadOrder(seen, 13, CITY_HUB_PAGES)].map((p) => p.path)).size).toBe(26);
  });

  it("the bake takes the 13 from the posting block's share and guards every pair read with the round 18 429 stop", () => {
    const bake = readFileSync(join(ROOT, "scripts/prerender-seo.mjs"), "utf8");
    expect(bake).toMatch(/- D\.CITY_PAGE_READS - D\.TOWN_PAGE_READS - D\.CITY_HUB_READS\);/);
    const at = bake.indexOf("const askPair = async (body) => {");
    expect(at).toBeGreaterThan(0);
    const fn = bake.slice(at, at + 900);
    expect(fn).toMatch(/if \(refusedP \|\| boardRefusal\.by \|\| !cityHubBudget\.take\(\)\) return null;/);
    expect(fn).toMatch(/noteBoardStatus\(r\.status, "the city x hub page reads"\)/);
    expect(fn).toMatch(/"x-rb-budget": "build"/);
    // A refusal earlier in the bake asks nothing: the run starts refused.
    expect(bake).toMatch(/const refusedBeforeP = boardRefusal\.by;\s*let refusedP = refusedBeforeP !== null;/);
    // The pairs are judged after the national hubs' reads and before any hub or city page is written.
    const run = bake.indexOf("cityHubRun = await (async () => {");
    expect(run).toBeGreaterThan(bake.indexOf("demandHubCache = D.nextDemandHubCache("));
    expect(run).toBeLessThan(bake.indexOf("const hubPairs = D.cityHubPagesOfHub(hub)"));
    expect(run).toBeLessThan(bake.indexOf("const hubPairsHere = D.cityHubPagesOfCity(city)"));
  });
});

describe("the baked read and the words", () => {
  it("round-trips, cannot close its script, and keeps only its own city, hub and pairs", () => {
    const read = { total: 300, atLeast: false, rows: [{ id: "greenhouse:acme4:1", title: "</script>", company: "Acme", token: "acme4", place: "Chicago, IL", postedOn: null }], towns: [], places: [], employers: [], sampled: 60, fields: null, fieldsOn: null };
    const entry = cityHubPageOf("entry-level", "chicago-il")!;
    const tag = cityHubPageBakedScript({ path: REMOTE_CHI.path, state: "indexed", at: "2026-12-31", read, city: "/jobs/in/chicago-il", hub: "/jobs/remote", sameCity: [entry.path, "/jobs/remote/new-york-ny"], sameHub: ["/jobs/remote/new-york-ny", entry.path], employers: [] });
    expect(tag).not.toContain("</script><");
    const text = /<script[^>]*>([\s\S]*)<\/script>$/.exec(tag)![1];
    const b = parseCityHubPageBaked(text, REMOTE_CHI.path)!;
    expect(b.state).toBe("indexed");
    expect([b.city, b.hub]).toEqual(["/jobs/in/chicago-il", "/jobs/remote"]);
    expect(b.sameCity).toEqual([entry.path]);
    expect(b.sameHub).toEqual(["/jobs/remote/new-york-ny"]);
    expect(parseCityHubPageBaked(text, entry.path)).toBeNull();
    const wrong = /<script[^>]*>([\s\S]*)<\/script>$/.exec(cityHubPageBakedScript({ path: REMOTE_CHI.path, state: "unlinked", at: "2026-12-31", read, city: "/jobs/in/denver-co", hub: "/jobs/entry-level", sameCity: [], sameHub: [], employers: [] }))![1];
    expect(parseCityHubPageBaked(wrong, REMOTE_CHI.path)).toMatchObject({ city: null, hub: null, state: "unlinked" });
    // The city page's and the hub page's baked lists keep only their own pairs.
    const chi = cityPageOf("chicago-il")!;
    expect(parseCityPageBaked(JSON.stringify({ path: chi.path, state: "uncounted", hubPages: [REMOTE_CHI.path, "/jobs/remote/new-york-ny", "/jobs/no-degree/chicago-il", "/jobs/in/chicago-il/x"] }), chi.path)!.hubPages).toEqual([REMOTE_CHI.path]);
    expect(parseDemandHubBaked(JSON.stringify({ path: "/jobs/remote", state: "uncounted", cityHubs: [REMOTE_CHI.path, "/jobs/entry-level/chicago-il", "/jobs/remote/a/b"] }), "/jobs/remote")!.cityHubs).toEqual([REMOTE_CHI.path]);
  });

  it("the main locale is the module's English, every language has every key with the same placeholders, and every head fits", () => {
    const holes = (s: string) => [...s.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort();
    for (const l of LOCALES) {
      const s = JSON.parse(readFileSync(join(ROOT, `src/i18n/locales/${l}.json`), "utf8")).jobsPage.cityHubPage;
      for (const leaf of Object.keys(CITY_HUB_COMMON_EN) as Array<keyof typeof CITY_HUB_COMMON_EN>) expect(holes(s[leaf]), `${l} ${leaf}`).toEqual(holes(CITY_HUB_COMMON_EN[leaf]));
      for (const h of CITY_HUB_HUBS) {
        expect(Object.keys(s[h.key]).sort(), `${l} ${h.key}`).toEqual(Object.keys(CITY_HUB_EN[h.key]).sort());
        for (const [leaf, en] of Object.entries(CITY_HUB_EN[h.key])) expect(holes(s[h.key][leaf]), `${l} ${h.key}.${leaf}`).toEqual(holes(en));
      }
      if (l === "en") expect(s).toEqual({ ...CITY_HUB_EN, ...CITY_HUB_COMMON_EN });
      // Public copy names no federal job source, and no second-chance line calls anyone "felon-friendly" or promises a job.
      expect(JSON.stringify(s), l).not.toMatch(/usajobs/i);
      expect(JSON.stringify(s[CITY_HUB_HUBS[3].key]), l).not.toMatch(/felon|guarantee/i);
    }
    const enT = (_k: string, d: string, v?: Record<string, unknown>) => d.replace(/\{\{(\w+)\}\}/g, (a, k) => (v && v[k] != null ? String(v[k]) : a));
    for (const p of CITY_HUB_PAGES) {
      const en = CITY_HUB_EN[p.hub.key];
      const h = cityBoardHead({ place: `${p.metro.city}, ${p.metro.state}`, t: enT, keys: `jobsPage.cityHubPage.${p.hub.key}`, defaults: { ...en, seoTitleFields: en.seoTitleCount }, n: "1,300+", exact: "1,332", countsDay: "counted 2026-12-31", fields: null });
      expect(h.title.length, p.path).toBeLessThanOrEqual(STRICT_TITLE_MAX);
      expect(h.title, p.path).toContain(p.metro.city);
      expect(h.description).not.toMatch(/\{\{/);
    }
  });
});

// ---- The real bake, offline, seeded ----

const fixtureRows = (n: number, place: string, from: number, employers = 6) => Array.from({ length: n }, (_, i) => ({ id: `greenhouse:acme${i % employers}:${from + i}`, title: `Fixture opening ${i}`, company: `Acme Fixture ${i % employers}`, token: `acme${i % employers}`, place, postedOn: "2026-12-29" }));
let OUT = "";
let LOG = "";
let TODAY = "";
const ATLANTA = "/jobs/in/atlanta-ga"; // seeded thin: its pairs are "unlinked"
const THIN = "/jobs/part-time/austin-tx";
const FEW = "/jobs/second-chance/dallas-tx"; // one employer: thin
const DUP_CITY = "/jobs/remote/houston-tx";
const DUP_HUB = "/jobs/entry-level/denver-co";
const DUP_SIBLING = "/jobs/remote/new-york-ny"; // shares its rows with the bigger entry-level New York
const UNCOUNTED = "/jobs/second-chance/houston-tx";
const UNLINKED = ["/jobs/remote/atlanta-ga", "/jobs/entry-level/atlanta-ga", "/jobs/second-chance/atlanta-ga"];
const OFF = [THIN, FEW, DUP_CITY, DUP_HUB, DUP_SIBLING, UNCOUNTED, ...UNLINKED];
const dist = (p: string) => join(OUT, "dist", p);
const htmlOf = (path: string) => readFileSync(dist(`${path.replace(/^\//, "")}.html`), "utf8");
const robotsOf = (path: string) => htmlOf(path).match(/<meta name="robots" content="([^"]*)"/)?.[1] ?? "";
const bakedOf = (path: string, id: string) => new RegExp(`<script type="application/json" id="${id}">([\\s\\S]*?)</script>`).exec(htmlOf(path))![1];

beforeAll(() => {
  OUT = mkdtempSync(join(tmpdir(), "city-hub-pages-"));
  mkdirSync(join(OUT, "dist"), { recursive: true });
  copyFileSync(join(ROOT, "index.html"), join(OUT, "dist", "index.html"));
  TODAY = new Date().toISOString().slice(0, 10);
  const cityPages: Record<string, { rows: unknown[] } & Record<string, unknown>> = {};
  CITY_PAGES.forEach((c, k) => {
    cityPages[c.path] = { at: TODAY, total: c.path === ATLANTA ? 300 : 2000, atLeast: false, rows: fixtureRows(25, `${c.metro.city}, ${c.metro.state}`, 710000 + k * 100), towns: [], places: [], employers: [], sampled: 60, fields: null, fieldsOn: null };
  });
  const demandHubs: Record<string, { rows: unknown[] } & Record<string, unknown>> = Object.fromEntries(["/jobs/remote", "/jobs/entry-level", "/jobs/part-time", "/jobs/second-chance"].map((h, k) => [h, { at: TODAY, total: 10000, atLeast: true, rows: fixtureRows(25, "Remote", 760000 + k * 100), coverage: null, coverageOn: null }]));
  const cityHubPages: Record<string, unknown> = {};
  CITY_HUB_PAGES.forEach((p, k) => {
    if (p.path === UNCOUNTED) return;
    const place = `${p.metro.city}, ${p.metro.state}`;
    const rowsFor = p.path === DUP_CITY ? cityPages[p.city.path].rows
      : p.path === DUP_HUB ? demandHubs[p.hub.path].rows
        : p.path === DUP_SIBLING ? fixtureRows(25, place, 780000 + CITY_HUB_PAGES.findIndex((x) => x.path === "/jobs/entry-level/new-york-ny") * 100)
          : fixtureRows(25, place, 780000 + k * 100, p.path === FEW ? 1 : 6);
    cityHubPages[p.path] = {
      at: TODAY, total: p.path === THIN ? 80 : p.path === "/jobs/entry-level/new-york-ny" ? 1000 : 300, atLeast: false, rows: rowsFor,
      towns: [], places: [], employers: [{ token: "acme3", name: "Acme Fixture 3", n: 5 }], sampled: 60, asked: 60, fields: null, fieldsOn: null,
    };
  });
  const fieldCities: Record<string, unknown> = {};
  for (const p of FIELD_CITY_PAIRS) fieldCities[p.path] = { at: TODAY, total: 300, rows: fixtureRows(20, `${p.metro.city}, ${p.metro.state}`, 600000), towns: [] };
  const committed = JSON.parse(readFileSync(join(ROOT, "public/prerender-ledger.json"), "utf8"));
  writeFileSync(join(OUT, "ledger-in.json"), JSON.stringify({ ...committed, fieldCities, demandHubs, cityPages, townPages: {}, cityHubPages }));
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
  it("wrote every pair in the state its read and its pages put it in, and made no read offline", () => {
    expect(LOG).toMatch(/city x hub pages: 26 written, 17 indexed \([^)]*\), 2 below the bar, 3 too like a page they sit under, 3 with their city or hub not indexed, 0 stale, 1 never counted, 0 place or filter not confirmed \(noindex, off the sitemap\); read 0 of 0 asked in 0 board call\(s\) of 13/);
    for (const p of CITY_HUB_PAGES) expect(robotsOf(p.path), p.path).toBe(OFF.includes(p.path) ? "noindex, follow" : "index, follow");
  });

  it("an indexed pair: one H1, its own count, title and canonical, in the sitemap, linking up to its city page and its national hub", () => {
    const html = htmlOf(REMOTE_CHI.path);
    expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
    expect(html).toContain("<h1>Remote jobs in Chicago, IL</h1>");
    expect(html).toContain(`300 live openings in Chicago, IL say they are remote, counted ${TODAY}.`);
    expect(html).toContain("Remote here means the posting itself says so");
    expect(html).toMatch(/<title>[^<]*Remote Jobs in Chicago, IL[^<]*<\/title>/);
    expect(html).toMatch(/<link rel="canonical" href="https:\/\/resumebooster\.work\/jobs\/remote\/chicago-il"/);
    expect(html).toContain('<a href="/jobs/in/chicago-il">All jobs in Chicago, IL</a>');
    expect(html).toContain('<a href="/jobs/remote">All of them in the US: Remote jobs in the US</a>');
    expect(html).toContain('<a href="/jobs/entry-level/chicago-il">Entry-level jobs in Chicago, IL</a>');
    expect(html).toContain("<h2>Remote jobs by city</h2>");
    expect(html).not.toContain(`href="${DUP_CITY}"`);
    expect(html).toMatch(/"@type":"CollectionPage"/);
    expect(html).toMatch(/"@type":"BreadcrumbList"[\s\S]*"\/jobs\/in\/chicago-il"/);
    // The page's own copy (its words, not the site's scripts) names no federal job source.
    const main = html.slice(html.indexOf("<h1>"), html.indexOf("</main>") > 0 ? html.indexOf("</main>") : undefined).replace(/<script[\s\S]*?<\/script>/g, "");
    expect(main).not.toMatch(/usajobs/i);
    const sm = readFileSync(dist("sitemap.xml"), "utf8");
    expect(sm).toContain("<loc>https://resumebooster.work/jobs/remote/chicago-il</loc>");
    for (const p of OFF) expect(sm, p).not.toContain(`${p}<`);
    const b = parseCityHubPageBaked(bakedOf(REMOTE_CHI.path, "rb-city-hub-read"), REMOTE_CHI.path)!;
    expect(b.state).toBe("indexed");
    expect([b.city, b.hub]).toEqual(["/jobs/in/chicago-il", "/jobs/remote"]);
  });

  it("a second-chance pair keeps the hub's rules: the company's commitment, the background-check line, the members and the day the list was checked", () => {
    const html = htmlOf("/jobs/second-chance/chicago-il");
    expect(html).toContain("<h1>Jobs at Second Chance Business Coalition members in Chicago, IL</h1>");
    expect(html).toContain("This is about the company, not any one job: a background check may still apply");
    expect(html).toContain(`member list checked ${SCBC_LIST.checked}`);
    expect(html).toContain("The members we carry: Accenture, Allstate");
    expect(html).not.toMatch(/felon/i);
  });

  it("the city page and the national hub list their indexed pairs only, and their baked reads say the same", () => {
    const chi = htmlOf("/jobs/in/chicago-il");
    expect(chi).toContain("<h2>More ways to search jobs in Chicago</h2>");
    expect(chi).toContain('<a href="/jobs/part-time/chicago-il">Part-time jobs in Chicago, IL</a>');
    expect(parseCityPageBaked(bakedOf("/jobs/in/chicago-il", "rb-city-page-read"), "/jobs/in/chicago-il")!.hubPages).toEqual(cityHubPagesOfCity(cityPageOf("chicago-il")!).map((p) => p.path));
    expect(htmlOf("/jobs/in/houston-tx")).not.toContain(`href="${DUP_CITY}"`);
    expect(htmlOf("/jobs/in/boise-id")).not.toContain("More ways to search jobs in");
    const remote = htmlOf("/jobs/remote");
    expect(remote).toContain("<h2>Remote jobs by city</h2>");
    expect(remote).toContain('<a href="/jobs/remote/chicago-il">Remote jobs in Chicago, IL</a>');
    for (const p of OFF) expect(remote, p).not.toContain(`href="${p}"`);
    const hubBaked = parseDemandHubBaked(bakedOf("/jobs/remote", "rb-demand-hub-read"), "/jobs/remote")!;
    expect(hubBaked.cityHubs).toEqual(cityHubPagesOfHub(demandHubOf("remote")!).map((p) => p.path).filter((p) => !OFF.includes(p)));
  });

  it("a thin, a duplicate, an unlinked and an uncounted pair keep their own file, noindex, with no CollectionPage", () => {
    expect(htmlOf(THIN)).toMatch(/Openings matching Austin, TX and this page(?:&#39;|&#x27;|')s filter when it was counted/);
    expect(htmlOf(DUP_HUB)).toMatch(/Openings matching Denver, CO and this page(?:&#39;|&#x27;|')s filter when it was counted/);
    expect(htmlOf(UNLINKED[0])).not.toContain(`href="${ATLANTA}"`);
    expect(htmlOf(UNCOUNTED)).toContain("have not been counted recently");
    for (const p of OFF) expect(htmlOf(p), p).not.toContain('"@type":"CollectionPage"');
  });

  it("the crawl graph is clean: every indexed pair is reached within 3 clicks, no noindex pair has an inlink", () => {
    const v = judgeBake(join(OUT, "dist"));
    expect(v.failures).toEqual([]);
    for (const p of CITY_HUB_PAGES.filter((x) => !OFF.includes(x.path))) expect(v.depth.get(p.path), p.path).toBeLessThanOrEqual(3);
    for (const p of OFF) expect(v.inlinks.get(p)?.size ?? 0, p).toBe(0);
  });

  it("no indexed pair shares over 20% of its rows with its city page or national hub, and the ledger carries the pair reads", () => {
    for (const p of CITY_HUB_PAGES.filter((x) => !OFF.includes(x.path))) {
      const own = parseCityHubPageBaked(bakedOf(p.path, "rb-city-hub-read"), p.path)!;
      const city = parseCityPageBaked(bakedOf(p.city.path, "rb-city-page-read"), p.city.path)!;
      const hub = parseDemandHubBaked(bakedOf(p.hub.path, "rb-demand-hub-read"), p.hub.path)!;
      expect(townSharedWithMetro(own.read!.rows, city.read!.rows), p.path).toBeLessThanOrEqual(CITY_HUB_MAX_SHARED);
      expect(townSharedWithMetro(own.read!.rows, hub.read!.rows), p.path).toBeLessThanOrEqual(CITY_HUB_MAX_SHARED);
    }
    const ledger = JSON.parse(readFileSync(dist("prerender-ledger.json"), "utf8"));
    expect(Object.keys(ledger.cityHubPages).sort()).toEqual(CITY_HUB_PAGES.filter((p) => p.path !== UNCOUNTED).map((p) => p.path).sort());
  });
});
