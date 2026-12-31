/**
 * "JOBS IN <CITY>" PAGES, PART 2 (get-found round 17, 2026-12-31).
 *
 * Held here:
 *   - the 36 metros round 17 added, each counted 2026-12-31 with the page's own
 *     request (get-found-1230/r17/reads.jsonl): their spellings and slugs, the
 *     worker mirror, the one that fell under the bar (Jersey City) left out;
 *   - the budget: 20 cities a bake, every one within three bakes, under 750;
 *   - round 16's open LOWs: a row's state read from a ZIP ("Boulder City NV
 *     89005"), from a code closing a part ("Dallas TX") and from a leading full
 *     state name ("Texas - Dallas"); "·"-joined places; a 429 anywhere earlier
 *     in the bake stops the city block before its first ask;
 *   - the first suburb step: how the rows split between the city and the
 *     towns the board searched with it, carried in the ledger and the baked read.
 */
import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
  CITY_PAGES, CITY_PAGE_EN, CITY_PAGE_METROS, CITY_PAGE_PLACE_MIN_ROWS, CITY_PAGE_READS, CITY_PAGE_READS_PER_CITY, CITY_PAGE_SLUGS,
  cityPageBakedScript, cityPageOf, cityPlacesFrom, cityReadFrom, cityRowInState, cityTownOfPlace, cityTownsOfPlace, nextCityCache, parseCityPageBaked, type CityRead,
} from "@/data/city-pages";
import { CITY_PAGE_SLUGS as WORKER_CITY_SLUGS, hasRoute } from "../../cloudflare/unknown-path-status/worker.mjs";

const ROOT = resolve(__dirname, "../..");

/** Round 17's metros as the 12-31 reads counted them (list action, "City, ST", country US, newest, 60 rows). */
const ADDED: ReadonlyArray<[string, number]> = [
  ["Washington, DC", 2812], ["Las Vegas, NV", 2283], ["San Antonio, TX", 2120], ["Columbus, OH", 2073], ["Indianapolis, IN", 1794],
  ["Tampa, FL", 1772], ["Cincinnati, OH", 1747], ["Orlando, FL", 1596], ["Louisville, KY", 1517], ["Richmond, VA", 1423],
  ["Fort Worth, TX", 1402], ["Jacksonville, FL", 1386], ["Portland, OR", 1279], ["Tucson, AZ", 1259], ["Omaha, NE", 1243],
  ["Salt Lake City, UT", 1146], ["St. Louis, MO", 1113], ["Memphis, TN", 1098], ["Oklahoma City, OK", 1082], ["Santa Clara, CA", 1056],
  ["Kansas City, MO", 1040], ["Albuquerque, NM", 1001], ["Milwaukee, WI", 970], ["Plano, TX", 934], ["Baltimore, MD", 928],
  ["Boise, ID", 898], ["Birmingham, AL", 839], ["Sacramento, CA", 751], ["Irving, TX", 740], ["Cleveland, OH", 711],
  ["Irvine, CA", 689], ["Sunnyvale, CA", 689], ["Hartford, CT", 619], ["New Orleans, LA", 606], ["Durham, NC", 602], ["Buffalo, NY", 590],
];

describe("the metros round 17 added", () => {
  it("are the 36 the 12-31 reads counted over the bar, largest first, after round 16's 22, mirrored by the worker", () => {
    expect(CITY_PAGE_METROS).toHaveLength(58);
    expect(CITY_PAGE_METROS.slice(22).map((m) => m.location)).toEqual(ADDED.map(([l]) => l));
    for (const [, n] of ADDED) expect(n).toBeGreaterThanOrEqual(500);
    expect([...ADDED.map(([, n]) => n)]).toEqual([...ADDED.map(([, n]) => n)].sort((a, b) => b - a));
    expect([...WORKER_CITY_SLUGS]).toEqual([...CITY_PAGE_SLUGS]);
    expect(new Set(CITY_PAGE_SLUGS).size).toBe(58);
    expect(cityPageOf("st-louis-mo")!.metro.location).toBe("St. Louis, MO");
    expect(cityPageOf("washington-dc")!.metro.location).toBe("Washington, DC");
    expect(cityPageOf("salt-lake-city-ut")!.path).toBe("/jobs/in/salt-lake-city-ut");
    for (const c of CITY_PAGES) expect(hasRoute(c.path), c.path).toBe(true);
    // Under the bar on 12-31 (445): no page.
    expect(cityPageOf("jersey-city-nj")).toBeNull();
    expect(hasRoute("/jobs/in/jersey-city-nj")).toBe(false);
  });

  it("reads 20 cities a bake (40 calls), every city within three bakes, from the posting block's share under 750", () => {
    expect(CITY_PAGE_READS).toBe(40);
    expect((CITY_PAGE_READS / CITY_PAGE_READS_PER_CITY) * 3).toBeGreaterThanOrEqual(CITY_PAGES.length);
    const bake = readFileSync(join(ROOT, "scripts/prerender-seo.mjs"), "utf8");
    expect(bake).toMatch(/const BAKE_BOARD_CALL_BUDGET = 750;/);
  });
});

