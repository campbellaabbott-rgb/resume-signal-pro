// "JOBS IN <TOWN>" PAGES UNDER THEIR METRO (get-found round 19, 2026-12-31),
// at /jobs/in/<metro-st>/<town-st>. Pure data and pure functions, so the bake
// (scripts/prerender-seo.mjs, through its bundled data entry) and the React
// page (src/pages/TownJobs.tsx) read the same towns, the same two requests,
// the same proof that the place was searched, the same bar and the same words.
//
// A TOWN PAGE IS A CITY PAGE OF ITS OWN. Each town is read with the city
// pages' own request (cityPageListBody / cityPageFacetBody: the board's place
// filter, "Bellevue, WA", US, newest first) and judged by their own code
// (cityReadFrom): no ignored filter, the board's searched places name the
// town as a whole word, each printed row's stated place is one of those
// spellings and is in the town's own state (a namesake in another state,
// "Aurora, IL" for Aurora, CO, is never printed). It clears the city bar on
// that read alone (CITY_PAGE_MIN_OPENINGS openings, CITY_PAGE_MIN_ROWS rows,
// read within CITY_PAGE_MAX_AGE_DAYS); the metro's count is never borrowed.
//
// WHICH TOWNS. 38 suburbs of the city pages' metros were each counted with
// that request on 2026-12-31 (38 reads, get-found-1230/r19/reads.jsonl); the
// twelve listed here cleared the bar on their own read. The other 26 (Redmond
// 265, Mountain View 295, Naperville 215, Round Rock 247, Boulder 265, ...)
// have no page at all: no file, no route match, no link. A town listed here
// that later falls under the bar keeps its file, noindex and linked from
// nowhere, as a city page does.
//
// ROWS THAT GIVE ONLY A ZIP CODE are placed by the US Census Bureau's 2020
// ZCTA-to-place relationship file (src/lib/zip-place/us-zip-places.ts, a
// public-domain federal work already in the repo): cityZipOnlyPlace. A stated
// town is always read by its name, never overridden by its ZIP.
//
// NOT A COPY OF THE METRO PAGE. A town page lists the town's own rows (the
// board searched the town, not the metro), and it is indexed only while at
// most TOWN_PAGE_MAX_SHARED of its printed rows are also printed on its
// metro's page ("duplicate" otherwise), and only while that metro's page is
// itself indexed in the same bake ("unlinked" otherwise: the metro page is a
// town page's way in). The town page links up to its metro; the metro page
// lists its indexed towns.
import type { FieldCityMetro } from "./field-city-landers";
import {
  CITY_PAGES, CITY_PAGE_MIN_OPENINGS, CITY_PAGE_PREFIX, cityPageState, type CityCacheEntry, type CityEmployerShown, type CityPage, type CityPageState,
  type CityRead, type CityRow, parseCityPageBaked,
} from "./city-pages";

/** The React route these pages render at; the bake writes none until src/App.tsx routes it. */
export const TOWN_PAGE_ROUTE = "/jobs/in/:city/:town";
/** The page component src/App.tsx must render at TOWN_PAGE_ROUTE. */
export const TOWN_PAGE_COMPONENT = "TownJobs";

export interface TownPage extends CityPage {
  /** The metro's city page this town sits under: its address's first segment, the page it links up to. */
  parent: CityPage;
  /** Census places of their own in the town's state whose name ends with the town's ("North Bethesda"): their rows are not the town's (review 2). */
  neighbours: readonly string[];
}

const slugOf = (name: string, state: string) => `${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${state.toLowerCase()}`;

const town = (name: string, state: string, metroSlug: string, neighbours: readonly string[] = []): TownPage => {
  const parent = CITY_PAGES.find((c) => c.metro.slug === metroSlug);
  if (!parent) throw new Error(`town-pages: no city page ${metroSlug}`);
  const metro: FieldCityMetro = { slug: slugOf(name, state), city: name, state, location: `${name}, ${state}` };
  return { metro, path: `${parent.path}/${metro.slug}`, parent, neighbours };
};

/**
 * The towns, each counted 2026-12-31 with the page's own list request
 * (get-found-1230/r19/reads.jsonl), largest count first. Every one is a Census
 * 2020 place in its state (a test reads the ZCTA table).
 */
export const TOWN_PAGES: readonly TownPage[] = [
  town("Arlington", "VA", "washington-dc"), // 1,032
  town("McLean", "VA", "washington-dc"), // 940
  town("Scottsdale", "AZ", "phoenix-az"), // 813
  town("Cambridge", "MA", "boston-ma"), // 711
  town("Tempe", "AZ", "phoenix-az"), // 632
  town("Reston", "VA", "washington-dc"), // 579
  town("Aurora", "CO", "denver-co"), // 572
  town("Bethesda", "MD", "washington-dc", ["North Bethesda"]), // 564
  town("Palo Alto", "CA", "san-jose-ca", ["East Palo Alto"]), // 519
  town("Long Beach", "CA", "los-angeles-ca"), // 515
  town("Chandler", "AZ", "phoenix-az"), // 502
  town("Bellevue", "WA", "seattle-wa"), // 501
];

