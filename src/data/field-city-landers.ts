// "<FIELD> JOBS IN <CITY>" PAGES, FROM REAL COUNTS ONLY (get-found round 5,
// 2026-12-30). Pure data and pure functions, so the bake (scripts/
// prerender-seo.mjs, through its bundled data entry) and the React page
// (src/pages/FieldCityJobs.tsx) read the same pairs, the same request, the
// same bar and the same words.
//
// WHICH PAIRS. The fields are the ones the searches people typed into the
// board in the week to 2026-12-29 land in (our own maintenance probes
// removed, ~/.config/resumebooster/demand-led-1229): nurse ~221 a week and
// registered nurse ~56 (healthcare), software engineer ~124 (engineering),
// warehouse <=106 (operations), accountant <=66 (finance), data analyst <=36
// (data_ai), designer (design). The places are the largest US metros, each
// spelled as the board's own place filter reads it ("Chicago, IL"); the
// board widens Chicago, Austin and Denver to their nearby towns and the page
// names the towns it was given back, so nothing is claimed about a suburb
// the count did not include.
//
// "NEAR ME" IS NOT A PAGE. Nobody's location is guessed: the field page lists
// the cities that clear the bar and each city page lists the others, so a
// searcher picks their own place.
//
// THE BAR. A pair is indexed only when its last count is at least
// FIELD_CITY_MIN_OPENINGS openings AND the page prints at least
// FIELD_CITY_MIN_ROWS real rows, read within FIELD_CITY_MAX_AGE_DAYS. Below
// it the address still has its own file (so the host never serves a copy of
// the homepage there), marked noindex and kept out of the sitemap and off
// the field page's list.
import { BOARD_CATEGORY_SLUGS } from "../lib/job-board-categories";
import { searchToQuery } from "../lib/job-search-params";

/** The React route these pages render at; the bake writes none until src/App.tsx routes it. */
export const FIELD_CITY_ROUTE = "/jobs/field/:category/:city";
/** The page component src/App.tsx must render at FIELD_CITY_ROUTE. */
export const FIELD_CITY_COMPONENT = "FieldCityJobs";

export interface FieldCityMetro {
  /** The address segment: lower case, hyphens, the state last ("chicago-il"). */
  slug: string;
  city: string;
  state: string;
  /** What the board's place filter is sent, verbatim. */
  location: string;
}

const metro = (city: string, state: string): FieldCityMetro => ({
  slug: `${city.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${state.toLowerCase()}`,
  city,
  state,
  location: `${city}, ${state}`,
});

/**
 * The twelve metros. Washington, DC and Portland are left out on purpose: the
 * board's place match is a substring of the posting's stated place, and
 * "Washington" and "Portland" each name more than one place.
 */
export const FIELD_CITY_METROS: readonly FieldCityMetro[] = [
  metro("New York", "NY"),
  metro("Los Angeles", "CA"),
  metro("Chicago", "IL"),
  metro("Houston", "TX"),
  metro("Phoenix", "AZ"),
  metro("Dallas", "TX"),
  metro("Atlanta", "GA"),
  metro("Boston", "MA"),
  metro("Seattle", "WA"),
  metro("Austin", "TX"),
  metro("Denver", "CO"),
  metro("San Francisco", "CA"),
];

/** The fields, in the order of the searches above (most first). */
export const FIELD_CITY_FIELDS = ["healthcare", "engineering", "operations", "finance", "data_ai", "design"] as const;

/** At least this many openings in the pair's last count, or no indexed page. */
export const FIELD_CITY_MIN_OPENINGS = 50;
/** At least this many rows printed on the page, or no indexed page. */
export const FIELD_CITY_MIN_ROWS = 15;
/** The rows each read asks for, and the most a page prints. */
export const FIELD_CITY_ROWS_ASKED = 25;
/** A count older than this is not printed on an indexed page. */
export const FIELD_CITY_MAX_AGE_DAYS = 7;
/**
 * The board reads one bake spends on these pages: its own share of the bake's
 * call ceiling (scripts/prerender-seo.mjs BAKE_BOARD_CALL_BUDGET), the oldest
 * count first, so the 72 pairs are re-read every third bake.
 */
export const FIELD_CITY_READS = 29;

export interface FieldCityPair {
  field: string;
  metro: FieldCityMetro;
  path: string;
}

