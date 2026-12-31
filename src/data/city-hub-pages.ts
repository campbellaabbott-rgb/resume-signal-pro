// "REMOTE JOBS IN <CITY>", "ENTRY-LEVEL JOBS IN <CITY>", ... : A DEMAND HUB'S
// FILTER ON A CITY PAGE'S PLACE (get-found round 20, 2026-12-31), at
// /jobs/<hub>/<city-st>. Pure data and pure functions, so the bake
// (scripts/prerender-seo.mjs, through its bundled data entry) and the React
// page (src/pages/CityHubJobs.tsx) read the same pairs, the same request, the
// same proof, the same bar and the same words.
//
// ONE REQUEST, BOTH FILTERS. Each pair sends the board the city page's own
// list request (cityPageListBody: the place "Chicago, IL", US, newest first,
// 60 rows) with the hub's own filter added (demand-hubs.ts: workMode remote,
// experience entry, employmentType part_time, or the Second Chance Business
// Coalition members' board tokens). Its answer is printed only when BOTH
// proofs hold: the board named no ignored filter at all and its searched
// places name the city (cityPlaceConfirmed), and it applied the hub's filter
// (demandHubFilterHonoured); and a row is printed only when it carries the
// hub's own value (demandHubRowMatches) AND its stated place is one the board
// searched, in the city's own state (cityReadFrom, the city pages' code).
// No degree is not paired: its filter is not live (demand-hubs.ts waitsOn).
//
// WHICH PAIRS. 36 pairs (the four live hubs in the nine metros with the most
// openings among round 16-17's) were each read with that request on
// 2026-12-31 (get-found-1230/r20/reads.jsonl), plus the four national hubs'
// own reads for the overlap check. Every read: 200, no ignoredFilters, not
// capped, the board's searched places the metro's own. The 26 pairs below
// cleared the bar on that read; the other 10 (part-time outside Chicago and
// Austin, second chance in Denver, San Francisco and Washington) have no page
// at all: no file, no route match, no link.
//
// THE BAR (CITY_HUB_MIN_OPENINGS, CITY_HUB_MIN_ROWS, CITY_HUB_MIN_EMPLOYERS).
// A pair is indexed only when its own read counts at least 100 openings HERE
// (the board's count scaled by the share of its returned rows the page kept:
// a row in another state, with no searched place, or without the hub's value
// is not here; townOpeningsHere, round 19's rule), prints at least 20 rows
// (the city pages' row bar) from at least 5 employers, read within 7 days.
// Why 100: twice the national hub's opening bar (50), so a city slice of a hub
// is never thinner than the hub itself may be, and on the 12-31 reads it sits
// in the one gap in the counts: the pairs over it run 115 to 1,332, the next
// ones under it 95, 76, 65, 56, 46, 40, 30, 24, 24 (all of part-time outside
// Chicago and Austin, second chance in San Francisco and Washington), counts
// that a day's churn would flip in and out of the index (round 19 saw that at
// 501-502). Why 5 employers: a page that prints one or two companies' jobs
// is those companies' pages under another name (second chance in Denver
// printed 18 of its 25 rows from two members across 4 employers in all, so it
// has no page; New York's prints 5).
//
// NOT A COPY OF THE CITY PAGE OR THE NATIONAL HUB (CITY_HUB_MAX_SHARED). A pair
// is indexed only while at most 20% of its printed rows are also printed on
// its metro's city page, on its national hub page, or on another pair of the
// same city indexed before it ("duplicate" otherwise), and only while both its
// metro's page and its national hub are indexed in the same bake ("unlinked"
// otherwise: those two pages are its ways in). Pairs of one city are judged
// largest first, so of two that share rows the bigger one stays. Measured
// 12-31 (printed rows against printed rows): at most 20% shared with the metro
// page (entry level in Dallas and Atlanta, remote in Atlanta: exactly 5 of 25),
// at most 4% with the national hub, and 24% between remote and entry level in
// Dallas (the one pair today the bake would hold back as "duplicate").
//
// SECOND CHANCE KEEPS ITS RULES (round 6 / round 27). A second-chance pair
// lists only rows of the coalition members we carry, prints the hub's own
// "means" sentence (a commitment by the company, never a promise about one
// job; a background check may still apply; the federal bar for banks and
// insurers) with the day the member list was checked, and the members by name.
import {
  CITY_PAGES, cityAnswerUnfiltered, cityPageListBody, cityPageState, cityReadFrom, parseCityPageBaked,
  type CityCacheEntry, type CityEmployerShown, type CityPage, type CityPageState, type CityRead, type CityRow, type ZipPlaceOf,
} from "./city-pages";
import { DEMAND_HUBS, demandHubAnswerUnfiltered, demandHubFilterHonoured, demandHubRowMatches, type DemandHub, type DemandHubSlug } from "./demand-hubs";
import { townOpeningsHere, townSharedWithMetro } from "./town-pages";

