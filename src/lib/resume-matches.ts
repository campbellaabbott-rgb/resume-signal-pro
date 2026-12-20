/**
 * THE RÉSUMÉ'S LIVE MATCHES, AS DATA (account "Jobs for you", 2026-12-19).
 *
 * The same pipeline the scan report's LiveMatches card runs, step for step,
 * returned as a value instead of rendered: fit-terms reads the occupation, the
 * place and the years out of the résumé; the board is listed for that
 * occupation in that place (widened to remote in the same country when the
 * near pool is thin, never to another occupation); the candidates are scored
 * by job-fit in batches of twenty; a title out of reach for the résumé's years
 * sinks by SENIORITY_DEMOTION; the top few are re-verified live.
 *
 * The helpers that decide place and seniority are LiveMatches' own exports, so
 * the two surfaces cannot drift on what counts as a place or as out of reach.
 * (LiveMatches.tsx is held by another workstream today; once it lands, its
 * effect can call this function instead of carrying the pipeline inline.)
 *
 * No AI cost: one fit-terms call, one or two list calls, a few fit-batch calls
 * and one verify call. Nothing is written anywhere.
 */
import { supabase } from "@/integrations/supabase/client";
import { invokeJobBoard } from "@/lib/invoke-job-board";
import { withTimeout } from "@/lib/account-reads";
import { rolesForIndustry } from "@/data/roles";
import { SCAN_INDUSTRY_TO_CATEGORY } from "@/lib/job-board-categories";
import { cardPlaceFrom, seniorityOff, SENIORITY_DEMOTION, type CardPlace, type PlaceFilter } from "@/components/LiveMatches";
import { titleLevel } from "@/lib/title-level";
import { METRO_STATE } from "../../supabase/functions/_shared/location-terms";
import type { JobSearchParams } from "@/lib/job-search-params";

/** job-fit's FIT_BATCH_MAX: it scores nothing past twenty ids a call. */
export const FIT_BATCH = 20;
/** job-fit refuses a résumé shorter than this. */
export const FIT_MIN_CHARS = 100;
/** Fewer title matches near the résumé's place than this widens the place. */
const THIN_POOL = 10;

export interface ResumeMatch {
  id: string;
  company: string;
  title: string;
  location: string;
  /** The employer's own posted date, never our first sighting; null when the feed gives none. */
  postedAt: string | null;
  category: string | null;
  salary: string | null;
  applyUrl: string;
  fit: number | null;
}

export type MatchRetrieval =
  /** `widenedFrom`: the résumé's own city, searched first and too thin, so the rows are from all of `label` (its state). */
  | { by: "resume"; role: string; place?: { kind: "near" | "remote"; label: string; widenedFrom?: string } }
  | { by: "industry"; readRole?: string };

export interface FitLimit { limit: number | null; window: "1h" | "24h"; message: string | null }

export interface ResumeMatchResult {
  matches: ResumeMatch[];
  retrieval: MatchRetrieval;
  /** The board search the rows came from: what "See all" opens and "Email me" saves. Null when nothing could be searched. */
  search: JobSearchParams | null;
  boardTotal: number | null;
  fitFailed: number;
  fitLimit: FitLimit | null;
}

type RoleRead = { role: string; place: CardPlace | null; years: number | null; metro: Metro | null };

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

async function fitRefusal(error: unknown): Promise<{ status: number | null; body: Record<string, unknown> | null }> {
  const ctx = (error as { context?: unknown } | null)?.context as { status?: unknown; clone?: () => unknown; json?: () => Promise<unknown> } | undefined;
  const status = typeof ctx?.status === "number" ? ctx.status : null;
  let body: Record<string, unknown> | null = null;
  try {
    const r = (typeof ctx?.clone === "function" ? ctx.clone() : ctx) as { json?: () => Promise<unknown> } | undefined;
    if (r && typeof r.json === "function") {
      const b = await r.json();
      if (b && typeof b === "object" && !Array.isArray(b)) body = b as Record<string, unknown>;
    }
  } catch { /* not JSON */ }
  return { status, body };
}