export const fieldCityPath = (field: string, metroSlug: string) => `/jobs/field/${field}/${metroSlug}`;

/** Every pair, fields in demand order, then metros in list order. */
export const FIELD_CITY_PAIRS: readonly FieldCityPair[] = FIELD_CITY_FIELDS.flatMap((field) =>
  FIELD_CITY_METROS.map((m) => ({ field, metro: m, path: fieldCityPath(field, m.slug) })),
);

/** The pair an address names, or null: an unknown field or place is no page. */
export function fieldCityPairOf(field: string | undefined, metroSlug: string | undefined): FieldCityPair | null {
  const f = String(field ?? "").toLowerCase();
  const s = String(metroSlug ?? "").toLowerCase().replace(/\/+$/, "");
  return FIELD_CITY_PAIRS.find((p) => p.field === f && p.metro.slug === s) ?? null;
}

/** The place as a page prints it: "Chicago, IL". */
export const fieldCityPlace = (m: FieldCityMetro) => `${m.city}, ${m.state}`;

/** The one request both runtimes send for a pair: US postings in the field at the place, newest first. */
export function fieldCityBoardBody(pair: FieldCityPair): Record<string, unknown> {
  return {
    action: "list",
    category: pair.field,
    location: pair.metro.location,
    country: "US",
    sort: "newest",
    limit: FIELD_CITY_ROWS_ASKED,
    includeFacets: false,
  };
}

/** The live board's own search for the pair, with every filter open to the reader. */
export const fieldCitySearchHref = (pair: FieldCityPair) =>
  searchToQuery({ category: pair.field, location: pair.metro.location, country: "US" });

export interface FieldCityRow {
  id: string;
  title: string;
  company: string;
  token: string | null;
  place: string;
  /** The employer's stated day (YYYY-MM-DD), or null: never our own discovery stamp. */
  postedOn: string | null;
}

export interface FieldCityRead {
  /** The board's count for the pair (exact: no cap is ever printed as a count). */
  total: number;
  rows: FieldCityRow[];
  /** The nearby towns the board says it counted with the city. */
  towns: string[];
}

const dayOf = (s: unknown) => (typeof s === "string" && /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null);

/**
 * The names the board searched for a place that are not the city itself: for
 * Chicago, Naperville, Schaumburg and the rest; for New York, none (its
 * other spellings, "NY - New York", all carry the city's name).
 */
export function fieldCityTowns(searched: unknown, city: string): string[] {
  if (!Array.isArray(searched)) return [];
  const own = city.toLowerCase();
  const out: string[] = [];
  for (const s of searched) {
    if (typeof s !== "string") continue;
    const name = s.trim();
    if (!name || name.toLowerCase().includes(own) || out.includes(name)) continue;
    out.push(name);
  }
  return out;
}

/**
 * A board answer as the page's read, or null when it is not one to print: a
 * refusal or error, no rows array, or a count that is capped, withheld or
 * missing (a capped "10,000" is a floor, not a count).
 */
