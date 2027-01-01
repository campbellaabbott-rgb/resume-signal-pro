// "REMOTE JOBS", "ENTRY-LEVEL JOBS", "PART-TIME JOBS", "SECOND-CHANCE
// EMPLOYERS", "NO DEGREE": ONE PAGE EACH, FROM A FILTER THE BOARD APPLIES
// (get-found round 6, 2026-12-30). Pure data and pure functions, so the bake
// (scripts/prerender-seo.mjs, through its bundled data entry) and the React
// page (src/pages/DemandHubJobs.tsx) read the same hubs, the same request, the
// same proof that the filter was applied, the same bar and the same words.
//
// A HUB NEVER CLAIMS A FILTER IT CANNOT PROVE. Each one sends the board one of
// the filters the board itself takes (job-board/filters.ts normalizeFilters,
// every one bound in the search RPC), and its answer is printed only when:
//   - the board did not name the filter in `ignoredFilters` (its echo for a
//     filter it dropped), and, for a hub with an `echo`, the board said in
//     its own answer that it bound the filter (an older board ignores an
//     unknown key silently, so silence is no proof);
//   - every printed row carries the filter's own value (a row the board
//     returned for any other reason is not printed).
// Each hub says what its filter means in the board's own terms, and what it
// leaves out: work mode, employment type and level are trinary-or-nothing,
// so a posting that does not say is never counted as remote, part-time or
// entry level, and the page prints the share of postings that say at all,
// with the day it was measured.
//
// NO DEGREE IS NOT LIVE. Its column and RPC parameters arrive with the
// no-degree programme's round 3 (migration 20261230200000) and its job-board
// wiring, which echoes `degreeFilter: "no_degree"`. Until src/lib/
// no-degree-filter.ts is in this tree the bake neither reads nor writes the
// page; after that, an answer without the echo is "unfiltered" (noindex, no
// rows), never a list presented as filtered. It is linked from nowhere.
//
// THE BAR is round 5's: at least DEMAND_HUB_MIN_OPENINGS openings AND at
// least DEMAND_HUB_MIN_ROWS printed rows, read within DEMAND_HUB_MAX_AGE_DAYS.
// A count the board capped ("10,000", countCapped) is printed as the floor it
// is ("10,000+"), never as a count.
import { SCBC_LIST, listHasToken, listTokens } from "../lib/second-chance-list";
import { searchToQuery } from "../lib/job-search-params";
// A row from a system that moves its date prints no posting day; a future day reads today (D2-02).
import { rowPostedOn } from "../lib/listing/redating";

export type DemandHubSlug = "remote" | "entry-level" | "part-time" | "second-chance" | "no-degree";

export interface DemandHub {
  slug: DemandHubSlug;
  /** The address: /jobs/<slug>. */
  path: string;
  /** The locale key stem: jobsPage.hubs.<key>.* */
  key: string;
  /** What the board's request carries for this hub, beyond the shared fields. */
  filter: Record<string, unknown>;
  /** The filter's name in the board's `ignoredFilters` and `filterCoverage`. */
  filterKey: string;
  /** A field the board's answer must carry, with this value, to prove the filter was bound. */
  echo?: { field: string; value: string };
  /** A file that must be in the tree before the bake reads or writes this hub (the client wiring of a filter not yet live). */
  waitsOn?: string;
  /** The live board's own search with this filter, or null when the board's address cannot carry it. */
  searchHref: string | null;
}

const hub = (h: Omit<DemandHub, "path">): DemandHub => ({ ...h, path: `/jobs/${h.slug}` });