async function readRole(resumeText: string): Promise<RoleRead> {
  if (resumeText.trim().length < FIT_MIN_CHARS) return { role: "", place: null, years: null, metro: null };
  try {
    const { data } = await withTimeout(supabase.functions.invoke("job-fit", { body: { action: "fit-terms", resumeText } }));
    const terms = ((data as { terms?: unknown[] } | null)?.terms ?? [])
      .filter((x): x is string => typeof x === "string" && x.length > 0);
    const years = (data as { years?: unknown } | null)?.years;
    const place = cardPlaceFrom((data as { placeSearch?: unknown } | null)?.placeSearch);
    return {
      role: terms[0] ?? "",
      place,
      years: typeof years === "number" && Number.isFinite(years) ? years : null,
      metro: metroOf((data as { place?: unknown } | null)?.place, place),
    };
  } catch {
    return { role: "", place: null, years: null, metro: null };
  }
}

const rowsOf = (res: unknown): Array<Record<string, unknown>> =>
  ((res as { jobs?: Array<Record<string, unknown>> } | null)?.jobs ?? []);

/**
 * Top `top` live postings for this résumé. Throws when the board itself does
 * not answer (the caller shows its error state); a scorer that does not answer
 * is reported as `fitFailed`, never as unranked rows.
 */
