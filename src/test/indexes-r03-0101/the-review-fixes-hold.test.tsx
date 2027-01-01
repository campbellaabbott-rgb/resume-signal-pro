// REVIEW FIXES, INDEXES ROUND 3 (2027-01-01). Each red on a603b6097.
// 1. A first weeks read that timed out, followed by a retry that ANSWERED
//    with no weeks, printed "could not be read": the failure was sticky.
// 2. Drawn at a phone's width, a long two-series chart got bars narrower than
//    their rounded caps, so the cap ran backwards (a negative horizontal run).
// 3. A withheld week's reason sat in a title attribute only, which no keyboard
//    or touch reader reaches.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, waitFor, cleanup } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const rpc = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: (...a: unknown[]) => rpc(...a),
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) }),
    functions: { invoke: async () => ({ data: {} }) },
  },
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: null, session: null }) }));

import HiringTrends from "@/pages/HiringTrends";
import { WeeklyBars } from "@/components/DataViz";

vi.setConfig({ testTimeout: 30_000 });
beforeEach(() => { rpc.mockReset(); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("a retry that answers clears the first attempt's failure", () => {
  it("says the series is accruing, not that it could not be read", async () => {
    let weeksCalls = 0;
    rpc.mockImplementation((fn: string) => {
      if (fn === "get_hiring_trends") {
        weeksCalls += 1;
        return Promise.resolve(weeksCalls === 1 ? { data: null, error: { message: "statement timeout" } } : { data: [] });
      }
      return Promise.resolve({ data: fn === "get_stats_cache" ? null : [] });
    });
    render(<MemoryRouter><HiringTrends /></MemoryRouter>);
    await waitFor(() => expect(document.querySelector("[data-trends-empty], [data-trends-unavailable]")).not.toBeNull(), { timeout: 4000 });
    expect(weeksCalls).toBe(2);
    expect(document.querySelector("[data-trends-unavailable]")).toBeNull();
    expect(document.querySelector("[data-trends-empty]")).not.toBeNull();
  });
});

describe("a narrow chart", () => {
  it("never draws a bar whose cap runs backwards", () => {
    class RO { constructor(private cb: () => void) {} observe() { this.cb(); } disconnect() {} }
    vi.stubGlobal("ResizeObserver", RO);
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ width: 343, height: 200, top: 0, left: 0, right: 343, bottom: 200, x: 0, y: 0, toJSON: () => ({}) } as DOMRect);
    const data = Array.from({ length: 14 }, (_, i) => ({ label: `W${i}`, a: 100 + i, b: 50 + i }));
    const { container } = render(<WeeklyBars seriesA="New" seriesB="Down" data={data} />);
    const paths = [...container.querySelectorAll("svg path")].map((p) => p.getAttribute("d") ?? "");
    expect(paths.length).toBe(28);
    for (const d of paths) {
      const run = Number(/ h(-?[\d.]+)/.exec(d)?.[1]);
      expect(run, d).toBeGreaterThanOrEqual(0);
    }
  });
});

describe("a withheld week", () => {
  it("says why in text on the page, not in a tooltip", async () => {
    const rows = [
      { week_start: "2026-12-07", new_postings: 251194, entry_new: 1, remote_new: 1, closed: 106457, closed_flagged: 0, live_new: 10 },
      { week_start: "2026-12-14", new_postings: 255561, entry_new: 1, remote_new: 1, closed: 806570, closed_flagged: 0, live_new: 10 },
      { week_start: "2026-12-21", new_postings: 150566, entry_new: 1, remote_new: 1, closed: 69934, closed_flagged: 0, live_new: 10 },
      { week_start: "2026-12-28", new_postings: 113937, entry_new: 1, remote_new: 1, closed: 43429, closed_flagged: 0, live_new: 10 },
    ];
    rpc.mockImplementation((fn: string) => Promise.resolve({ data: fn === "get_stats_cache"
      ? { computed_at: "2026-12-31T23:27:00Z", stale_parts: [], ghost_stats: { closed_90d: 1_462_394, observed_days: 170 }, hiring_trends: rows, trending_categories: [] } : [] }));
    render(<MemoryRouter><HiringTrends /></MemoryRouter>);
    await waitFor(() => expect(document.querySelector("table[data-trends-weeks]")).not.toBeNull());
    const note = document.querySelector("[data-trends-withheld]");
    expect(note?.textContent).toContain("Takedowns withheld for Dec 14 – Dec 20: the week reads above the ceiling stated under the chart");
    expect(document.querySelector("table[data-trends-weeks] [title]")).toBeNull();
  });
});