/** The hubs, in the order the footer and the sibling links print them. */
export const DEMAND_HUBS: readonly DemandHub[] = [
  // Work mode as the posting states it (its work type or its stated place): remote only, never "remote or unknown".
  hub({ slug: "remote", key: "remote", filter: { workMode: "remote" }, filterKey: "workMode", searchHref: searchToQuery({ workMode: "remote", country: "US" }) }),
  // The board's experience band: two years asked or fewer, or an entry-level, junior, graduate, intern or apprentice title.
  hub({ slug: "entry-level", key: "entryLevel", filter: { experience: ["entry"] }, filterKey: "experience", searchHref: searchToQuery({ experience: "entry", country: "US" }) }),
  // The employment type the employer's hiring system gives the job.
  hub({ slug: "part-time", key: "partTime", filter: { employmentType: "part_time" }, filterKey: "employmentType", searchHref: searchToQuery({ employmentType: "part_time", country: "US" }) }),
  // The Second Chance Business Coalition's members we carry (src/lib/second-chance-list.ts): an
  // employer-level commitment, said about the company, never about one job. The board's address
  // carries at most 12 employers, so there is no "see all" search for it.
  hub({ slug: "second-chance", key: "secondChance", filter: { companies: listTokens(SCBC_LIST) }, filterKey: "companies", searchHref: null }),
  // The employer's own words about a degree (no-degree programme). Waits on its wiring.
  hub({ slug: "no-degree", key: "noDegree", filter: { noDegree: true }, filterKey: "noDegree", echo: { field: "degreeFilter", value: "no_degree" }, waitsOn: "src/lib/no-degree-filter.ts", searchHref: null }),
];

/** The hubs linked from the footer and from each other: every hub not waiting on a filter that is not live. */
export const DEMAND_HUBS_LINKED: readonly DemandHub[] = DEMAND_HUBS.filter((h) => !h.waitsOn);

/** The React route component every hub address renders. */
export const DEMAND_HUB_COMPONENT = "DemandHubJobs";

/** At least this many openings in the hub's last count, or no indexed page. */
export const DEMAND_HUB_MIN_OPENINGS = 50;
/** At least this many rows printed on the page, or no indexed page. */
export const DEMAND_HUB_MIN_ROWS = 15;
/** The most rows a page prints. */
export const DEMAND_HUB_ROWS_SHOWN = 25;
/** The rows each read asks for: more than it prints, so the printed rows can take turns between employers. */
export const DEMAND_HUB_ROWS_ASKED = 60;
/** A count older than this is not printed on an indexed page. */
export const DEMAND_HUB_MAX_AGE_DAYS = 7;
/**
 * The board reads one bake spends on these pages: one per hub, every bake.
 * Taken from round 5's field x city share (29 -> 24, FIELD_CITY_READS), so the
 * bake's ceiling stays at 750: 24 x 3 = 72 still re-reads every pair within
 * three bakes.
 */
export const DEMAND_HUB_READS = 5;

