/**
 * THE COMPANY DIRECTORY'S MODEL: the rows /companies lists, the facts each
 * one carries, and the filters, sorts and at-a-glance figures read from them.
 * Pure, so every rule below is tested without a page.
 *
 * WHERE EACH FIGURE COMES FROM (and nothing here invents one):
 *   open        the board's servable count from its last count pass (the
 *               list reply's facet), passed in by the page only when the page
 *               may print it (dated, and the link serves the whole group).
 *   facts       get_company_directory_facts (20261227150000): counts over the
 *               board's NEWEST DATED OPEN ROLES, at most DIRECTORY_READ_MAX,
 *               so every share says "of its N newest dated open roles".
 *   growth      get_company_growth: the RPC owns the verdict; only "grew" is
 *               ever said, a fall is never said (our own removals move it).
 *   trend       the same reader's trend_day / trend_n (round 9): the open roles
 *               our board served on seven days five apart, oldest first, or
 *               nothing. The reader refuses a series with a gap, a board we
 *               mostly did not read, a windowed read, any departure we cause
 *               (untracked, dormant, backdated), and a fall larger than the
 *               employer's own removals.
 * A missing fact is absent (undefined/null), never 0: a board with nothing
 * read shows no share at all.
 */

/** The most roles the reader reads per board (the migration's LIMIT). */
export const DIRECTORY_READ_MAX = 400;
/** Boards a page of the directory shows, and asks facts for, at a time. */
export const DIRECTORY_PAGE = 24;
/** get_company_growth's window (its k.window_days): the verdict compares two days this far apart. */
export const GROWTH_WINDOW_DAYS = 7;
/** An at-a-glance figure prints only over at least this many boards: "0 of 1" says nothing. */
export const GLANCE_MIN_BOARDS = 10;
/** The board's serving window: an open role is one dated in the last 30 days. */
export const OPEN_WINDOW_DAYS = 30;
/** "Most" means MORE than this share, everywhere on the page: "pay stated on most roles", the
 *  "state pay on most roles" filter and the at-a-glance count all test share > PAY_MOST_SHARE. */
export const PAY_MOST_SHARE = 0.5;
/** "Mostly <field>" / "Mostly in <country>" only when that one is more than this share of the
 *  roles read; otherwise the card says "Most often". */
export const MOSTLY_SHARE = 0.5;
/** True when k of n is "most": strictly more than half. */
export const isMost = (k: number | null | undefined, n: number | null | undefined, cut = PAY_MOST_SHARE): boolean => {
  const s = shareOf(k, n);
  return s !== null && s > cut;
};
/** The field slugs the board serves, in the board's own order (jobsPage.categories). */
export const DIRECTORY_FIELDS = [
  "engineering", "data_ai", "design", "product", "marketing", "sales", "customer", "finance", "legal",
  "people_hr", "operations", "healthcare", "science", "education", "hospitality_retail", "security", "admin",
] as const;
export type DirectoryField = (typeof DIRECTORY_FIELDS)[number];
export const isDirectoryField = (v: unknown): v is DirectoryField =>
  typeof v === "string" && (DIRECTORY_FIELDS as readonly string[]).includes(v);

/** One board's facts, as the reader answered them. */
export interface BoardFacts {
  token: string;
  company: string | null;
  /** Field mode only: open roles dated in the last 30 days in the asked field. */
  fieldOpen: number | null;
  /** Roles read: the newest dated open roles, at most DIRECTORY_READ_MAX. */
  read: number;
  remote: number | null;
  hybrid: number | null;
  onsite: number | null;
  pay: number | null;
  agency: boolean | null;
  topField: string | null;
  topFieldN: number | null;
  countries: Array<{ country: string; n: number }>;
  /** The three most common fields other than 'other', with counts (topField is the first). */
  fields: Array<{ field: DirectoryField; n: number }>;
  readAt: string | null;
  /** Only for boards asked in p_open_for: open roles counted at read time under the list's serving
   *  predicate (the same rule, a different moment from the list's own count), and when. */
  openN: number | null;
  openAt: string | null;
  /** The three most common stated locations among the roles read (none that name no place). */
  places: Array<{ place: string; n: number }>;
  /** The newest stated posting date among the roles read. */
  newestAt: string | null;
  /** Roles read whose stated posting date is in the last 7 days; `posted7dCapped` when all read were. */
  posted7d: number | null;
  posted7dCapped: boolean;
  /** Summed over several boards (sumFacts): the capped week is a floor on one board, not on all. */
  pooled?: boolean;
  /** Posted pay: the median stated annual minimum and maximum, in the most common currency, over `n` roles. */
  payRange: { currency: string; n: number; lo: number; hi: number } | null;
  /** Roles read that the board's experience classifier put in the early-career ('entry') band:
   *  our reading of titles and stated years, never the employer's label; it can only undercount. */
  entry: number | null;
  /** The open roles our board served on TREND_POINTS days TREND_STEP_DAYS apart, ending `endDay`
   *  (oldest first), from the daily 02:30 UTC count; null when the reader refused or did not answer. */
  trend: BoardTrend | null;
}