/** The page component src/App.tsx must render at each hub's "/jobs/<hub>/:city". */
export const CITY_HUB_PAGE_COMPONENT = "CityHubJobs";

export interface CityHubPage extends CityPage {
  /** The demand hub whose filter the page adds. */
  hub: DemandHub;
  /** The city page whose place the page reads: the page it links up to. */
  city: CityPage;
}

const pair = (hubSlug: DemandHubSlug, metroSlug: string): CityHubPage => {
  const hub = DEMAND_HUBS.find((h) => h.slug === hubSlug);
  const city = CITY_PAGES.find((c) => c.metro.slug === metroSlug);
  if (!hub || hub.waitsOn) throw new Error(`city-hub-pages: no live hub ${hubSlug}`);
  if (!city) throw new Error(`city-hub-pages: no city page ${metroSlug}`);
  return { metro: city.metro, path: `${hub.path}/${city.metro.slug}`, hub, city };
};

/**
 * The pairs, each read 2026-12-31 with the page's own request
 * (get-found-1230/r20/reads.jsonl; judged by this file's code in
 * get-found-1230/r20/gate.json), by hub, largest count first. The comment is
 * the board's count, then the openings here (the bar's number).
 */
export const CITY_HUB_PAGES: readonly CityHubPage[] = [
  pair("remote", "chicago-il"), // 490 -> 490
  pair("remote", "new-york-ny"), // 306 -> 306
  pair("remote", "dallas-tx"), // 235 -> 235
  pair("remote", "atlanta-ga"), // 219 -> 219
  pair("remote", "austin-tx"), // 216 -> 216
  pair("remote", "san-francisco-ca"), // 178 -> 178
  pair("remote", "washington-dc"), // 177 -> 177
  pair("remote", "houston-tx"), // 156 -> 156
  pair("remote", "denver-co"), // 154 -> 148 (2 of 56 rows out of state)
  pair("entry-level", "chicago-il"), // 1,332
  pair("entry-level", "new-york-ny"), // 1,013
  pair("entry-level", "austin-tx"), // 700
  pair("entry-level", "houston-tx"), // 628
  pair("entry-level", "denver-co"), // 615
  pair("entry-level", "dallas-tx"), // 522
  pair("entry-level", "atlanta-ga"), // 421
  pair("entry-level", "san-francisco-ca"), // 351
  pair("entry-level", "washington-dc"), // 341
  pair("part-time", "chicago-il"), // 146
  pair("part-time", "austin-tx"), // 115
  pair("second-chance", "new-york-ny"), // 451 (5 employers)
  pair("second-chance", "chicago-il"), // 391
  pair("second-chance", "houston-tx"), // 220
  pair("second-chance", "dallas-tx"), // 193
  pair("second-chance", "austin-tx"), // 137
  pair("second-chance", "atlanta-ga"), // 136
];

/** "<hub>/<city slug>", the two segments after /jobs/ (the worker mirrors this list; a test holds them equal). */
export const CITY_HUB_PAGE_SLUGS: readonly string[] = CITY_HUB_PAGES.map((p) => `${p.hub.slug}/${p.city.metro.slug}`);

