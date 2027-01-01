// "JOBS IN <CITY>" PAGES, FROM THE BOARD'S OWN PLACE FILTER (get-found round
// 16, 2026-12-31), at /jobs/in/<city-st>. Pure data and pure functions, so the
// bake (scripts/prerender-seo.mjs, through its bundled data entry) and the
// React page (src/pages/CityJobs.tsx) read the same metros, the same two
// requests, the same proof that the place was searched, the same bar and the
// same words.
//
// WHICH METROS. Round 5's twelve (the largest US metros, already the places of
// the "<field> jobs in <city>" pages) and ten more the board itself carries
// well, each counted with this page's own request on 2026-12-31 (22 reads,
// get-found-1230/r16/reads.jsonl): the smallest, Detroit, MI, counted 723
// openings, every one over the bar below. Round 17 (2026-12-31) asked the
// board for 37 more US metros with the same request (37 reads,
// get-found-1230/r17/reads.jsonl) and kept the 36 that clear the bar today
// (Jersey City, NJ counted 445 and stays out); the smallest kept, Buffalo, NY,
// counted 590. Each is spelled as the board's place filter reads it
// ("Chicago, IL"). Washington, DC, Portland, OR and Columbus, OH were held out
// in round 5 as names of more than one place; the 12-31 reads show the board
// searches each only under its own state's spellings ("Columbus, OH",
// "Columbus, Ohio", "OH - Columbus", ...), and a row is printed only in the
// metro's state, so their namesakes cannot leak in. Springfield stays out (no
// one Springfield). There is no search log in this tree to rank places by (it
// is unread, and the production database is not queried for it), so
// inventory decides.
//
// A PAGE NEVER CLAIMS A PLACE THE BOARD DID NOT SEARCH. The board names the
// places it matched in `locationSearched` (Chicago's suburbs, New York's other
// spellings). A read is printed only when:
//   - the board named no `ignoredFilters` (it would mean the count is of a
//     wider search than the page names), and its list of searched places
//     names the city;
//   - each printed row's stated place contains one of those searched names
//     and is in the US (a row returned for any other reason is not printed);
//   - the field counts come from the board's own facet answer for the same
//     place and country (its appliedSignature says so), never inferred.
// The page prints the nearby towns the board counted with the city, so a
// suburb is named only when the count included it.
//
// THE BAR. A city page is indexed only when its last count is at least
// CITY_PAGE_MIN_OPENINGS openings AND it prints at least CITY_PAGE_MIN_ROWS
// rows, read within CITY_PAGE_MAX_AGE_DAYS. Below it, or uncounted, or when
// the board did not confirm the place, the address still has its own file
// (so the host never serves a homepage copy there), marked noindex, kept out
// of the sitemap, and linked from no other page.
//
// NOT A COPY OF THE FIELD x CITY PAGES. A city page lists every field's newest
// openings and links each field's own page in the city; a field x city page
// lists one field's. Different rows, different counts, different headings.
import { BOARD_CATEGORY_SLUGS } from "../lib/job-board-categories";
import { searchToQuery } from "../lib/job-search-params";
// A row from a system that moves its date prints no posting day; a future day reads today (D2-02).
import { rowPostedOn } from "../lib/listing/redating";
import { FIELD_CITY_METROS, FIELD_CITY_PAIRS, fieldCityTowns, type FieldCityMetro, type FieldCityPair } from "./field-city-landers";
import { zipState } from "../../supabase/functions/agent-mcp/zip-state";

/** The React route these pages render at; the bake writes none until src/App.tsx routes it. */
export const CITY_PAGE_ROUTE = "/jobs/in/:city";
/** The page component src/App.tsx must render at CITY_PAGE_ROUTE. */
export const CITY_PAGE_COMPONENT = "CityJobs";
export const CITY_PAGE_PREFIX = "/jobs/in/";

const metro = (city: string, state: string): FieldCityMetro => ({
  slug: `${city.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${state.toLowerCase()}`,
  city,
  state,
  location: `${city}, ${state}`,
});

/** Round 5's twelve, then round 16's ten (12-31 reads), then round 17's 36, largest count first (12-31 reads). */
export const CITY_PAGE_METROS: readonly FieldCityMetro[] = [
  ...FIELD_CITY_METROS,
  metro("Nashville", "TN"),
  metro("Charlotte", "NC"),
  metro("San Diego", "CA"),
  metro("Miami", "FL"),
  metro("Philadelphia", "PA"),
  metro("Pittsburgh", "PA"),
  metro("San Jose", "CA"),
  metro("Raleigh", "NC"),
  metro("Minneapolis", "MN"),
  metro("Detroit", "MI"),
  // Round 17: each counted 2026-12-31 (get-found-1230/r17/reads.jsonl), at least 500 openings and 25 printable rows.
  metro("Washington", "DC"),
  metro("Las Vegas", "NV"),
  metro("San Antonio", "TX"),
  metro("Columbus", "OH"),
  metro("Indianapolis", "IN"),
  metro("Tampa", "FL"),
  metro("Cincinnati", "OH"),
  metro("Orlando", "FL"),
  metro("Louisville", "KY"),
  metro("Richmond", "VA"),
  metro("Fort Worth", "TX"),
  metro("Jacksonville", "FL"),
  metro("Portland", "OR"),
  metro("Tucson", "AZ"),
  metro("Omaha", "NE"),
  metro("Salt Lake City", "UT"),
  metro("St. Louis", "MO"),
  metro("Memphis", "TN"),
  metro("Oklahoma City", "OK"),
  metro("Santa Clara", "CA"),
  metro("Kansas City", "MO"),
  metro("Albuquerque", "NM"),
  metro("Milwaukee", "WI"),
  metro("Plano", "TX"),
  metro("Baltimore", "MD"),
  metro("Boise", "ID"),
  metro("Birmingham", "AL"),
  metro("Sacramento", "CA"),
  metro("Irving", "TX"),
  metro("Cleveland", "OH"),
  metro("Irvine", "CA"),
  metro("Sunnyvale", "CA"),
  metro("Hartford", "CT"),
  metro("New Orleans", "LA"),
  metro("Durham", "NC"),
  metro("Buffalo", "NY"),
];

