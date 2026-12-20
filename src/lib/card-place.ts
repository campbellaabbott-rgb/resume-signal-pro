/**
 * THE RÉSUMÉ'S PLACE AND REACH, AS THE LIVE-MATCHES SURFACES READ THEM.
 *
 * Moved out of components/LiveMatches.tsx (2026-12-19) so lib/resume-matches
 * can own the whole pipeline and LiveMatches can call it without the two
 * modules importing each other. LiveMatches re-exports these names.
 */
/**
 * WHERE, AND HOW SENIOR (match bench, 2026-12-19). This card listed
 * {q, limit: 30} with no place: 91.7% of its rows were in places the reader
 * cannot work, P@5 6.7%. fit-terms now answers the résumé header's place as
 * a board filter (`placeSearch`, job-fit/resume-place.ts) and the years the
 * employment dates evidence; both ride into the list body and the order. The
 * same validation as Jobs.tsx's resumePlaceFrom: a place always carries its
 * country, or it is no place.
 */
import { titleLevel } from "@/lib/title-level";
import { METRO_STATE } from "../../supabase/functions/_shared/location-terms";

export type PlaceFilter = { location?: string; country?: string; workMode?: "remote" };
export type CardPlace = { kind: "near" | "remote"; label: string; filter: PlaceFilter; wider: { label: string; filter: PlaceFilter } | null };
const placeFilterOf = (raw: unknown): PlaceFilter | null => {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const f: PlaceFilter = {};
  if (typeof r.location === "string" && r.location.trim()) f.location = r.location.trim().slice(0, 80);
  if (typeof r.country === "string" && /^[A-Z]{2}$/.test(r.country)) f.country = r.country;
  if (r.workMode === "remote") f.workMode = "remote";
  return f.country ? f : null;
};
export function cardPlaceFrom(raw: unknown): CardPlace | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const filter = placeFilterOf(r.filter);
  if (!filter || (r.kind !== "near" && r.kind !== "remote") || typeof r.label !== "string" || !r.label.trim()) return null;
  const w = r.wider as Record<string, unknown> | null | undefined;
  const wf = w ? placeFilterOf(w.filter) : null;
  return { kind: r.kind, label: r.label.trim().slice(0, 60), filter, wider: w && wf && typeof w.label === "string" ? { label: w.label, filter: wf } : null };
}

/**
 * Twin of Jobs.tsx's seniorityOff (a test holds the two equal): a posting
 * title plainly out of reach for the résumé's years sinks, never hides.
 */
const SENIOR_TITLE = /\b(?:senior|sr\.?|principal|lead|director|manager|head of|vp|vice president|chief|supervisor)\b|\bstaff\s+(?:software|engineer|data|machine|product|design|scientist|research|ml|backend|front|full|site|security|platform|infrastructure)/i;
const ENTRY_TITLE = /\b(?:intern|internship|new grad(?:uate)?|graduate (?:program|scheme)|entry[- ]level|apprentice|trainee|student)\b|\(entry\)/i;
const JUNIOR_TITLE = /\b(?:junior|jr\.?)\b/i;
export function seniorityOff(title: string, years: number | null | undefined): boolean {
  if (typeof years !== "number" || !Number.isFinite(years)) return false;
  if (years < 3) return SENIOR_TITLE.test(title);
  if (years > 3 && ENTRY_TITLE.test(title)) return true;
  return years > 5 && JUNIOR_TITLE.test(title);
}
export const SENIORITY_DEMOTION = 0.6;

/**
 * THE RÉSUMÉ'S CITY BEFORE ITS STATE (account round 3, 2026-12-19). fit-terms
 * answers a US or Canadian city as its whole state (the board's location
 * filter took one), so a Columbus, OH nurse was shown Dayton and Beachwood
 * first. The board's list reads "City, ST" as that city in that state
 * (job-board/query-place.ts placeTerms), and as the whole metro where
 * location-terms' METRO_STATE names one ("Chicago, IL" is Chicago and its
 * suburbs). The card searches that first and widens to the state only when
 * it is thin, and says so.
 */
