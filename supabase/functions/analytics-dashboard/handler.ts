// analytics-dashboard: the owner's reader for /admin/analytics.
//
// The same door as every other owner dashboard: the x-admin-key header must
// be the owner's admin password or admin key (adminKeyAccepted in
// ../_shared/admin-key.ts, passed in by ./index.ts so this file has no Deno
// import and the tests drive it). Then, and only then, it calls the
// analytics_* readers with the service role; a view not named in VIEWS is
// refused before anything is called, and every argument is bounded here.
// 2026-12-28.1: v2 readers (series, cohorts, zero_searches, pages, session_lengths,
// sessions, conversion, journeys, freshness, raw_page); the overview's rollup
// trend asks for the filter zone's days the range touches (A-13).
// 2026-12-29.1: capture (sent against stored: loss %, refused batches by reason, lag), in "all" too.
// 2026-12-29.2: search_callers "all" passes through (round 3: searches are people's by default).
// 2026-12-30.1: outcomes (round 6: each outcome the dashboard shows against its own table), asked for
// on its own by the Data quality panel, not in "all".
// 2026-12-31.1: get_found (get-found round 41: visits by where they came from and the page they landed on,
// and per page family visits -> alert sign-ups -> confirmed, shares, apply clicks), asked for on its own by
// the Sources section's panel and by scripts/get-found-weekly-report.mjs, not in "all".
// 2026-12-31.2: get_found_week (get-found round 43: the 7 days to `to` against the 7 before, per source group
// and per landing family, a percent only on a base of 20 or more, and the referring hosts new this week),
// asked for on its own by the Sources section and by the weekly report, not in "all".
export const FN_BUILD = "analytics-dashboard.2026-12-31.2";

export const corsHeaders: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Max-Age": "7200",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-admin-key",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Expose-Headers": "x-fn-build",
  "x-fn-build": FN_BUILD,
};

export type RpcResult = { data: unknown; error: { message: string } | null };
export interface Deps {
  /** 5 wrong tries from one address in 15 minutes refuse it (_shared/admin-key.ts). */
  refused?: (req: Request, presented: string) => Promise<{ status: number; error: string } | null>;
  accepted: (presented: string) => boolean;
  rpc: (fn: string, args: Record<string, unknown>) => Promise<RpcResult>;
  now?: () => number;
}

export const VIEWS = ["all", "overview", "top", "funnel", "retention", "searches", "paths", "frustration", "health", "agents", "actors", "timeline", "existing", "insights", "live", "lookup", "raw", "quality", "rollup_check",
  "series", "cohorts", "zero_searches", "pages", "session_lengths", "sessions", "conversion", "journeys", "freshness", "raw_page", "capture", "outcomes", "get_found", "get_found_week"] as const;
export type View = (typeof VIEWS)[number];
export const DIMS = ["route", "element", "name", "referrer", "source_class", "utm_source", "utm_medium", "utm_campaign", "country", "device", "browser", "os", "language", "timezone", "screen", "target_id", "landing"] as const;
export const CONVERSION_DIMS = ["source_class", "country", "device", "landing", "utm_source", "utm_medium", "utm_campaign", "referrer", "browser", "os", "language"] as const;
export const DEFAULT_FUNNEL = ["page_view", "board_search", "result_click", "check_fit_scored", "apply_click"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STEP = /^([a-z][a-z0-9_.:-]{0,63}(\|[^|]{1,120})?|tracker:(interviewing|offer))$/;
const MAX_RANGE_MS = 400 * 86_400_000;

const json = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify({ ...body, build: FN_BUILD }), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

export interface Range { from: string; to: string }

export function rangeOf(from: unknown, to: unknown, now: number): Range | null {
  const t = typeof to === "string" && !Number.isNaN(Date.parse(to)) ? Date.parse(to) : now;
  const f = typeof from === "string" && !Number.isNaN(Date.parse(from)) ? Date.parse(from) : t - 7 * 86_400_000;
  if (f >= t || t - f > MAX_RANGE_MS) return null;
  return { from: new Date(f).toISOString(), to: new Date(t).toISOString() };
}

export function filterOf(raw: unknown): Record<string, unknown> {
  const out: Record<string, unknown> = { humans_only: true };
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  const r = raw as Record<string, unknown>;
  for (const k of ["source", "country", "device"]) {
    if (typeof r[k] === "string" && /^[A-Za-z_-]{1,16}$/.test(r[k] as string)) out[k] = r[k];
  }
  if (r.signed_in === "yes" || r.signed_in === "no") out.signed_in = r.signed_in;
  if (r.humans_only === false) out.humans_only = false;
  if (r.all_searches === true) out.all_searches = true;
  if (r.search_callers === "all") out.search_callers = "all";
  if (typeof r.tz === "string" && /^[A-Za-z_]+(\/[A-Za-z0-9_+-]+){0,2}$/.test(r.tz)) out.tz = r.tz;
  return out;
}

/** The calendar day an instant falls on in a zone (the zone the filter names, else the owner's). */
export function dayIn(tz: string, at: number): string {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(at));
    const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
    return `${get("year")}-${get("month")}-${get("day")}`;
  } catch {
    return dayIn("America/New_York", at);
  }
}