/** At least this many openings in the city's last count, or no indexed page. */
export const CITY_PAGE_MIN_OPENINGS = 500;
/** At least this many rows printed on the page, or no indexed page. */
export const CITY_PAGE_MIN_ROWS = 20;
/** The rows each list read asks for (the board answers at most 60). */
export const CITY_PAGE_ROWS_ASKED = 60;
/** The most rows a page prints, taking turns between employers. */
export const CITY_PAGE_ROWS_SHOWN = 25;
/** The most fields and employers a page lists. */
export const CITY_PAGE_FIELDS_SHOWN = 8;
export const CITY_PAGE_EMPLOYERS_SHOWN = 10;
/** A field is listed only with at least this many openings; an employer only with this many of the read's rows. */
export const CITY_PAGE_FIELD_MIN = 10;
export const CITY_PAGE_EMPLOYER_MIN_ROWS = 2;
/** The most towns the "where the newest openings are" line names, and the fewest of the read's rows a town needs (round 17). */
export const CITY_PAGE_PLACES_SHOWN = 8;
export const CITY_PAGE_PLACE_MIN_ROWS = 2;
/** A count older than this is not printed on an indexed page. */
export const CITY_PAGE_MAX_AGE_DAYS = 7;
/** Board reads per city per bake: its list, then its field counts. */
export const CITY_PAGE_READS_PER_CITY = 2;
/**
 * The board reads one bake spends on these pages: its own share of the bake's
 * call ceiling (scripts/prerender-seo.mjs BAKE_BOARD_CALL_BUDGET, 750, which
 * does not move), taken from the posting block's share. Round 16: 16 = 8
 * cities a bake for 22. Round 17: 40 = 20 cities a bake for 58, the longest
 * since read first, so every city is still re-read every third bake (the
 * posting block's share 605 -> 581).
 */
export const CITY_PAGE_READS = 40;

export interface CityPage {
  metro: FieldCityMetro;
  path: string;
}

export const cityPagePath = (slug: string) => `${CITY_PAGE_PREFIX}${slug}`;

export const CITY_PAGES: readonly CityPage[] = CITY_PAGE_METROS.map((m) => ({ metro: m, path: cityPagePath(m.slug) }));