export type Metro = { label: string; filter: PlaceFilter; area: boolean };
export function metroOf(rawPlace: unknown, place: CardPlace | null): Metro | null {
  if (!place || place.kind !== "near" || !rawPlace || typeof rawPlace !== "object") return null;
  const r = rawPlace as Record<string, unknown>;
  const city = typeof r.city === "string" ? r.city.replace(/\s+/g, " ").trim() : "";
  const st = typeof r.state === "string" ? r.state.trim().toUpperCase() : "";
  const cc = typeof r.country === "string" ? r.country : "";
  if (!city || city.length > 40 || !/^[A-Z]{2}$/.test(st) || (cc !== "US" && cc !== "CA") || place.filter.country !== cc) return null;
  const label = `${city}, ${st}`;
  return { label, filter: { location: label, country: cc }, area: METRO_STATE[city.toLowerCase()] === st };
}

/**
 * OUT OF REACH FOR THE RÉSUMÉ'S YEARS, as LiveMatches' seniorityOff reads it,
 * and (account round 3) a title stating an entry or "I"/"II" level for a
 * résumé with six or more years: "Software Engineer (Early Career)" and
 * "Software Engineer II" topped a nine-year engineer's list. lib/title-level
 * reads the level, so "early career", "junior", a trailing "I" and "II" all
 * count, and a level word inside the role itself ("shift lead") does not.
 */
export const SENIOR_YEARS = 6;
export function outOfReach(title: string, years: number | null | undefined, role = ""): boolean {
  if (seniorityOff(title, years)) return true;
  if (typeof years !== "number" || !Number.isFinite(years) || years < SENIOR_YEARS) return false;
  const level = titleLevel(title, role);
  return level === "entry" || level === "mid";
}

/**
 * THE ORDER IN REACH (account round 4, 2026-12-19): every title in reach for
 * the résumé's years above any title out of reach (demoted, never hidden),
 * and by fit times SENIORITY_DEMOTION within each kind; an unscored row
 * (null fit) sorts last of its kind. One comparator for Jobs for you, the
 * scan report's card and (once wired) the board's résumé search, so a nine-
 * year engineer's "Software Engineer II" cannot top one list and sink in
 * another.
 */
export function reachCompare(years: number | null | undefined, role = "") {
  return (a: { title: string; fit: number | null }, b: { title: string; fit: number | null }): number => {
    const offA = outOfReach(a.title, years, role);
    const offB = outOfReach(b.title, years, role);
    const k = (fit: number | null, off: boolean) => (fit === null ? -1 : fit * (off ? SENIORITY_DEMOTION : 1));
    return Number(offA) - Number(offB) || k(b.fit, offB) - k(a.fit, offA);
  };
}

/** Fewer postings than this in the place searched widens the place (city → state → remote in the country). */
export const THIN_POOL = 10;

/**
 * WHERE A RÉSUMÉ'S BOARD SEARCH STARTS, AND WHERE IT WIDENS TO (account round
 * 4). fit-terms' placeSearch is the résumé's state; its `place` names the
 * city. The search starts at the city (or its metro) when metroOf reads one,
 * and the state is the next place a thin city widens to; otherwise it starts
 * at placeSearch as before. `label` is what the clearable place chip names.
 * Pure, so the board (pages/Jobs.tsx retrieveForResume) can apply it without
 * this module's callers importing the page.
 */
export type ResumeSearchPlace = {
  first: { kind: "near" | "remote"; label: string; filter: PlaceFilter };
  stateNext: { label: string; filter: PlaceFilter } | null;
};
export function resumeSearchPlace(placeSearch: CardPlace | null, rawPlace: unknown): ResumeSearchPlace | null {
  if (!placeSearch) return null;
  const metro = metroOf(rawPlace, placeSearch);
  if (!metro) return { first: { kind: placeSearch.kind, label: placeSearch.label, filter: { ...placeSearch.filter } }, stateNext: null };
  return {
    first: { kind: "near", label: metro.label, filter: { ...metro.filter } },
    stateNext: { label: placeSearch.label, filter: { ...placeSearch.filter } },
  };
}