/** The hubs that have at least one pair: each gets its route "/jobs/<hub>/:city". */
export const CITY_HUB_HUBS: readonly DemandHub[] = DEMAND_HUBS.filter((h) => CITY_HUB_PAGES.some((p) => p.hub.slug === h.slug));

/** The React route a hub's pairs render at. */
export const cityHubRoute = (h: Pick<DemandHub, "path">) => `${h.path}/:city`;

/** The pair the hub and the address's city segment name, or null. */
export function cityHubPageOf(hubSlug: string | undefined | null, city: string | undefined | null): CityHubPage | null {
  const h = String(hubSlug ?? "").toLowerCase();
  const c = String(city ?? "").toLowerCase().replace(/\/+$/, "");
  return CITY_HUB_PAGES.find((p) => p.hub.slug === h && p.city.metro.slug === c) ?? null;
}

/** A city page's pairs, in list order. */
export const cityHubPagesOfCity = (c: Pick<CityPage, "path">): CityHubPage[] => CITY_HUB_PAGES.filter((p) => p.city.path === c.path);
/** A hub's pairs, in list order. */
export const cityHubPagesOfHub = (h: Pick<DemandHub, "slug">): CityHubPage[] => CITY_HUB_PAGES.filter((p) => p.hub.slug === h.slug);
/** The other pairs in the same city (other hubs), and the same hub in other cities. */
export const cityHubSameCity = (p: CityHubPage): CityHubPage[] => CITY_HUB_PAGES.filter((x) => x.city.path === p.city.path && x.path !== p.path);
export const cityHubSameHub = (p: CityHubPage): CityHubPage[] => CITY_HUB_PAGES.filter((x) => x.hub.slug === p.hub.slug && x.path !== p.path);

/** The one request both runtimes send: the city page's list request with the hub's filter. */
export function cityHubListBody(p: CityHubPage): Record<string, unknown> {
  return { ...cityPageListBody(p.city), ...p.hub.filter };
}

/** A 200 answer that did not confirm the place, or did not apply the hub's filter: printed as nothing, never as a list. */
export function cityHubAnswerUnfiltered(p: CityHubPage, status: number, body: unknown): boolean {
  return cityAnswerUnfiltered(p, status, body) || demandHubAnswerUnfiltered(p.hub, status, body);
}

/**
 * The board's answer as the pair's read, or null when it is not one to print:
 * not a 200, the hub's filter not applied, the place not confirmed, or no
 * count. The rows are the city pages' (cityReadFrom) out of the answer's rows
 * that carry the hub's own value; `asked` is every row the board returned, so
 * the bar's openings-here count drops the rest.
 */
