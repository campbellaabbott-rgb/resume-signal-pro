// Rationale: docs/job-board-index-notes.md#t105-42
import { locationTerms, METRO_ALIASES, METRO_STATE, sanitizeTerm, STATE_ALIASES } from "../_shared/location-terms.ts";
import { cityCountry } from "./normalize.ts";
import { partMatchesTerm } from "./location-match.ts";

export type PlaceLift = {
  /** The words moved, as typed ("in Texas"), for the intentFilters disclosure. */
  label: string;
  /** The query without them; "" when only filler words were left ("jobs in Texas"). */
  head: string;
  patch: { location: string } | { country: string };
};

// Rationale: docs/job-board-index-notes.md#t105-43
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

// Rationale: docs/job-board-index-notes.md#t105-44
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

// Rationale: docs/job-board-index-notes.md#t105-45
export function liftTrailingPlace(q: string, filler: ReadonlySet<string>): PlaceLift | null {
  const m = TRAILING_PLACE.exec(q.trim());
  if (!m) return null;
  // Rationale: docs/job-board-index-notes.md#t105-46
  if (NEGATION_BEFORE_PLACE.test(m[1])) return null;
  const place = m[3].replace(/’/g, "'").replace(/\s+/g, " ").trim();
  if (!place || place.split(" ").length > 4) return null;
  const patch = knownPlace(place);
  if (!patch) return null;
  const head = m[1].trim();
  const onlyFiller = head.toLowerCase().split(/\s+/).every((w) => filler.has(w));
  return { label: `${m[2].toLowerCase()} ${m[3].trim()}`, head: onlyFiller ? "" : head, patch };
}

// Rationale: docs/job-board-index-notes.md#t105-47
const NEAR_THE_SEARCHER = /^(?:(?:jobs?\s+)?(?:near|around|close\s+to)\s+(?:me|here|my\s+(?:area|location|city|town|home))|near\s*by|my\s+(?:area|location|city|town)|current\s+location|local(?:ly)?)$/i;
export const nearTheSearcher = (raw: unknown): boolean =>
  typeof raw === "string" && NEAR_THE_SEARCHER.test(raw.replace(/[\s.!?]+/g, " ").trim());

// Rationale: docs/job-board-index-notes.md#t105-48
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

// Rationale: docs/job-board-index-notes.md#t105-49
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

// Rationale: docs/job-board-index-notes.md#t105-50
export function typedRowsFirst<T extends { id?: unknown }>(typed: T[], placed: T[], keep = 3): T[] {
  const head = typed.slice(0, keep);
  const seen = new Set(head.map((r) => String(r.id ?? "")));
  return [...head, ...placed.filter((r) => !seen.has(String(r.id ?? "")))];
}

// Rationale: docs/job-board-index-notes.md#t105-51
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

// Rationale: docs/job-board-index-notes.md#t105-52
export function placeTerms(raw: unknown): { terms: string[]; expandedFrom: string | null } {
  const clean = sanitizeTerm(String(raw ?? ""));
  const cs = cityState(clean);
  if (!cs) {
    const as = locationTerms(raw);
    const saint = as.terms.length === 1 ? saintForms(as.terms[0]).filter((t, i) => !i || !t.startsWith("St ")) : [];
    return saint.length > 1 ? { terms: saint, expandedFrom: clean } : as;
  }
  const { city, st } = cs;
  const code = st.names.find((n) => n.startsWith(", "))?.slice(2) ?? "";
  const name = st.names.find((n) => !n.startsWith(", ")) ?? "";
  // "Chicago, IL" IS THE CHICAGO METRO (2026-12-19). The three spellings below
  // found 4,425 Chicago postings where "Chicago" alone found 6,249 ("IL -
  // Chicago", "US-IL-Chicago") and none in Schaumburg or Naperville. A city
  // with a metro in its own state searches that metro; "Austin, MN" does not.
  if (code && METRO_STATE[city.toLowerCase()] === code) return { terms: locationTerms(city).terms, expandedFrom: clean };
  // Hiring systems write it code first or with a dash too: "Boston, MA" missed 767 of 2,659 (2026-12-21).
  // Not for a province's name: "CA - Ontario" is Canada.
  const dashed = code && !(code === "CA" && STATE_ALIASES[city.toLowerCase()])
    ? [`${code} - ${city}`, `${code}-${city}`, `${code}, ${city}`, `${city}-${code}`, ...(code === "ME" ? [] : [`${city} ${code}`])] : []; // "Portland Metro" is Oregon
  const other = METRO_ALIASES[city.toLowerCase()]?.names ?? [];
  const also = [...saintForms(city).slice(1), ...(other.length === 1 || code === "QC" ? other : [])].flatMap((c) => [`${c}, ${code}`, `${c}, ${name}`]);
  const terms = [...new Set([`${city}, ${code}`, `${city}, ${name}`, `${city},${code}`, ...dashed, ...also].filter((t) => !/, ?$/.test(t)))];
  // What was typed stays a term unless one above holds it.
  if (!terms.some((t) => clean.toLowerCase().includes(t.toLowerCase()))) terms.push(clean);
  return { terms, expandedFrom: clean };
}