describe("a row's state, read the ways the board's rows write it (round 16's open LOWs)", () => {
  it("reads a ZIP as its state, so a namesake with a ZIP stays off another state's page", () => {
    expect(cityRowInState("Boulder City NV 89005", "CO")).toBe(false);
    expect(cityRowInState("Boulder City, NV 89005", "CO")).toBe(false);
    expect(cityRowInState("Lone Tree 51755", "CO")).toBe(false);
    expect(cityRowInState("Boulder, CO 80301", "CO")).toBe(true);
    expect(cityRowInState("Denver 80202", "CO")).toBe(true);
    expect(cityRowInState("Denver 80202-1234", "NC")).toBe(false);
    expect(cityRowInState("Chicago, IL 60601", "IL")).toBe(true);
  });

  it("reads a code closing a part and a leading full state name", () => {
    expect(cityRowInState("Dallas TX", "TX")).toBe(true);
    expect(cityRowInState("Dallas TX", "OK")).toBe(false);
    expect(cityRowInState("Texas - Dallas", "TX")).toBe(true);
    expect(cityRowInState("Georgia - Columbus", "OH")).toBe(false);
    expect(cityRowInState("Nevada, Las Vegas", "NV")).toBe(true);
    // A state's name that is the town itself, with the metro's state beside it, stays in.
    expect(cityRowInState("Washington, PA", "PA")).toBe(true);
    expect(cityRowInState("Indiana, PA", "PA")).toBe(true);
    expect(cityRowInState("Washington, D.C.", "DC")).toBe(true);
    expect(cityRowInState("Washington DC", "DC")).toBe(true);
    expect(cityRowInState("Washington, DC 20001", "DC")).toBe(true);
    expect(cityRowInState("Seattle, Washington", "DC")).toBe(false);
    // A bare name is a place, not a state.
    expect(cityRowInState("New York", "NY")).toBe(true);
    expect(cityRowInState("Washington", "DC")).toBe(true);
    // Round 16's cases hold.
    expect(cityRowInState("Charlotte, MI", "NC")).toBe(false);
    expect(cityRowInState("Boston (Co-op)", "MA")).toBe(true);
    expect(cityRowInState("Winston-Salem, NC", "NC")).toBe(true);
  });

  it("reads places joined by a middle dot, keeping a row that names the metro's state among others", () => {
    expect(cityRowInState("Columbus, OH · Denver,  CO", "OH")).toBe(true);
    expect(cityRowInState("Bethesda, MD · Wilmington, DE · Newark, DE", "MD")).toBe(true);
    expect(cityRowInState("Bethesda, MD · Wilmington, DE", "OH")).toBe(false);
    const columbus = cityPageOf("columbus-oh")!;
    const searched = ["Columbus, OH", "Columbus, Ohio", "OH - Columbus"];
    const row = (i: number, location: string) => ({ id: `greenhouse:realco:${i}`, title: `Role ${i}`, company: "Realco", token: "realco", location, country: "US" });
    const read = cityReadFrom(columbus, 200, { total: 2073, locationSearched: searched, jobs: [row(1, "Columbus, OH · Denver,  CO"), row(2, "Columbus, GA"), row(3, "Columbus, Ohio"), row(4, "Columbus, IN")] })!;
    expect(read.rows.map((r) => r.place)).toEqual(["Columbus, OH · Denver,  CO", "Columbus, Ohio"]);
  });
});