export async function findResumeMatches(
  resumeText: string,
  industry: string | null | undefined,
  { top = 6 }: { top?: number } = {},
): Promise<ResumeMatchResult> {
  const read = await readRole(resumeText);
  const role = read.role;
  const ind = industry ?? "";
  const topRole = ind ? rolesForIndustry(ind)[0]?.title : undefined;
  const category = ind ? SCAN_INDUSTRY_TO_CATEGORY[ind] : undefined;
  const q = role || topRole || "";
  let by: MatchRetrieval["by"] = q && q === role ? "resume" : "industry";
  let place = read.place;
  const empty = (search: JobSearchParams | null): ResumeMatchResult => ({
    matches: [],
    retrieval: role ? { by: "industry", readRole: role } : { by: "industry" },
    search, boardTotal: null, fitFailed: 0, fitLimit: null,
  });
  if (!q && !category) return empty(null);

  const placeOf = (f: PlaceFilter | undefined): PlaceFilter => (f ? { ...f } : {});
  const countOf = (r: unknown): number => {
    const n = (r as { total?: number | null } | null)?.total;
    return typeof n === "number" ? n : rowsOf(r).length;
  };
  // The résumé's city first (a title search only): its state answers only when the city is thin.
  const metro = q && read.metro ? read.metro : null;
  let widenedFrom: string | undefined;
  let metroRes: unknown = null;
  if (metro && place) {
    const { data: mres, error: mErr } = await withTimeout(invokeJobBoard({ body: { action: "list", q, limit: 30, ...metro.filter } })).catch((e) => ({ data: null, error: e }));
    if (mres && !mErr && rowsOf(mres).length > 0 && countOf(mres) >= THIN_POOL) {
      metroRes = mres;
      place = { kind: "near", label: metro.label, filter: metro.filter, wider: place.wider };
    } else if (mres && !mErr) {
      // Answered and thin: the state's rows, and the card says why. A city
      // search that failed is not "thin", so it says nothing.
      widenedFrom = metro.label;
    }
  }
  let search: JobSearchParams = q ? { q, ...placeOf(place?.filter) } : { category, ...placeOf(place?.filter) };
  let res: unknown = metroRes;
  if (!res) {
    const { data: first, error: firstErr } = await withTimeout(invokeJobBoard({ body: { action: "list", limit: 30, ...search } }));
    if (firstErr && !first) throw firstErr;
    res = first;
  }
  const firstCount = countOf(res);
  if (q && place?.wider && firstCount < THIN_POOL) {
    const wider = place.wider;
    const { data: wres } = await withTimeout(invokeJobBoard({ body: { action: "list", q, limit: 30, ...wider.filter } })).catch(() => ({ data: null }));
    const wTotal = (wres as { total?: number | null } | null)?.total;
    const wRows = rowsOf(wres).length;
    if (wRows > 0 && (typeof wTotal === "number" ? wTotal : wRows) > firstCount) {
      res = wres;
      place = { kind: "remote", label: wider.label, filter: wider.filter, wider: null };
      search = { q, ...placeOf(wider.filter) };
      widenedFrom = undefined;
    }
  }
  const totalOf = (r: unknown): number | null => {
    const n = (r as { total?: number } | null)?.total;
    return typeof n === "number" && n > 0 ? n : null;
  };
  let boardTotal = totalOf(res);
  let jobs = rowsOf(res);
  const thin = by === "resume" ? jobs.length === 0 : jobs.length < 5;
  if (thin && q && category) {
    // THE FIELD'S ROWS, ITS COUNT AND ITS LINK TOGETHER (debug 2026-12-19).
    // The header's "N live" stayed the title search's count while the rows and
    // "See all" became the field's, and a field list that failed or came back
    // empty threw away the few title rows the card already held.
    let cres: unknown = null;
    try { ({ data: cres } = await withTimeout(invokeJobBoard({ body: { action: "list", category, limit: 30, ...placeOf(place?.filter) } }))); } catch { cres = null; }
    const cRows = rowsOf(cres);
    if (cRows.length > jobs.length) {
      jobs = cRows;
      boardTotal = totalOf(cres);
      by = "industry";
      search = { category, ...placeOf(place?.filter) };
    }
  }
  const retrieval: MatchRetrieval = by === "resume" && role
    ? { by, role, ...(place ? { place: { kind: place.kind, label: place.label, ...(widenedFrom && place.kind === "near" ? { widenedFrom } : {}) } } : {}) }
    : role ? { by: "industry", readRole: role } : { by: "industry" };
  if (by === "resume") {
    const titled = jobs.filter((j) => j.matchScope !== "description");
    if (titled.length > 0) jobs = titled;
  }
  if (jobs.length === 0) return { matches: [], retrieval, search, boardTotal, fitFailed: 0, fitLimit: null };

  const fits: Record<string, number | null> = {};
  let fitFailed = 0;
  let fitLimit: FitLimit | null = null;
  for (let i = 0; i < jobs.length; i += FIT_BATCH) {
    const ids = jobs.slice(i, i + FIT_BATCH).map((j) => String(j.id));
    // A batch that does not answer in 15 seconds is counted unscored, like a failed one.
    let data: unknown = null;
    let error: unknown = null;
    try { ({ data, error } = await withTimeout(supabase.functions.invoke("job-fit", { body: { action: "fit-batch", resumeText, ids } }))); } catch (e) { error = e; }
    const payload = data as { fits?: Record<string, number | null> } | null;
    if (error || !payload?.fits) {
      const refusal = await fitRefusal(error);
      if (refusal.status === 429) {
        fitLimit = {
          limit: typeof refusal.body?.limit === "number" ? refusal.body.limit : null,
          window: refusal.body?.window === "24h" ? "24h" : "1h",
          message: typeof refusal.body?.message === "string" ? refusal.body.message : null,
        };
        fitFailed += jobs.length - i;
        break;
      }
      fitFailed += ids.length;
      continue;
    }
    Object.assign(fits, payload.fits);
  }
  const ranked: ResumeMatch[] = jobs
    .filter((j) => String(j.id) in fits)
    .map((j) => ({
      id: String(j.id),
      company: String(j.company ?? ""),
      title: String(j.title ?? ""),
      location: String(j.location ?? ""),
      postedAt: typeof j.postedAt === "string" ? j.postedAt : null,
      category: typeof j.category === "string" ? j.category : null,
      salary: typeof j.salary === "string" ? j.salary : null,
      applyUrl: String(j.applyUrl ?? ""),
      fit: fits[String(j.id)] ?? null,
    }))
    // DEMOTED, NOT HIDDEN: a title out of reach for the résumé's years sorts
    // below every title in reach (and sinks by SENIORITY_DEMOTION among its
    // own kind), so it reaches the top six only when nothing in reach does.
    .sort((a, b) => {
      const off = (m: ResumeMatch) => outOfReach(m.title, read.years, role);
      const k = (m: ResumeMatch) => (m.fit === null ? -1 : m.fit * (off(m) ? SENIORITY_DEMOTION : 1));
      return Number(off(a)) - Number(off(b)) || k(b) - k(a);
    })
    .slice(0, top);
  let matches = ranked;
  if (ranked.length > 0) {
    try {
      const { data: vr } = await withTimeout(invokeJobBoard({ body: { action: "verify", ids: ranked.map((r) => r.id) } }));
      const live = (vr as { live?: Record<string, boolean | null> } | null)?.live;
      if (live) matches = ranked.filter((r) => live[r.id] !== false);
    } catch { /* unverifiable rows are kept: never a false close */ }
  }
  return { matches, retrieval, search, boardTotal, fitFailed, fitLimit };
}

/** The fit label the board uses: strong at 20+, possible at 10+, else a stretch (same thresholds as the tracker's tiers). */
export function fitTier(fit: number | null): "strong" | "possible" | "stretch" | null {
  if (typeof fit !== "number") return null;
  return fit >= 20 ? "strong" : fit >= 10 ? "possible" : "stretch";
}
