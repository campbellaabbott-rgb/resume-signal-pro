/**
 * One "all" answer with numbers no two cards share, so a test that finds a
 * number on the page knows which row it came from; the comparison period's
 * own overview and existing answers; and a renderer that shows the address
 * the page wrote (filters, drill, who) beside it.
 */
import { vi } from "vitest";
import { render } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";
import { Dashboard } from "@/pages/admin/UserAnalytics";
import { DashboardError, type Invoke, type Row } from "@/pages/admin/analytics/api";

export const NOW_MS = Date.parse("2026-12-27T15:00:00Z"); // 10:00 AM in New York
export const NOW = () => NOW_MS;
const d = (n: number) => `2026-12-${String(n).padStart(2, "0")}`;

/** Five of the seven New York days hold rows; Dec 23 and Dec 26 hold none. */
export const DAILY = [
  { day: d(21), events: 101, actors: 11, members: 1, page_views: 41, searches: 21, fits: 3, saves: 2, applies: 1, errors: 1 },
  { day: d(22), events: 102, actors: 12, members: 2, page_views: 42, searches: 22, fits: 4, saves: 2, applies: 2, errors: 0 },
  { day: d(24), events: 104, actors: 14, members: 1, page_views: 44, searches: 24, fits: 5, saves: 3, applies: 3, errors: 2 },
  { day: d(25), events: 105, actors: 15, members: 3, page_views: 45, searches: 25, fits: 6, saves: 4, applies: 4, errors: 0 },
  { day: d(27), events: 107, actors: 17, members: 2, page_views: 47, searches: 27, fits: 7, saves: 5, applies: 5, errors: 3 },
];
const total = (k: keyof (typeof DAILY)[number]) => DAILY.reduce((a, r) => a + Number(r[k]), 0);

export const OVERVIEW: Row = {
  events: total("events"), actors: 61, members: 7, visitors: 64, sessions: 83, page_views: total("page_views"), searches: total("searches"),
  clicks: 300, errors: total("errors"), sign_ups: 3, fits: total("fits"), saves: total("saves"), applies: total("applies"), tz: "America/New_York", daily: DAILY,
};
export const PREV_OVERVIEW: Row = { events: 400, actors: 50, members: 7, sessions: 0, page_views: 200, searches: 100, fits: 30, saves: 20, applies: 10, errors: 12, daily: [] };
export const PREV_EXISTING: Row = { sign_ups: { in_range: 4, total: 480, daily: [] }, server_errors: [{ n: 1 }], tracker: [] };