/** "<metro slug>/<town slug>", the two segments after /jobs/in/ (the worker mirrors this list; a test holds them equal). */
export const TOWN_PAGE_SLUGS: readonly string[] = TOWN_PAGES.map((t) => `${t.parent.metro.slug}/${t.metro.slug}`);

/** The town page the two address segments name, or null. */
export function townPageOf(city: string | undefined | null, townSlug: string | undefined | null): TownPage | null {
  const a = String(city ?? "").toLowerCase();
  const b = String(townSlug ?? "").toLowerCase().replace(/\/+$/, "");
  return TOWN_PAGES.find((t) => t.parent.metro.slug === a && t.metro.slug === b) ?? null;
}

/** A metro's town pages, in list order. */
export const townPagesOf = (c: Pick<CityPage, "path">): TownPage[] => TOWN_PAGES.filter((t) => t.parent.path === c.path);

/** The other town pages under the same metro. */
export const townPageSiblings = (t: TownPage): TownPage[] => TOWN_PAGES.filter((x) => x.parent.path === t.parent.path && x.path !== t.path);

/** Board reads per town per bake: its list, then its field counts (the city pages' two). */
export const TOWN_PAGE_READS_PER_TOWN = 2;
/**
 * The board reads one bake spends on these pages: its own share of the bake's
 * call ceiling (scripts/prerender-seo.mjs BAKE_BOARD_CALL_BUDGET, 750, which
 * does not move), taken from the posting block's share (581 -> 569). 12 = six
 * towns a bake, the longest since read first, so all twelve are re-read every
 * second bake, well inside CITY_PAGE_MAX_AGE_DAYS.
 */
export const TOWN_PAGE_READS = 12;

/** A town page is indexed only while at most this share of its printed rows are also printed on its metro's page. */
export const TOWN_PAGE_MAX_SHARED = 0.2;

/** The share of a town page's printed rows that its metro's page also prints (by posting id); 0 with no rows. */
export function townSharedWithMetro(townRows: ReadonlyArray<Pick<CityRow, "id">> | null | undefined, metroRows: ReadonlyArray<Pick<CityRow, "id">> | null | undefined): number {
  const own = Array.isArray(townRows) ? townRows : [];
  if (!own.length) return 0;
  const metro = new Set((Array.isArray(metroRows) ? metroRows : []).map((r) => r.id));
  return own.filter((r) => metro.has(r.id)).length / own.length;
}

/**
 * What a town page is: the city states (cityPageState, the same bar), and
 * two more that keep a town that cleared the bar off the index: "duplicate"
 * (more than TOWN_PAGE_MAX_SHARED of its rows are on its metro's page) and
 * "unlinked" (its metro's page is not indexed in this bake, so nothing would
 * lead to it). Only "indexed" is in the sitemap, and only an indexed page is linked.
 */
export type TownPageState = CityPageState | "duplicate" | "unlinked";

export function townPageState(entry: CityCacheEntry | null | undefined, today: string, metro: { indexed: boolean; rows?: ReadonlyArray<Pick<CityRow, "id">> | null; siblings?: ReadonlyArray<ReadonlyArray<Pick<CityRow, "id">>> }): TownPageState {
  const own = cityPageState(entry, today);
  if (own !== "indexed") return own;
  // The bar on the town's own share of the board's count (review M1): the
  // count times the share of the returned rows the page kept as the town's.
  if (townOpeningsHere(entry!) < CITY_PAGE_MIN_OPENINGS) return "thin";
  if (!metro.indexed) return "unlinked";
  if (townSharedWithMetro(entry!.rows, metro.rows) > TOWN_PAGE_MAX_SHARED) return "duplicate";
  // Nor a copy of a sibling town indexed before it (multi-place rows, review L).
  return (metro.siblings ?? []).some((rows) => townSharedWithMetro(entry!.rows, rows) > TOWN_PAGE_MAX_SHARED) ? "duplicate" : "indexed";
}

/** The board's count scaled by the share of its returned rows the page kept (all of it when the read does not say). */
export function townOpeningsHere(entry: Pick<CityCacheEntry, "total" | "sampled" | "asked">): number {
  const total = typeof entry.total === "number" ? entry.total : 0;
  const asked = typeof entry.asked === "number" && entry.asked > 0 ? entry.asked : null;
  const kept = typeof entry.sampled === "number" ? entry.sampled : null;
  // A read that does not say how many rows it was given is not counted for a town (review 2): 0, so "thin" until re-read.
  return asked && kept !== null ? Math.floor((total * Math.min(kept, asked)) / asked) : 0;
}