/** The trend's shape, as the migration's tr_ser CTE builds it (trend_day - 30, - 25, ..., trend_day). */
export const TREND_POINTS = 7;
export const TREND_STEP_DAYS = 5;
export const TREND_SPAN_DAYS = (TREND_POINTS - 1) * TREND_STEP_DAYS;
export interface BoardTrend { endDay: string; counts: number[] }

/** A trend row read strictly: a day, and exactly TREND_POINTS whole non-negative counts, or nothing. */
export function readTrend(day: unknown, counts: unknown): BoardTrend | null {
  if (typeof day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(day.slice(0, 10)) || !Number.isFinite(Date.parse(day.slice(0, 10)))) return null;
  if (!Array.isArray(counts) || counts.length !== TREND_POINTS) return null;
  const xs = counts.map((c) => (typeof c === "number" ? c : typeof c === "string" && c.trim() !== "" ? Number(c) : NaN));
  if (!xs.every((x) => Number.isInteger(x) && x >= 0)) return null;
  return { endDay: day.slice(0, 10), counts: xs };
}

/** The calendar days the trend's counts were taken on, oldest first (YYYY-MM-DD, UTC). */
export function trendDays(t: BoardTrend): string[] {
  const end = Date.parse(`${t.endDay}T00:00:00Z`);
  return t.counts.map((_, i) => new Date(end - (TREND_POINTS - 1 - i) * TREND_STEP_DAYS * 86_400_000).toISOString().slice(0, 10));
}

/** The plain direction of the two ends: a fact with its numbers, never a grade. */
export function trendChange(t: BoardTrend): { from: number; to: number; change: number; direction: "up" | "down" | "flat" } {
  const from = t.counts[0];
  const to = t.counts[t.counts.length - 1];
  const change = to - from;
  return { from, to, change: Math.abs(change), direction: change > 0 ? "up" : change < 0 ? "down" : "flat" };
}

/** A group's trend: summed day by day only when every board answered one ending the same day. */
export function sumTrends(parts: ReadonlyArray<BoardTrend | null>): BoardTrend | null {
  if (parts.length === 0 || parts.some((p) => !p)) return null;
  const ts = parts as BoardTrend[];
  if (ts.some((p) => p.endDay !== ts[0].endDay)) return null;
  return { endDay: ts[0].endDay, counts: ts[0].counts.map((_, i) => ts.reduce((s, p) => s + p.counts[i], 0)) };
}

/** A tile's shares and places print only over at least this many roles read. */
export const TILE_MIN_READ = 10;
/** A posted-pay range prints only over at least this many roles stating it. */
export const PAY_RANGE_MIN_N = 5;

const int = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
};

const stamp = (v: unknown): string | null => {
  const s = v instanceof Date ? v.toISOString() : v;
  return typeof s === "string" && Number.isFinite(Date.parse(s)) ? s : null;
};

