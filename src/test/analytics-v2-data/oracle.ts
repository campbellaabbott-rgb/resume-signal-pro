/**
 * THE ORACLE: EVERY ANALYTICS READER, RECOMPUTED FROM THE RAW ROWS IN PLAIN JS.
 *
 * Written from the definitions (docs/analytics-v2-data-audit.md, the comments
 * above each SQL function), never from the SQL itself: a reader whose answer
 * differs from this is a bug in one of the two, and the audit log says which.
 *
 *   ingestModel   what analytics_ingest leaves in analytics_events after a
 *                 sequence of batches (dedupe by id, Accept moves a tab's rows,
 *                 a sign-in back-fills the browser's rows).
 *   the readers   overview, top, funnel, retention, paths, searches (site),
 *                 frustration, health, actors, insights, daily_series, series,
 *                 cohorts, zero_searches, pages, session_lengths, conversion,
 *                 journeys, raw, rollup_check.
 */
import { addDays, dayIn, midnightIn } from "@/pages/admin/analytics/range";

export interface Row {
  event_id: string; at: string; name: string; route: string | null; element: string | null; target_kind: string | null;
  target_id: string | null; search_id: string | null; position: number | null; props: Record<string, unknown>;
  visitor_id: string | null; user_id: string | null; session_id: string | null; seq: number | null;
  source_class: string | null; referrer: string | null; utm_source: string | null; utm_medium: string | null; utm_campaign: string | null;
  country: string | null; language: string | null; timezone: string | null; device: string | null; browser: string | null;
  os: string | null; screen: string | null; is_bot: boolean; bot_reason: string | null; consent: string;
}

export interface Filter { source?: string; country?: string; device?: string; signed_in?: "yes" | "no"; humans_only?: boolean; tz?: string; all_searches?: boolean }

export const OWNER_TZ = "America/New_York";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// ── the writer ──────────────────────────────────────────────────────────────
/** props->>'unclaimed' = 'true': a JSON true or the string "true". */
const unclaimed = (r: Row) => { const v = r.props?.unclaimed; return v === true || v === "true"; };
/**
 * `v1Batches`: how many of the first batches were written while only v1 was applied (v1's writer, which the
 * every-reader test feeds first, as production holds it): v1's stitch gave every signed-out row of a browser
 * to the batch's member, with no visit or time limit (the rule round 4 replaced).
 */
export function ingestModel(batches: Row[][], v1Batches = 0): Row[] {
  const store = new Map<string, Row>();
  for (const [bi, batch] of batches.entries()) {
    if (batch.length === 0 || batch.length > 100) continue;
    for (const e of batch) if (!store.has(e.event_id)) store.set(e.event_id, { ...e, props: e.props ?? {} });
    const moves = new Map<string, string>();
    for (const e of batch) {
      const from = e.props?.from_visitor;
      if (e.name === "consent_granted" && e.visitor_id && typeof from === "string" && UUID.test(from) && from.toLowerCase() !== e.visitor_id) moves.set(from.toLowerCase(), e.visitor_id);
    }
    for (const r of store.values()) if (r.visitor_id && moves.has(r.visitor_id)) r.visitor_id = moves.get(r.visitor_id)!;
    if (bi < v1Batches) {
      const v1 = new Map<string, string>();
      for (const e of batch) if (e.visitor_id && e.user_id && !v1.has(e.visitor_id)) v1.set(e.visitor_id, e.user_id);
      for (const r of store.values()) if (r.user_id === null && r.visitor_id && v1.has(r.visitor_id)) r.user_id = v1.get(r.visitor_id)!;
      continue;
    }
    // Round 4: within one visit on one browser, the signed-out rows go to the visit's first member, only
    // those before the visit's first sign_out or first row of a different member, and no later than the
    // batch; a row naming a member is never touched.
    const groups = new Map<string, { v: string; s: string; u: string; last: number }>();
    for (const e of batch) {
      if (!e.visitor_id || !e.user_id || !e.session_id) continue;
      const k = `${e.visitor_id}|${e.session_id}|${e.user_id}`;
      const g = groups.get(k);
      if (!g) groups.set(k, { v: e.visitor_id, s: e.session_id, u: e.user_id, last: Date.parse(e.at) });
      else g.last = Math.max(g.last, Date.parse(e.at));
    }
    const plans = [...groups.values()].map((g) => {
      const visit = [...store.values()].filter((o) => o.visitor_id === g.v && o.session_id === g.s);
      let first: Row | null = null;
      for (const o of visit) {
        if (o.user_id === null) continue;
        if (!first || Date.parse(o.at) < Date.parse(first.at) || (Date.parse(o.at) === Date.parse(first.at) && o.event_id < first.event_id)) first = o;
      }
      if (!first || first.user_id !== g.u) return null;
      let cut = Infinity;
      // Round 5: an unclaimed row (recorded under a member, sent without their token) ends the stretch too.
      for (const o of visit) if (o.name === "sign_out" || (o.user_id !== null && o.user_id !== g.u) || (o.user_id === null && unclaimed(o))) cut = Math.min(cut, Date.parse(o.at));
      // A sign_out at or before the first member's first row: an earlier person's session ended here; nothing moves.
      if (cut <= Date.parse(first.at)) return null;
      return { ...g, cut };
    });
    for (const p of plans) {
      if (!p) continue;
      for (const r of store.values()) {
        const t = Date.parse(r.at);
        if (r.visitor_id === p.v && r.session_id === p.s && r.user_id === null && t <= p.last && t < p.cut && !unclaimed(r)) r.user_id = p.u;
      }
    }
  }
  return [...store.values()];
}