/** A state whose read is printed: the bar cleared, or a count under it, or one kept off the index by the metro. */
export const townPagePrintable = (s: TownPageState) => s === "indexed" || s === "thin" || s === "duplicate" || s === "unlinked";

/** The page's own sentences, in English (the main locale's jobsPage.townPage.*; a test holds them equal). Every other line is the city page's (jobsPage.cityPage.*). */
export const TOWN_PAGE_EN = {
  seoTitle: "Jobs in {{place}}",
  seoTitleCount: "{{n}} Jobs in {{place}}",
  seoTitleFields: "{{n}} Jobs in {{place}}: {{fields}} & More",
  seoDescription: "Live openings in {{place}}, near {{metro}}, from employers' own hiring systems: the newest postings, the top fields and who is hiring most. Apply on the employer's site.",
  seoDescriptionCount: "{{exact}} live openings in {{place}}, near {{metro}}, {{countsDay}}: the newest, the top fields and who is hiring most, from employers' own hiring systems.",
  nearbyTowns: "Towns near {{city}}",
  otherTowns: "Other towns near {{city}}",
  zipNote: "{{n}} of these state only a ZIP code: each is placed in {{place}} by the US Census Bureau's 2020 ZIP-to-place table.",
} as const;

export type TownPageWord = keyof typeof TOWN_PAGE_EN;
export const townPageKey = (leaf: TownPageWord) => `jobsPage.townPage.${leaf}`;

/** THE BAKED READ, HANDED TO THE REACT PAGE (the city pages' handoff, with a town's own id). */
export const TOWN_PAGE_DATA_ID = "rb-town-page-read";

export interface TownPageBaked {
  path: string;
  state: TownPageState;
  at: string | null;
  read: CityRead | null;
  /** The metro's city page when it is indexed in the same bake (the page links up to it), else null. */
  metro: string | null;
  /** The other town pages under the same metro that cleared their bar in the same bake. */
  towns: string[];
  /** The employers as the bake printed them. */
  employers: CityEmployerShown[];
}

export const townPageBakedScript = (b: TownPageBaked) =>
  `<script type="application/json" id="${TOWN_PAGE_DATA_ID}">${JSON.stringify(b).replace(/</g, "\\u003c")}</script>`;

const TOWN_STATES: readonly TownPageState[] = ["indexed", "thin", "stale", "uncounted", "unfiltered", "duplicate", "unlinked"];

/** The baked read in `text`, when it is one and was written for `path`; else null. */
export function parseTownPageBaked(text: string | null | undefined, path: string): TownPageBaked | null {
  if (!text) return null;
  const t = TOWN_PAGES.find((x) => x.path === path);
  if (!t) return null;
  let b: unknown;
  try { b = JSON.parse(text); } catch { return null; }
  if (!b || typeof b !== "object") return null;
  const o = b as Record<string, unknown>;
  if (o.path !== path || !TOWN_STATES.includes(o.state as TownPageState)) return null;
  const state = o.state as TownPageState;
  const metro = o.metro === t.parent.path ? t.parent.path : null;
  const towns = Array.isArray(o.towns) ? (o.towns as unknown[]).filter((x): x is string => typeof x === "string" && townPageSiblings(t).some((s) => s.path === x)) : [];
  // The read itself is parsed as a city page's (the same shape and checks), under the "thin" state when it is printable.
  const asCity = parseCityPageBaked(JSON.stringify({ ...o, path: t.parent.path, state: townPagePrintable(state) ? "thin" : "uncounted", pairs: [], cities: [], townPages: [] }), t.parent.path);
  if (!asCity) return null;
  if (townPagePrintable(state) && !asCity.read) return null;
  return { path, state, at: townPagePrintable(state) ? asCity.at : null, read: townPagePrintable(state) ? asCity.read : null, metro, towns, employers: townPagePrintable(state) ? asCity.employers : [] };
}

/** Whether src/App.tsx routes these pages: the route string with the page component as its element. */
export function townPageRouteArmed(appSource: string): boolean {
  const s = String(appSource ?? "");
  const at = s.indexOf(`path="${TOWN_PAGE_ROUTE}"`);
  if (at < 0) return false;
  const end = s.indexOf("\n", at);
  const line = s.slice(at, end < 0 ? s.length : end);
  return line.includes(`<${TOWN_PAGE_COMPONENT}`);
}

/** Every town page address is under the city pages' prefix and a city page's own address (a test holds it). */
export const townPathOk = (t: TownPage) => t.path.startsWith(CITY_PAGE_PREFIX) && t.path.startsWith(`${t.parent.path}/`);