/** One row of the reader, read leniently: anything malformed is dropped, never guessed. */
export function readFactsRow(raw: unknown): BoardFacts | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const token = typeof r.company_token === "string" && r.company_token ? r.company_token : null;
  if (!token) return null;
  const read = int(r.read_n) ?? 0;
  const countries = Array.isArray(r.countries)
    ? (r.countries as unknown[]).flatMap((c) => {
        const o = c as { country?: unknown; n?: unknown } | null;
        const n = int(o?.n);
        return o && typeof o.country === "string" && /^[A-Za-z]{2}$/.test(o.country) && n ? [{ country: o.country.toUpperCase(), n }] : [];
      })
    : [];
  return {
    token,
    company: typeof r.company === "string" && r.company.trim() ? r.company.trim() : null,
    fieldOpen: int(r.field_open_n),
    read,
    // Nothing read: every count is unknown, not zero.
    remote: read > 0 ? int(r.remote_n) : null,
    hybrid: read > 0 ? int(r.hybrid_n) : null,
    onsite: read > 0 ? int(r.onsite_n) : null,
    pay: read > 0 ? int(r.pay_n) : null,
    // A count larger than the roles read is malformed: dropped, never clamped.
    entry: (() => { const k = int(r.entry_n); return read > 0 && k !== null && k <= read ? k : null; })(),
    agency: typeof r.agency === "boolean" ? r.agency : null,
    topField: read > 0 && isDirectoryField(r.top_category) ? r.top_category : null,
    topFieldN: read > 0 && isDirectoryField(r.top_category) ? int(r.top_category_n) : null,
    countries: read > 0 ? countries : [],
    fields: read > 0 && Array.isArray(r.fields)
      ? (r.fields as unknown[]).flatMap((c) => {
          const o = c as { category?: unknown; n?: unknown } | null;
          const n = int(o?.n);
          return o && isDirectoryField(o.category) && n ? [{ field: o.category, n }] : [];
        }).slice(0, 3)
      : [],
    readAt: stamp(r.read_at),
    openN: stamp(r.open_at) ? int(r.open_n) : null,
    openAt: int(r.open_n) !== null ? stamp(r.open_at) : null,
    places: read > 0 && Array.isArray(r.places)
      ? (r.places as unknown[]).flatMap((c) => {
          const o = c as { place?: unknown; n?: unknown } | null;
          const n = int(o?.n);
          const place = typeof o?.place === "string" ? o.place.trim() : "";
          return place && place.length <= 80 && n ? [{ place, n }] : [];
        }).slice(0, 3)
      : [],
    newestAt: read > 0 ? stamp(r.newest_at) : null,
    posted7d: read > 0 ? int(r.posted_7d_n) : null,
    posted7dCapped: read > 0 && r.posted_7d_capped === true,
    payRange: (() => {
      const n = int(r.pay_range_n);
      const lo = int(r.pay_mid_min);
      const hi = int(r.pay_mid_max);
      const cur = typeof r.pay_currency === "string" && /^[A-Z]{3}$/.test(r.pay_currency) ? r.pay_currency : null;
      return read > 0 && cur && n && lo && hi && hi >= lo ? { currency: cur, n, lo, hi } : null;
    })(),
    // Independent of the roles read: an undated board has a served count too.
    trend: readTrend(r.trend_day, r.trend_n),
  };
}