/** "St. Louis" and "Saint Louis" are one city: as typed first; the bare "St Louis" only beside a state ("West Louisville"). */
function saintForms(s: string): string[] {
  const m = /^(?:saint|st\.?)\s+(\p{L}{3}.*)$/iu.exec(s);
  return m ? [...new Set([s, `St. ${m[1]}`, `Saint ${m[1]}`, `St ${m[1]}`])] : [s];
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
    const city = w.slice(0, -k).join(" ");
    // "houston tx": a small code is a state's only after a city the table knows (179 postings read literally, 4,082 as Houston, TX).
    const st = tail.length > 2 || tail === tail.toUpperCase() || cityCountry(city) || saintForms(city).length > 1 ? stateOf(tail) : undefined;
    if (st && /^\p{L}[\p{L}.'-]*(?: \p{L}[\p{L}.'-]*){0,3}$/u.test(city) && !/\b(?:or|and)\b/i.test(city)) return { city, st };
  }
  return null;
}

// Rationale: docs/job-board-index-notes.md#n1222-a-metro-row-in-another-state
const NAME_AT = new RegExp(`(?:^|,)\\s*(${[...new Set(Object.entries(STATE_ALIASES).filter(([k]) => k.length > 2).map(([, v]) => v.names[0]))].join("|")})(?=\\s*(?:$|[,\\d-]))`, "gi");
const CODE_AT = /(?:^|[,-])\s*([A-Z]{2})(?=\s*(?:$|[,\d)-]))/g;
const statesIn = (p: string) => [...[...p.matchAll(NAME_AT)].map((m) => stateOf(m[1])?.names[1].slice(2)), ...[...p.matchAll(CODE_AT)].map((m) => stateOf(m[1]) && m[1])].filter(Boolean);
export function inStatedState(location: unknown, raw: unknown): boolean {
  const cs = cityState(sanitizeTerm(String(raw ?? "")));
  const code = cs?.st.names[1]?.slice(2);
  if (!cs || !code || METRO_STATE[cs.city.toLowerCase()] !== code) return true;
  const city = cs.city.toLowerCase();
  const others = locationTerms(cs.city).terms.filter((t) => t.toLowerCase() !== city);
  const parts = String(location ?? "").split(/\s*[;/|]\s*/);
  const hits = parts.filter((p) => p.toLowerCase().includes(city));
  return !hits.length || parts.some((p) => others.some((t) => partMatchesTerm(p, t))) || hits.some((p) => { const s = statesIn(p); return !s.length || s.includes(code); });
}

/** placeTerms for search_jobs' p_location, pipe-joined as rankedLocationParam does. */
export function rankedPlaceParam(raw: unknown): string | null {
  const joined = placeTerms(raw).terms.map((t) => sanitizeTerm(t)).filter(Boolean).join("|");
  return joined || null;
}