// ── shared definitions ──────────────────────────────────────────────────────
export const T = (e: Row) => Date.parse(e.at);
export const actorOf = (e: Row): string | null => (e.user_id ? `u:${e.user_id}` : e.visitor_id ? `v:${e.visitor_id}` : null);
/** (at, seq, event_id): the order every v2 reader uses. */
export const cmp = (a: Row, b: Row) => T(a) - T(b) || (a.seq ?? 0) - (b.seq ?? 0) || (a.event_id < b.event_id ? -1 : a.event_id > b.event_id ? 1 : 0);
export const tzOf = (f: Filter) => f.tz ?? OWNER_TZ;
export const isSearch = (e: Row, f: Filter) => e.name === "board_search" && (f.all_searches === true || String(e.props.kind ?? "search") === "search");
export const isSearchDefault = (e: Row) => isSearch(e, {});
const PASSIVE = new Set(["session_start", "page_leave", "web_vital", "slow_fetch", "fetch_failed", "error", "track_send_retry", "track_send_refused", "track_queue_dropped",
  "tab_hidden", "tab_visible", "window_blur", "window_focus", "idle_start", "idle_end", "scroll_depth",
  "resize", "orientation", "network_online", "network_offline", "impression", "hover", "text_select"]);
export const passive = (n: string) => PASSIVE.has(n);
const distinct = (xs: Array<string | null | undefined>) => new Set(xs.filter((x): x is string => typeof x === "string")).size;
const txt = (v: unknown): string | null => (v === undefined || v === null ? null : typeof v === "string" ? v : JSON.stringify(v));
const lowerTrim = (v: unknown) => (txt(v) ?? "").replace(/^ +| +$/g, "").toLowerCase();
export const round = (x: number, d: number) => Math.sign(x) * Math.round(Math.abs(x) * 10 ** d) / 10 ** d;

export function percentileCont(p: number, xs: number[]): number | null {
  if (!xs.length) return null;
  const v = [...xs].sort((a, b) => a - b);
  const pos = p * (v.length - 1);
  const lo = Math.floor(pos), hi = Math.ceil(pos);
  return v[lo] + (v[hi] - v[lo]) * (pos - lo);
}

export function inScope(e: Row, from: number, to: number, f: Filter): boolean {
  const t = T(e);
  if (t < from || t >= to) return false;
  if (f.source && e.source_class !== f.source) return false;
  if (f.country && e.country !== f.country.toUpperCase()) return false;
  if (f.device && e.device !== f.device) return false;
  if (f.signed_in && (f.signed_in === "yes") !== (e.user_id !== null)) return false;
  if (f.humans_only !== false && e.is_bot) return false;
  return true;
}
export const scope = (rows: Row[], from: string | number, to: string | number, f: Filter) => {
  const a = typeof from === "string" ? Date.parse(from) : from, b = typeof to === "string" ? Date.parse(to) : to;
  return rows.filter((e) => inScope(e, a, b, f));
};