export const ALL: Row = {
  overview: OVERVIEW,
  previous: { actors: 999 }, // the server's own previous part: never used while the page reads its own
  existing: {
    ab_events: [{ test_name: "conversion_funnel", variant: "a", event_type: "view", events: 51, visitors: 43 }],
    checkout_starts: [{ product_type: "pro", origin_path: "/pricing", starts: 4, visitors: 4, amount_cents: 18000 }],
    server_errors: [{ function_name: "job-board", error_type: "timeout", error_code: "E1", http_status: 504, n: 2, last_at: "2026-12-26T15:00:00Z" }, { function_name: "scan", error_type: "x", error_code: "E2", http_status: 500, n: 3, last_at: "2026-12-26T16:00:00Z" }],
    scans: [], board_clicks: [], board_misses: [{ q: "zookeeper", location: "boise", src: "web", n: 4 }],
    tracker: [{ status: "interviewing", rows: 5, members: 4, added_in_range: 2 }, { status: "offer", rows: 2, members: 1, added_in_range: 1 }, { status: "saved", rows: 40, members: 9, added_in_range: 9 }],
    saved_searches: { created: 3, total: 20, members: 9 }, email_alerts: [],
    sign_ups: { total: 500, in_range: 9, daily: [{ day: d(22), n: 4 }, { day: d(26), n: 5 }] },
  },
  searches: {
    site: { searches: 210, with_click: 90, with_apply: 18, terms: [{ q: "nurse", searches: 40, zero: 1, clicks: 20, fits: 6, saves: 4, applies: 5 }, { q: "welder", searches: 8, zero: 8, clicks: 12, fits: 0, saves: 0, applies: 0 }], positions: [{ position: 1, clicks: 30 }], suggestions: [{ suggestion: "select:Sort", n: 9 }] },
    board: { total: 2400, top_terms: [{ q: "nurse", n: 300, zero: 0 }], zero_terms: [{ q: "zookeeper", location: "boise", n: 7 }], places: [{ location: "boston", n: 50 }], callers: [{ caller: "site", n: 2000 }, { caller: "mcp", n: 400 }],
      agent_terms: [{ caller: "mcp", q: "nurse", location: "", n: 33 }], trend: [{ day: d(21), n: 300, zero: 3 }, { day: d(27), n: 200, zero: 1 }] },
  },
  funnel: [{ step_no: 1, step: "page_view", actors: 200 }, { step_no: 2, step: "board_search", actors: 50 }, { step_no: 3, step: "apply_click", actors: 5 }],
  retention: [{ cohort: d(14), size: 10, week: 0, active: 10 }, { cohort: d(14), size: 10, week: 1, active: 4 }],
  insights: { demand: [{ q: "welder", searches: 30, supply: 2, zero: 3, demand_per_job: 15 }], conversion: { by_source: [{ key: "organic", actors: 40, searched: 20, fitted: 5, saved: 4, applied: 3 }], by_country: [] },
    time_to_value: { actors: 61, reached: 12, median_minutes: 4.5, p90_minutes: 31 }, lifecycle: { members: 20, new: 3, active: 8, quiet: 4, at_risk: 3, churned: 5 } },
  sources: [{ key: "organic", actors: 40, events: 400 }, { key: "ai", actors: 30, events: 200 }], countries: [{ key: "US", actors: 50, events: 500 }], referrers: [], campaigns: [],
  landings: [{ key: "/jobs", actors: 33, events: 34 }], devices: [{ key: "desktop", actors: 45, events: 600 }], browsers: [],
  routes: [{ key: "/jobs", actors: 44, events: 222 }, { key: "/", actors: 30, events: 80 }], elements: [{ key: "/jobs · button:Save", actors: 9, events: 19 }, { key: "/ · link:Jobs", actors: 5, events: 6 }],
  events: [{ key: "page_view", actors: 60, events: 400 }],
  paths: { moves: [{ from: "/", to: "/jobs", n: 41 }, { from: "/jobs", to: "/pricing", n: 6 }], exits: [{ route: "/jobs", n: 29 }] },
  frustration: [{ kind: "rage_click", route: "/jobs", element: "button:Search", events: 6, actors: 2 }],
  health: { errors: [{ message: "TypeError: x", route: "/jobs", n: 7, actors: 3, last_at: "2026-12-26T10:00:00Z" }], fetch_failures: [], vitals: [{ route: "/jobs", metric: "LCP", n: 40, p75: 3100 }, { route: "/", metric: "CLS", n: 9, p75: 0.05 }] },
  agents: { mcp: [{ tool: "search_jobs", host: "claude.ai", surface: "mcp", outcome: "ok", calls: 170 }], mcp_daily: [{ day: d(24), calls: 80 }, { day: d(26), calls: 90 }], api: [] },
  actors: [{ actor: "u:8b2f1c2e-4d5a-4b6c-8d7e-9f0a1b2c3d4e", user_id: "8b2f1c2e-4d5a-4b6c-8d7e-9f0a1b2c3d4e", visitor_id: null, events: 90, searches: 9, first_at: "2026-12-21T10:00:00Z", last_at: "2026-12-26T10:00:00Z", country: "US", device: "desktop", source_class: "organic" }],
  quality: {
    as_of: "2026-12-27T15:00:00Z",
    hours: [{ hour: "2026-12-27T13:00:00Z", events: 50, bots: 2 }, { hour: "2026-12-27T14:00:00Z", events: 40, bots: 1 }],
    shares: { events: 1000, no_visitor: 0, no_route: 30, bots: 20, cookieless: 250, send_retries: 1 },
    sources: [{ source: "analytics_events", present: true, last_at: "2026-12-27T14:55:00Z", normal_gap_s: 3600, silent: false }, { source: "scan_metrics", present: true, last_at: "2026-12-25T15:00:00Z", normal_gap_s: 86400, silent: true }],
    silent: [{ source: "scan_metrics", last_at: "2026-12-25T15:00:00Z" }],
  },
  errors: {},
};

