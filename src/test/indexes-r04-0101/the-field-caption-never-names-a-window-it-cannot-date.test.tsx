// THE FIELD CAPTION NEVER NAMES A WINDOW IT CANNOT DATE (indexes round 4,
// found while holding the bake to the browser).
//
// The bake has always told three field sets apart: rows that share one
// window_end (two dated weeks), rows written before window_end existed (the
// last seven days), and rows that name edges they disagree on (no window any
// one sentence can name, so it names none). The browser had only two
// captions, so a disagreeing set was captioned "New postings in the last 7
// days" -- a window none of those rows counted. Red before this round: the
// React page printed the rolling caption for a disagreeing set.
import { describe, it, expect, vi, beforeEach } from "vitest";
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
const ROWS = [
  { week_start: "2026-12-14", new_postings: 255561, entry_new: 25790, remote_new: 11286, closed: 109297, closed_flagged: 2870, live_new: 192153 },
  { week_start: "2026-12-21", new_postings: 150566, entry_new: 17223, remote_new: 7124, closed: 69934, closed_flagged: 1332, live_new: 128428 },
  { week_start: "2026-12-28", new_postings: 113937, entry_new: 11908, remote_new: 5456, closed: 43429, closed_flagged: 1414, live_new: 109988 },
];
const mount = (cats: unknown[]) => {
  rpc.mockImplementation((fn: string) => Promise.resolve({ data: fn === "get_stats_cache"
    ? { computed_at: "2027-01-01T03:27:00Z", stale_parts: [], ghost_stats: { closed_90d: 1_462_394, observed_days: 170 }, hiring_trends: ROWS, trending_categories: cats } : [] }));
  render(<MemoryRouter><HiringTrends /></MemoryRouter>);
};
const caption = async () => {
  await waitFor(() => expect(document.querySelector("[data-field-caption]")).not.toBeNull());
  return document.querySelector("[data-field-caption]")!.textContent ?? "";
};
beforeEach(() => { rpc.mockReset(); document.body.innerHTML = ""; });

describe("the field caption", () => {
  it("names no window for rows that disagree on where their weeks end", async () => {
    mount([
      { category: "engineering", last7: 900, prior7: 800, window_end: "2026-12-26T00:00:00Z" },
      { category: "design", last7: 90, prior7: 80, window_end: "2026-12-25T00:00:00Z" },
    ]);
    const c = await caption();
    expect(c).not.toMatch(/7 days|Dec \d/);
    expect(c).toMatch(/withheld until the figures are recomputed over two finished weeks/);
    expect(document.body.textContent).not.toMatch(/[+\u2212]\d+%\S*\s*(?:Which|New postings per field)/);
  });

  it("still says the last seven days for rows written before window_end", async () => {
    mount([{ category: "engineering", last7: 900, prior7: 800 }]);
    expect(await caption()).toMatch(/New postings in the last 7 days/);
  });

  it("and names the two weeks for rows that share one edge", async () => {
    mount([{ category: "engineering", last7: 900, prior7: 800, window_end: "2026-12-26T00:00:00Z" }]);
    expect(await caption()).toMatch(/New postings dated Dec 19 – Dec 25 vs Dec 12 – Dec 18 \(UTC\)/);
  });
});