/** Facts over a group's boards, summed: only when every board answered with roles read. */
export function sumFacts(parts: Array<BoardFacts | undefined>): BoardFacts | null {
  if (parts.length === 0 || parts.some((p) => !p)) return null;
  const ps = parts as BoardFacts[];
  if (ps.length === 1) return ps[0];
  const read = ps.reduce((s, p) => s + p.read, 0);
  const trend = sumTrends(ps.map((p) => p.trend ?? null));
  const opens = ps.map((p) => p.openN);
  const openN = opens.every((x): x is number => x !== null) ? opens.reduce((a, b) => a + b, 0) : null;
  const openAt = openN === null ? null : ps.map((p) => p.openAt).filter((x): x is string => !!x).sort()[0] ?? null;
  if (read === 0) return { ...ps[0], read: 0, remote: null, hybrid: null, onsite: null, pay: null, topField: null, topFieldN: null, countries: [], fields: [], openN, openAt, places: [], newestAt: null, posted7d: null, posted7dCapped: false, payRange: null, entry: null, trend };
  const add = (k: "remote" | "hybrid" | "onsite" | "pay" | "entry") => (ps.every((p) => p.read === 0 || p[k] !== null) ? ps.reduce((s, p) => s + (p[k] ?? 0), 0) : null);
  const fields = new Map<string, number>();
  for (const p of ps) if (p.topField && p.topFieldN) fields.set(p.topField, (fields.get(p.topField) ?? 0) + p.topFieldN);
  const top = [...fields.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
  const fieldSum = new Map<DirectoryField, number>();
  for (const p of ps) for (const f of p.fields) fieldSum.set(f.field, (fieldSum.get(f.field) ?? 0) + f.n);
  const ctry = new Map<string, number>();
  for (const p of ps) for (const c of p.countries) ctry.set(c.country, (ctry.get(c.country) ?? 0) + c.n);
  const stamps = ps.map((p) => p.readAt).filter((x): x is string => !!x).sort();
  const plc = new Map<string, number>();
  for (const p of ps) for (const c of p.places) plc.set(c.place, (plc.get(c.place) ?? 0) + c.n);
  const newest = ps.map((p) => p.newestAt).filter((x): x is string => !!x).sort().reverse()[0] ?? null;
  const weeks = ps.filter((p) => p.read > 0).map((p) => p.posted7d);
  return {
    token: ps[0].token,
    company: ps[0].company,
    fieldOpen: null,
    read,
    remote: add("remote"), hybrid: add("hybrid"), onsite: add("onsite"), pay: add("pay"), entry: add("entry"),
    agency: ps.some((p) => p.agency === true) ? true : ps.every((p) => p.agency === false) ? false : null,
    topField: top ? top[0] : null,
    topFieldN: top ? top[1] : null,
    countries: [...ctry.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 3).map(([country, n]) => ({ country, n })),
    fields: [...fieldSum.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 3).map(([field, n]) => ({ field, n })),
    openN,
    openAt,
    places: [...plc.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 3).map(([place, n]) => ({ place, n })),
    newestAt: newest,
    posted7d: weeks.every((x): x is number => x !== null) ? weeks.reduce((a, b) => a + b, 0) : null,
    posted7dCapped: ps.some((p) => p.posted7dCapped),
    pooled: true,
    // Medians do not add: a group states no posted-pay range.
    payRange: null,
    trend,
    // The oldest read: the group's figures are true as of no later than it.
    readAt: stamps[0] ?? null,
  };
}

/** The growth row the directory uses, from get_company_growth. */
export interface BoardGrowth {
  verdict: "grew" | "no-growth" | "unknown";
  rate: number | null;
  baselineDay: string | null;
  latestDay: string | null;
  baselineServed: number | null;
  latestServed: number | null;
}
export function readGrowthRow(raw: unknown): (BoardGrowth & { token: string }) | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.company_token !== "string" || !r.company_token) return null;
  const verdict = r.verdict === "grew" || r.verdict === "no-growth" ? r.verdict : "unknown";
  const rate = typeof r.rate === "number" ? r.rate : typeof r.rate === "string" && r.rate.trim() !== "" ? Number(r.rate) : NaN;
  const day = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null);
  const g: BoardGrowth = {
    verdict,
    rate: Number.isFinite(rate) ? rate : null,
    baselineDay: day(r.baseline_day),
    latestDay: day(r.latest_day),
    baselineServed: int(r.baseline_served),
    latestServed: int(r.latest_served),
  };
  // A "grew" the row cannot back with its own two counts and dates is not said.
  if (g.verdict === "grew" && (g.rate === null || g.rate <= 0 || !g.baselineDay || !g.latestDay || g.baselineServed === null || g.latestServed === null)) {
    return { token: r.company_token, ...g, verdict: "unknown" };
  }
  return { token: r.company_token, ...g };
}

/** One row the directory lists. */
export interface DirectoryRow {
  /** The board the row's company page and growth are read for. */
  token: string;
  name: string;
  /** The tokens the row's open-roles link carries. */
  scope: string[];
  /** The row's open-roles address when the list built it (the page's own scope rule); else rolesHref(scope). */
  href?: string;
  /** The figure the page may print over that link; null prints none. */
  open: number | null;
  /** True for a row that pools several boards. */
  group: boolean;
  /** A board name two hiring systems share: no employer-level facts. */
  collided: boolean;
  /** The date `open` was counted at, when the row's figure did not come from the list's own count. */
  openAt?: string | null;
}

export type WorkModeFilter = "remote" | "hybrid";
export type DirectorySort = "open" | "remote" | "pay" | "entry" | "growth" | "name";
export interface DirectoryFilters {
  query: string;
  country: string;
  modes: WorkModeFilter[];
  pay: boolean;
  /** Only companies with early-career roles among the roles read (hasEntryRoles). */
  entry: boolean;
  growing: boolean;
}
export const NO_FILTERS: DirectoryFilters = { query: "", country: "", modes: [], pay: false, entry: false, growing: false };
export const filtersActive = (f: DirectoryFilters): boolean =>
  f.query.trim() !== "" || f.country !== "" || f.modes.length > 0 || f.pay || f.entry || f.growing;