export const LIVE: Row = {
  actors: 3, events: 9, bots: 1, pages: [{ route: "/jobs", n: 4 }],
  per_minute: [{ minute: "2026-12-27T14:50:00+00:00", n: 4 }, { minute: "2026-12-27T14:58:00+00:00", n: 5 }],
  recent: [{ at: "2026-12-27T14:58:00Z", actor: "v:11111111-2222-4333-8444-555555555555", name: "click", route: "/jobs" }],
};

export const TIMELINE: Row = {
  visitors: [{ visitor_id: "11111111-2222-4333-8444-555555555555", first_seen: "2026-12-20T10:00:00Z", last_seen: "2026-12-26T10:00:00Z", events: 4 }],
  events: [
    { event_id: 4, at: "2026-12-26T10:05:00Z", name: "apply_click", route: "/jobs", session_id: "s2" },
    { event_id: 3, at: "2026-12-26T10:00:00Z", name: "page_view", route: "/jobs", session_id: "s2" },
    { event_id: 2, at: "2026-12-20T10:02:00Z", name: "board_search", route: "/jobs", session_id: "s1" },
    { event_id: 1, at: "2026-12-20T10:00:00Z", name: "page_view", route: "/", session_id: "s1" },
  ],
  tracker: [{ status: "saved", n: 2 }],
};

export type Overrides = Partial<Record<string, unknown | ((args?: Record<string, unknown>) => unknown)>>;

/** The server, answering from the fixture; an override may be a value, a function or an Error to throw. */
export function server(over: Overrides = {}): Invoke & { mock: { calls: unknown[][] } } {
  return vi.fn(async (view: string, _q: unknown, args?: Record<string, unknown>) => {
    if (view in over) {
      const o = over[view];
      if (o instanceof Error) throw o;
      return typeof o === "function" ? (o as (a?: Record<string, unknown>) => unknown)(args) : o;
    }
    switch (view) {
      case "all": return ALL;
      case "overview": return PREV_OVERVIEW;
      case "existing": return PREV_EXISTING;
      case "live": return LIVE;
      case "funnel": return ALL.funnel;
      case "timeline": return TIMELINE;
      case "lookup": return { users: [], visitors: [], job_events: [] };
      case "raw": return [];
      case "rollup_check": return { day: d(26), rollup: 990, raw: 1000, rollup_star: 1000 };
      default: throw new DashboardError("view must be one of all, overview, …", 400);
    }
  }) as unknown as Invoke & { mock: { calls: unknown[][] } };
}

function Where() {
  const l = useLocation();
  return <output data-testid="where">{l.search}</output>;
}

export function renderAt(search: string, invoke: Invoke) {
  return render(
    <HelmetProvider>
      <MemoryRouter initialEntries={[`/admin/analytics${search}`]}>
        <Dashboard invoke={invoke} now={NOW} />
        <Where />
      </MemoryRouter>
    </HelmetProvider>,
  );
}

export const where = (c: HTMLElement) => new URLSearchParams(c.querySelector('[data-testid="where"]')?.textContent ?? "");

/** jsdom has no ResizeObserver (every browser the owner uses does): recharts' container needs one. */
export class RO { observe() {} unobserve() {} disconnect() {} }
export const kpi = (c: HTMLElement, k: string) => c.querySelector(`[data-kpi="${k}"]`) as HTMLElement | null;