describe("the first suburb step: where the rows are", () => {
  const CHICAGO = cityPageOf("chicago-il")!;
  const DALLAS = cityPageOf("dallas-tx")!;
  const r = (location: string) => ({ location });

  it("names the town each stated place names, without its state, ZIP or country", () => {
    expect(cityTownOfPlace("Naperville, IL")).toBe("Naperville");
    expect(cityTownOfPlace("TX - Round Rock")).toBe("Round Rock");
    expect(cityTownOfPlace("TX-Round Rock")).toBe("Round Rock");
    expect(cityTownOfPlace("Boulder CO 80301")).toBe("Boulder");
    expect(cityTownOfPlace("Denver, Colorado, United States")).toBe("Denver");
    expect(cityTownOfPlace("Winston-Salem, NC")).toBe("Winston-Salem");
    expect(cityTownOfPlace("Illinois")).toBeNull();
    expect(cityTownOfPlace("60601")).toBeNull();
    // Review 1: a label before the town, a code glued on by a dash, a job or store number that is not a ZIP.
    expect(cityTownsOfPlace("Remote - Naperville, IL")).toEqual(["Remote", "Naperville"]);
    expect(cityTownOfPlace("Naperville-IL")).toBe("Naperville");
    expect(cityTownOfPlace("Round Rock-TX")).toBe("Round Rock");
    expect(cityTownOfPlace("Winston-Salem, NC")).toBe("Winston-Salem");
    expect(cityRowInState("Boulder (Job 51234)", "CO")).toBe(true);
    expect(cityRowInState("Store 12345 - Boulder", "CO")).toBe(true);
    expect(cityRowInState("Boulder #51234", "CO")).toBe(true);
    expect(cityRowInState("Lone Tree 51755", "CO")).toBe(false);
    // Review 2: Idaho's code before its ZIP is a state, not an "id" label.
    expect(cityRowInState("Meridian, ID 83642", "CO")).toBe(false);
    expect(cityRowInState("Meridian ID 83642", "ID")).toBe(true);
    expect(cityRowInState("Boulder (Req ID 51234)", "CO")).toBe(true);
    expect(cityPlacesFrom(cityPageOf("chicago-il")!, [r("Hybrid - Naperville"), r("Naperville-IL"), r("Chicago, IL"), r("Chicago-IL")], ["Naperville"])).toEqual([{ name: "Chicago", n: 2 }, { name: "Naperville", n: 2 }]);
  });

  it("counts the rows by the board's searched towns, at least two each, at least two places, largest first", () => {
    const rows = [
      ...Array.from({ length: 6 }, () => r("Chicago, IL")),
      ...Array.from({ length: 3 }, () => r("Naperville, IL 60540")),
      r("Schaumburg, IL"),
      ...Array.from({ length: 3 }, () => r("Skokie, Illinois")),
      r("Gary, IN"),
      r("Remote"),
      r("Austin, TX; Naperville, IL"),
    ];
    expect(CITY_PAGE_PLACE_MIN_ROWS).toBe(2);
    expect(cityPlacesFrom(CHICAGO, rows, ["Naperville", "Schaumburg", "Skokie"])).toEqual([
      { name: "Chicago", n: 6 }, { name: "Naperville", n: 4 }, { name: "Skokie", n: 3 },
    ]);
    // A city the board searched alone names no towns; one qualifying place is no list.
    expect(cityPlacesFrom(DALLAS, Array.from({ length: 9 }, () => r("Dallas, TX")), [])).toEqual([]);
    expect(cityPlacesFrom(CHICAGO, [...Array.from({ length: 9 }, () => r("Chicago, IL")), r("Naperville, IL")], ["Naperville"])).toEqual([]);
  });

  it("is carried in the ledger and the baked read, and a baked read without it reads as none", () => {
    const jobs = Array.from({ length: 30 }, (_, i) => ({
      id: `greenhouse:realco:${5000 + i}`, title: `Nurse ${i}`, company: "Realco", token: "realco", country: "US",
      location: i % 3 ? "Chicago, IL" : "Naperville, IL",
    }));
    const read = cityReadFrom(CHICAGO, 200, { total: 7766, jobs, locationSearched: ["Chicago", "Naperville"] })!;
    expect(read.places).toEqual([{ name: "Chicago", n: 20 }, { name: "Naperville", n: 10 }]);
    const next = nextCityCache({}, new Map([[CHICAGO.path, read]]), "2026-12-31");
    expect(next[CHICAGO.path].places).toEqual(read.places);
    const carried = nextCityCache(next, new Map(), "2027-01-02");
    expect(carried[CHICAGO.path].places).toEqual(read.places);
    const html = cityPageBakedScript({ path: CHICAGO.path, state: "indexed", at: "2026-12-31", read, pairs: [], cities: [], employers: [] });
    const text = /<script[^>]*>([\s\S]*)<\/script>/.exec(html)![1];
    expect(parseCityPageBaked(text, CHICAGO.path)!.read!.places).toEqual(read.places);
    const bare = JSON.parse(text);
    delete bare.read.places;
    bare.read.places = [{ name: 3 }, "x"];
    expect(parseCityPageBaked(JSON.stringify(bare), CHICAGO.path)!.read!.places).toEqual([]);
    expect(CITY_PAGE_EN.places).toBe("Where the newest {{sampled}} openings are");
    expect((read as CityRead).sampled).toBe(30);
  });
});