export function fieldCityReadFrom(status: number, body: unknown, city: string): FieldCityRead | null {
  if (status !== 200 || !body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  if (!Array.isArray(b.jobs) || typeof b.total !== "number" || !Number.isFinite(b.total) || b.total < 0) return null;
  if (b.countCapped === true || b.countUnavailable === true || b.totalAtLeast !== undefined) return null;
  const rows: FieldCityRow[] = [];
  const seen = new Set<string>();
  for (const r of b.jobs as Array<Record<string, unknown>>) {
    if (!r || typeof r.id !== "string" || !r.id || seen.has(r.id)) continue;
    const title = typeof r.title === "string" ? r.title.trim() : "";
    if (!title) continue;
    seen.add(r.id);
    rows.push({
      id: r.id,
      title: title.slice(0, 160),
      company: typeof r.company === "string" ? r.company.trim().slice(0, 120) : "",
      token: typeof r.token === "string" && r.token ? r.token : null,
      place: typeof r.location === "string" ? r.location.trim().slice(0, 120) : "",
      postedOn: dayOf(r.postedAt),
    });
    if (rows.length >= FIELD_CITY_ROWS_ASKED) break;
  }
  return { total: b.total, rows, towns: fieldCityTowns(b.locationSearched, city) };
}

/** Whole days from `from` to `to` (both YYYY-MM-DD), or null. */
const daysBetween = (from: string, to: string) => {
  const a = Date.parse(`${from}T00:00:00Z`);
  const b = Date.parse(`${to}T00:00:00Z`);
  return Number.isFinite(a) && Number.isFinite(b) ? Math.round((b - a) / 86_400_000) : null;
};

export type FieldCityState = "indexed" | "thin" | "stale" | "uncounted";

/**
 * What a pair's page is, from its last read and that read's day: "indexed"
 * clears the bar; "thin" was counted below it; "stale" was counted too long
 * ago to print; "uncounted" was never read. Only "indexed" is in the sitemap.
 */
export function fieldCityState(read: FieldCityRead | null | undefined, readOn: string | null | undefined, today: string): FieldCityState {
  if (!read || !readOn) return "uncounted";
  const age = daysBetween(readOn, today);
  if (age === null || age < 0 || age > FIELD_CITY_MAX_AGE_DAYS) return "stale";
  return read.total >= FIELD_CITY_MIN_OPENINGS && read.rows.length >= FIELD_CITY_MIN_ROWS ? "indexed" : "thin";
}

/** One pair's cached read, carried in the bake's ledger. */
export interface FieldCityCacheEntry extends FieldCityRead {
  at: string;
}

/** The pairs this bake reads: never read (or unreadable) first, then the oldest, in pair order; at most `max`. */
export function fieldCityReadOrder(cache: Record<string, FieldCityCacheEntry | undefined> | null | undefined, max: number = FIELD_CITY_READS): FieldCityPair[] {
  const c = cache && typeof cache === "object" ? cache : {};
  return FIELD_CITY_PAIRS
    .map((p, i) => ({ p, i, at: typeof c[p.path]?.at === "string" ? (c[p.path] as FieldCityCacheEntry).at : "" }))
    .sort((a, b) => (a.at === b.at ? a.i - b.i : a.at < b.at ? -1 : 1))
    .slice(0, Math.max(0, max))
    .map((x) => x.p);
}

/** The cache the next bake reads: this bake's reads over the prior entries still young enough to print, for the pairs that exist. */
export function nextFieldCityCache(prior: Record<string, FieldCityCacheEntry | undefined> | null | undefined, reads: Map<string, FieldCityRead>, today: string): Record<string, FieldCityCacheEntry> {
  const out: Record<string, FieldCityCacheEntry> = {};
  for (const p of FIELD_CITY_PAIRS) {
    const fresh = reads.get(p.path);
    if (fresh) { out[p.path] = { at: today, ...fresh }; continue; }
    const e = prior?.[p.path];
    if (!e || typeof e.at !== "string" || !Array.isArray(e.rows) || typeof e.total !== "number") continue;
    const age = daysBetween(e.at, today);
    if (age !== null && age >= 0 && age <= FIELD_CITY_MAX_AGE_DAYS) out[p.path] = { at: e.at, total: e.total, rows: e.rows, towns: Array.isArray(e.towns) ? e.towns : [] };
  }
  return out;
}

/** The other fields' pages in the same place, and the same field's in the other places. */
export function fieldCitySiblings(pair: FieldCityPair): { sameCity: FieldCityPair[]; sameField: FieldCityPair[] } {
  return {
    sameCity: FIELD_CITY_PAIRS.filter((p) => p.metro.slug === pair.metro.slug && p.field !== pair.field),
    sameField: FIELD_CITY_PAIRS.filter((p) => p.field === pair.field && p.metro.slug !== pair.metro.slug),
  };
}

/**
 * Whether src/App.tsx routes these pages: the route string with the page
 * component as its element. The bake writes no page until it does, because a
 * baked file whose address the router does not know would show a person the
 * not-found page over the listings a crawler read.
 */
export function fieldCityRouteArmed(appSource: string): boolean {
  const s = String(appSource ?? "");
  const at = s.indexOf(`path="${FIELD_CITY_ROUTE}"`);
  if (at < 0) return false;
  const line = s.slice(at, s.indexOf("\n", at) < 0 ? s.length : s.indexOf("\n", at));
  return line.includes(`<${FIELD_CITY_COMPONENT}`);
}

/** Every field slug here is a board field (a test holds it; the import keeps the bundle honest). */
export const FIELD_CITY_FIELDS_ARE_BOARD_FIELDS = FIELD_CITY_FIELDS.every((f) => (BOARD_CATEGORY_SLUGS as readonly string[]).includes(f));
