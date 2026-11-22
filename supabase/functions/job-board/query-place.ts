/**
 * A PLACE TYPED INTO THE SEARCH BOX IS A PLACE (wave 4, job-board .93).
 *
 * "nurse jobs in Texas" matched 104 titles; q "nurse" + location "Texas" 1,592
 * (live 2026-10-12). A trailing "in / near / around <place>" moves into the
 * location (or country) filter only when the board knows the place by name: a
 * state or province, a metro alias, normalize.ts's city table, "City, ST" or a
 * country. "Engineer in Training" stays text. Named in intentFilters, undone
 * by noIntent.
 *
 * "City, ST" is the city in that state under every spelling: "Austin, TX" held
 * 2,564 rows, "Austin, Texas" 1,297 more, bare "Austin" 5,505 with Austin MN.
 *
 * Pure, so vitest walks it.
 */
import { locationTerms, METRO_ALIASES, sanitizeTerm, STATE_ALIASES } from "../_shared/location-terms.ts";
import { cityCountry } from "./normalize.ts";

export type PlaceLift = {
  /** The words moved, as typed ("in Texas"), for the intentFilters disclosure. */
  label: string;
  /** The query without them; "" when only filler words were left ("jobs in Texas"). */
  head: string;
  patch: { location: string } | { country: string };
};

/**
 * Country names as people type them, with the code the country column holds.
 * The test reads every entry through normalize.ts's statedCountry, so this
 * cannot name a country differently from the column. Short forms count only in
 * capitals ("in US", "in UK"), never "us".
 */
export const COUNTRY_NAMES: Readonly<Record<string, string>> = {
  "united states": "US", "usa": "US", "us": "US", "united kingdom": "GB", "uk": "GB",
  "germany": "DE", "canada": "CA", "france": "FR", "netherlands": "NL",
  "india": "IN", "australia": "AU", "poland": "PL", "spain": "ES", "mexico": "MX", "brazil": "BR",
  "philippines": "PH", "sweden": "SE", "denmark": "DK", "norway": "NO", "switzerland": "CH",
  "austria": "AT", "ireland": "IE", "belgium": "BE", "portugal": "PT", "italy": "IT", "japan": "JP",
  "new zealand": "NZ", "romania": "RO", "hungary": "HU", "finland": "FI",
  "greece": "GR", "israel": "IL", "united arab emirates": "AE", "saudi arabia": "SA",
  "south africa": "ZA", "argentina": "AR", "colombia": "CO", "chile": "CL", "peru": "PE",
  "vietnam": "VN", "indonesia": "ID",
};

/** State codes that are also words a query ends on ("nurse in OR" is the operating room). */
const CODE_IS_A_WORD: ReadonlySet<string> = new Set(["OR", "ME", "IN", "OK", "HI", "ID"]);

/**
 * City-table entries never taken from a query: English words ("in reading",
 * "nice") and fragments of other names ("cali", "bern", "gent", "roma").
 */
const CITY_NOT_FROM_QUERY: ReadonlySet<string> = new Set(["reading", "nice", "cali", "bern", "gent", "roma"]);

const stateOf = (s: string) => STATE_ALIASES[s.trim().toLowerCase()];