describe("a 429 earlier in the bake stops the city block (round 16's open LOW)", () => {
  const bake = readFileSync(join(ROOT, "scripts/prerender-seo.mjs"), "utf8");
  it("every board read before the city block marks a 429, and the city block asks nothing once one is marked", () => {
    expect(bake).toMatch(/const noteBoardStatus = \(status, by\) => \{ if \(status === 429 && !boardRefusal\.by\) boardRefusal\.by = by; \};/);
    const cityAt = bake.indexOf("const cityPageRun = await");
    const before = bake.slice(0, cityAt);
    // Every job-board fetch before the city block is followed by its mark.
    // Round 18 moved the city block above the shell (the footer's city row),
    // so the facets read is now the only board read before it.
    const fetches = [...before.matchAll(/await fetch\(`\$\{(\w+)\}\/functions\/v1\/job-board`/g)];
    expect(fetches.length).toBe(1);
    for (const f of fetches) {
      const tail = before.slice(f.index!, f.index! + 1200);
      expect(tail, f[1]).toMatch(/noteBoardStatus\((?:fr|r)\.status, "/);
    }
    const city = bake.slice(cityAt, bake.indexOf("return { armed, reads, order, unread, calls, refused, refusedBefore, states, unfiltered };", cityAt));
    expect(city).toMatch(/const refusedBefore = boardRefusal\.by;\s*let refused = refusedBefore !== null;/);
    expect(city).toMatch(/if \(refused \|\| boardRefusal\.by \|\| !cityPageBudget\.take\(\)\) return null;/);
    expect(city).toMatch(/for \(const city of order\) \{\s*if \(refused\) \{ unread\+\+; continue; \}/);
    expect(bake).toMatch(/the board refused \$\{refusedBefore\} with 429 earlier in this bake, so none was asked/);
  });
});

describe("the real bake, with a board that refuses the facets read", () => {
  it("asks the city pages nothing after that 429, and says why", () => {
    const out = mkdtempSync(join(tmpdir(), "city-429-"));
    try {
      mkdirSync(join(out, "dist"), { recursive: true });
      copyFileSync(join(ROOT, "index.html"), join(out, "dist", "index.html"));
      // A stand-in for the network: the board refuses the facets read with
      // 429 (round 18: the city block now reads before the field x city
      // pairs, so the facets read is the read before it), and counts every
      // city read (there must be none); every other address is a 404.
      const mock = join(out, "mock-fetch.mjs");
      writeFileSync(mock, `globalThis.fetch = async (url, opts = {}) => {
  const u = String(url);
  if (!u.includes("/functions/v1/job-board")) return new Response("no", { status: 404 });
  let b = null; try { b = JSON.parse(opts.body || "null"); } catch {}
  if (b && b.includeFacets === true && b.limit === 1 && !b.location) return new Response("{}", { status: 429 });
  if (b && b.location && !b.category) process.stderr.write("[mock] CITY READ " + b.location + "\\n");
  return new Response("{}", { status: 200, headers: { "content-type": "application/json" } });
};
`);
      const log = execFileSync("node", ["--import", mock, join(ROOT, "scripts/prerender-seo.mjs")], {
        cwd: ROOT,
        env: { ...process.env, PRERENDER_OUT: out, PRERENDER_OFFLINE: "", PRERENDER_LEDGER_IN: join(ROOT, "public/prerender-ledger.json"), VITE_SUPABASE_URL: "https://board.test", VITE_SUPABASE_PUBLISHABLE_KEY: "k" },
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
        maxBuffer: 64 * 1024 * 1024,
      });
      expect(log).toMatch(/city pages: 58 written, 0 indexed [\s\S]*read 0 of 20 asked in 0 board call\(s\) of 40 \(20 unread, the board refused the board facets read with 429 earlier in this bake, so none was asked\)/);
      expect(log).toMatch(/field x city pages: [\s\S]*the board refused the board facets read with 429 earlier in this bake, so none was asked/);
    } finally {
      rmSync(out, { recursive: true, force: true });
    }
  }, 300_000);
});