/** Filters that need a fact to decide: a row without one cannot match them. */
export const factFiltersActive = (f: DirectoryFilters): boolean => f.country !== "" || f.modes.length > 0 || f.pay || f.entry;

/** Search folds case and accents: "nestle" finds "Nestlé". */
export const fold = (s: string): string => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

export const shareOf = (k: number | null | undefined, n: number | null | undefined): number | null =>
  typeof k === "number" && typeof n === "number" && n > 0 ? k / n : null;

/**
 * A share the page may ACT ON (sort, filter, count in the glance): only over
 * at least TILE_MIN_READ roles read, the same floor the tiles print by. One
 * remote role of two is no "largest remote share".
 */
export const readShare = (k: number | null | undefined, n: number | null | undefined): number | null =>
  typeof n === "number" && n >= TILE_MIN_READ ? shareOf(k, n) : null;

/**
 * EARLY-CAREER ROLES, the rule the tile line, the filter and the sort share:
 * at least one read role in the 'entry' band, over at least TILE_MIN_READ
 * roles read. Zero prints nothing (the classifier can only undercount, so
 * "0 early-career" would claim more than it knows).
 */
export const hasEntryRoles = (f: BoardFacts | null | undefined): boolean =>
  !!f && f.read >= TILE_MIN_READ && typeof f.entry === "number" && f.entry > 0;

export interface RowView { row: DirectoryRow; facts: BoardFacts | null; growth: BoardGrowth | null }

export function rowMatches(v: RowView, f: DirectoryFilters): boolean {
  const q = fold(f.query);
  if (q && !fold(v.row.name).includes(q)) return false;
  const facts = v.facts && v.facts.read > 0 ? v.facts : null;
  if (f.country && !(facts?.countries.some((c) => c.country === f.country))) return false;
  for (const m of f.modes) {
    const k = m === "remote" ? facts?.remote : facts?.hybrid;
    if (!(typeof k === "number" && k > 0)) return false;
  }
  if (f.pay) {
    const s = readShare(facts?.pay, facts?.read);
    if (!(s !== null && s > PAY_MOST_SHARE)) return false;
  }
  if (f.entry && (v.row.collided || !hasEntryRoles(facts))) return false;
  if (f.growing && v.growth?.verdict !== "grew") return false;
  return true;
}

/**
 * THE FILTERS ON, ONE BY ONE (round 13). Each active filter as its own
 * removable piece, in the toolbar's order, with the filters that would be
 * left without it. The directory prints them as chips under the toolbar,
 * and the empty state uses `without` to say how many of the companies read
 * so far each removal would bring back: a count over the same rows and the
 * same rules as the match line, never a guess about rows not yet read.
 */
export type ActiveFilterKey = "query" | "country" | "remote" | "hybrid" | "pay" | "entry" | "growing";
export interface ActiveFilter { key: ActiveFilterKey; without: DirectoryFilters }
export function activeFilters(f: DirectoryFilters): ActiveFilter[] {
  const out: ActiveFilter[] = [];
  if (f.query.trim() !== "") out.push({ key: "query", without: { ...f, query: "" } });
  if (f.country !== "") out.push({ key: "country", without: { ...f, country: "" } });
  for (const m of ["remote", "hybrid"] as const) if (f.modes.includes(m)) out.push({ key: m, without: { ...f, modes: f.modes.filter((x) => x !== m) } });
  if (f.pay) out.push({ key: "pay", without: { ...f, pay: false } });
  if (f.entry) out.push({ key: "entry", without: { ...f, entry: false } });
  if (f.growing) out.push({ key: "growing", without: { ...f, growing: false } });
  return out;
}
/** How many of `views` match once one filter is taken off; distinct rows, as the list shows them. */
export function matchesWithout(views: RowView[], a: ActiveFilter): number {
  return distinctViews(views).filter((v) => rowMatches(v, a.without)).length;
}

