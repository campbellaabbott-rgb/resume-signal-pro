// analytics-dashboard: the owner's reader for /admin/analytics.
//
// The same door as every other owner dashboard: the x-admin-key header must
// be the owner's admin password or admin key (adminKeyAccepted in
// ../_shared/admin-key.ts, passed in by ./index.ts so this file has no Deno
// import and the tests drive it). Then, and only then, it calls the
// analytics_* readers with the service role; a view not named in VIEWS is
// refused before anything is called, and every argument is bounded here.
export const FN_BUILD = "analytics-dashboard.2026-12-27.1";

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

export const VIEWS = ["all", "overview", "top", "funnel", "retention", "searches", "paths", "frustration", "health", "agents", "actors", "timeline", "existing", "insights", "live", "lookup", "raw", "quality", "rollup_check"] as const;
export type View = (typeof VIEWS)[number];
export const DIMS = ["route", "element", "name", "referrer", "source_class", "utm_source", "utm_medium", "utm_campaign", "country", "device", "browser", "os", "language", "timezone", "screen", "target_id", "landing"] as const;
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
  if (typeof r.tz === "string" && /^[A-Za-z_]+(\/[A-Za-z0-9_+-]+){0,2}$/.test(r.tz)) out.tz = r.tz;
  return out;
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
          call("analytics_daily_series", { p_from: range.from.slice(0, 10), p_to: range.to.slice(0, 10), p_filter: filter }),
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
        ];
        // Compare: the same overview for the period just before this one.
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