/** The city page an address segment names, or null. */
export function cityPageOf(slug: string | undefined | null): CityPage | null {
  const s = String(slug ?? "").toLowerCase().replace(/^\/jobs\/in\//, "").replace(/\/+$/, "");
  return CITY_PAGES.find((c) => c.metro.slug === s) ?? null;
}

/** The city page for a metro slug when it has one (every round-5 metro does). */
export const cityPageForMetro = (slug: string) => CITY_PAGES.find((c) => c.metro.slug === slug) ?? null;

/** The "<field> jobs in <city>" pages in this city (round 5's metros only), in field order. */
export const cityFieldPairs = (c: CityPage): FieldCityPair[] => FIELD_CITY_PAIRS.filter((p) => p.metro.slug === c.metro.slug);

/** The one list request both runtimes send: US postings at the place, newest first. */
export function cityPageListBody(c: CityPage): Record<string, unknown> {
  return {
    action: "list",
    location: c.metro.location,
    country: "US",
    sort: "newest",
    limit: CITY_PAGE_ROWS_ASKED,
    includeFacets: false,
  };
}

/** The field counts for the same place and country: the board's own facet answer. */
export function cityPageFacetBody(c: CityPage): Record<string, unknown> {
  return {
    action: "list",
    facetCounts: true,
    location: c.metro.location,
    country: "US",
    limit: 1,
    includeFacets: false,
  };
}

/** The live board's own search for the city, with every filter open to the reader. */
export const cityPageSearchHref = (c: CityPage) => searchToQuery({ location: c.metro.location, country: "US" });
/** The live board's search for one field in the city. */
export const cityFieldSearchHref = (c: CityPage, field: string) => searchToQuery({ category: field, location: c.metro.location, country: "US" });

export interface CityRow {
  id: string;
  title: string;
  company: string;
  token: string | null;
  place: string;
  /** The employer's stated day (YYYY-MM-DD), or null: never our own discovery stamp. */
  postedOn: string | null;
}

export interface CityEmployer {
  token: string | null;
  name: string;
  /** How many of the read's rows are this employer's. */
  n: number;
}

export interface CityField {
  slug: string;
  n: number;
}

/** A town the board searched with the city, and how many of the read's rows state it (round 17). */
export interface CityPlace {
  name: string;
  n: number;
}

export interface CityRead {
  /** The board's count for the place; a floor when `atLeast`. */
  total: number;
  atLeast: boolean;
  /** The rows printed: in turns by employer, at most CITY_PAGE_ROWS_SHOWN. */
  rows: CityRow[];
  /** The nearby towns the board says it counted with the city. */
  towns: string[];
  /**
   * How the read's rows split between the city and those towns (round 17, the
   * first suburb step): only towns the board searched, each with at least
   * CITY_PAGE_PLACE_MIN_ROWS rows; empty unless at least two places qualify.
   */
  places: CityPlace[];
  /** The employers with the most of the read's rows (agencies left out). */
  employers: CityEmployer[];
  /** How many rows the employer list was counted over (the rows kept, at most 60). */
  sampled: number;
  /**
   * How many rows the board returned for the read (round 19 review M1): the
   * kept share sampled/asked scales the board's count for a town page's bar,
   * since the board's place match also counts a neighbour ("North Bethesda")
   * and a namesake ("Cambridge, Maryland") the page never prints.
   */
  asked?: number;
  /** The board's field counts for the place, largest first; null when it gave none we could prove. */
  fields: CityField[] | null;
  /** The day the field counts were read (a carried facet read keeps its own day). */
  fieldsOn: string | null;
  /**
   * How many of the printed rows state only a ZIP code, placed here by the
   * Census ZIP-to-place table (round 19, cityZipOnlyPlace); absent or 0 when none.
   */
  zipNamed?: number;
}

/** A ZIP code's Census place as "Town, ST", or null: the ZCTA-to-place table's lookup, handed in by each runtime (round 19). */
export type ZipPlaceOf = (zip: string) => string | null;

/** The names the board searched, lower case, each without its "@country" anchor. */
export function citySearchedNames(searched: unknown): string[] {
  if (!Array.isArray(searched)) return [];
  return searched
    .filter((s): s is string => typeof s === "string")
    .map((s) => s.split("@")[0].trim().toLowerCase())
    .filter((s) => s.length > 0);
}

const escRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Whether the board's answer searched this city: no ignored filter, and one of
 * its searched places IS the city (the city's name as a whole word, so
 * "Charlottesville" or "Detroit Lakes" never confirms Charlotte or Detroit).
 */
export function cityPlaceConfirmed(c: CityPage, body: unknown): boolean {
  if (!body || typeof body !== "object") return false;
  const b = body as Record<string, unknown>;
  if (Array.isArray(b.ignoredFilters) && b.ignoredFilters.length > 0) return false;
  const own = new RegExp(`(?<![a-z])${escRe(c.metro.city.toLowerCase())}(?![a-z])`);
  return citySearchedNames(b.locationSearched).some((n) => own.test(n));
}

/** The US states, code to name, so a row's stated state can be read whichever way it is written. */
const US_STATES: Readonly<Record<string, string>> = {
  AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado", CT: "Connecticut", DE: "Delaware",
  DC: "District of Columbia", FL: "Florida", GA: "Georgia", HI: "Hawaii", ID: "Idaho", IL: "Illinois", IN: "Indiana", IA: "Iowa",
  KS: "Kansas", KY: "Kentucky", LA: "Louisiana", ME: "Maine", MD: "Maryland", MA: "Massachusetts", MI: "Michigan", MN: "Minnesota",
  MS: "Mississippi", MO: "Missouri", MT: "Montana", NE: "Nebraska", NV: "Nevada", NH: "New Hampshire", NJ: "New Jersey", NM: "New Mexico",
  NY: "New York", NC: "North Carolina", ND: "North Dakota", OH: "Ohio", OK: "Oklahoma", OR: "Oregon", PA: "Pennsylvania", RI: "Rhode Island",
  SC: "South Carolina", SD: "South Dakota", TN: "Tennessee", TX: "Texas", UT: "Utah", VT: "Vermont", VA: "Virginia", WA: "Washington",
  WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming",
};

/**
 * Whether a row's stated place is in the metro's state, or names no state at
 * all: the board echoes bare town names for its widened metros ("Boulder",
 * "Lone Tree"), so "Boulder City, NV" or "Lone Tree, IA" would match a name
 * and still be in another state. A part that is another state's code or name
 * rules the row out. ("New York" is both a city and a state: only a part that
 * is exactly a state is read as one.)
 */
export function cityRowInState(place: string, state: string): boolean {
  const parts = place.split(/[,;\u2013\u2014\u00b7\u2022|/()-]|\s+(?:or|and)\s+/i).map((p) => p.trim()).filter(Boolean);
  const own = state.toUpperCase();
  const hits = parts.flatMap((part, i) => statesInPart(part, i, parts.length));
  return hits.length === 0 || hits.includes(own);
}

/** A state's code from its name ("Nevada" -> "NV"), or null. */
const codeOfStateName = (name: string): string | null => {
  const n = name.trim().toLowerCase();
  if (n === "washington, dc" || n === "district of columbia") return "DC";
  return Object.keys(US_STATES).find((k) => US_STATES[k].toLowerCase() === n) ?? null;
};

/** A ZIP (or ZIP+4) at the end of one part of a stated place: "Boulder City NV 89005", "CO 80202". */
const ZIP_AT_END = /(?:^|\s)(\d{5})(?:-\d{4})?$/;
/** A five-digit number after one of these words is a job, store or room number, not a ZIP (review 1, L3). */
const NOT_A_ZIP_BEFORE = /(?:^|\s)(?:job|req|requisition|id|store|location|loc|site|building|bldg|suite|ste|unit|room|no|number|#)\.?\s*#?\s*$/i;
/** Whether a five-digit number after `before` is a ZIP, not a job, store or room number. */
const zipAfter = (before: string, glued = false) => {
  // A state's capital code before the number is a state, not a label ("Meridian, ID 83642", review 2).
  // ("Req ID 51234" stays a label: "ID" after job/req is the label's own word.)
  // (`glued`: also "US-IL-60540" and "IL, 60540", for a piece read whole by cityZipOnlyPlace.)
  const code = (glued ? /(?:^|[\s,-])([A-Z]{2})\s*[-,]?\s*$/ : /(?:^|\s)([A-Z]{2})\s*$/).exec(before);
  if (code && US_STATES[code[1]] && !/(?:^|\s)(?:job|req|requisition|posting)\.?\s*$/i.test(before.slice(0, code.index + 1))) return true;
  return !NOT_A_ZIP_BEFORE.test(before);
};
const zipAtEnd = (part: string) => {
  const m = ZIP_AT_END.exec(part);
  if (!m) return null;
  return zipAfter(part.slice(0, m.index)) ? m : null;
};

/**
 * The states one part of a row's stated place names (get-found round 17):
 *   - a ZIP at its end, read as its state by the USPS prefix allocation the MCP
 *     and the board's location box already use (zip-state.ts), so "Boulder City
 *     NV 89005" and "Lone Tree 51755" are Nevada and Iowa, not Colorado;
 *   - the part itself, when it is exactly a capital code ("NV", "D.C.") or a
 *     state's full name, after the first part; the first part only when more
 *     follow ("TX - Dallas", "Texas - Dallas"), so a bare "Washington" or
 *     "New York" stays a place, not a state;
 *   - a capital code closing a part of several words ("Dallas TX", "Boulder City NV").
 * A part can name a state as a town too ("Washington, PA", "Indiana, PA"): the
 * row is kept when ANY part names the metro's state, so those stay in.
 */
function statesInPart(raw: string, i: number, count: number): string[] {
  const out: string[] = [];
  let part = raw.trim();
  const zip = zipAtEnd(part);
  if (zip) {
    const st = zipState(zip[1]);
    const code = st ? codeOfStateName(st.state) : null;
    if (code) out.push(code);
    part = part.slice(0, zip.index).trim();
  }
  if (!part) return out;
  const undotted = part.replace(/\./g, "");
  const exactCode = /^[A-Z]{2}$/.test(undotted) && US_STATES[undotted] ? undotted : null;
  const exactName = codeOfStateName(part);
  if (i > 0 || count > 1) {
    if (exactCode) out.push(exactCode);
    else if (exactName) out.push(exactName);
  }
  if (!exactCode && !exactName) {
    const tail = /\s([A-Z]{2})$/.exec(part);
    if (tail && US_STATES[tail[1]]) out.push(tail[1]);
  }
  return out;
}

const isStateName = (x: string) => (/^[A-Za-z]{2}$/.test(x) && !!US_STATES[x.toUpperCase()]) || Object.values(US_STATES).some((n) => n.toLowerCase() === x.toLowerCase());

/** The towns as a page names them: each once, without the state spellings the board searched it under ("Bastrop, TX", "TX - Bastrop"). */
export function cityTownNames(towns: readonly string[]): string[] {
  const out: string[] = [];
  for (const t of towns) {
    const bare = t.trim()
      .replace(/^([A-Za-z]{2})\s*[-,]\s*/, (m, code: string) => (US_STATES[code.toUpperCase()] ? "" : m))
      .replace(/\s*[-,]\s*([A-Za-z .]+)$/, (m, tail: string) => (isStateName(tail.trim()) ? "" : m))
      .trim();
    if (bare && !out.some((o) => o.toLowerCase() === bare.toLowerCase())) out.push(bare);
  }
  return out;
}

/** A 200 answer with rows whose place the board did not confirm: "unfiltered", printed as nothing, never as a list. */
export function cityAnswerUnfiltered(c: CityPage, status: number, body: unknown): boolean {
  if (status !== 200 || !body || typeof body !== "object") return false;
  const b = body as Record<string, unknown>;
  if (Array.isArray(b.ignoredFilters) && b.ignoredFilters.length > 0) return true;
  return Array.isArray(b.jobs) && !cityPlaceConfirmed(c, b);
}

const employerKey = (r: Record<string, unknown>) =>
  typeof r.token === "string" && r.token ? `t:${r.token}` : typeof r.company === "string" ? `c:${r.company.trim().toLowerCase()}` : "";

/** Rows in turns by employer (each one's newest, then each one's second, ...), so one employer's burst cannot fill the page. */
export function cityRowsInTurns<T extends Record<string, unknown>>(rows: readonly T[]): T[] {
  const groups = new Map<string, T[]>();
  for (const r of rows) {
    const k = employerKey(r);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k)!.push(r);
  }
  const out: T[] = [];
  const lists = [...groups.values()];
  for (let i = 0; out.length < rows.length; i++) {
    for (const l of lists) if (i < l.length) out.push(l[i]);
  }
  return out;
}

/**
 * The board's field counts for the place, or null when the answer is not one
 * to print: not a 200, not the board's own filter facets, an ignored filter,
 * a capped count, or a signature that does not name this place and country.
 * "other" (the board's catch-all) and any slug that is not a field page are
 * left out; so is a field under CITY_PAGE_FIELD_MIN.
 */
export function cityFieldsFrom(c: CityPage, status: number, body: unknown): CityField[] | null {
  if (status !== 200 || !body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  if (b.facetSource !== "filters" || b.countCapped === true) return null;
  if (Array.isArray(b.ignoredFilters) && b.ignoredFilters.length > 0) return null;
  let sig: Record<string, unknown> | null = null;
  try { sig = typeof b.appliedSignature === "string" ? JSON.parse(b.appliedSignature) : null; } catch { sig = null; }
  if (!sig || sig.location !== c.metro.location || sig.country !== "US" || sig.category) return null;
  const cats = b.categories && typeof b.categories === "object" ? (b.categories as Record<string, unknown>) : null;
  if (!cats) return null;
  return (BOARD_CATEGORY_SLUGS as readonly string[])
    .map((slug, i) => ({ slug, i, n: cats[slug] }))
    .filter((x): x is { slug: string; i: number; n: number } => typeof x.n === "number" && Number.isFinite(x.n) && x.n >= CITY_PAGE_FIELD_MIN)
    .sort((a, b2) => (b2.n === a.n ? a.i - b2.i : b2.n - a.n))
    .slice(0, CITY_PAGE_FIELDS_SHOWN)
    .map(({ slug, n }) => ({ slug, n }));
}

/**
 * A list answer (and the facet answer for the same place, when there is one)
 * as the page's read, or null when it is not one to print: a refusal or
 * error, no rows, a place the board did not confirm, or no count (withheld or
 * timed out). A capped count is a floor (`atLeast`).
 */
export function cityReadFrom(c: CityPage, status: number, body: unknown, facet?: { status: number; body: unknown; on: string } | null, pagePathOf?: (id: string) => string | null, zipPlaceOf?: ZipPlaceOf | null, opts?: { ownTownOnly?: boolean; neighbours?: readonly string[] }): CityRead | null {
  if (status !== 200 || !body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  if (!Array.isArray(b.jobs) || !cityPlaceConfirmed(c, b)) return null;
  let total: number;
  let atLeast = false;
  if (b.countCapped === true && typeof b.total === "number" && Number.isFinite(b.total) && b.total > 0) {
    total = b.total;
    atLeast = true;
  } else if (typeof b.totalAtLeast === "number" && Number.isFinite(b.totalAtLeast) && b.totalAtLeast > 0) {
    total = b.totalAtLeast;
    atLeast = true;
  } else if (b.countUnavailable !== true && typeof b.total === "number" && Number.isFinite(b.total) && b.total >= 0) {
    total = b.total;
  } else return null;
  const names = citySearchedNames(b.locationSearched);
  const towns = cityTownNames(fieldCityTowns(b.locationSearched, c.metro.city));
  // Round 19: a row that states only a ZIP code ("IL 60540", "Store 12 - 60540")
  // names no searched place, so the Census table names its town; it is kept only
  // when that town, in the page's own state, is the city or a town the board searched.
  const here = [c.metro.city, ...towns].map((n) => n.toLowerCase());
  const zipHere = (stated: string) => {
    const p = zipPlaceOf ? cityZipOnlyPlace(stated, zipPlaceOf) : null;
    return !!p && p.state === c.metro.state.toUpperCase() && here.includes(p.town.toLowerCase());
  };
  const seen = new Set<string>();
  const kept: Array<Record<string, unknown>> = [];
  const byZip = new Set<string>();
  for (const r of b.jobs as Array<Record<string, unknown>>) {
    if (!r || typeof r.id !== "string" || !r.id || seen.has(r.id)) continue;
    if (typeof r.title !== "string" || !r.title.trim()) continue;
    if (r.country !== undefined && r.country !== null && r.country !== "US") continue;
    const place = typeof r.location === "string" ? r.location.toLowerCase() : "";
    if (!place || !cityRowInState(r.location as string, c.metro.state)) continue;
    // A town page (round 19 review M2) keeps a row only where the name stands as the town's
    // own: not "North Bethesda" or "East Palo Alto" for Bethesda or Palo Alto.
    // (Only the searched names that are the town's own: a neighbour the board might search with it is not, review 2.)
    const named = opts?.ownTownOnly
      ? names.some((n) => ownTownIn(n, c.metro.city.toLowerCase(), opts.neighbours) && ownTownIn(place, n, opts.neighbours))
      : names.some((n) => place.includes(n));
    if (!named && !zipHere(r.location as string)) continue;
    // A row with no posting page of its own is not printed (both runtimes link every row to its page).
    if (pagePathOf && !pagePathOf(r.id)) continue;
    seen.add(r.id);
    kept.push(r);
    if (!named) byZip.add(r.id);
  }
  const rows: CityRow[] = cityRowsInTurns(kept).slice(0, CITY_PAGE_ROWS_SHOWN).map((r) => ({
    id: r.id as string,
    title: (r.title as string).trim().slice(0, 160),
    company: typeof r.company === "string" ? r.company.trim().slice(0, 120) : "",
    token: typeof r.token === "string" && r.token ? r.token : null,
    place: typeof r.location === "string" ? r.location.trim().slice(0, 120) : "",
    postedOn: rowPostedOn(r),
  }));
  // The employers with the most of the kept rows: a staffing agency is not the employer, so its rows are not counted.
  const byEmployer = new Map<string, CityEmployer & { first: number }>();
  kept.forEach((r, i) => {
    if (r.agency === true) return;
    const name = typeof r.company === "string" ? r.company.trim().slice(0, 120) : "";
    const k = employerKey(r);
    if (!name || !k) return;
    const e = byEmployer.get(k);
    if (e) e.n++;
    else byEmployer.set(k, { token: typeof r.token === "string" && r.token ? r.token : null, name, n: 1, first: i });
  });
  const employers = [...byEmployer.values()]
    .filter((e) => e.n >= CITY_PAGE_EMPLOYER_MIN_ROWS)
    .sort((a, b2) => (b2.n === a.n ? a.first - b2.first : b2.n - a.n))
    .slice(0, CITY_PAGE_EMPLOYERS_SHOWN)
    .map(({ token, name, n }) => ({ token, name, n }));
  const fields = facet ? cityFieldsFrom(c, facet.status, facet.body) : null;
  const zipNamed = rows.filter((r) => byZip.has(r.id)).length;
  return {
    total,
    atLeast,
    rows,
    towns,
    places: cityPlacesFrom(c, kept, towns, zipPlaceOf),
    employers,
    sampled: kept.length,
    asked: (b.jobs as unknown[]).length,
    fields,
    fieldsOn: fields ? facet!.on : null,
    ...(zipNamed ? { zipNamed } : {}),
  };
}

const isStatePart = (x: string) => {
  const u = x.replace(/\./g, "").trim();
  return (/^[A-Z]{2}$/.test(u) && !!US_STATES[u]) || codeOfStateName(x) !== null || /^(?:us|usa|united states(?: of america)?)$/i.test(u);
};

/**
 * The town one stated place names: its first part that is not a state, a
 * country or a ZIP, without a closing ZIP or state code ("Naperville, IL",
 * "TX - Round Rock", "Boulder CO 80301" -> "Naperville", "Round Rock", "Boulder").
 */
export function cityTownOfPlace(place: string): string | null {
  return cityTownsOfPlace(place)[0] ?? null;
}

/**
 * Every part of one stated place that could be its town, in order (review 1,
 * L1/L2): "Remote - Naperville, IL" -> ["Remote", "Naperville"], and a code
 * glued on by a dash ("Naperville-IL", "TX-Round Rock") is split off.
 */
export function cityTownsOfPlace(place: string): string[] {
  const parts = place
    .replace(/^([A-Z]{2})-(?=\S)/, "$1 - ")
    .replace(/(\S)-([A-Z]{2})(?=$|[\s,;)])/g, (m, before: string, code: string) => (US_STATES[code] ? `${before} - ${code}` : m))
    .split(/,|\s+[-\u2013\u2014]\s*|\s*[-\u2013\u2014]\s+|[()]/);
  const out: string[] = [];
  for (const raw of parts) {
    const t = raw.trim();
    const z = zipAtEnd(t);
    const p = (z ? t.slice(0, z.index) : t).trim().replace(/\s+([A-Z]{2})$/, (m, code: string) => (US_STATES[code] ? "" : m)).trim();
    if (!p || /^\d+$/.test(p) || isStatePart(p)) continue;
    out.push(p);
  }
  return out;
}

/**
 * How the kept rows split between the city and the towns the board searched
 * with it (round 17). A row counts for the first place it states that is the
 * city or one of those towns, by the board's own spelling; a row naming none
 * is not counted. Only towns with at least CITY_PAGE_PLACE_MIN_ROWS rows are
 * named, largest first, and the list is empty unless at least two places
 * qualify: a city the board searched alone has no towns to name.
 */
export function cityPlacesFrom(c: CityPage, rows: ReadonlyArray<Record<string, unknown>>, towns: readonly string[], zipPlaceOf?: ZipPlaceOf | null): CityPlace[] {
  if (!towns.length) return [];
  const names = [c.metro.city, ...towns];
  const counts = new Map<string, number>();
  for (const r of rows) {
    const stated = typeof r.location === "string" ? r.location : "";
    let hit: string | null = null;
    for (const piece of statedPieces(stated)) {
      for (const town of cityTownsOfPlace(piece)) {
        const t = town.toLowerCase();
        hit = names.find((n) => n.toLowerCase() === t) ?? null;
        if (hit) break;
      }
      // Round 19: a piece that states only a ZIP is named by the Census table, in the city's state.
      if (!hit && zipPlaceOf) {
        const z = cityZipOnlyPlace(piece, zipPlaceOf);
        if (z && z.state === c.metro.state.toUpperCase()) hit = names.find((n) => n.toLowerCase() === z.town.toLowerCase()) ?? null;
      }
      if (hit) break;
    }
    if (hit) counts.set(hit, (counts.get(hit) ?? 0) + 1);
  }
  const out = [...counts.entries()]
    .map(([name, n]) => ({ name, n }))
    .filter((p) => p.n >= CITY_PAGE_PLACE_MIN_ROWS)
    .sort((a, b) => (b.n === a.n ? names.indexOf(a.name) - names.indexOf(b.name) : b.n - a.n))
    .slice(0, CITY_PAGE_PLACES_SHOWN);
  return out.length >= 2 ? out : [];
}

/** The pieces of a stated place that names several ("Chicago, IL; Naperville, IL", "A · B"). */
// ("or" in lower case only: "Hillsboro, OR 97123" is Oregon, not two places.)
// ("OR"/"Or" split only before "<Town>, <State>": "Austin, TX OR Dallas, Texas", never "Hillsboro, OR 97123".)
const statedPieces = (stated: string) => stated.split(/[;\u00b7\u2022|/]|\s+or\s+|\s+O[Rr]\s+(?=(?:[A-Z][A-Za-z.'\-]*\s?)+,\s*(?:[A-Z]{2}\b|[A-Z][a-z]+))/);

/**
 * Whether `name` (lower case) stands in `place` (lower case) as a town of its
 * own: no letter right before or after it, and not the end of a neighbouring
 * place's name (`neighbours`, e.g. "North Bethesda" for Bethesda: each a Census
 * place of its own in the town's state, src/data/town-pages.ts). A
 * neighbourhood inside the town ("North Scottsdale") is the town's own.
 */
export function ownTownIn(place: string, name: string, neighbours: readonly string[] = []): boolean {
  // Each neighbour's name, however it is spelled ("North Bethesda", "N. Bethesda", "North-Bethesda"),
  // is taken out of the place first (review 3), so no spelling of the town's searched name can match inside it.
  let p = place;
  if (neighbours.length) {
    p = spacedForNeighbours(place);
    for (const n of neighbours) p = p.replace(new RegExp(`(?<![a-z])${escRe(spacedForNeighbours(n))}(?![a-z])`, "g"), " \u00a7 ");
  }
  const own = neighbours.length ? spacedForNeighbours(name) : name;
  let at = p.indexOf(own);
  while (at >= 0) {
    if (!/[a-z]$/.test(p.slice(0, at)) && !/[a-z]/.test(p.charAt(at + own.length))) return true;
    at = p.indexOf(own, at + 1);
  }
  return false;
}

/** Lower case, runs of spaces and hyphens as one space, "N."/"N" before a word as "north" (and s/e/w), for the neighbour check. */
const spacedForNeighbours = (s: string) => s.toLowerCase()
  .replace(/[\s-]+/g, " ")
  .replace(/(^|[^a-z])([nsew])\.? (?=[a-z]{3})/g, (_m, a: string, d: string) => `${a}${({ n: "north", s: "south", e: "east", w: "west" } as Record<string, string>)[d]} `);

/**
 * THE TOWN OF A ROW THAT STATES ONLY A ZIP CODE (get-found round 19): the
 * first piece of the stated place that names no town (only a ZIP, a state, a
 * country or a numbered label: "60540", "IL 60540", "Store 12 - 60540") and
 * ends a part with a ZIP, looked up in the Census 2020 ZCTA-to-place table
 * (src/lib/zip-place/us-zip-places.ts, public domain), as { town, state }.
 * A piece that names a town is read by its name, never by its ZIP: the
 * Census place of a ZIP is often not the town the employer wrote (a mailing
 * name covers several places), so the table never overrides a stated town.
 */
export function cityZipOnlyPlace(stated: string, zipPlaceOf: ZipPlaceOf): { town: string; state: string } | null {
  for (const piece of statedPieces(String(stated ?? ""))) {
    // What is left once the ZIPs, numbered labels and numbers are taken out must be only states, countries or work modes.
    const rest = piece
      .replace(/(?:^|\s)(?:store|location|loc|site|building|bldg|branch|office|job|req|requisition|suite|ste|unit|room|no|number)\.?\s*#?\s*\d+[a-z]?/gi, " ")
      .replace(/#\s*\d+/g, " ")
      .replace(/\d+(?:-\d+)?/g, " ");
    const words = rest.split(/[,()\-\u2013\u2014\n]/).map((x) => x.trim()).filter(Boolean);
    // ("Remote - 98004" names no town to be in: a remote opening is not placed by its ZIP.)
    if (words.some((w) => !isStatePart(w))) continue;
    for (const z of piece.matchAll(/(?:^|[\s,(-])(\d{5})(?:-\d{4})?(?=$|[\s,)])/g)) {
      if (!zipAfter(piece.slice(0, z.index), true)) continue;
      const place = zipPlaceOf(z[1]);
      const m = place ? /^(.+), ([A-Z]{2})$/.exec(place) : null;
      if (m) return { town: m[1], state: m[2] };
    }
  }
  return null;
}

/** Whole days from `from` to `to` (both YYYY-MM-DD), or null. */
const daysBetween = (from: string, to: string) => {
  const a = Date.parse(`${from}T00:00:00Z`);
  const b = Date.parse(`${to}T00:00:00Z`);
  return Number.isFinite(a) && Number.isFinite(b) ? Math.round((b - a) / 86_400_000) : null;
};
const young = (day: unknown, today: string) => {
  if (typeof day !== "string") return false;
  const age = daysBetween(day, today);
  return age !== null && age >= 0 && age <= CITY_PAGE_MAX_AGE_DAYS;
};

/**
 * What a city page is: "indexed" clears the bar; "thin" was counted below it;
 * "stale" was counted too long ago; "uncounted" was never read; "unfiltered"
 * means the board's last answer did not confirm the place. Only "indexed" is
 * in the sitemap, and only an indexed page is linked.
 */
export type CityPageState = "indexed" | "thin" | "stale" | "uncounted" | "unfiltered";

/** One city's cached read in the bake's ledger: a read and its day; `triedAt` for an ask with no count; `unfilteredAt` for an unconfirmed place. */
export interface CityCacheEntry extends Partial<CityRead> {
  at?: string;
  triedAt?: string;
  unfilteredAt?: string;
}

export function cityPageState(entry: CityCacheEntry | null | undefined, today: string): CityPageState {
  if (entry && typeof entry.unfilteredAt === "string" && !(typeof entry.at === "string" && entry.at > entry.unfilteredAt)) return "unfiltered";
  if (!entry || typeof entry.at !== "string" || typeof entry.total !== "number" || !Array.isArray(entry.rows)) return "uncounted";
  if (!young(entry.at, today)) return "stale";
  return entry.total >= CITY_PAGE_MIN_OPENINGS && entry.rows.length >= CITY_PAGE_MIN_ROWS ? "indexed" : "thin";
}

/** When a city was last asked: its read's day, its last unanswered ask or its last unconfirmed answer, whichever is latest. */
const askedOn = (e: CityCacheEntry | undefined) => [e?.at, e?.triedAt, e?.unfilteredAt].filter((x): x is string => typeof x === "string").sort().pop() ?? "";

/** The cities this bake reads: never asked first, then the longest since asked, in list order; at most `max`. */
export function cityReadOrder<P extends CityPage = CityPage>(cache: Record<string, CityCacheEntry | undefined> | null | undefined, max: number = Math.floor(CITY_PAGE_READS / CITY_PAGE_READS_PER_CITY), pages: readonly P[] = CITY_PAGES as unknown as readonly P[]): P[] {
  const c = cache && typeof cache === "object" ? cache : {};
  return pages
    .map((p, i) => ({ p, i, at: askedOn(c[p.path]) }))
    .sort((a, b) => (a.at === b.at ? a.i - b.i : a.at < b.at ? -1 : 1))
    .slice(0, Math.max(0, max))
    .map((x) => x.p);
}

/**
 * The cache the next bake reads: this bake's reads (a fresh read with no field
 * counts keeps the prior entry's while they are young, with their own day);
 * an unconfirmed answer replaces any older read; otherwise the prior read
 * while it is young enough to print, stamped `triedAt` when this bake asked
 * and got no count.
 */
export function nextCityCache(prior: Record<string, CityCacheEntry | undefined> | null | undefined, reads: Map<string, CityRead>, today: string, tried: ReadonlySet<string> = new Set(), unfiltered: ReadonlySet<string> = new Set(), pages: readonly CityPage[] = CITY_PAGES): Record<string, CityCacheEntry> {
  const out: Record<string, CityCacheEntry> = {};
  for (const c of pages) {
    const e = prior?.[c.path];
    const fresh = reads.get(c.path);
    if (fresh) {
      const carryFields = !fresh.fields && e && Array.isArray(e.fields) && young(e.fieldsOn, today);
      out[c.path] = { ...fresh, at: today, ...(carryFields ? { fields: e!.fields, fieldsOn: e!.fieldsOn } : {}) };
      continue;
    }
    if (unfiltered.has(c.path)) { out[c.path] = { unfilteredAt: today }; continue; }
    const triedAt = tried.has(c.path) ? today : young(e?.triedAt, today) ? e!.triedAt : undefined;
    if (e && typeof e.total === "number" && Array.isArray(e.rows) && young(e.at, today)) {
      out[c.path] = {
        at: e.at,
        total: e.total,
        atLeast: e.atLeast === true,
        rows: e.rows,
        towns: Array.isArray(e.towns) ? e.towns : [],
        places: Array.isArray(e.places) ? e.places : [],
        employers: Array.isArray(e.employers) ? e.employers : [],
        sampled: typeof e.sampled === "number" ? e.sampled : e.rows.length,
        ...(typeof e.asked === "number" ? { asked: e.asked } : {}),
        fields: Array.isArray(e.fields) ? e.fields : null,
        fieldsOn: typeof e.fieldsOn === "string" ? e.fieldsOn : null,
        ...(typeof e.zipNamed === "number" && e.zipNamed > 0 ? { zipNamed: e.zipNamed } : {}),
        ...(triedAt ? { triedAt } : {}),
        ...(typeof e.unfilteredAt === "string" ? { unfilteredAt: e.unfilteredAt } : {}),
      };
    } else if (e && typeof e.unfilteredAt === "string" && young(e.unfilteredAt, today)) {
      out[c.path] = { unfilteredAt: e.unfilteredAt, ...(triedAt ? { triedAt } : {}) };
    } else if (triedAt) out[c.path] = { triedAt };
  }
  return out;
}

/** The count as a page prints it: "1,210", or "10,000+" for a floor. */
export const cityCountText = (r: Pick<CityRead, "total" | "atLeast">, fmt: (n: number) => string) => `${fmt(r.total)}${r.atLeast ? "+" : ""}`;

/** An employer as a page prints it: its name, how many of the rows, and where it links (rel=nofollow unless `follow`). */
export interface CityEmployerShown {
  name: string;
  n: number;
  href: string;
  follow: boolean;
}

/**
 * THE BAKED READ, HANDED TO THE REACT PAGE (round 5's handoff): the bake writes
 * the read a page prints, and the links it chose (only indexed pages are
 * followed), into the page's head; on a load of that file the React page
 * prints the same read, state, day and links, so the head, the robots and
 * the body agree.
 */
export const CITY_PAGE_DATA_ID = "rb-city-page-read";

export interface CityPageBaked {
  path: string;
  state: CityPageState;
  at: string | null;
  read: CityRead | null;
  /** The "<field> jobs in <city>" pages in this city that cleared their bar in the same bake. */
  pairs: string[];
  /** The other city pages that cleared the bar in the same bake. */
  cities: string[];
  /** The employers as the bake printed them. */
  employers: CityEmployerShown[];
  /** This metro's town pages that cleared their bar in the same bake (round 19, src/data/town-pages.ts); absent before round 19. */
  townPages?: string[];
  /** This metro's "<hub> jobs in <city>" pages that cleared their bar in the same bake (round 20, src/data/city-hub-pages.ts); absent before round 20. */
  hubPages?: string[];
}

export const cityPageBakedScript = (b: CityPageBaked) =>
  `<script type="application/json" id="${CITY_PAGE_DATA_ID}">${JSON.stringify(b).replace(/</g, "\\u003c")}</script>`;

const STATES: readonly CityPageState[] = ["indexed", "thin", "stale", "uncounted", "unfiltered"];
const isPairPath = (x: unknown): x is string => typeof x === "string" && FIELD_CITY_PAIRS.some((p) => p.path === x);
const isCityPath = (x: unknown): x is string => typeof x === "string" && CITY_PAGES.some((c) => c.path === x);
/** An address the page may link an employer at: a company page, or the live board filtered to it. */
const isEmployerHref = (x: unknown): x is string => typeof x === "string" && (/^\/jobs\/company\/[A-Za-z0-9._~%-]+\/?$/.test(x) || /^\/jobs\?company=[A-Za-z0-9._~%-]+$/.test(x));

/** The baked read in `text`, when it is one and was written for `path`; else null. */
export function parseCityPageBaked(text: string | null | undefined, path: string): CityPageBaked | null {
  if (!text) return null;
  let b: unknown;
  try { b = JSON.parse(text); } catch { return null; }
  if (!b || typeof b !== "object") return null;
  const o = b as Record<string, unknown>;
  if (o.path !== path || !STATES.includes(o.state as CityPageState)) return null;
  const state = o.state as CityPageState;
  // Only this city's own "<field> jobs in <city>" pages, and only other city pages.
  const own = CITY_PAGES.find((c) => c.path === path);
  const pairs = Array.isArray(o.pairs) ? (o.pairs as unknown[]).filter((x): x is string => isPairPath(x) && !!own && FIELD_CITY_PAIRS.some((p) => p.path === x && p.metro.slug === own.metro.slug)) : [];
  const cities = Array.isArray(o.cities) ? (o.cities as unknown[]).filter((x): x is string => isCityPath(x) && x !== path) : [];
  const employers = Array.isArray(o.employers)
    ? (o.employers as unknown[]).filter((e): e is CityEmployerShown => !!e && typeof (e as CityEmployerShown).name === "string" && typeof (e as CityEmployerShown).n === "number" && isEmployerHref((e as CityEmployerShown).href)).map((e) => ({ name: e.name, n: e.n, href: e.href, follow: e.follow === true }))
    : [];
  // Only this metro's own town pages (round 19): /jobs/in/<this city>/<town>.
  const townPages = Array.isArray(o.townPages) ? (o.townPages as unknown[]).filter((x): x is string => typeof x === "string" && x.startsWith(`${path}/`) && /^[a-z0-9-]+$/.test(x.slice(path.length + 1))) : [];
  // Only this metro's own city x hub pages (round 20): /jobs/<live hub>/<this city's slug>.
  const hubPages = own && Array.isArray(o.hubPages) ? (o.hubPages as unknown[]).filter((x): x is string => typeof x === "string" && new RegExp(`^/jobs/(?:remote|entry-level|part-time|second-chance)/${own.metro.slug}$`).test(x)) : [];
  if (state !== "indexed" && state !== "thin") return { path, state, at: null, read: null, pairs, cities, employers: [], townPages, hubPages };
  const r = o.read as Record<string, unknown> | null;
  if (typeof o.at !== "string" || !r || typeof r.total !== "number" || !Array.isArray(r.rows)) return null;
  const rows = (r.rows as unknown[]).filter((x): x is CityRow => !!x && typeof (x as CityRow).id === "string" && typeof (x as CityRow).title === "string");
  const fields = Array.isArray(r.fields)
    ? (r.fields as unknown[]).filter((f): f is CityField => !!f && typeof (f as CityField).slug === "string" && (BOARD_CATEGORY_SLUGS as readonly string[]).includes((f as CityField).slug) && typeof (f as CityField).n === "number")
    : null;
  return {
    path,
    state,
    at: o.at,
    read: {
      total: r.total,
      atLeast: r.atLeast === true,
      rows,
      towns: Array.isArray(r.towns) ? (r.towns as unknown[]).filter((t): t is string => typeof t === "string") : [],
      places: Array.isArray(r.places)
        ? (r.places as unknown[]).filter((x): x is CityPlace => !!x && typeof (x as CityPlace).name === "string" && typeof (x as CityPlace).n === "number").map((x) => ({ name: x.name, n: x.n }))
        : [],
      employers: [],
      sampled: typeof r.sampled === "number" ? r.sampled : rows.length,
      fields,
      fieldsOn: fields && typeof r.fieldsOn === "string" ? r.fieldsOn : null,
      ...(typeof r.zipNamed === "number" && r.zipNamed > 0 ? { zipNamed: r.zipNamed } : {}),
    },
    pairs,
    cities,
    employers,
    townPages,
    hubPages,
  };
}

/**
 * Whether src/App.tsx routes these pages: the route string with the page
 * component as its element. The bake writes no page and makes no read until
 * it does, because a baked file whose address the router does not know would
 * show a person the not-found page over the listings a crawler read.
 */
export function cityPageRouteArmed(appSource: string): boolean {
  const s = String(appSource ?? "");
  const at = s.indexOf(`path="${CITY_PAGE_ROUTE}"`);
  if (at < 0) return false;
  const end = s.indexOf("\n", at);
  const line = s.slice(at, end < 0 ? s.length : end);
  return line.includes(`<${CITY_PAGE_COMPONENT}`);
}

/** The other city pages, in list order. */
export const cityPageSiblings = (c: CityPage) => CITY_PAGES.filter((x) => x.path !== c.path);

/** The page's own sentences, in English (the main locale's jobsPage.cityPage.*; a test holds them equal). */
export const CITY_PAGE_EN = {
  seoTitle: "Jobs in {{place}}",
  seoTitleCount: "{{n}} Jobs in {{place}}",
  seoTitleFields: "{{n}} Jobs in {{place}}: {{fields}} & More",
  seoDescription: "Live openings in {{place}} from employers' own hiring systems: the newest postings, the top fields and who is hiring most. Apply on the employer's site.",
  seoDescriptionCount: "{{exact}} live openings in {{place}}, {{countsDay}}: the newest, the top fields and who is hiring most, from employers' own hiring systems.",
  h1: "Jobs in {{place}}",
  crumb: "{{place}}",
  counted: "counted {{day}}",
  countLine: "{{exact}} live openings in {{place}}, counted {{day}}. Each one is read from the hiring system that published it, and you apply on the employer's own site.",
  floor: "The board stopped counting at {{exact}}, so that is a floor, not a count.",
  towns: "Matched on each posting's stated place: {{city}} and the nearby towns the board counts with it ({{towns}}).",
  places: "Where the newest {{sampled}} openings are",
  placeItem: "{{town}}: {{n}}",
  fields: "Top fields in {{place}}",
  fieldsNote: "Openings in each field, counted {{day}} with the board's own field filter for {{place}}. A posting the board files under no field is in the total, not here.",
  fieldItem: "{{category}}: {{exact}}",
  fieldPage: "{{category}} jobs in {{place}}",
  fieldSearch: "{{category}} jobs in {{place}} on the live board",
  employers: "Employers with the most of the newest {{sampled}} openings",
  employerItem: "{{name}}: {{n}} of them",
  newest: "The newest {{shown}}, taking turns between employers",
  matched: "Openings that matched",
  posted: "posted {{day}}",
  seeAll: "See all {{exact}} on the live board, with every filter",
  search: "Search the live board for jobs in {{place}}",
  thin: "Openings matching {{place}} when this page was counted ({{day}}): {{exact}}. The live board has every opening.",
  uncounted: "The openings here have not been counted recently. Search the live board for jobs in {{place}}.",
  unfiltered: "The board did not confirm it searched {{place}} for this page's last count, so this page lists nothing: a list of anywhere else would not be what this page says it is.",
  otherCities: "Jobs in other cities",
  byCity: "Jobs by city",
  allInCity: "All jobs in {{place}}",
  loading: "Reading the openings…",
} as const;

export type CityPageWord = keyof typeof CITY_PAGE_EN;
export const cityPageKey = (leaf: CityPageWord) => `jobsPage.cityPage.${leaf}`;

/** Every metro slug here is unique, and round 5's twelve keep their slugs (a test holds both). */
export const CITY_PAGE_SLUGS: readonly string[] = CITY_PAGE_METROS.map((m) => m.slug);
