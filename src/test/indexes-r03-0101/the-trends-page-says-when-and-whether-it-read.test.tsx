// THE TRENDS PAGE SAYS WHEN IT READ, IN THE ZONE ITS WEEKS ARE IN, AND WHETHER
// IT READ AT ALL (indexes round 3, 2027-01-01; audit #12 for this page).
//
// 1. "Figures as of 12/31/2026, 3:27:00 PM" -- the browser's local clock with
//    no zone -- above weeks that all run Monday to Sunday in UTC. The bake
//    prints the same stamp in UTC. Red before: local time, no zone.
// 2. Loading, a failed read and a series still accruing printed one paragraph,
//    "the data is still loading -- or still accruing", so a read that had
//    failed said it was loading, for ever. Red before: no failure state.
// 3. The field table's caption said its minimum of 20 applied to "the later
//    week"; the code checks the EARLIER week, so a field that fell from 25 to 5
//    printed -80% under a caption saying it had been left out. Red before.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, waitFor } from "@testing-library/react";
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

vi.setConfig({ testTimeout: 30_000 });
const body = () => document.body.textContent ?? "";
const RECORD = { closed_90d: 1_462_394, observed_days: 170 };
const ROWS = [
  { week_start: "2026-12-07", new_postings: 251194, entry_new: 21992, remote_new: 9716, closed: 106457, closed_flagged: 2452, live_new: 162641 },
  { week_start: "2026-12-14", new_postings: 255561, entry_new: 25790, remote_new: 11286, closed: 109297, closed_flagged: 2870, live_new: 192153 },
  { week_start: "2026-12-21", new_postings: 150566, entry_new: 17223, remote_new: 7124, closed: 69934, closed_flagged: 1332, live_new: 128428 },
  { week_start: "2026-12-28", new_postings: 113937, entry_new: 11908, remote_new: 5456, closed: 43429, closed_flagged: 1414, live_new: 109988 },
];
const TZ = process.env.TZ;
beforeEach(() => { rpc.mockReset(); });
afterEach(() => { process.env.TZ = TZ; });

describe("the stamp", () => {
  it("is printed in UTC, as the weeks and the bake are, whatever the reader's zone", async () => {
    process.env.TZ = "America/Los_Angeles";
    rpc.mockImplementation((fn: string) => Promise.resolve({ data: fn === "get_stats_cache"
      ? { computed_at: "2026-12-31T23:27:00+00:00", stale_parts: [], ghost_stats: RECORD, hiring_trends: ROWS, trending_categories: [] } : [] }));
    render(<MemoryRouter><HiringTrends /></MemoryRouter>);
    await waitFor(() => expect(document.querySelector("[data-trends-as-of]")).not.toBeNull());
    const s = document.querySelector("[data-trends-as-of]")!.textContent ?? "";
    expect(s).toContain("Figures as of 2026-12-31 23:27 UTC");
    expect(s).not.toMatch(/PM|AM|12\/31\/2026/);
  });
});

describe("loading, failing and accruing are three different things", () => {
  it("while the reads are in flight it shows a placeholder, and claims nothing", async () => {
    rpc.mockImplementation(() => new Promise(() => {}));
    render(<MemoryRouter><HiringTrends /></MemoryRouter>);
    await waitFor(() => expect(document.querySelector("[data-trends-loading]")).not.toBeNull());
    expect(document.querySelector("[data-trends-loading]")!.getAttribute("aria-busy")).toBe("true");
    expect(body()).not.toMatch(/accru/i);
  });

  it("when every read fails it says so, and links to the live board", async () => {
    rpc.mockImplementation(() => Promise.resolve({ data: null, error: { message: "canceling statement due to statement timeout" } }));
    render(<MemoryRouter><HiringTrends /></MemoryRouter>);
    await waitFor(() => expect(document.querySelector("[data-trends-unavailable]")).not.toBeNull(), { timeout: 4000 });
    expect(document.querySelector("[data-trends-unavailable]")!.textContent).toMatch(/could not be read/);
    expect(document.querySelector('[data-trends-unavailable] a[href="/jobs"]')).not.toBeNull();
    expect(body()).not.toMatch(/still loading/i);
    expect(document.querySelector("[data-trends-loading]")).toBeNull();
  });

  it("when the reads answer with no weeks it says the series is accruing, not that it failed", async () => {
    rpc.mockImplementation(() => Promise.resolve({ data: [] }));
    render(<MemoryRouter><HiringTrends /></MemoryRouter>);
    await waitFor(() => expect(document.querySelector("[data-trends-empty]")).not.toBeNull(), { timeout: 4000 });
    expect(body()).toMatch(/accrues/);
    expect(document.querySelector("[data-trends-unavailable]")).toBeNull();
  });
});

describe("the field table's caption", () => {
  it("states the minimum the change actually applies: the EARLIER week's count", async () => {
    const edge = "2026-12-28T00:00:00.000Z";
    const cats = [
      { category: "engineering", last7: 5, prior7: 25, window_end: edge },
      { category: "design", last7: 30, prior7: 10, window_end: edge },
    ];
    rpc.mockImplementation((fn: string) => Promise.resolve({ data: fn === "get_stats_cache"
      ? { computed_at: "2026-12-31T23:27:00+00:00", stale_parts: [], ghost_stats: RECORD, hiring_trends: ROWS, trending_categories: cats } : [] }));
    render(<MemoryRouter><HiringTrends /></MemoryRouter>);
    await waitFor(() => expect(document.querySelector("[data-field-weeks]")).not.toBeNull());
    // 25 -> 5 prints its change; 10 -> 30 does not (10 is under the minimum).
    expect(body()).toContain("\u221280%");
    expect(body()).not.toContain("+200%");
    const caption = document.querySelector("[data-field-weeks]")!.textContent ?? "";
    expect(caption).not.toMatch(/minimum 20 in the later week/);
    expect(caption).toMatch(/only where the earlier week had at least 20/);
  });
});
