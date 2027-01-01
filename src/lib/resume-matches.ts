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
 * The scan report's LiveMatches card calls this function too (top five), so
 * the two surfaces cannot drift on what counts as a place, how near the
 * search starts, or what is out of reach; the place and seniority readers
 * live in lib/card-place.
 *
 * No AI cost: one fit-terms call, one or two list calls, a few fit-batch calls
 * and one verify call. Nothing is written anywhere.
 */
import { supabase } from "@/integrations/supabase/client";
import { invokeJobBoard } from "@/lib/invoke-job-board";
import { withTimeout } from "@/lib/account-reads";
import { rolesForIndustry } from "@/data/roles";
import { SCAN_INDUSTRY_TO_CATEGORY } from "@/lib/job-board-categories";
import { cardPlaceFrom, metroOf, reachCompare, THIN_POOL, type CardPlace, type Metro, type PlaceFilter } from "@/lib/card-place";
import type { JobSearchParams } from "@/lib/job-search-params";

/** job-fit's FIT_BATCH_MAX: it scores nothing past twenty ids a call. */
export const FIT_BATCH = 20;
/** job-fit refuses a résumé shorter than this. */
export const FIT_MIN_CHARS = 100;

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
  /** Scored postings left out because the caller asked to skip them. */
  skipped?: number;
}

type RoleRead = { role: string; place: CardPlace | null; years: number | null; metro: Metro | null };

// metroOf and outOfReach live in lib/card-place since round 4, so the board's
// résumé search (pages/Jobs.tsx) reads the same rule without importing this
// module's network pipeline; they are re-exported here for the old callers.
export { metroOf, outOfReach, SENIOR_YEARS, type Metro } from "@/lib/card-place";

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
 * is reported as `fitFailed`, never as unranked rows. `skip` leaves postings
 * out before the top is taken, so the next best fill their places.
 */
export async function findResumeMatches(
  resumeText: string,
  industry: string | null | undefined,
  { top = 6, skip }: { top?: number; skip?: ReadonlySet<string> } = {},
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
    // A batch that does not answer in 15 seconds is a failed one. A failed batch is
    // asked once more: a cold scorer ran out of CPU (546) and answered the same
    // twenty a second later. A spent allowance (429) is never asked again.
    let data: unknown = null;
    let error: unknown = null;
    let refusal: Awaited<ReturnType<typeof fitRefusal>> = { status: null, body: null };
    let payload: { fits?: Record<string, number | null> } | null = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      data = null;
      error = null;
      try { ({ data, error } = await withTimeout(supabase.functions.invoke("job-fit", { body: { action: "fit-batch", resumeText, ids } }))); } catch (e) { error = e; }
      payload = data as { fits?: Record<string, number | null> } | null;
      if (!error && payload?.fits) break;
      refusal = await fitRefusal(error);
      if (refusal.status === 429) break;
    }
    if (error || !payload?.fits) {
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
    .filter((j) => !skip?.has(String(j.id)))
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
    .sort(reachCompare(read.years, role))
    .slice(0, top);
  let matches = ranked;
  if (ranked.length > 0) {
    try {
      const { data: vr } = await withTimeout(invokeJobBoard({ body: { action: "verify", ids: ranked.map((r) => r.id) } }));
      const live = (vr as { live?: Record<string, boolean | null> } | null)?.live;
      if (live) matches = ranked.filter((r) => live[r.id] !== false);
    } catch { /* unverifiable rows are kept: never a false close */ }
  }
  const skipped = skip ? jobs.filter((j) => String(j.id) in fits && skip.has(String(j.id))).length : 0;
  return { matches, retrieval, search, boardTotal, fitFailed, fitLimit, ...(skipped ? { skipped } : {}) };
}

/** The fit label the board uses: strong at 20+, possible at 10+, else a stretch (same thresholds as the tracker's tiers). */
export function fitTier(fit: number | null): "strong" | "possible" | "stretch" | null {
  if (typeof fit !== "number") return null;
  return fit >= 20 ? "strong" : fit >= 10 ? "possible" : "stretch";
}