/** Sorted copies; a row with no figure for the sort sinks below every row with one, in list order. */
export function sortRows(views: RowView[], sort: DirectorySort): RowView[] {
  if (sort === "name") {
    return views
      .map((v, i) => ({ v, i, k: fold(v.row.name).replace(/^[^a-z0-9]+/, "") }))
      .sort((a, b) => a.k.localeCompare(b.k) || a.i - b.i)
      .map((x) => x.v);
  }
  const key = (v: RowView): number | null => {
    if (sort === "open") return v.row.open;
    if (sort === "growth") return v.growth?.verdict === "grew" ? v.growth.rate : null;
    const f = v.facts && v.facts.read > 0 ? v.facts : null;
    if (sort === "entry") return !v.row.collided && hasEntryRoles(f) ? readShare(f?.entry, f?.read) : null;
    return sort === "remote" ? readShare(f?.remote, f?.read) : readShare(f?.pay, f?.read);
  };
  return views
    .map((v, i) => ({ v, i, k: key(v) }))
    .sort((a, b) => (a.k === null ? (b.k === null ? a.i - b.i : 1) : b.k === null ? -1 : b.k - a.k || a.i - b.i))
    .map((x) => x.v);
}

/** The at-a-glance figures, each over the rows that can answer it, with that denominator. */
export interface Glance {
  /** Rows with facts read. */
  measured: number;
  remote: number;
  payMost: number;
  /** Rows whose growth verdict is grew / known (grew or no-growth). */
  grew: number;
  growthKnown: number;
  /** The most common top field among rows with facts, and how many rows name it. */
  topField: { field: string; boards: number } | null;
  /** The oldest read stamp among the facts counted. */
  readAt: string | null;
}
export function glanceOf(views: RowView[]): Glance {
  const withFacts = views.filter((v) => !v.row.collided && v.facts && v.facts.read > 0);
  const fields = new Map<string, number>();
  for (const v of withFacts) if (v.facts!.topField) fields.set(v.facts!.topField, (fields.get(v.facts!.topField) ?? 0) + 1);
  const top = [...fields.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
  const known = views.filter((v) => v.growth && v.growth.verdict !== "unknown");
  const stamps = withFacts.map((v) => v.facts!.readAt).filter((x): x is string => !!x).sort();
  return {
    measured: withFacts.length,
    remote: withFacts.filter((v) => (v.facts!.remote ?? 0) > 0).length,
    payMost: withFacts.filter((v) => readShare(v.facts!.pay, v.facts!.read) !== null && isMost(v.facts!.pay, v.facts!.read)).length,
    grew: known.filter((v) => v.growth!.verdict === "grew").length,
    growthKnown: known.length,
    topField: top ? { field: top[0], boards: top[1] } : null,
    readAt: stamps[0] ?? null,
  };
}

/** The countries a location filter can offer: those named by the facts read, most boards first. */
export function countryOptions(views: RowView[]): string[] {
  const m = new Map<string, number>();
  for (const v of views) for (const c of v.facts?.countries ?? []) m.set(c.country, (m.get(c.country) ?? 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([c]) => c);
}

/** The /jobs address of a row's open roles, narrowed the way the card's figure was counted. */
export function rolesHref(scope: string[], opts: { field?: string | null; experience?: "entry" | null } = {}): string {
  // encodeURIComponent, as the directory always built it: the comma-joined
  // group arrives as one value the board splits (company-scope.ts).
  const field = opts.field ? `&category=${encodeURIComponent(opts.field)}` : "";
  // The board's own experience filter (experience_band = 'entry'), the band the reader counts.
  const experience = opts.experience ? `&experience=${encodeURIComponent(opts.experience)}` : "";
  return `/jobs?company=${encodeURIComponent(scope.join(","))}${field}${experience}`;
}

/** An insight list: up to `max` rows ranked by one figure, each over the rows that can answer it. */
export type InsightKind = "remote" | "pay" | "growing";
export function insightRows(views: RowView[], kind: InsightKind, max = 5): Array<{ view: RowView; value: number }> {
  const out: Array<{ view: RowView; value: number; i: number }> = [];
  views.forEach((v, i) => {
    if (v.row.collided) return;
    const f = v.facts && v.facts.read > 0 ? v.facts : null;
    const value = kind === "growing"
      ? (!v.row.group && v.growth?.verdict === "grew" ? v.growth.rate : null)
      : kind === "remote" ? shareOf(f?.remote, f?.read) : shareOf(f?.pay, f?.read);
    // A share over fewer than INSIGHT_MIN_READ roles is not ranked: one remote role of two is not "most remote".
    if (value === null || value <= 0) return;
    if (kind !== "growing" && (f?.read ?? 0) < INSIGHT_MIN_READ) return;
    out.push({ view: v, value, i });
  });
  return out.sort((a, b) => b.value - a.value || a.i - b.i).slice(0, max).map(({ view, value }) => ({ view, value }));
}
/** The fewest roles read before a board's share is ranked in an insight list. */
export const INSIGHT_MIN_READ = 20;

/**
 * The well-known tiles, in the editorial order. An entry whose boards the
 * list's own 200-row count carries AS ONE ROW WITH EXACTLY THOSE BOARDS uses
 * that row (its figure, its scope). Any other entry (not carried, or carried
 * in a group with sub-sites the editorial list leaves out) takes its count
 * from `countFor`: the facts reader's open_n where it answered, else the
 * lifecycle reader's open_roles; both apply the list's serving predicate,
 * counted when the tile was read. An entry is SKIPPED when its count is 0 or
 * when no reader can count it; one still being counted is a placeholder.
 */
export interface KnownTile { name: string; tier: 1 | 2; tokens: string[]; row: DirectoryRow | null; loading: boolean }
/** A tile's count: undefined while asked, null when nothing could count it. */
export interface TileCount { open: number; at: string | null }
const sameScope = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));
const entryTokens = (e: { tokens: string[] }, scopeMax: number) => e.tokens.filter((x) => typeof x === "string" && x !== "").slice(0, scopeMax);
/** The list row that stands for an entry: one whose scope is exactly the entry's boards. */
export function listedRowFor(e: { tokens: string[] }, listRows: DirectoryRow[], scopeMax: number): DirectoryRow | null {
  const tokens = entryTokens(e, scopeMax);
  return listRows.find((r) => sameScope(r.scope, tokens)) ?? null;
}
/** The boards a reader must count open roles for: entries the list does not count as one exact row. */
export function openCountTokens(entries: ReadonlyArray<{ tokens: string[] }>, listRows: DirectoryRow[], scopeMax: number): string[] {
  return entries.flatMap((e) => {
    const listed = listedRowFor(e, listRows, scopeMax);
    return listed && listed.open !== null ? [] : entryTokens(e, scopeMax);
  });
}
/** Sum per-board counts only when every board answered; the oldest count's time dates the sum. */
export function sumCounts(parts: ReadonlyArray<TileCount | null | undefined>): TileCount | null | undefined {
  if (parts.length === 0) return null;
  if (parts.some((p) => p === undefined)) return undefined;
  if (parts.some((p) => p === null)) return null;
  const xs = parts as TileCount[];
  const ats = xs.map((p) => p.at).filter((x): x is string => !!x).sort();
  return { open: xs.reduce((n, p) => n + p.open, 0), at: ats[0] ?? null };
}
export function resolveKnown(
  entries: ReadonlyArray<{ name: string; tier: 1 | 2; tokens: string[] }>,
  listRows: DirectoryRow[],
  countFor: (tokens: string[]) => TileCount | null | undefined,
  opts: { scopeMax: number; collided: (token: string) => boolean },
): KnownTile[] {
  const out: KnownTile[] = [];
  const seen = new Set<string>();
  for (const e of entries) {
    const tokens = entryTokens(e, opts.scopeMax);
    if (tokens.length === 0 || tokens.some((tok) => seen.has(tok))) continue;
    const listed = listedRowFor(e, listRows, opts.scopeMax);
    if (listed && listed.open !== null) {
      if (listed.open > 0) { tokens.forEach((tok) => seen.add(tok)); out.push({ name: e.name, tier: e.tier, tokens: listed.scope, row: listed, loading: false }); }
      continue;
    }
    const c = countFor(tokens);
    if (c === undefined) {
      out.push({ name: e.name, tier: e.tier, tokens, row: null, loading: true });
      continue;
    }
    if (!c || !(c.open > 0)) continue;
    tokens.forEach((tok) => seen.add(tok));
    out.push({
      name: e.name,
      tier: e.tier,
      tokens,
      loading: false,
      row: {
        token: tokens[0],
        name: e.name,
        scope: tokens,
        open: c.open,
        openAt: c.at,
        group: tokens.length > 1,
        collided: tokens.some((tok) => opts.collided(tok)),
      },
    });
  }
  return out;
}

/** Views with each board once: a later view whose board an earlier one already holds is dropped. */
export function distinctViews(views: RowView[]): RowView[] {
  const seen = new Set<string>();
  return views.filter((v) => {
    const toks = [v.row.token, ...v.row.scope];
    if (toks.some((t) => seen.has(t))) return false;
    toks.forEach((t) => seen.add(t));
    return true;
  });
}
