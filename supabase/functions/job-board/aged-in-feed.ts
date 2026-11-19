// Rationale: docs/job-board-index-notes.md#n1606-the-listed-roles-past-the-window-by-age-band

/** Lists whose dates cannot size an older role: one undated band. */
export const AGE_UNDATED_VENDORS: ReadonlySet<string> = new Set(["workday", "ukg", "paylocity"]);

export type AgeBands = { aged_31_60: number | null; aged_61_90: number | null; aged_91_180: number | null; aged_over_180: number | null; aged_undated: number | null };

/** One visit's listed roles dated before the cutoff, by age on `now`. */
export function ageBands(source: string, posted: Iterable<string | null | undefined>, cutoffMs: number, now: number): AgeBands {
  const undated = AGE_UNDATED_VENDORS.has(source);
  const b = [0, 0, 0, 0];
  let u = 0;
  for (const p of posted) {
    const t = p ? Date.parse(p) : NaN;
    if (!(t < cutoffMs)) continue;
    if (undated) { u++; continue; }
    const d = (now - t) / 86_400_000;
    b[d <= 60 ? 0 : d <= 90 ? 1 : d <= 180 ? 2 : 3]++;
  }
  return undated
    ? { aged_31_60: null, aged_61_90: null, aged_91_180: null, aged_over_180: null, aged_undated: u }
    : { aged_31_60: b[0], aged_61_90: b[1], aged_91_180: b[2], aged_over_180: b[3], aged_undated: null };
}

/** `bands` null when the visit failed. */
export type AgedVisit = { key: string; source: string; hot: boolean; bands: AgeBands | null };
/** Arrays keep the meta row small: byVendor [visited, boards, 4 bands, undated]; top [key, total, 4 bands]. */
export type AgedLap = {
  since: string; at: string; visited: number; boards: number; bands: number[]; undated: number;
  byVendor: Record<string, number[]>; top: Array<[string, number, number, number, number, number]>; hot: string[];
};

const fresh = (at: string): AgedLap => ({ since: at, at, visited: 0, boards: 0, bands: [0, 0, 0, 0], undated: 0, byVendor: {}, top: [], hot: [] });
const lapOf = (v: unknown): AgedLap | null => {
  const l = v as AgedLap | null;
  return l && typeof l === "object" && typeof l.since === "string" && Array.isArray(l.bands) && l.bands.length === 4 && Array.isArray(l.top) && Array.isArray(l.hot) && l.byVendor && typeof l.byVendor === "object"
    ? { ...l, bands: [...l.bands], byVendor: Object.fromEntries(Object.entries(l.byVendor).map(([k, r]) => [k, [...r]])), top: l.top.map((r) => [...r] as AgedLap["top"][number]), hot: [...l.hot] }
    : null;
};

/** Folds a slice's visits into meta aged_in_feed {cur, last}; a hot board counts on its first hot visit of the lap; a wrap closes the lap. */
export function foldAged(prev: unknown, visits: readonly AgedVisit[], now: string, wrapped: boolean): { cur: AgedLap; last: AgedLap | null } {
  const p = (prev && typeof prev === "object" ? prev : {}) as { cur?: unknown; last?: unknown };
  const cur = lapOf(p.cur) ?? fresh(now);
  for (const v of visits) {
    if (v.hot) { if (cur.hot.includes(v.key)) continue; cur.hot.push(v.key); }
    const row = cur.byVendor[v.source] ??= [0, 0, 0, 0, 0, 0, 0];
    cur.visited++; row[0]++;
    const b = v.bands;
    if (!b) continue;
    cur.boards++; row[1]++;
    const d = [b.aged_31_60 ?? 0, b.aged_61_90 ?? 0, b.aged_91_180 ?? 0, b.aged_over_180 ?? 0];
    d.forEach((n, i) => { cur.bands[i] += n; row[2 + i] += n; });
    cur.undated += b.aged_undated ?? 0; row[6] += b.aged_undated ?? 0;
    const total = d[0] + d[1] + d[2] + d[3];
    if (total > 0) {
      cur.top = cur.top.filter((t) => t[0] !== v.key);
      cur.top.push([v.key, total, d[0], d[1], d[2], d[3]]);
      cur.top.sort((x, y) => y[1] - x[1]);
      cur.top.length = Math.min(cur.top.length, 10);
    }
  }
  cur.at = now;
  return wrapped ? { cur: fresh(now), last: cur } : { cur, last: lapOf(p.last) };
}

const BAND_NAMES = ["31-60", "61-90", "91-180", "over180"];
const named = (b: readonly number[]) => Object.fromEntries(BAND_NAMES.map((n, i) => [n, b[i] ?? 0]));

/** status.agedInFeed: the last whole lap, else the current one; undated is never in `total`. */
export function agedStatus(v: unknown) {
  const p = (v && typeof v === "object" ? v : {}) as { cur?: unknown; last?: unknown };
  const last = lapOf(p.last);
  const l = last ?? lapOf(p.cur);
  if (!l) return null;
  return {
    label: "roles listed but dated past our window, in what we read",
    lap: last ? "last" : "current",
    since: l.since, at: l.at, visited: l.visited, boards: l.boards,
    total: l.bands.reduce((n, x) => n + x, 0), bands: named(l.bands), undated: l.undated,
    byVendor: Object.fromEntries(Object.entries(l.byVendor).map(([k, r]) => [k, { visited: r[0], boards: r[1], aged: r[2] + r[3] + r[4] + r[5], bands: named(r.slice(2, 6)), undated: r[6] }])),
    top10: l.top.map(([key, aged, ...b]) => ({ key, source: key.slice(0, key.indexOf(":")), aged, bands: named(b) })),
  };
}

/** status.usajobs from the walk's lap record (deep_cursor __laps). */
export function usajobsStatus(deepV: unknown, key: string, cap: number) {
  const laps = (deepV as { __laps?: Record<string, { t0?: unknown; s?: unknown; t?: unknown } | null> } | null)?.__laps;
  const rec = laps && typeof laps === "object" && Object.prototype.hasOwnProperty.call(laps, key) ? laps[key] : null;
  const n = (x: unknown) => (typeof x === "number" && Number.isFinite(x) && x > 0 ? x : null);
  return {
    feedTotal: n(rec?.t0), readThisLap: rec ? (n(rec.s) ?? 0) : null, cap, lapStartedAt: typeof rec?.t === "string" ? rec.t : null,
    labelled: `open announcements USAJOBS stated when this lap's walk opened (SearchResultCountAll); the walk reads at most ${cap} a lap`,
  };
}

/** The federal board's feed_total: the lap's count, else this visit's (n1607). */
export const federalFeedTotal = (lapT0: number | undefined, visitTotal: number | undefined): number | null =>
  (lapT0 && lapT0 > 0 ? lapT0 : visitTotal && visitTotal > 0 ? visitTotal : null);