/** "City, ST" or "City, State" with a state or province the alias table knows. */
const CITY_STATE = /^([\p{L}][\p{L} .'-]*?)\s*,\s*([\p{L} .]+)$/u;

/** The filter a typed place becomes, or null when the board does not know it by name. */
export function knownPlace(place: string): { location: string } | { country: string } | null {
  const lower = place.toLowerCase();
  const cs = CITY_STATE.exec(place);
  if (cs) return stateOf(cs[2]) ? { location: place } : null;
  if (/^[A-Za-z]{2}$/.test(place)) {
    // A bare code only as written in capitals, and never one that is also a word: a state, else "US" / "UK".
    if (place !== place.toUpperCase() || CODE_IS_A_WORD.has(place)) return null;
    if (stateOf(place)) return { location: place };
    return COUNTRY_NAMES[lower] ? { country: COUNTRY_NAMES[lower] } : null;
  }
  if (stateOf(lower)) return { location: place };
  if (lower !== "the city" && (lower.length > 2 || place === place.toUpperCase()) && METRO_ALIASES[lower]) return { location: place };
  const country = COUNTRY_NAMES[lower];
  if (country && (lower.length > 3 || place === place.toUpperCase())) return { country };
  if (!CITY_NOT_FROM_QUERY.has(lower) && cityCountry(place) !== null) return { location: place };
  return null;
}

/** A head ending on a word that negates or excepts what follows it. */
const NEGATION_BEFORE_PLACE = /(?:^|\s)(?:not|except|excluding|exclude|but|outside|without|minus|other than|anywhere but)$/i;

/** The last "in / near / around", then the place to the end (a leading "the" dropped). */
const TRAILING_PLACE = /^(.*\S)\s+(in|near|around)\s+(?:the\s+)?([\p{L}][\p{L} .'’,-]*?)[\s.!?]*$/iu;

/**
 * The trailing place a query names, or null. `filler` is the board's own list
 * of words that cannot be in a title: when the head is only those ("jobs in
 * Texas"), the head becomes "" and the request browses the place.
 */
export function liftTrailingPlace(q: string, filler: ReadonlySet<string>): PlaceLift | null {
  const m = TRAILING_PLACE.exec(q.trim());
  if (!m) return null;
  // S12-172: a place after a negation is the place NOT wanted. "nurse jobs not
  // in Texas" was searched as location Texas; the board has no place
  // exclusion, so the words stay words.
  if (NEGATION_BEFORE_PLACE.test(m[1])) return null;
  const place = m[3].replace(/’/g, "'").replace(/\s+/g, " ").trim();
  if (!place || place.split(" ").length > 4) return null;
  const patch = knownPlace(place);
  if (!patch) return null;
  const head = m[1].trim();
  const onlyFiller = head.toLowerCase().split(/\s+/).every((w) => filler.has(w));
  return { label: `${m[2].toLowerCase()} ${m[3].trim()}`, head: onlyFiller ? "" : head, patch };
}

/**
 * A location asking for the searcher's own surroundings ("near me", "nearby",
 * "my area"). The board never learns where a searcher is, so it names no
 * place; searched as words it matched nothing (2026-11-22: "registered nurse"
 * with location "near me" found 0, with no location 10,000).
 */
const NEAR_THE_SEARCHER = /^(?:(?:jobs?\s+)?(?:near|around|close\s+to)\s+(?:me|here|my\s+(?:area|location|city|town|home))|near\s*by|my\s+(?:area|location|city|town)|current\s+location|local(?:ly)?)$/i;
export const nearTheSearcher = (raw: unknown): boolean =>
  typeof raw === "string" && NEAR_THE_SEARCHER.test(raw.replace(/[\s.!?]+/g, " ").trim());

/**
 * A head ending on a word that makes the place part of a name: "university of
 * texas", "bank at boston", "jobs for the city of chicago" are employers, not
 * places to search in.
 */
const NAME_BEFORE_PLACE = /(?:^|\s)(?:of|at|for|the|and|&|de|du|del|la|le|bei|north|south|east|west|northern|southern|eastern|western|central|coastal|greater|upper|lower|upstate|downstate|metro)$/i;

/** "Account Executive, Texas", "Intern - Texas": a separator before the place makes it a title's own place. */
const SEPARATOR_BEFORE_PLACE = /[,;:|()–—/-]$/;

/** "houston tx", "seattle wa": a city the table knows, then its state's code in either case. */
function cityThenCode(words: string[]): { k: number; place: string; patch: { location: string } } | null {
  const code = words[words.length - 1];
  if (!/^[A-Za-z]{2}$/.test(code) || !stateOf(code.toUpperCase())) return null;
  for (let c = Math.min(3, words.length - 2); c >= 1; c--) {
    const city = words.slice(-(c + 1), -1).join(" ").replace(/,$/, "");
    if (CITY_NOT_FROM_QUERY.has(city.toLowerCase()) || cityCountry(city) === null) continue;
    const place = `${city}, ${code.toUpperCase()}`;
    const patch = knownPlace(place);
    if (patch && "location" in patch) return { k: c + 1, place, patch };
  }
  return null;
}

/**
 * A PLACE TYPED AFTER THE ROLE WITH NO "IN" (2026-11-22).
 *
 * "registered nurse new york" matched 2 titles and "software engineer new
 * york" 1, while the same words with location New York found 632 and
 * hundreds: the board searched "new" and "york" as title words. People type
 * the place straight after the role far more often than "in <place>", so the
 * last three, two or one words move into the location filter when
 * knownPlace knows them, longest first ("new york city" before "york city").
 *
 * What stays words: a two-letter code (PA is a physician assistant and OR an
 * operating room, however they are typed), a place after a negation (S12-172)
 * or after "of / at / for" (an employer's name), and a query that is only the
 * place. Disclosed in intentFilters and undone by noIntent, as the "in" form is.
 */
export function liftBarePlace(q: string, filler: ReadonlySet<string>): PlaceLift | null {
  const words = q.trim().replace(/[\s.!?]+$/, "").split(/\s+/).filter(Boolean);
  const lifted = (k: number, patch: PlaceLift["patch"]): PlaceLift | null => {
    const headRaw = words.slice(0, -k).join(" ");
    const head = headRaw.trim();
    if (!head || SEPARATOR_BEFORE_PLACE.test(headRaw) || NEGATION_BEFORE_PLACE.test(head) || NAME_BEFORE_PLACE.test(head)) return null;
    const onlyFiller = head.toLowerCase().split(/\s+/).every((w) => filler.has(w));
    return { label: words.slice(-k).join(" "), head: onlyFiller ? "" : head, patch };
  };
  const cs = cityThenCode(words);
  if (cs) return words.length > cs.k ? lifted(cs.k, cs.patch) : null;
  for (let k = Math.min(3, words.length - 1); k >= 1; k--) {
    const place = words.slice(-k).join(" ").replace(/’/g, "'");
    if (place.replace(/[^\p{L}]/gu, "").length <= 2) continue;
    if (!/^[\p{L}][\p{L} .'-]*$/u.test(place)) continue;
    const patch = knownPlace(place);
    if (patch) return lifted(k, patch);
  }
  return null;
}

/**
 * The first page of a search read with a bare place: up to `keep` rows of the
 * words as typed, then the rows in the place, each posting once. A title typed
 * whole ("Teller Washington", whose posting is in Amarillo) still finds its own
 * row first, and "registered nurse new york" finds the nurses in New York.
 */
export function typedRowsFirst<T extends { id?: unknown }>(typed: T[], placed: T[], keep = 3): T[] {
  const head = typed.slice(0, keep);
  const seen = new Set(head.map((r) => String(r.id ?? "")));
  return [...head, ...placed.filter((r) => !seen.has(String(r.id ?? "")))];
}

/**
 * A known place typed after a negation ("nurse jobs not in Texas"): the board
 * cannot leave a place out, and left as words the search matched nurse AND
 * texas, all Texas rows. The head without the negation and the place, which
 * the caller searches instead and discloses as an exclusion it could not apply.
 * `filler` as liftTrailingPlace reads it: a head of only those words is ""
 * ("jobs not in London" browses, rather than search titles saying "Jobs").
 */
export function negatedTrailingPlace(q: string, filler: ReadonlySet<string> = new Set()): { head: string; place: string } | null {
  const m = TRAILING_PLACE.exec(q.trim());
  if (!m || !NEGATION_BEFORE_PLACE.test(m[1])) return null;
  const place = m[3].replace(/’/g, "'").replace(/\s+/g, " ").trim();
  if (!place || place.split(" ").length > 4 || !knownPlace(place)) return null;
  let head = m[1];
  while (NEGATION_BEFORE_PLACE.test(head)) head = head.replace(NEGATION_BEFORE_PLACE, "").trim();
  const onlyFiller = head.toLowerCase().split(/\s+/).every((w) => filler.has(w));
  return { head: onlyFiller ? "" : head, place };
}

/**
 * The location strings to search, as locationTerms answers, except that
 * "City, ST" / "City, State" searches the city in that state under each
 * spelling the employers use: "Austin, TX", "Austin, Texas", "Austin,TX".
 */
export function placeTerms(raw: unknown): { terms: string[]; expandedFrom: string | null } {
  const clean = sanitizeTerm(String(raw ?? ""));
  const cs = cityState(clean);
  if (!cs) return locationTerms(raw);
  const { city, st } = cs;
  const code = st.names.find((n) => n.startsWith(", "))?.slice(2) ?? "";
  const name = st.names.find((n) => !n.startsWith(", ")) ?? "";
  const terms = [...new Set([`${city}, ${code}`, `${city}, ${name}`, `${city},${code}`].filter((t) => !/, ?$/.test(t)))];
  // What was typed stays a term unless one above holds it.
  if (!terms.some((t) => clean.toLowerCase().includes(t.toLowerCase()))) terms.push(clean);
  return { terms, expandedFrom: clean };
}

// Rationale: docs/job-board-index-notes.md#n1460-a-place-as-the-model-types-it
function cityState(s: string): { city: string; st: { names: string[] } } | null {
  const t = s.replace(/,?\s+\d{5}(?:-\d{4})?$/, "");
  const cs = CITY_STATE.exec(t);
  if (cs) {
    const st = stateOf(cs[2].replace(/\./g, ""));
    return st ? { city: cs[1].trim(), st } : null;
  }
  const w = t.split(/\s+/);
  if (stateOf(t) || w.length > 6) return null;
  for (let k = Math.min(3, w.length - 1); k > 0; k--) {
    const tail = w.slice(-k).join(" ").replace(/\./g, "");
    const st = tail.length > 2 || tail === tail.toUpperCase() ? stateOf(tail) : undefined;
    const city = w.slice(0, -k).join(" ");
    if (st && /^\p{L}[\p{L}.'-]*(?: \p{L}[\p{L}.'-]*){0,3}$/u.test(city) && !/\b(?:or|and)\b/i.test(city)) return { city, st };
  }
  return null;
}

/** placeTerms for search_jobs' p_location, pipe-joined as rankedLocationParam does. */
export function rankedPlaceParam(raw: unknown): string | null {
  const joined = placeTerms(raw).terms.map((t) => sanitizeTerm(t)).filter(Boolean).join("|");
  return joined || null;
}
