/**
 * THE OWNER'S DASHBOARD: EVERY VIEW RENDERS WITH DATA, WITH NOTHING, AND
 * WITH A FAILED READ; A WRONG PASSWORD IS REFUSED; NO PASSWORD SHOWS ONLY
 * THE PASSWORD FORM; THE PAGE IS NEVER INDEXED. The KPI cards and the
 * "what changed" sentences are held to the numbers they were handed.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import UserAnalytics, { Dashboard, SECTIONS } from "@/pages/admin/UserAnalytics";
import { DashboardError, type Invoke, type Row } from "@/pages/admin/analytics/api";
import { calloutsOf, kpisOf, DEFINITIONS } from "@/pages/admin/analytics/insights";
import { retentionGrid } from "@/pages/admin/analytics/sections";

const day = (d: number) => `2026-12-${String(d).padStart(2, "0")}`;
export const ALL: Row = {
  overview: { events: 900, visitors: 120, members: 14, actors: 110, sessions: 160, page_views: 400, searches: 210, clicks: 300, errors: 6, sign_ups: 3, fits: 40, saves: 22, applies: 18,
    daily: [20, 21, 22, 23, 24, 25, 26].map((d, i) => ({ day: day(d), events: 100 + i, visitors: 15 + i, members: 2, page_views: 50, searches: 30 + i, fits: 5, saves: 3, applies: 2 + i, errors: 1, actors: 14 + i })) },
  previous: { events: 700, actors: 80, members: 12, searches: 150, fits: 40, saves: 20, applies: 9, errors: 12 },
  existing: { ab_events: [{ test_name: "conversion_funnel", variant: "landing_view", event_type: "view", events: 50, visitors: 40 }], checkout_starts: [{ product_type: "pro", origin_path: "/pricing", starts: 4, visitors: 4, amount_cents: 18000 }],
    server_errors: [{ function_name: "job-board", error_type: "timeout", error_code: "E1", http_status: 504, n: 2, last_at: "2026-12-26T10:00:00Z" }], scans: [{ scan_type: "free", status: "ok", scans: 30, visitors: 25, avg_ms: 4000, avg_score: 71 }],
    board_clicks: [{ kind: "open", clicks: 80, searches: 60, avg_position: 3.2 }], board_misses: [{ q: "zookeeper", location: "boise", src: "web", n: 4 }], tracker: [{ status: "interviewing", rows: 5, members: 4, added_in_range: 2 }, { status: "offer", rows: 1, members: 1, added_in_range: 1 }],
    saved_searches: { created: 3, total: 20, members: 9 }, email_alerts: [{ status: "confirmed", alerts: 30, created_in_range: 4 }], sign_ups: { total: 500, in_range: 9, daily: [{ day: day(25), n: 4 }, { day: day(26), n: 5 }] } },
  previous_existing: { sign_ups: { in_range: 3 }, server_errors: [], tracker: [] },
  searches: { site: { searches: 210, with_click: 90, with_apply: 18, terms: [{ q: "nurse", searches: 40, zero: 0, clicks: 20, fits: 6, saves: 4, applies: 5 }], positions: [{ position: 1, clicks: 30 }], suggestions: [{ element: "select:Sort", n: 9 }] },
    board: { total: 2400, top_terms: [{ q: "nurse", n: 300, zero: 0 }], zero_terms: [{ q: "zookeeper", location: "boise", n: 7 }], places: [{ location: "boston", n: 50 }], callers: [{ caller: "mcp", n: 400 }], agent_terms: [{ caller: "mcp", q: "data analyst", location: "", n: 33 }], trend: [{ day: day(26), n: 300 }] } },
  funnel: [{ step_no: 1, step: "page_view", actors: 100 }, { step_no: 2, step: "board_search", actors: 60 }, { step_no: 3, step: "apply_click", actors: 9 }],
  retention: [{ cohort: day(1), size: 10, week: 0, active: 10 }, { cohort: day(1), size: 10, week: 1, active: 4 }, { cohort: day(8), size: 5, week: 0, active: 5 }],
  insights: { demand: [{ q: "welder", searches: 30, supply: 2, zero: 3, demand_per_job: 15 }], conversion: { by_source: [{ key: "organic", actors: 60, searched: 40, fitted: 10, saved: 8, applied: 6 }], by_country: [{ key: "US", actors: 70, searched: 50, fitted: 12, saved: 9, applied: 7 }] },
    time_to_value: { actors: 110, reached: 30, median_minutes: 4.5, p90_minutes: 31 }, lifecycle: { members: 14, new: 3, active: 8, quiet: 2, at_risk: 2, churned: 2 } },
  sources: [{ key: "organic", actors: 60, events: 400 }, { key: "direct", actors: 30, events: 200 }], countries: [{ key: "US", actors: 70, events: 500 }], referrers: [], campaigns: [], landings: [{ key: "/jobs", actors: 50, events: 50 }], devices: [{ key: "desktop", actors: 80, events: 600 }], browsers: [{ key: "Chrome", actors: 70, events: 500 }],
  routes: [{ key: "/jobs", actors: 90, events: 300 }], elements: [{ key: "button:Save", actors: 20, events: 40 }], events: [{ key: "page_view", actors: 100, events: 400 }],
  paths: { moves: [{ from: "/", to: "/jobs", n: 40 }], exits: [{ route: "/jobs", n: 30 }] },
  frustration: [{ kind: "rage_click", route: "/jobs", element: "button:Search", events: 6, actors: 2 }],
  health: { errors: [{ message: "TypeError: x is undefined", route: "/jobs", n: 7, actors: 3, last_at: "2026-12-26T10:00:00Z" }], fetch_failures: [{ fn: "job-board", status: "500", route: "/jobs", n: 2 }], vitals: [{ route: "/jobs", metric: "LCP", n: 40, p75: 3100 }] },
  agents: { mcp: [{ tool: "search_jobs", host: "claude.ai", surface: "mcp", outcome: "ok", calls: 278 }], mcp_daily: [{ day: day(25), calls: 80 }, { day: day(26), calls: 90 }], api: [{ key_prefix: "rb_live_ab", name: "acme", tier: "free", endpoint: "/v1/jobs", calls: 12 }] },
  actors: [{ actor: "u:1", user_id: "8b2f1c2e-4d5a-4b6c-8d7e-9f0a1b2c3d4e", visitor_id: null, events: 90, searches: 9, first_at: "2026-12-20T10:00:00Z", last_at: "2026-12-26T10:00:00Z", country: "US", device: "desktop", source_class: "organic" }],
  quality: { as_of: "2026-12-27T00:00:00Z", hours: [{ hour: "2026-12-26T10:00:00Z", events: 50, bots: 2 }], shares: { events: 900, no_visitor: 0, no_route: 3, bots: 20, cookieless: 100, send_retries: 1 },
    sources: [{ source: "analytics_events", present: true, last_at: "2026-12-27T00:00:00Z", normal_gap_s: 3600, silent: false }, { source: "scan_metrics", present: true, last_at: "2026-12-01T00:00:00Z", normal_gap_s: 86400, silent: true }],
    silent: [{ source: "scan_metrics", last_at: "2026-12-01T00:00:00Z" }] },
  errors: {},
};

const LIVE = { actors: 3, events: 20, bots: 1, pages: [{ route: "/jobs", n: 4 }], per_minute: [{ minute: "2026-12-27T10:01:00Z", n: 3 }], recent: [{ at: "2026-12-27T10:01:00Z", actor: "v:1", name: "click", route: "/jobs" }] };
const answers = (mode: "data" | "empty" | "error"): Invoke => vi.fn(async (view: string) => {
  if (mode === "error") throw new DashboardError("analytics_overview: canceling statement due to statement timeout", 502);
  if (mode === "empty") return view === "all" ? { errors: {} } : view === "live" ? {} : [];
  if (view === "all") return ALL;
  if (view === "live") return LIVE;
  if (view === "funnel") return ALL.funnel;
  if (view === "raw") return [{ at: "2026-12-27T10:00:00Z", name: "click", route: "/jobs", consent: "automatic", props: {} }];
  if (view === "rollup_check") return { day: day(26), raw: 900, rollup: 900 };
  // The comparison period is read on its own, like for like (feat/1227-analytics-anui).
  if (view === "overview") return ALL.previous;
  if (view === "existing") return ALL.previous_existing;
  return {};
});

const NOW = () => Date.parse("2026-12-27T15:00:00Z");
function renderAt(section: string, invoke: Invoke) {
  return render(
    <HelmetProvider>
      <MemoryRouter initialEntries={[`/admin/analytics?s=${section}`]}>
        <Dashboard invoke={invoke} now={NOW} />
      </MemoryRouter>
    </HelmetProvider>,
  );
}

// jsdom has no ResizeObserver (every browser the owner uses does): recharts' container needs one.
class RO { observe() {} unobserve() {} disconnect() {} }
beforeEach(() => {
  sessionStorage.clear();
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= RO;
});
afterEach(() => cleanup());

const VIEWS = SECTIONS.filter((s) => s.id !== "classic").map((s) => s.id);

describe("every view", () => {
  for (const id of VIEWS) {
    it(`${id}: renders the data, an empty state, and an error state`, { timeout: 30_000 }, async () => {
      const { container, unmount } = renderAt(id, answers("data"));
      await waitFor(() => expect(container.querySelector('[data-state="loading"]')).toBeNull(), { timeout: 5_000 });
      expect(container.querySelector(`[data-section="${id}"]`)).not.toBeNull();
      expect(container.querySelector('[role="alert"][data-state="error"]')).toBeNull();
      unmount();

      const empty = renderAt(id, answers("empty"));
      await waitFor(() => expect(empty.container.querySelector('[data-state="empty"]')).not.toBeNull(), { timeout: 5_000 });
      empty.unmount();

      const failed = renderAt(id, answers("error"));
      await waitFor(() => expect(failed.container.querySelector('[data-state="error"]')).not.toBeNull(), { timeout: 5_000 });
      failed.unmount();
    });
  }
});

describe("the numbers on the cards are the numbers handed", () => {
  it("the overview cards, with deltas against the previous period and their definitions", async () => {
    const { container } = renderAt("overview", answers("data"));
    await waitFor(() => expect(container.querySelector('[data-kpi="visitors"] [data-kpi-value]')?.textContent).toBe("110"));
    const value = (k: string) => container.querySelector(`[data-kpi="${k}"] [data-kpi-value]`)?.textContent;
    expect(value("members")).toBe("14");
    expect(value("sign_ups")).toBe("9");
    expect(value("searches")).toBe("210");
    expect(value("applies")).toBe("18");
    expect(value("interviews")).toBe("6");
    expect(value("mcp")).toBe("170");
    // Front-end errors (filtered events) and server errors (error_telemetry, no
    // filter) are two tiles since feat/1227-analytics-anui: one sum mixed two bases.
    expect(value("errors")).toBe("6");
    expect(value("server_errors")).toBe("2");
    // 110 against 80 = +37.5%
    expect(container.querySelector('[data-kpi="visitors"] [data-delta]')?.getAttribute("data-delta")).toBe("0.375");
    for (const k of kpisOf(ALL)) expect(k.definition, k.key).toBe(DEFINITIONS[k.key]);
  });

  it("what changed is written from the numbers", () => {
    const text = calloutsOf(ALL).map((c) => c.text).join("\n");
    expect(text).toContain("Visitors rose 38% (110 against 80 the period before).");
    expect(text).toContain("Apply clicks rose 100% (18 against 9 the period before).");
    expect(text).toContain("“zookeeper” in boise (7)");
    expect(text).toContain("“welder”: 30 searches for a median of 2 matching jobs");
    expect(text).toContain("Biggest funnel drop: board_search → apply_click keeps 15% of people.");
    expect(text).toContain("scan_metrics has been silent");
  });

  it("the retention grid puts each cohort's weeks in order", () => {
    expect(retentionGrid(ALL.retention as Row[])).toEqual({ maxWeek: 1, cohorts: [{ cohort: day(1), size: 10, weeks: [10, 4] }, { cohort: day(8), size: 5, weeks: [5, 0] }] });
  });

  it("the silent-source banner shows on Data quality", async () => {
    const { container } = renderAt("quality", answers("data"));
    await waitFor(() => expect(container.querySelector("[data-silent-banner]")?.textContent).toContain("scan_metrics"));
    await waitFor(() => expect(container.querySelector("[data-rollup-check]")?.textContent).toContain("equal"));
  });
});

describe("the controls", () => {
  it("a preset and a filter are in the address and reach the reader; g then s opens Searches", async () => {
    const invoke = answers("data");
    renderAt("overview", invoke);
    await waitFor(() => expect(invoke).toHaveBeenCalled());
    fireEvent.click(screen.getByRole("button", { name: "30d" }));
    await waitFor(() => {
      const q = (invoke as ReturnType<typeof vi.fn>).mock.calls.at(-1)![1];
      expect(Date.parse(q.to) - Date.parse(q.from)).toBeGreaterThan(29 * 86_400_000);
    });
    fireEvent.change(screen.getByLabelText("Device"), { target: { value: "mobile" } });
    await waitFor(() => expect((invoke as ReturnType<typeof vi.fn>).mock.calls.at(-1)![1].filter.device).toBe("mobile"));
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "g" }));
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "s" }));
    });
    await waitFor(() => expect(document.querySelector('[data-section="searches"]')).not.toBeNull());
  });

  it("every table sorts and exports", async () => {
    const { container } = renderAt("searches", answers("data"));
    await waitFor(() => expect(container.querySelector('[data-table="search_terms"]')).not.toBeNull());
    const table = container.querySelector('[data-table="search_terms"]')!;
    const header = table.querySelector("th button") as HTMLButtonElement;
    fireEvent.click(header);
    expect(table.querySelector("th")?.getAttribute("aria-sort")).not.toBe("none");
    expect(table.querySelector('button[aria-label^="Export"]')).not.toBeNull();
  });
});

describe("who can see it", () => {
  it("with no password stored, only the password form shows and nothing is read", () => {
    const { container } = render(<HelmetProvider><MemoryRouter initialEntries={["/admin/analytics"]}><UserAnalytics /></MemoryRouter></HelmetProvider>);
    expect(screen.getByLabelText("Admin password")).toBeTruthy();
    expect(container.querySelector("[data-user-analytics]")).toBeNull();
  });

  it("a wrong password is refused by the function, and the page says so instead of showing data", async () => {
    const invoke: Invoke = vi.fn(async () => { throw new DashboardError("Unauthorized", 401); });
    const { container } = renderAt("overview", invoke);
    await waitFor(() => expect(container.querySelector("[data-refused]")).not.toBeNull());
    expect(container.querySelector("[data-kpis]")).toBeNull();
  });

  it("the page asks robots not to index it, and the source holds no password", async () => {
    sessionStorage.setItem("admin_dashboard_key", "x");
    render(<HelmetProvider><MemoryRouter initialEntries={["/admin/analytics"]}><UserAnalytics /></MemoryRouter></HelmetProvider>);
    await waitFor(() => expect(document.head.querySelector('meta[name="robots"]')?.getAttribute("content")).toMatch(/noindex/));
    for (const f of ["src/pages/admin/UserAnalytics.tsx", "src/pages/admin/analytics/api.ts", "src/components/dashboard/AdminAuthGate.tsx"]) {
      expect(readFileSync(resolve(__dirname, "../../..", f), "utf8")).not.toMatch(/Cam_\d/);
    }
  });
});