export function cityHubReadFrom(p: CityHubPage, status: number, body: unknown, pagePathOf?: (id: string) => string | null, zipPlaceOf?: ZipPlaceOf | null): CityRead | null {
  if (status !== 200 || !body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  if (!Array.isArray(b.jobs) || !demandHubFilterHonoured(p.hub, b)) return null;
  const jobs = (b.jobs as unknown[]).filter((r): r is Record<string, unknown> => !!r && typeof r === "object" && demandHubRowMatches(p.hub, r as Record<string, unknown>));
  const read = cityReadFrom(p, 200, { ...b, jobs }, null, pagePathOf, zipPlaceOf);
  return read ? { ...read, places: [], asked: (b.jobs as unknown[]).length } : null;
}

/** Board reads per pair per bake: its list (no field counts: the page lists none). */
export const CITY_HUB_READS_PER_PAGE = 1;
/**
 * The board reads one bake spends on these pages: its own share of the bake's
 * call ceiling (scripts/prerender-seo.mjs BAKE_BOARD_CALL_BUDGET, 750, which
 * does not move), taken from the posting block's share (569 -> 556). 13 = half
 * the 26 pairs a bake, the longest since read first, so every pair is re-read
 * every second bake, well inside CITY_HUB_MAX_AGE_DAYS.
 */
export const CITY_HUB_READS = 13;

/** At least this many openings here (townOpeningsHere), or no indexed page: twice the national hub's bar. */
export const CITY_HUB_MIN_OPENINGS = 100;
/** At least this many rows printed, or no indexed page (the city pages' row bar). */
export const CITY_HUB_MIN_ROWS = 20;
/** At least this many employers among the printed rows, or no indexed page. */
export const CITY_HUB_MIN_EMPLOYERS = 5;
/** A pair is indexed only while at most this share of its printed rows are on its metro's page, its national hub, or a same-city pair. */
export const CITY_HUB_MAX_SHARED = 0.2;

/**
 * What a pair's page is: the city states (cityPageState's stale, uncounted,
 * unfiltered), "thin" under this page's own bar, and "duplicate" / "unlinked"
 * as above. Only "indexed" is in the sitemap, and only an indexed page is linked.
 */
export type CityHubPageState = CityPageState | "duplicate" | "unlinked";

export interface CityHubContext {
  /** Whether the metro's city page and the national hub are indexed in the same bake. */
  cityIndexed: boolean;
  hubIndexed: boolean;
  /** The rows those two pages print. */
  cityRows?: ReadonlyArray<Pick<CityRow, "id">> | null;
  hubRows?: ReadonlyArray<Pick<CityRow, "id">> | null;
  /** The rows of the same city's pairs indexed before this one. */
  siblings?: ReadonlyArray<ReadonlyArray<Pick<CityRow, "id">>>;
}

export function cityHubPageState(entry: CityCacheEntry | null | undefined, today: string, ctx: CityHubContext): CityHubPageState {
  const own = cityPageState(entry, today);
  if (own !== "indexed" && own !== "thin") return own;
  if (entry!.rows!.length < CITY_HUB_MIN_ROWS || townOpeningsHere(entry!) < CITY_HUB_MIN_OPENINGS || cityHubEmployers(entry!.rows!) < CITY_HUB_MIN_EMPLOYERS) return "thin";
  if (!ctx.cityIndexed || !ctx.hubIndexed) return "unlinked";
  if (townSharedWithMetro(entry!.rows, ctx.cityRows) > CITY_HUB_MAX_SHARED) return "duplicate";
  if (townSharedWithMetro(entry!.rows, ctx.hubRows) > CITY_HUB_MAX_SHARED) return "duplicate";
  return (ctx.siblings ?? []).some((rows) => townSharedWithMetro(entry!.rows, rows) > CITY_HUB_MAX_SHARED) ? "duplicate" : "indexed";
}

/** How many employers the rows come from (a board token, else the company name). */
export function cityHubEmployers(rows: ReadonlyArray<Pick<CityRow, "token" | "company">>): number {
  return new Set(rows.map((r) => (r.token ? `t:${r.token}` : `c:${String(r.company ?? "").trim().toLowerCase()}`))).size;
}

/**
 * Every pair's state in one bake, judged city by city with the largest pair
 * (openings here) first, so a pair is checked against the same city's pairs
 * already indexed. `ctxOf` gives each pair its city page's and its national
 * hub's verdict and rows.
 */
export function cityHubStates(cache: Record<string, CityCacheEntry | undefined> | null | undefined, today: string, ctxOf: (p: CityHubPage) => Omit<CityHubContext, "siblings">, pages: readonly CityHubPage[] = CITY_HUB_PAGES): Map<string, CityHubPageState> {
  const c = cache && typeof cache === "object" ? cache : {};
  const size = (p: CityHubPage) => { const e = c[p.path]; return e && typeof e.total === "number" ? townOpeningsHere(e) : -1; };
  const order = pages.map((p, i) => ({ p, i, n: size(p) })).sort((a, b) => (b.n === a.n ? a.i - b.i : b.n - a.n)).map((x) => x.p);
  const out = new Map<string, CityHubPageState>();
  const indexedRows = new Map<string, Array<ReadonlyArray<Pick<CityRow, "id">>>>();
  for (const p of order) {
    const siblings = indexedRows.get(p.city.path) ?? [];
    const state = cityHubPageState(c[p.path] ?? null, today, { ...ctxOf(p), siblings });
    out.set(p.path, state);
    if (state === "indexed") indexedRows.set(p.city.path, [...siblings, c[p.path]!.rows!]);
  }
  return out;
}

/** A state whose read is printed: the bar cleared, a count under it, or one kept off the index by its links or overlap. */
export const cityHubPagePrintable = (s: CityHubPageState) => s === "indexed" || s === "thin" || s === "duplicate" || s === "unlinked";

/** One hub's sentences on its city pages, in English (the main locale's jobsPage.cityHubPage.<hub key>.*; a test holds them equal). */
export interface CityHubWords {
  seoTitle: string;
  seoTitleCount: string;
  seoDescription: string;
  seoDescriptionCount: string;
  h1: string;
  countLine: string;
  byCity: string;
}

export const CITY_HUB_EN: Readonly<Record<string, CityHubWords>> = {
  remote: {
    seoTitle: "Remote Jobs in {{place}}",
    seoTitleCount: "{{n}} Remote Jobs in {{place}}",
    seoDescription: "Remote jobs at employers in {{place}}, each a posting that says it is remote, read from the hiring system that published it. Apply on the employer's site.",
    seoDescriptionCount: "{{exact}} live remote openings at employers in {{place}}, {{countsDay}}, each a posting that says it is remote, from its own hiring system.",
    h1: "Remote jobs in {{place}}",
    countLine: "{{exact}} live openings in {{place}} say they are remote, counted {{day}}. Each one is read from the hiring system that published it, and you apply on the employer's own site.",
    byCity: "Remote jobs by city",
  },
  entryLevel: {
    seoTitle: "Entry-Level Jobs in {{place}}",
    seoTitleCount: "{{n}} Entry-Level Jobs in {{place}}",
    seoDescription: "Entry-level jobs in {{place}}: postings that ask for two years' experience or less, or are titled entry level, junior, graduate or intern.",
    seoDescriptionCount: "{{exact}} live entry-level openings in {{place}}, {{countsDay}}: two years' experience or less, or titled junior, graduate or intern.",
    h1: "Entry-level jobs in {{place}}",
    countLine: "{{exact}} live entry-level openings in {{place}}, counted {{day}}. Each one is read from the hiring system that published it, and you apply on the employer's own site.",
    byCity: "Entry-level jobs by city",
  },
  partTime: {
    seoTitle: "Part-Time Jobs in {{place}}",
    seoTitleCount: "{{n}} Part-Time Jobs in {{place}}",
    seoDescription: "Part-time jobs in {{place}}, each a posting the employer's own hiring system lists as part-time. Apply on the employer's own site.",
    seoDescriptionCount: "{{exact}} live part-time openings in {{place}}, {{countsDay}}, each listed as part-time by the employer's own hiring system.",
    h1: "Part-time jobs in {{place}}",
    countLine: "{{exact}} live part-time openings in {{place}}, counted {{day}}. Each one is read from the hiring system that published it, and you apply on the employer's own site.",
    byCity: "Part-time jobs by city",
  },
  secondChance: {
    seoTitle: "Second Chance Coalition Member Jobs in {{place}}",
    seoTitleCount: "{{n}} Second Chance Coalition Member Jobs in {{place}}",
    seoDescription: "Open jobs in {{place}} at members of the Second Chance Business Coalition. A commitment by the company, not a promise about any one job.",
    seoDescriptionCount: "{{exact}} live openings in {{place}} at Second Chance Business Coalition members, {{countsDay}}. A company commitment, not a promise about one job.",
    h1: "Jobs at Second Chance Business Coalition members in {{place}}",
    countLine: "{{exact}} live openings in {{place}} at the coalition's members we carry, counted {{day}}. Each one is read from the hiring system that published it, and you apply on the employer's own site.",
    byCity: "Second Chance Business Coalition member jobs by city",
  },
};

/** The sentences every pair shares, in English (jobsPage.cityHubPage.*). */
export const CITY_HUB_COMMON_EN = {
  waysIn: "More ways to search jobs in {{city}}",
  allHub: "All of them in the US: {{hub}}",
  /** A printed read that is not indexed (under the bar, or held back by its links or its overlap): it names the filter, not every opening in the city (review L2). */
  thin: "Openings matching {{place}} and this page's filter when it was counted ({{day}}): {{exact}}. The live board has every opening.",
} as const;

export type CityHubWord = keyof CityHubWords;
export type CityHubCommonWord = keyof typeof CITY_HUB_COMMON_EN;
export const cityHubKey = (h: Pick<DemandHub, "key">, leaf: CityHubWord) => `jobsPage.cityHubPage.${h.key}.${leaf}`;
export const cityHubCommonKey = (leaf: CityHubCommonWord) => `jobsPage.cityHubPage.${leaf}`;

/** THE BAKED READ, HANDED TO THE REACT PAGE (the city pages' handoff, with the pair's own id). */
export const CITY_HUB_DATA_ID = "rb-city-hub-read";

export interface CityHubPageBaked {
  path: string;
  state: CityHubPageState;
  at: string | null;
  read: CityRead | null;
  /** The metro's city page and the national hub when each is indexed in the same bake (the page links up to them), else null. */
  city: string | null;
  hub: string | null;
  /** The same city's other pairs, and the same hub's other cities, that cleared their bar in the same bake. */
  sameCity: string[];
  sameHub: string[];
  /** The employers as the bake printed them. */
  employers: CityEmployerShown[];
}

export const cityHubPageBakedScript = (b: CityHubPageBaked) =>
  `<script type="application/json" id="${CITY_HUB_DATA_ID}">${JSON.stringify(b).replace(/</g, "\\u003c")}</script>`;

const PAIR_STATES: readonly CityHubPageState[] = ["indexed", "thin", "stale", "uncounted", "unfiltered", "duplicate", "unlinked"];

/** The baked read in `text`, when it is one and was written for `path`; else null. */
export function parseCityHubPageBaked(text: string | null | undefined, path: string): CityHubPageBaked | null {
  if (!text) return null;
  const p = CITY_HUB_PAGES.find((x) => x.path === path);
  if (!p) return null;
  let b: unknown;
  try { b = JSON.parse(text); } catch { return null; }
  if (!b || typeof b !== "object") return null;
  const o = b as Record<string, unknown>;
  if (o.path !== path || !PAIR_STATES.includes(o.state as CityHubPageState)) return null;
  const state = o.state as CityHubPageState;
  const printable = cityHubPagePrintable(state);
  const among = (v: unknown, list: readonly CityHubPage[]) => (Array.isArray(v) ? (v as unknown[]).filter((x): x is string => typeof x === "string" && list.some((s) => s.path === x)) : []);
  // The read itself is parsed as a city page's (the same shape and checks), under the "thin" state when it is printable.
  const asCity = parseCityPageBaked(JSON.stringify({ ...o, path: p.city.path, state: printable ? "thin" : "uncounted", pairs: [], cities: [], townPages: [] }), p.city.path);
  if (!asCity) return null;
  if (printable && !asCity.read) return null;
  return {
    path,
    state,
    at: printable ? asCity.at : null,
    read: printable ? asCity.read : null,
    city: o.city === p.city.path ? p.city.path : null,
    hub: o.hub === p.hub.path ? p.hub.path : null,
    sameCity: among(o.sameCity, cityHubSameCity(p)),
    sameHub: among(o.sameHub, cityHubSameHub(p)),
    employers: printable ? asCity.employers : [],
  };
}

/** Whether src/App.tsx routes a hub's pairs: "/jobs/<hub>/:city" with the page component and the hub's slug. */
export function cityHubRouteArmed(appSource: string, h: Pick<DemandHub, "path" | "slug">): boolean {
  const s = String(appSource ?? "");
  const at = s.indexOf(`path="${cityHubRoute(h)}"`);
  if (at < 0) return false;
  const end = s.indexOf("\n", at);
  const line = s.slice(at, end < 0 ? s.length : end);
  return line.includes(`<${CITY_HUB_PAGE_COMPONENT}`) && line.includes(`hub="${h.slug}"`);
}

/** A metro page's or a hub page's list of pairs, as a baked head carries it: only real pair addresses. */
export const isCityHubPath = (x: unknown): x is string => typeof x === "string" && CITY_HUB_PAGES.some((p) => p.path === x);