/** The days a range touches in the zone: the first instant's day to the last instant's (an end at midnight is not a day). */
export function daysOf(range: Range, filter: Record<string, unknown>): { from: string; to: string } {
  const tz = typeof filter.tz === "string" ? filter.tz : "America/New_York";
  return { from: dayIn(tz, Date.parse(range.from)), to: dayIn(tz, Date.parse(range.to) - 1) };
}

export function makeHandler(deps: Deps) {
  const now = () => (deps.now ? deps.now() : Date.now());
  const call = async (fn: string, args: Record<string, unknown>) => {
    const { data, error } = await deps.rpc(fn, args);
    if (error) throw new Error(`${fn}: ${error.message}`);
    return data;
  };

  async function view(v: View, range: Range, filter: Record<string, unknown>, a: Record<string, unknown>): Promise<unknown> {
    const base = { p_from: range.from, p_to: range.to, p_filter: filter };
    const limit = typeof a.limit === "number" && a.limit >= 1 && a.limit <= 500 ? Math.trunc(a.limit) : 50;
    switch (v) {
      case "overview": {
        const [o, series] = await Promise.all([
          call("analytics_overview", base),
          call("analytics_daily_series", { p_from: daysOf(range, filter).from, p_to: daysOf(range, filter).to, p_filter: filter }),
        ]);
        return { ...(o as Record<string, unknown>), rollup: series };
      }
      case "top": {
        const dim = typeof a.dim === "string" && (DIMS as readonly string[]).includes(a.dim) ? a.dim : null;
        if (!dim) throw new RangeError("dim must be one of " + DIMS.join(", "));
        const name = typeof a.name === "string" && /^[a-z][a-z0-9_.:-]{0,63}$/.test(a.name) ? a.name : null;
        return call("analytics_top", { p_dim: dim, ...base, p_name: name, p_limit: limit });
      }
      case "funnel": {
        const steps = Array.isArray(a.steps) ? a.steps : DEFAULT_FUNNEL;
        if (steps.length < 2 || steps.length > 5 || !steps.every((s) => typeof s === "string" && STEP.test(s))) {
          throw new RangeError("a funnel is two to five event names (name, name|element, tracker:interviewing, tracker:offer)");
        }
        return call("analytics_funnel", { p_steps: steps, ...base });
      }
      case "retention": {
        const weeks = typeof a.weeks === "number" && a.weeks >= 1 && a.weeks <= 26 ? Math.trunc(a.weeks) : 8;
        return call("analytics_retention", { ...base, p_weeks: weeks });
      }
      case "searches": return call("analytics_searches", { ...base, p_limit: limit });
      case "paths": return call("analytics_paths", { ...base, p_limit: limit });
      case "frustration": return call("analytics_frustration", { ...base, p_limit: limit });
      case "health": return call("analytics_health", { ...base, p_limit: limit });
      case "agents": return call("analytics_agents", { p_from: range.from, p_to: range.to });
      case "actors": return call("analytics_actors", { ...base, p_limit: Math.max(limit, 100) });
      case "timeline": {
        const visitor = typeof a.visitor === "string" && UUID.test(a.visitor) ? a.visitor : null;
        const user = typeof a.user === "string" && UUID.test(a.user) ? a.user : null;
        if (!visitor && !user) throw new RangeError("timeline needs a visitor or a user id");
        return call("analytics_timeline", { p_visitor: visitor, p_user: user, p_limit: 1000 });
      }
      case "existing": return call("analytics_existing", { p_from: range.from, p_to: range.to });
      case "insights": return call("analytics_insights", base);
      case "live": {
        const minutes = typeof a.minutes === "number" && a.minutes >= 1 && a.minutes <= 240 ? Math.trunc(a.minutes) : 30;
        return call("analytics_live", { p_minutes: minutes, p_limit: 200 });
      }
      case "lookup": {
        const q = typeof a.q === "string" ? a.q.trim().slice(0, 200) : "";
        if (!q) throw new RangeError("lookup needs q: an email, a member or visitor id, or a job id");
        return call("analytics_lookup", { p_query: q });
      }
      case "raw": {
        const name = typeof a.name === "string" && /^[a-z][a-z0-9_.:-]{0,63}$/.test(a.name) ? a.name : null;
        const before = typeof a.before === "string" && !Number.isNaN(Date.parse(a.before)) ? new Date(Date.parse(a.before)).toISOString() : null;
        return call("analytics_raw", { ...base, p_name: name, p_before: before, p_limit: Math.min(limit * 4, 1000) });
      }
      case "quality": return call("analytics_quality", { p_from: range.from, p_to: range.to });
      case "series": return call("analytics_series", base);
      case "cohorts": {
        const weeks = typeof a.weeks === "number" && a.weeks >= 1 && a.weeks <= 26 ? Math.trunc(a.weeks) : 8;
        return call("analytics_cohorts", { ...base, p_weeks: weeks });
      }
      case "zero_searches": return call("analytics_zero_searches", { ...base, p_limit: limit });
      case "pages": return call("analytics_pages", { ...base, p_limit: limit });
      case "session_lengths": return call("analytics_session_lengths", base);
      case "sessions": return call("analytics_sessions", { ...base, p_limit: typeof a.limit === "number" && a.limit >= 1 && a.limit <= 1000 ? Math.trunc(a.limit) : 100 });
      case "conversion": {
        const dim = typeof a.dim === "string" && (CONVERSION_DIMS as readonly string[]).includes(a.dim) ? a.dim : a.dim === undefined ? "source_class" : null;
        if (!dim) throw new RangeError("dim must be one of " + CONVERSION_DIMS.join(", "));
        return call("analytics_conversion", { ...base, p_dim: dim, p_limit: limit });
      }
      case "journeys": {
        const kind = a.kind === undefined ? "sign_up" : a.kind === "sign_up" || a.kind === "checkout" ? a.kind : null;
        if (!kind) throw new RangeError("kind must be sign_up or checkout");
        return call("analytics_journeys", { ...base, p_kind: kind, p_limit: limit });
      }
      case "freshness": return call("analytics_freshness", {});
      case "capture": return call("analytics_capture", { p_from: range.from, p_to: range.to });
      case "outcomes": return call("analytics_outcomes_reconcile", { p_from: range.from, p_to: range.to });
      case "get_found": {
        // Its own windows are 7 and 28 days; 92 bounds a hand-made call (the reader reads every visit of the range).
        if (Date.parse(range.to) - Date.parse(range.from) > 92 * 86_400_000) throw new RangeError("get_found reads at most 92 days");
        return call("analytics_get_found", { ...base, p_limit: limit });
      }
      // Its windows are fixed: the 7 days to the range's end and the 7 before them (the range's start is not read).
      case "get_found_week": return call("analytics_get_found_week", { p_to: range.to, p_filter: filter });
      case "raw_page": {
        const name = typeof a.name === "string" && /^[a-z][a-z0-9_.:-]{0,63}$/.test(a.name) ? a.name : null;
        const beforeAt = typeof a.before_at === "string" && !Number.isNaN(Date.parse(a.before_at)) ? a.before_at : null;
        const beforeId = typeof a.before_id === "string" && UUID.test(a.before_id) ? a.before_id.toLowerCase() : null;
        if (beforeId && !beforeAt) throw new RangeError("before_id needs before_at");
        return call("analytics_raw_page", { ...base, p_name: name, p_before_at: beforeAt, p_before_id: beforeId, p_limit: Math.min(limit * 4, 1000) });
      }
      case "rollup_check": {
        const day = typeof a.day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(a.day) ? a.day : new Date(now() - 86_400_000).toISOString().slice(0, 10);
        return call("analytics_rollup_check", { p_day: day });
      }
      case "all": {
        const parts: Array<[string, View, Record<string, unknown>]> = [
          ["overview", "overview", {}],
          ["routes", "top", { dim: "route", name: "page_view" }],
          ["elements", "top", { dim: "element", name: "click" }],
          ["sources", "top", { dim: "source_class" }],
          ["referrers", "top", { dim: "referrer", name: "session_start" }],
          ["campaigns", "top", { dim: "utm_campaign", name: "session_start" }],
          ["landings", "top", { dim: "landing" }],
          ["countries", "top", { dim: "country" }],
          ["devices", "top", { dim: "device" }],
          ["browsers", "top", { dim: "browser" }],
          ["events", "top", { dim: "name" }],
          ["searches", "searches", {}],
          ["funnel", "funnel", {}],
          ["retention", "retention", {}],
          ["paths", "paths", {}],
          ["frustration", "frustration", {}],
          ["health", "health", {}],
          ["agents", "agents", {}],
          ["actors", "actors", {}],
          ["existing", "existing", {}],
          ["insights", "insights", {}],
          ["quality", "quality", {}],
          ["series", "series", {}],
          ["sessions", "sessions", {}],
          ["pages", "pages", {}],
          ["zero_searches", "zero_searches", {}],
          ["cohorts", "cohorts", {}],
          ["conversion", "conversion", {}],
          ["freshness", "freshness", {}],
          ["capture", "capture", {}],
        ];
        // Compare: the same overview for the window of the same length just
        // before this one, cut at the same time of day (not midnight-aligned:
        // "series" carries the owner-day comparison, previous_days).
        const span = Date.parse(range.to) - Date.parse(range.from);
        const prev: Range = { from: new Date(Date.parse(range.from) - span).toISOString(), to: range.from };
        const settled = await Promise.allSettled([
          ...parts.map(([, pv, pa]) => view(pv, range, filter, pa)),
          view("overview", prev, filter, {}),
          view("existing", prev, filter, {}),
        ]);
        parts.push(["previous", "overview", {}], ["previous_existing", "existing", {}]);
        const data: Record<string, unknown> = {};
        const errors: Record<string, string> = {};
        settled.forEach((s, i) => {
          const key = parts[i][0];
          if (s.status === "fulfilled") data[key] = s.value;
          else errors[key] = s.reason instanceof Error ? s.reason.message : String(s.reason);
        });
        return { ...data, errors };
      }
    }
  }

  return async function handle(req: Request): Promise<Response> {
    if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
    if (req.method !== "POST") return json(405, { error: "POST only" });
    const presented = req.headers.get("x-admin-key") ?? "";
    const refusal = deps.refused ? await deps.refused(req, presented) : null;
    if (refusal) return json(refusal.status, { error: refusal.error });
    if (!deps.accepted(presented)) return json(401, { error: "Unauthorized" });
    let body: Record<string, unknown>;
    try {
      const b = await req.json();
      if (!b || typeof b !== "object" || Array.isArray(b)) throw new Error();
      body = b as Record<string, unknown>;
    } catch {
      return json(400, { error: "body must be a JSON object: {view, from, to, filter, args}" });
    }
    const v = typeof body.view === "string" && (VIEWS as readonly string[]).includes(body.view) ? (body.view as View) : null;
    if (!v) return json(400, { error: `view must be one of ${VIEWS.join(", ")}` });
    const range = rangeOf(body.from, body.to, now());
    if (!range) return json(400, { error: "from must be before to, at most 400 days apart" });
    const args = body.args && typeof body.args === "object" && !Array.isArray(body.args) ? (body.args as Record<string, unknown>) : {};
    try {
      const data = await view(v, range, filterOf(body.filter), args);
      return json(200, { view: v, range, data });
    } catch (e) {
      if (e instanceof RangeError) return json(400, { error: e.message });
      console.error(`[ANALYTICS-DASHBOARD] ${v} failed: ${e instanceof Error ? e.message : e}`);
      return json(502, { error: e instanceof Error ? e.message : "reader failed" });
    }
  };
}