/** Monday of the week holding this instant, in the zone. */
export function weekStart(tz: string, ms: number): string {
  const d = dayIn(tz, ms);
  const wd = (new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7;
  return addDays(d, -wd);
}
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
const groupBy = <K, V>(xs: V[], key: (v: V) => K) => {
  const m = new Map<K, V[]>();
  for (const x of xs) { const k = key(x); const g = m.get(k); if (g) g.push(x); else m.set(k, [x]); }
  return m;
};

// ── overview ────────────────────────────────────────────────────────────────
export function overview(rows: Row[], from: string, to: string, f: Filter) {
  const s = scope(rows, from, to, f);
  const tz = tzOf(f);
  const firstSeen = new Map<string, number>();
  for (const e of rows) if (e.visitor_id) firstSeen.set(e.visitor_id, Math.min(firstSeen.get(e.visitor_id) ?? Infinity, T(e)));
  const n = (xs: Row[], p: (e: Row) => boolean) => xs.filter(p).length;
  const metrics = (xs: Row[]) => ({
    page_views: n(xs, (e) => e.name === "page_view"), searches: n(xs, (e) => isSearch(e, f)),
    fits: n(xs, (e) => e.name === "check_fit_scored"), saves: n(xs, (e) => e.name === "job_saved"),
    applies: n(xs, (e) => e.name === "apply_click"), errors: n(xs, (e) => e.name === "error" || e.name === "fetch_failed"),
  });
  return {
    events: s.length, visitors: distinct(s.map((e) => e.visitor_id)), members: distinct(s.map((e) => e.user_id)),
    actors: distinct(s.map(actorOf)), tz, sessions: distinct(s.map((e) => e.session_id)),
    clicks: n(s, (e) => e.name === "click"), sign_ups: n(s, (e) => e.name === "sign_up"), ...metrics(s),
    returning_visitors: distinct(s.filter((e) => e.visitor_id && (firstSeen.get(e.visitor_id) ?? Infinity) < Date.parse(from)).map((e) => e.visitor_id)),
    new_members: 0,
    daily: [...groupBy(s, (e) => dayIn(tz, T(e))).entries()].sort(([a], [b]) => a.localeCompare(b)).map(([day, es]) => ({
      day, events: es.length, visitors: distinct(es.map((e) => e.visitor_id)), members: distinct(es.map((e) => e.user_id)),
      actors: distinct(es.map(actorOf)), ...metrics(es),
    })),
  };
}

// ── top ─────────────────────────────────────────────────────────────────────
export const DIMS = ["route", "element", "name", "referrer", "source_class", "utm_source", "utm_medium", "utm_campaign", "country", "device", "browser", "os", "language", "timezone", "screen", "target_id", "landing"] as const;
export function top(rows: Row[], dim: (typeof DIMS)[number], from: string, to: string, f: Filter, name: string | null) {
  let s = scope(rows, from, to, f);
  let key: (e: Row) => string | null;
  if (dim === "landing") { s = s.filter((e) => e.name === "session_start"); key = (e) => e.route; }
  else {
    if (name) s = s.filter((e) => e.name === name);
    key = dim === "element" ? (e) => `${e.route ?? ""} · ${e.element ?? ""}` : (e) => (e as unknown as Record<string, string | null>)[dim];
  }
  return [...groupBy(s, (e) => key(e) ?? "(none)").entries()].map(([k, es]) => ({ key: k, events: es.length, actors: distinct(es.map(actorOf)) }));
}

// ── funnel ──────────────────────────────────────────────────────────────────
export function funnel(rows: Row[], steps: string[], from: string, to: string, f: Filter) {
  const s = scope(rows, from, to, f).filter((e) => actorOf(e));
  const by = groupBy(s, (e) => actorOf(e)!);
  const out: Array<{ step_no: number; step: string; actors: number }> = [];
  let reach = new Map<string, number>();
  let prev: string | null = null;
  steps.forEach((step, i) => {
    const [nm, el] = [step.split("|")[0], step.split("|")[1] || null];
    const match = (e: Row) => e.name === nm && (el === null || e.element === el);
    const next = new Map<string, number>();
    if (i === 0) {
      for (const [a, es] of by) { const ts = es.filter(match).map(T); if (ts.length) next.set(a, Math.min(...ts)); }
    } else {
      for (const [a, t] of reach) {
        const ts = by.get(a)!.filter((e) => match(e) && (T(e) > t || (T(e) === t && nm !== prev))).map(T);
        if (ts.length) next.set(a, Math.min(...ts));
      }
    }
    reach = next;
    prev = nm;
    out.push({ step_no: i + 1, step, actors: reach.size });
  });
  return out;
}

// ── retention (v1: cohort = first event in the range) ───────────────────────
export function retention(rows: Row[], from: string, to: string, f: Filter, weeks: number) {
  const tz = tzOf(f);
  const s = scope(rows, from, to, f).filter((e) => actorOf(e));
  const by = groupBy(s, (e) => actorOf(e)!);
  const cohortOf = new Map<string, string>();
  for (const [a, es] of by) cohortOf.set(a, weekStart(tz, Math.min(...es.map(T))));
  const sizes = groupBy([...cohortOf.entries()], ([, c]) => c);
  const act = new Map<string, Set<string>>();
  for (const e of s) {
    const a = actorOf(e)!, c = cohortOf.get(a)!;
    const w = Math.trunc(daysBetween(c, weekStart(tz, T(e))) / 7);
    const k = `${c}|${w}`;
    if (!act.has(k)) act.set(k, new Set());
    act.get(k)!.add(a);
  }
  const W = Math.min(Math.max(weeks, 1), 26);
  return [...act.entries()].map(([k, set]) => ({ cohort: k.split("|")[0], week: Number(k.split("|")[1]), active: set.size }))
    .filter((r) => r.week >= 0 && r.week <= W)
    .map((r) => ({ cohort: r.cohort, size: sizes.get(r.cohort)!.length, week: r.week, active: r.active }));
}

// ── paths ───────────────────────────────────────────────────────────────────
export function paths(rows: Row[], from: string, to: string, f: Filter) {
  const pv = scope(rows, from, to, f).filter((e) => e.name === "page_view" && e.session_id);
  const moves = new Map<string, { from: string | null; to: string | null; n: number }>();
  const exits = new Map<string, { route: string | null; n: number }>();
  for (const es of groupBy(pv, (e) => e.session_id!).values()) {
    es.sort(cmp);
    for (let i = 0; i + 1 < es.length; i++) {
      const k = JSON.stringify([es[i].route, es[i + 1].route]);
      const m = moves.get(k) ?? { from: es[i].route, to: es[i + 1].route, n: 0 };
      m.n++; moves.set(k, m);
    }
    const last = es[es.length - 1];
    const x = exits.get(JSON.stringify(last.route)) ?? { route: last.route, n: 0 };
    x.n++; exits.set(JSON.stringify(last.route), x);
  }
  return { moves: [...moves.values()], exits: [...exits.values()] };
}

// ── searches (the site's half; the board's half reads job_board_search_events) ─
export function siteSearches(rows: Row[], from: string, to: string, f: Filter) {
  const s = scope(rows, from, to, f);
  const srch = new Map<string, { q: string | null; results: number | null }>();
  for (const e of s.filter((x) => isSearch(x, f) && x.search_id)) {
    const r = srch.get(e.search_id!) ?? { q: null, results: null };
    const q = txt(e.props.q);
    if (q !== null && (r.q === null || q > r.q)) r.q = q;
    const res = txt(e.props.results);
    if (res !== null && /^[0-9]{1,9}$/.test(res)) r.results = Math.max(r.results ?? -1, Number(res));
    srch.set(e.search_id!, r);
  }
  const nxt = new Map<string, { clicks: number; fits: number; saves: number; applies: number }>();
  for (const e of s.filter((x) => x.search_id && srch.has(x.search_id) && x.name !== "board_search")) {
    const n = nxt.get(e.search_id!) ?? { clicks: 0, fits: 0, saves: 0, applies: 0 };
    if (e.name === "result_click") n.clicks++;
    // R6-01: a Check fit is a score that came back.
    if (e.name === "check_fit_scored") n.fits++;
    if (e.name === "job_saved") n.saves++;
    if (e.name === "apply_click") n.applies++;
    nxt.set(e.search_id!, n);
  }
  const terms = new Map<string, { q: string; searches: number; clicks: number; fits: number; saves: number; applies: number; zero: number }>();
  for (const [id, r] of srch) {
    const q = (r.q ?? "").toLowerCase();
    const t = terms.get(q) ?? { q, searches: 0, clicks: 0, fits: 0, saves: 0, applies: 0, zero: 0 };
    const n = nxt.get(id);
    t.searches++; t.clicks += n?.clicks ?? 0; t.fits += n?.fits ?? 0; t.saves += n?.saves ?? 0; t.applies += n?.applies ?? 0;
    if (r.results === 0) t.zero++;
    terms.set(q, t);
  }
  const positions = [...groupBy(s.filter((e) => e.name === "result_click" && e.position !== null && e.position <= 50), (e) => e.position!).entries()]
    .map(([position, es]) => ({ position, clicks: es.length })).sort((a, b) => a.position - b.position);
  const suggestions = [...groupBy(s.filter((e) => ["search_suggestion", "filter_removed", "filter_set"].includes(e.name)), (e) => e.element ?? e.name).entries()]
    .map(([suggestion, es]) => ({ suggestion, n: es.length }));
  return {
    searches: srch.size, search_events: s.filter((e) => isSearch(e, f)).length,
    with_click: [...nxt.values()].filter((n) => n.clicks > 0).length, with_apply: [...nxt.values()].filter((n) => n.applies > 0).length,
    terms: [...terms.values()], positions, suggestions,
  };
}

// ── frustration, health ─────────────────────────────────────────────────────
export function frustration(rows: Row[], from: string, to: string, f: Filter) {
  const s = scope(rows, from, to, f).filter((e) => e.name === "rage_click" || e.name === "dead_click");
  return [...groupBy(s, (e) => JSON.stringify([e.name, e.route ?? "", e.element ?? ""])).entries()].map(([k, es]) => {
    const [kind, route, element] = JSON.parse(k);
    return { kind, route, element, events: es.length, actors: distinct(es.map(actorOf)) };
  });
}

export function health(rows: Row[], from: string, to: string, f: Filter) {
  const s = scope(rows, from, to, f);
  const lastAt = (es: Row[]) => new Date(Math.max(...es.map(T))).toISOString();
  const errors = [...groupBy(s.filter((e) => e.name === "error"), (e) => JSON.stringify([txt(e.props.message), e.route])).entries()].map(([k, es]) => {
    const [message, route] = JSON.parse(k);
    return { message, route, n: es.length, actors: distinct(es.map(actorOf)), last_at: lastAt(es) };
  });
  const fetch_failures = [...groupBy(s.filter((e) => e.name === "fetch_failed" || e.name === "slow_fetch"), (e) => JSON.stringify([txt(e.props.fn), txt(e.props.status), e.route])).entries()].map(([k, es]) => {
    const [fn, status, route] = JSON.parse(k);
    return { fn, status, route, n: es.length, last_at: lastAt(es) };
  });
  const vit = s.filter((e) => e.name === "web_vital" && /^-?[0-9]{1,12}(\.[0-9]{1,6})?$/.test(txt(e.props.value) ?? ""));
  const vitals = [...groupBy(vit, (e) => JSON.stringify([e.route, txt(e.props.metric)])).entries()].map(([k, es]) => {
    const [route, metric] = JSON.parse(k);
    return { route, metric, n: es.length, p75: percentileCont(0.75, es.map((e) => Number(txt(e.props.value)))) };
  });
  return { errors, fetch_failures, vitals };
}

// ── actors ──────────────────────────────────────────────────────────────────
export function actors(rows: Row[], from: string, to: string, f: Filter) {
  const s = scope(rows, from, to, f).filter((e) => actorOf(e));
  return [...groupBy(s, (e) => actorOf(e)!).entries()].map(([actor, es]) => {
    es.sort(cmp);
    const first = es[0], last = es[es.length - 1];
    const users = es.map((e) => e.user_id).filter((x): x is string => !!x).sort();
    return {
      actor, user_id: users.length ? users[users.length - 1] : null, visitor_id: last.visitor_id, events: es.length,
      first_at: first.at, last_at: last.at, searches: es.filter((e) => isSearch(e, f)).length,
      country: last.country, device: last.device, source_class: first.source_class,
    };
  }).sort((a, b) => Date.parse(b.last_at) - Date.parse(a.last_at) || (a.actor < b.actor ? -1 : 1));
}

// ── insights (the parts the events table answers) ───────────────────────────
export function insights(rows: Row[], from: string, to: string, f: Filter) {
  const s = scope(rows, from, to, f).filter((e) => actorOf(e));
  const by = groupBy(s, (e) => actorOf(e)!);
  const per = [...by.values()].map((es) => {
    const first = [...es].sort(cmp)[0];
    return {
      source: first.source_class, country: first.country, searched: es.some((e) => isSearch(e, f)), applied: es.some((e) => e.name === "apply_click"),
      fitted: es.some((e) => e.name === "check_fit_scored"), saved: es.some((e) => e.name === "job_saved"),
    };
  });
  const conv = (key: (p: (typeof per)[number]) => string | null) => [...groupBy(per, (p) => key(p) ?? "(none)").entries()].map(([k, ps]) => ({
    key: k, actors: ps.length, searched: ps.filter((p) => p.searched).length, fitted: ps.filter((p) => p.fitted).length,
    saved: ps.filter((p) => p.saved).length, applied: ps.filter((p) => p.applied).length,
  }));
  const ttvs: number[] = [];
  for (const es of by.values()) {
    const first = Math.min(...es.map(T));
    const vals = es.filter((e) => e.name === "check_fit_scored" || e.name === "job_saved" || e.name === "apply_click").map(T);
    if (vals.length) ttvs.push((Math.min(...vals) - first) / 1000);
  }
  const med = percentileCont(0.5, ttvs), p90 = percentileCont(0.9, ttvs);
  const members = [...groupBy(rows.filter((e) => e.user_id), (e) => e.user_id!).values()].map((es) => ({ first: Math.min(...es.map(T)), last: Math.max(...es.map(T)) }));
  const tt = Date.parse(to), ff = Date.parse(from), D = 86_400_000;
  return {
    demand: [],
    conversion: { by_source: conv((p) => p.source), by_country: conv((p) => p.country) },
    time_to_value: { actors: by.size, reached: ttvs.length, median_minutes: med === null ? null : round(med / 60, 1), p90_minutes: p90 === null ? null : round(p90 / 60, 1) },
    lifecycle: {
      members: members.length, new: members.filter((m) => m.first >= ff && m.first < tt).length,
      active: members.filter((m) => m.last >= tt - 7 * D).length,
      quiet: members.filter((m) => m.last < tt - 7 * D && m.last >= tt - 14 * D).length,
      at_risk: members.filter((m) => m.last < tt - 14 * D && m.last >= tt - 30 * D).length,
      churned: members.filter((m) => m.last < tt - 30 * D).length,
    },
  };
}

// ── days: daily_series and series ───────────────────────────────────────────
const METRICS = ["events", "visitors", "members", "actors", "page_views", "searches", "clicks", "applies", "fits", "saves", "errors", "sign_ups"] as const;
function dayMetrics(es: Row[], f: Filter): Record<(typeof METRICS)[number], number> {
  const n = (p: (e: Row) => boolean) => es.filter(p).length;
  return {
    events: es.length, visitors: distinct(es.map((e) => e.visitor_id)), members: distinct(es.map((e) => e.user_id)), actors: distinct(es.map(actorOf)),
    page_views: n((e) => e.name === "page_view"), searches: n((e) => isSearch(e, f)), clicks: n((e) => e.name === "click"),
    applies: n((e) => e.name === "apply_click"), fits: n((e) => e.name === "check_fit_scored"), saves: n((e) => e.name === "job_saved"),
    errors: n((e) => e.name === "error" || e.name === "fetch_failed"), sign_ups: n((e) => e.name === "sign_up"),
  };
}
const daysScope = (rows: Row[], d1: string, d2: string, f: Filter) => scope(rows, midnightIn(tzOf(f), d1), midnightIn(tzOf(f), addDays(d2, 1)), f);

export function dailySeries(rows: Row[], d1: string, d2: string, f: Filter) {
  const tz = tzOf(f);
  return [...groupBy(daysScope(rows, d1, d2, f), (e) => dayIn(tz, T(e))).entries()].sort(([a], [b]) => a.localeCompare(b)).map(([day, es]) => {
    const m = dayMetrics(es, f);
    return { day, events: m.events, visitors: m.visitors, members: m.members, page_views: m.page_views, searches: m.searches };
  });
}

export function series(rows: Row[], from: string, to: string, f: Filter) {
  const tz = tzOf(f);
  const dFrom = dayIn(tz, Date.parse(from)), dTo = dayIn(tz, Date.parse(to) - 1);
  const n = daysBetween(dFrom, dTo) + 1;
  const pf = addDays(dFrom, -n), pt = addDays(dFrom, -1);
  const list = (a: string, b: string) => {
    const by = groupBy(daysScope(rows, a, b, f), (e) => dayIn(tz, T(e)));
    const out = [];
    for (let d = a; d <= b; d = addDays(d, 1)) out.push({ day: d, ...dayMetrics(by.get(d) ?? [], f) });
    return out;
  };
  const totals = dayMetrics(daysScope(rows, dFrom, dTo, f), f);
  const previous_totals = dayMetrics(daysScope(rows, pf, pt, f), f);
  const change: Record<string, number | null> = {};
  for (const k of METRICS) change[k] = previous_totals[k] === 0 ? null : round((totals[k] - previous_totals[k]) / previous_totals[k], 4);
  return { tz, from_day: dFrom, to_day: dTo, previous_from_day: pf, previous_to_day: pt, days: list(dFrom, dTo), previous_days: list(pf, pt), totals, previous_totals, change };
}

// ── cohorts by first-seen week ──────────────────────────────────────────────
export function cohorts(rows: Row[], from: string, to: string, f: Filter, weeks: number, now = Date.now()) {
  const tz = tzOf(f);
  const W = Math.min(Math.max(weeks, 1), 26);
  const ff = Date.parse(from), tt = Date.parse(to);
  const ev = scope(rows, ff, tt + 7 * (W + 1) * 86_400_000, f).filter((e) => actorOf(e));
  const cand = new Set(ev.filter((e) => T(e) < tt).map((e) => actorOf(e)!));
  const firstEver = new Map<string, number>();
  for (const e of rows) { const a = actorOf(e); if (a && cand.has(a)) firstEver.set(a, Math.min(firstEver.get(a) ?? Infinity, T(e))); }
  const co = new Map<string, string>();
  for (const [a, t] of firstEver) if (t >= ff && t < tt) co.set(a, weekStart(tz, t));
  const act = new Map<string, Set<string>>();
  for (const e of ev) {
    const a = actorOf(e)!;
    const c = co.get(a);
    if (!c) continue;
    const k = `${c}|${Math.trunc(daysBetween(c, weekStart(tz, T(e))) / 7)}`;
    if (!act.has(k)) act.set(k, new Set());
    act.get(k)!.add(a);
  }
  const sizes = groupBy([...co.entries()], ([, c]) => c);
  return {
    tz, weeks: W,
    cohorts: [...sizes.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([cohort, xs]) => ({
      cohort, size: xs.length,
      retention: Array.from({ length: W + 1 }, (_, w) => ({ week: w, active: act.get(`${cohort}|${w}`)?.size ?? 0, complete: midnightIn(tz, addDays(cohort, 7 * (w + 1))) <= now })),
    })),
  };
}

// ── zero searches ───────────────────────────────────────────────────────────
export function zeroSearches(rows: Row[], from: string, to: string, f: Filter) {
  const s = scope(rows, from, to, f);
  const srch = s.filter((e) => isSearch(e, f) && ["0", ""].includes(txt(e.props.offset) ?? "0"));
  const z = srch.filter((e) => txt(e.props.results) === "0");
  const bySession = groupBy(rows.filter((e) => e.session_id), (e) => e.session_id!);
  for (const es of bySession.values()) es.sort(cmp);
  const cl = z.map((e) => {
    const next = e.session_id ? (bySession.get(e.session_id) ?? []).find((x) => cmp(x, e) > 0 && !passive(x.name) && !(x.name === "board_search" && e.search_id && x.search_id === e.search_id)) : undefined;
    const nn = next?.name ?? null;
    const outcome = nn === null ? "ended" : nn === "board_search" ? "searched_again"
      : ["result_click", "job_detail_view", "apply_click", "job_saved"].includes(nn) || nn.startsWith("check_fit") ? "opened_a_job"
      : ["filter_set", "filter_removed", "search_suggestion", "search_input"].includes(nn) ? "changed_the_search"
      : nn === "page_view" ? "went_to_another_page" : "other";
    return { q: lowerTrim(e.props.q), location: lowerTrim(e.props.location), actor: actorOf(e), next_name: nn, next_q: next ? lowerTrim(next.props.q) : null, next_results: next ? txt(next.props.results) : null, outcome };
  });
  const count = <X,>(xs: X[], key: (x: X) => string) => [...groupBy(xs, key).entries()].map(([k, g]) => [k, g] as const);
  return {
    searches: srch.length, zero: z.length, zero_share: srch.length ? round(z.length / srch.length, 4) : null,
    actors: distinct(cl.map((c) => c.actor)),
    outcomes: count(cl, (c) => c.outcome).map(([outcome, g]) => ({ outcome, n: g.length })),
    next_events: count(cl, (c) => c.next_name ?? "(none)").map(([name, g]) => ({ name, n: g.length })),
    terms: count(cl, (c) => JSON.stringify([c.q, c.location])).map(([k, g]) => {
      const [q, location] = JSON.parse(k);
      return { q, location, n: g.length, actors: distinct(g.map((c) => c.actor)), searched_again: g.filter((c) => c.outcome === "searched_again").length,
        opened_a_job: g.filter((c) => c.outcome === "opened_a_job").length, ended: g.filter((c) => c.outcome === "ended").length };
    }),
    refinements: count(cl.filter((c) => c.outcome === "searched_again"), (c) => JSON.stringify([c.q, c.next_q])).map(([k, g]) => {
      const [q, next_q] = JSON.parse(k);
      return { q, next_q, n: g.length, next_zero: g.filter((c) => c.next_results === "0").length };
    }),
  };
}

// ── entry and exit pages, bounce ────────────────────────────────────────────
export function pages(rows: Row[], from: string, to: string, f: Filter) {
  const s = scope(rows, from, to, f).filter((e) => e.session_id);
  const sessions = [...groupBy(s, (e) => e.session_id!).values()].map((es) => {
    const pv = es.filter((e) => e.name === "page_view").sort(cmp);
    const acts = es.filter((e) => e.name !== "page_view" && !passive(e.name)).length;
    return { pv, bounced: pv.length === 1 && acts === 0 };
  }).filter((x) => x.pv.length > 0);
  const r = (e: Row) => e.route ?? "(none)";
  const bounces = sessions.filter((x) => x.bounced).length;
  const entries = [...groupBy(sessions, (x) => r(x.pv[0])).entries()].map(([route, g]) => ({
    route, sessions: g.length, bounces: g.filter((x) => x.bounced).length, bounce_rate: round(g.filter((x) => x.bounced).length / g.length, 4) }));
  const views = groupBy(sessions.flatMap((x) => x.pv), r);
  const exits = [...groupBy(sessions, (x) => r(x.pv[x.pv.length - 1])).entries()].map(([route, g]) => ({
    route, sessions: g.length, views: views.get(route)!.length, exit_rate: round(g.length / views.get(route)!.length, 4) }));
  const pagesOut = [...views.entries()].map(([route, es]) => ({
    route, views: es.length, sessions: distinct(es.map((e) => e.session_id)),
    entries: sessions.filter((x) => r(x.pv[0]) === route).length, exits: sessions.filter((x) => r(x.pv[x.pv.length - 1]) === route).length }));
  return { sessions: sessions.length, bounces, bounce_rate: sessions.length ? round(bounces / sessions.length, 4) : null, entries, exits, pages: pagesOut };
}

// ── session length ──────────────────────────────────────────────────────────
export const BUCKETS: Array<[string, number, number | null]> = [["under 1s", 0, 1], ["1-10s", 1, 10], ["10-30s", 10, 30], ["30-60s", 30, 60], ["1-3m", 60, 180], ["3-10m", 180, 600], ["10-30m", 600, 1800], ["30m+", 1800, null]];
export function sessionLengths(rows: Row[], from: string, to: string, f: Filter) {
  const per = [...groupBy(scope(rows, from, to, f).filter((e) => e.session_id), (e) => e.session_id!).values()].map((es) => ({
    dur: (Math.max(...es.map(T)) - Math.min(...es.map(T))) / 1000, events: es.length, pages: es.filter((e) => e.name === "page_view").length }));
  const durs = per.map((p) => p.dur);
  return {
    sessions: per.length, median_s: percentileCont(0.5, durs), p90_s: percentileCont(0.9, durs),
    mean_s: per.length ? durs.reduce((a, b) => a + b, 0) / per.length : null,
    buckets: BUCKETS.map(([bucket, lo, hi]) => ({ bucket, lo_s: lo, hi_s: hi, sessions: per.filter((p) => p.dur >= lo && (hi === null || p.dur < hi)).length })),
    pages_per_session: [...groupBy(per, (p) => Math.min(p.pages, 10)).entries()].map(([pg, g]) => ({ pages: pg, sessions: g.length })).sort((a, b) => a.pages - b.pages),
    events_per_session_median: percentileCont(0.5, per.map((p) => p.events)),
  };
}

// ── conversion by first touch ───────────────────────────────────────────────
export const CONV_DIMS = ["source_class", "country", "device", "landing", "utm_source", "utm_medium", "utm_campaign", "referrer", "browser", "os", "language"] as const;
export function conversion(rows: Row[], from: string, to: string, f: Filter, dim: (typeof CONV_DIMS)[number]) {
  const s = scope(rows, from, to, f).filter((e) => actorOf(e));
  const per = [...groupBy(s, (e) => actorOf(e)!).values()].map((es) => {
    const first = [...es].sort(cmp)[0];
    const key = dim === "landing" ? first.route : (first as unknown as Record<string, string | null>)[dim];
    return { key, searched: es.some((e) => isSearch(e, f)), opened: es.some((e) => e.name === "result_click" || e.name === "job_detail_view"),
      fitted: es.some((e) => e.name === "check_fit_scored"), saved: es.some((e) => e.name === "job_saved"),
      applied: es.some((e) => e.name === "apply_click"), signed_up: es.some((e) => e.name === "sign_up") };
  });
  return {
    dim,
    rows: [...groupBy(per, (p) => p.key ?? "(none)").entries()].map(([key, g]) => {
      const c = (k: "searched" | "opened" | "fitted" | "saved" | "applied" | "signed_up") => g.filter((p) => p[k]).length;
      return { key, actors: g.length, searched: c("searched"), opened: c("opened"), fitted: c("fitted"), saved: c("saved"), applied: c("applied"),
        signed_up: c("signed_up"), apply_rate: round(c("applied") / g.length, 4), sign_up_rate: round(c("signed_up") / g.length, 4) };
    }),
  };
}

// ── journeys before a sign-up ───────────────────────────────────────────────
export function journeys(rows: Row[], from: string, to: string, f: Filter) {
  const conv = [...groupBy(scope(rows, from, to, f).filter((e) => e.name === "sign_up" && actorOf(e)), (e) => actorOf(e)!).entries()]
    .map(([actor, es]) => ({ actor, e: [...es].sort(cmp)[0] }));
  const allBefore: Array<{ actor: string; e: Row }> = [];
  const per = conv.map(({ actor, e: c }) => {
    const before = rows.filter((e) => (c.user_id ? e.user_id === c.user_id : e.visitor_id === c.visitor_id && e.user_id === null) && T(e) < T(c)).sort(cmp);
    for (const e of before) allBefore.push({ actor, e });
    const first = before[0];
    const steps = before.filter((e) => !passive(e.name)).slice(-12).map((e) => ({ name: e.name, route: e.route, at: e.at }));
    return {
      actor, user_id: c.user_id, visitor_id: c.visitor_id, at: c.at, first_at: first?.at ?? null,
      minutes_to: first ? round((T(c) - T(first)) / 60_000, 1) : null,
      events_before: before.length, sessions_before: distinct(before.map((e) => e.session_id)), searches_before: before.filter(isSearchDefault).length,
      first_source: first?.source_class ?? null, first_route: first?.route ?? null, first_referrer: first?.referrer ?? null, last_steps: steps,
    };
  });
  const mins = per.filter((p) => p.first_at).map((p) => (Date.parse(p.at) - Date.parse(p.first_at!)) / 1000);
  const medMin = percentileCont(0.5, mins);
  return {
    kind: "sign_up", converters: per.length,
    median_minutes: medMin === null ? null : round(medMin / 60, 1),
    median_sessions: percentileCont(0.5, per.map((p) => p.sessions_before)),
    by_source: [...groupBy(per, (p) => p.first_source ?? "(none)").entries()].map(([key, g]) => ({ key, n: g.length })),
    by_landing: [...groupBy(per, (p) => p.first_route ?? "(none)").entries()].map(([key, g]) => ({ key, n: g.length })),
    common_steps: [...groupBy(allBefore.filter((x) => !passive(x.e.name)), (x) => x.e.name).entries()].map(([name, g]) => ({ name, actors: distinct(g.map((x) => x.actor)) })),
    journeys: per.sort((a, b) => Date.parse(b.at) - Date.parse(a.at) || (a.actor < b.actor ? -1 : 1)),
  };
}

// ── raw and the rollup check ────────────────────────────────────────────────
export function raw(rows: Row[], from: string, to: string, f: Filter, name: string | null) {
  return scope(rows, from, to, f).filter((e) => !name || e.name === name).sort((a, b) => T(b) - T(a));
}
export function rawOfOwnerDay(rows: Row[], day: string) {
  return rows.filter((e) => dayIn(OWNER_TZ, T(e)) === day).length;
}

// ── sessions: one row per visit ─────────────────────────────────────────────
export function sessions(rows: Row[], from: string, to: string, f: Filter, limit = 1000) {
  const s = scope(rows, from, to, f).filter((e) => e.session_id);
  const per = [...groupBy(s, (e) => e.session_id!).entries()].map(([session_id, es]) => {
    es.sort(cmp);
    const first = es[0];
    const pv = es.filter((e) => e.name === "page_view");
    const acts = es.filter((e) => e.name !== "page_view" && !passive(e.name)).length;
    const users = es.map((e) => e.user_id).filter((x): x is string => !!x).sort();
    const end = Math.max(...es.map(T));
    return {
      session_id, actor: actorOf(first), visitor_id: first.visitor_id, user_id: users.length ? users[users.length - 1] : null,
      started_at: first.at, ended_at: new Date(end).toISOString(), duration_s: (end - T(first)) / 1000,
      events: es.length, pages: pv.length, entry: pv.length ? pv[0].route ?? "(none)" : null, exit: pv.length ? pv[pv.length - 1].route ?? "(none)" : null,
      bounced: pv.length === 1 && acts === 0, source_class: first.source_class, device: first.device, country: first.country,
    };
  });
  const withPv = per.filter((p) => p.pages > 0).length;
  const bounces = per.filter((p) => p.bounced).length;
  const by = (k: (p: (typeof per)[number]) => string | null) => [...groupBy(per, (p) => k(p) ?? "(none)").entries()].map(([key, g]) => ({
    key, sessions: g.length, bounces: g.filter((p) => p.bounced).length, median_s: percentileCont(0.5, g.map((p) => p.duration_s)) }));
  return {
    sessions: per.length, with_page_view: withPv, bounces, bounce_rate: withPv ? round(bounces / withPv, 4) : null,
    by_source: by((p) => p.source_class), by_device: by((p) => p.device), distribution: sessionLengths(rows, from, to, f),
    list: per.sort((a, b) => Date.parse(b.started_at) - Date.parse(a.started_at) || (a.session_id < b.session_id ? -1 : 1)).slice(0, limit),
  };
}