/** The hub an address names, or null. */
export function demandHubOf(slug: string | undefined | null): DemandHub | null {
  const s = String(slug ?? "").toLowerCase().replace(/^\/jobs\//, "").replace(/\/+$/, "");
  return DEMAND_HUBS.find((h) => h.slug === s) ?? null;
}

/** The one request both runtimes send for a hub: US postings with the hub's filter, newest first. */
export function demandHubBoardBody(h: DemandHub): Record<string, unknown> {
  return {
    action: "list",
    country: "US",
    sort: "newest",
    limit: DEMAND_HUB_ROWS_ASKED,
    includeFacets: false,
    ...h.filter,
  };
}

/** Whether a board row carries the hub's own filter value (the row-level half of the proof). */
export function demandHubRowMatches(h: DemandHub, r: Record<string, unknown>): boolean {
  switch (h.slug) {
    case "remote": return r.workMode === "remote";
    case "entry-level": return r.experienceBand === "entry";
    case "part-time": return r.employmentType === "part_time";
    case "second-chance": return listHasToken(SCBC_LIST, r.token);
    // The rows carry no degree field until the wiring lands; the board's echo is the proof.
    case "no-degree": return r.degreeReq === undefined || r.degreeReq === "no_degree";
    default: return false;
  }
}

/**
 * Whether the board's answer applied the hub's filter: it did not name the
 * filter as ignored, and, for a hub with an echo, it said it bound it. A 200
 * answer that fails this is an answer to a WIDER search than the page names.
 */
export function demandHubFilterHonoured(h: DemandHub, body: unknown): boolean {
  if (!body || typeof body !== "object") return false;
  const b = body as Record<string, unknown>;
  const ignored = Array.isArray(b.ignoredFilters) ? (b.ignoredFilters as unknown[]) : [];
  if (ignored.includes(h.filterKey) || ignored.includes("country")) return false;
  if (h.echo && b[h.echo.field] !== h.echo.value) return false;
  return true;
}

/** A 200 answer with rows whose filter the board did not apply: printed as "not applied", never as a list. */
export function demandHubAnswerUnfiltered(h: DemandHub, status: number, body: unknown): boolean {
  if (status !== 200 || !body || typeof body !== "object") return false;
  const b = body as Record<string, unknown>;
  const ignored = Array.isArray(b.ignoredFilters) ? (b.ignoredFilters as unknown[]) : [];
  // A board that says it dropped the filter is unfiltered with or without rows; a silent one only when it answered with rows.
  if (ignored.includes(h.filterKey) || ignored.includes("country")) return true;
  return Array.isArray(b.jobs) && !demandHubFilterHonoured(h, body);
}

export interface DemandHubRow {
  id: string;
  title: string;
  company: string;
  token: string | null;
  place: string;
  /** The employer's stated day (YYYY-MM-DD), or null: never our own discovery stamp. */
  postedOn: string | null;
}

export interface DemandHubRead {
  /** The board's count; a floor when `atLeast` (the board stopped counting there). */
  total: number;
  atLeast: boolean;
  rows: DemandHubRow[];
  /** The share of the board's postings that state this filter's field at all (0..1), and the day it was measured; null when the board did not say. */
  coverage: number | null;
  coverageOn: string | null;
}

const dayOf = (s: unknown) => (typeof s === "string" && /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null);

/** The employer a row belongs to, for taking turns: its board token, else its company name. */
const employerKey = (r: Record<string, unknown>) =>
  typeof r.token === "string" && r.token ? `t:${r.token}` : typeof r.company === "string" ? `c:${r.company.trim().toLowerCase()}` : "";

/** Rows in turns by employer (each one's newest, then each one's second, ...), so one employer's burst cannot fill the page. */
export function inTurnsByEmployer<T extends Record<string, unknown>>(rows: readonly T[]): T[] {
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
 * A board answer as the hub's read, or null when it is not one to print: a
 * refusal or error, no rows array, a filter the board did not apply, or no
 * count (withheld or timed out). A capped count is a floor (`atLeast`).
 */
export function demandHubReadFrom(h: DemandHub, status: number, body: unknown): DemandHubRead | null {
  if (status !== 200 || !body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  if (!Array.isArray(b.jobs) || !demandHubFilterHonoured(h, b)) return null;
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
  const seen = new Set<string>();
  const kept: Array<Record<string, unknown>> = [];
  for (const r of b.jobs as Array<Record<string, unknown>>) {
    if (!r || typeof r.id !== "string" || !r.id || seen.has(r.id)) continue;
    if (typeof r.title !== "string" || !r.title.trim()) continue;
    if (r.country !== undefined && r.country !== null && r.country !== "US") continue;
    if (!demandHubRowMatches(h, r)) continue;
    seen.add(r.id);
    kept.push(r);
  }
  const rows: DemandHubRow[] = inTurnsByEmployer(kept).slice(0, DEMAND_HUB_ROWS_SHOWN).map((r) => ({
    id: r.id as string,
    title: (r.title as string).trim().slice(0, 160),
    company: typeof r.company === "string" ? r.company.trim().slice(0, 120) : "",
    token: typeof r.token === "string" && r.token ? r.token : null,
    place: typeof r.location === "string" ? r.location.trim().slice(0, 120) : "",
    postedOn: rowPostedOn(r),
  }));
  const cov = b.filterCoverage && typeof b.filterCoverage === "object" ? (b.filterCoverage as Record<string, unknown>)[h.filterKey] : undefined;
  const covOn = dayOf(b.filterCoverageAt);
  const coverage = typeof cov === "number" && Number.isFinite(cov) && cov > 0 && cov <= 1 && covOn ? cov : null;
  return { total, atLeast, rows, coverage, coverageOn: coverage === null ? null : covOn };
}

/** Whole days from `from` to `to` (both YYYY-MM-DD), or null. */
const daysBetween = (from: string, to: string) => {
  const a = Date.parse(`${from}T00:00:00Z`);
  const b = Date.parse(`${to}T00:00:00Z`);
  return Number.isFinite(a) && Number.isFinite(b) ? Math.round((b - a) / 86_400_000) : null;
};

/**
 * What a hub's page is: "indexed" clears the bar; "thin" was counted below it;
 * "stale" was counted too long ago; "uncounted" was never read; "unfiltered"
 * means the board's last answer did not apply the filter. Only "indexed" is in
 * the sitemap.
 */
export type DemandHubState = "indexed" | "thin" | "stale" | "uncounted" | "unfiltered";

/** One hub's cached read in the bake's ledger: a read and its day, or `unfilteredAt` when the last answer did not apply the filter. */
export interface DemandHubCacheEntry extends Partial<DemandHubRead> {
  at?: string;
  unfilteredAt?: string;
}

export function demandHubState(entry: DemandHubCacheEntry | null | undefined, today: string): DemandHubState {
  if (entry && typeof entry.unfilteredAt === "string" && !(typeof entry.at === "string" && entry.at > entry.unfilteredAt)) return "unfiltered";
  if (!entry || typeof entry.at !== "string" || typeof entry.total !== "number" || !Array.isArray(entry.rows)) return "uncounted";
  const age = daysBetween(entry.at, today);
  if (age === null || age < 0 || age > DEMAND_HUB_MAX_AGE_DAYS) return "stale";
  return entry.total >= DEMAND_HUB_MIN_OPENINGS && entry.rows.length >= DEMAND_HUB_MIN_ROWS ? "indexed" : "thin";
}

/**
 * The cache the next bake reads: this bake's reads; an unfiltered answer
 * replaces any older read (the filter is not applied now); otherwise the prior
 * read while it is young enough to print.
 */
export function nextDemandHubCache(prior: Record<string, DemandHubCacheEntry | undefined> | null | undefined, reads: Map<string, DemandHubRead>, unfiltered: ReadonlySet<string>, today: string): Record<string, DemandHubCacheEntry> {
  const out: Record<string, DemandHubCacheEntry> = {};
  for (const h of DEMAND_HUBS) {
    const fresh = reads.get(h.path);
    if (fresh) { out[h.path] = { at: today, ...fresh }; continue; }
    if (unfiltered.has(h.path)) { out[h.path] = { unfilteredAt: today }; continue; }
    const e = prior?.[h.path];
    if (!e) continue;
    const age = typeof e.at === "string" ? daysBetween(e.at, today) : null;
    if (typeof e.total === "number" && Array.isArray(e.rows) && age !== null && age >= 0 && age <= DEMAND_HUB_MAX_AGE_DAYS) {
      out[h.path] = { at: e.at, total: e.total, atLeast: e.atLeast === true, rows: e.rows, coverage: typeof e.coverage === "number" ? e.coverage : null, coverageOn: typeof e.coverageOn === "string" ? e.coverageOn : null, ...(typeof e.unfilteredAt === "string" ? { unfilteredAt: e.unfilteredAt } : {}) };
    } else if (typeof e.unfilteredAt === "string" && (daysBetween(e.unfilteredAt, today) ?? 99) <= DEMAND_HUB_MAX_AGE_DAYS) {
      out[h.path] = { unfilteredAt: e.unfilteredAt };
    }
  }
  return out;
}

/** The count as a page prints it: "1,210", or "10,000+" for a floor. */
export const demandHubCountText = (r: Pick<DemandHubRead, "total" | "atLeast">, fmt: (n: number) => string) => `${fmt(r.total)}${r.atLeast ? "+" : ""}`;

/**
 * THE BAKED READ, HANDED TO THE REACT PAGE (round 5's handoff): the bake
 * writes the read a page prints into its head; on a load of that file the
 * React page prints the same read, state and day, so the head, the robots and
 * the body agree.
 */
export const DEMAND_HUB_DATA_ID = "rb-demand-hub-read";

export interface DemandHubBaked {
  path: string;
  state: DemandHubState;
  at: string | null;
  read: DemandHubRead | null;
  /**
   * The city pages (/jobs/in/<city>, get-found round 16) that cleared their
   * bar in the same bake, as the bake linked them; absent on a file baked
   * before round 16. The page checks each against the city list.
   */
  cities?: string[];
  /**
   * This hub's "<hub> jobs in <city>" pages (/jobs/<hub>/<city>, get-found
   * round 20) that cleared their bar in the same bake; absent before round 20.
   */
  cityHubs?: string[];
}

export const demandHubBakedScript = (b: DemandHubBaked) =>
  `<script type="application/json" id="${DEMAND_HUB_DATA_ID}">${JSON.stringify(b).replace(/</g, "\\u003c")}</script>`;

const STATES: readonly DemandHubState[] = ["indexed", "thin", "stale", "uncounted", "unfiltered"];

/** The baked read in `text`, when it is one and was written for `path`; else null. */
export function parseDemandHubBaked(text: string | null | undefined, path: string): DemandHubBaked | null {
  if (!text) return null;
  let b: unknown;
  try { b = JSON.parse(text); } catch { return null; }
  if (!b || typeof b !== "object") return null;
  const o = b as Record<string, unknown>;
  if (o.path !== path || !STATES.includes(o.state as DemandHubState)) return null;
  const state = o.state as DemandHubState;
  const cities = {
    ...(Array.isArray(o.cities) ? { cities: (o.cities as unknown[]).filter((x): x is string => typeof x === "string" && /^\/jobs\/in\/[a-z0-9-]+$/.test(x)) } : {}),
    // Only this hub's own pairs: /jobs/<this hub>/<city slug>.
    ...(Array.isArray(o.cityHubs) ? { cityHubs: (o.cityHubs as unknown[]).filter((x): x is string => typeof x === "string" && x.startsWith(`${path}/`) && /^[a-z0-9-]+$/.test(x.slice(path.length + 1))) } : {}),
  };
  if (state !== "indexed" && state !== "thin") return { path, state, at: null, read: null, ...cities };
  const r = o.read as Record<string, unknown> | null;
  if (typeof o.at !== "string" || !r || typeof r.total !== "number" || !Array.isArray(r.rows)) return null;
  const rows = (r.rows as unknown[]).filter((x): x is DemandHubRow => !!x && typeof (x as DemandHubRow).id === "string" && typeof (x as DemandHubRow).title === "string");
  return {
    path,
    state,
    at: o.at,
    read: {
      total: r.total,
      atLeast: r.atLeast === true,
      rows,
      coverage: typeof r.coverage === "number" ? r.coverage : null,
      coverageOn: typeof r.coverageOn === "string" ? r.coverageOn : null,
    },
    ...cities,
  };
}

/** The route line src/App.tsx must carry for a hub: its path with the hub component as its element. */
export function demandHubRouteArmed(appSource: string, h: DemandHub): boolean {
  const s = String(appSource ?? "");
  const at = s.indexOf(`path="${h.path}"`);
  if (at < 0) return false;
  const end = s.indexOf("\n", at);
  const line = s.slice(at, end < 0 ? s.length : end);
  return line.includes(`<${DEMAND_HUB_COMPONENT}`) && line.includes(`slug="${h.slug}"`);
}

/** The other linked hubs, in order. */
export const demandHubSiblings = (h: DemandHub) => DEMAND_HUBS_LINKED.filter((x) => x.slug !== h.slug);

/** The employers the second-chance hub asks for, by the list's own names. */
export const SECOND_CHANCE_EMPLOYER_NAMES: readonly string[] = SCBC_LIST.employers.map((e) => e.name);
export const SECOND_CHANCE_LIST = SCBC_LIST;

/** One hub's own sentences, in English (the main locale's jobsPage.hubs.<key>; a test holds them equal). */
export interface DemandHubWords {
  seoTitle: string;
  seoTitleCount: string;
  seoDescription: string;
  seoDescriptionCount: string;
  h1: string;
  countLine: string;
  means: string;
}

export const DEMAND_HUB_EN: Readonly<Record<string, DemandHubWords>> = {
  remote: {
    seoTitle: "Remote Jobs in the US, From Employers' Own Boards",
    seoTitleCount: "{{n}} Remote Jobs in the US",
    seoDescription: "Remote jobs at US employers, each a posting that says it is remote, read from the hiring system that published it. Apply on the employer's site.",
    seoDescriptionCount: "{{exact}} live remote openings at US employers, {{countsDay}}, each a posting that says it is remote, read from its own hiring system.",
    h1: "Remote jobs in the US",
    countLine: "{{exact}} live openings in the US say they are remote, counted {{day}}. Each one is read from the hiring system that published it, and you apply on the employer's own site.",
    means: "Remote here means the posting itself says so, in its work type or its stated place. A posting that says hybrid or on-site is not here, and neither is one that does not say: nothing is guessed.",
  },
  entryLevel: {
    seoTitle: "Entry-Level Jobs in the US, From Employers' Own Boards",
    seoTitleCount: "{{n}} Entry-Level Jobs in the US",
    seoDescription: "Entry-level jobs at US employers: postings that ask for two years' experience or less, or are titled entry level, junior, graduate or intern.",
    seoDescriptionCount: "{{exact}} live entry-level openings at US employers, {{countsDay}}: two years' experience or less, or titled junior, graduate or intern.",
    h1: "Entry-level jobs in the US",
    countLine: "{{exact}} live entry-level openings in the US, counted {{day}}. Each one is read from the hiring system that published it, and you apply on the employer's own site.",
    means: "Entry level here means the posting asks for two years' experience or less or, when it states no years, its title or the employer's hiring system calls it entry level, junior, graduate, trainee, intern or apprentice. A posting that does not say is not here.",
  },
  partTime: {
    seoTitle: "Part-Time Jobs in the US, From Employers' Own Boards",
    seoTitleCount: "{{n}} Part-Time Jobs in the US",
    seoDescription: "Part-time jobs at US employers, each a posting the employer's own hiring system lists as part-time. Apply on the employer's own site.",
    seoDescriptionCount: "{{exact}} live part-time openings at US employers, {{countsDay}}, each listed as part-time by the employer's own hiring system.",
    h1: "Part-time jobs in the US",
    countLine: "{{exact}} live part-time openings in the US, counted {{day}}. Each one is read from the hiring system that published it, and you apply on the employer's own site.",
    means: "Part-time here means the employer's own hiring system lists the job as part-time or casual. A job it lists as full-time, contract or temporary is not here, and neither is one with no type: nothing is guessed.",
  },
  secondChance: {
    seoTitle: "Jobs at Second Chance Business Coalition Members",
    seoTitleCount: "{{n}} Jobs at Second Chance Business Coalition Members",
    seoDescription: "Open US jobs at members of the Second Chance Business Coalition. A commitment by the company, not a promise about any one job.",
    seoDescriptionCount: "{{exact}} live US openings at Second Chance Business Coalition members, {{countsDay}}. A company commitment, not a promise about one job.",
    h1: "Jobs at Second Chance Business Coalition members",
    countLine: "{{exact}} live US openings at the coalition's members we carry, counted {{day}}. Each one is read from the hiring system that published it, and you apply on the employer's own site.",
    means: "Each employer here is a member of the Second Chance Business Coalition, whose members commit to expanding job opportunities for people with criminal records (member list checked {{checked}}). This is about the company, not any one job: a background check may still apply, and US federal law bars banks and insurers from employing people with certain convictions unless a regulator consents.",
  },
  noDegree: {
    seoTitle: "Jobs Where the Employer Says No Degree Is Needed",
    seoTitleCount: "{{n}} Jobs Where the Employer Says No Degree Is Needed",
    seoDescription: "US jobs whose employer says in the posting that no degree is needed, such as a high school diploma or equivalent experience instead.",
    seoDescriptionCount: "{{exact}} live US openings whose employer says no degree is needed, {{countsDay}}, from the posting's own words.",
    h1: "Jobs where the employer says no degree is needed",
    countLine: "{{exact}} live US openings whose employer says no degree is needed, counted {{day}}. Each one is read from the hiring system that published it, and you apply on the employer's own site.",
    means: "No degree here means the employer's own words say so: \"no degree required\", \"high school diploma or equivalent\", or experience in place of a degree. A posting that does not say is not here.",
  },
};

/** The sentences every hub shares, in English (jobsPage.hubs.*). */
export const DEMAND_HUB_COMMON_EN = {
  floor: "The board stopped counting at {{cap}}, so {{exact}} is a floor, not a count.",
  coverage: "{{share}} of the board's postings state this at all (measured {{day}}); the rest are left out, never guessed.",
  newest: "The newest {{shown}}, taking turns between employers",
  thin: "Openings that matched when this page was counted ({{day}}): {{exact}}. The live board has every opening.",
  uncounted: "The openings here have not been counted recently. The live board has every opening.",
  unfiltered: "The board does not apply this filter yet, so this page lists nothing: a list without the filter would not be what this page says it is.",
  search: "Search the live board",
  employers: "The members we carry: {{names}}.",
  other: "Other ways to search",
  entryIndex: "Who hires people early in their careers: the Entry-Level Index",
  widget: "Put this list on your own site with the job board widget",
} as const;

/** A hub's own key, with its English default. */
export const demandHubKey = (h: DemandHub, leaf: keyof DemandHubWords) => `jobsPage.hubs.${h.key}.${leaf}`;
export const demandHubCommonKey = (leaf: keyof typeof DEMAND_HUB_COMMON_EN) => `jobsPage.hubs.${leaf}`;
