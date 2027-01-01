// THE WEEKLY SERIES IS A TABLE A KEYBOARD CAN READ, AND EVERY WEEK SAYS WHAT
// STATE IT IS IN (indexes round 3, 2027-01-01; audit #11).
//
// /hiring-trends printed its weekly series only as a drawing whose numbers
// appeared on mouse hover: a screen reader heard one label, "New postings",
// a keyboard could reach nothing, and a phone had no hover. Which week was
// settled, which was still filling in and which was the current week "so far"
// was said only in 10-unit axis text. Red before this change: no table, and
// the drawing was offered to assistive technology as a picture with no values.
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
const RECORD = { closed_90d: 1_462_394, observed_days: 170 };
// The live rows of 2026-12-31 (get_stats_cache), plus the week before them.
const ROWS = [
  { week_start: "2026-11-30", new_postings: 240000, entry_new: 20000, remote_new: 9000, closed: 100000, closed_flagged: 2000, live_new: 150000 },
  { week_start: "2026-12-07", new_postings: 251194, entry_new: 21992, remote_new: 9716, closed: 106457, closed_flagged: 2452, live_new: 162641 },
  { week_start: "2026-12-14", new_postings: 255561, entry_new: 25790, remote_new: 11286, closed: 109297, closed_flagged: 2870, live_new: 192153 },
  { week_start: "2026-12-21", new_postings: 150566, entry_new: 17223, remote_new: 7124, closed: 69934, closed_flagged: 1332, live_new: 128428 },
  { week_start: "2026-12-28", new_postings: 113937, entry_new: 11908, remote_new: 5456, closed: 43429, closed_flagged: 1414, live_new: 109988 },
];
const TUESDAY = "2026-12-29T10:27:00+00:00";
function mount(rows: unknown[], at = TUESDAY, stale: string[] = []) {
  rpc.mockImplementation((fn: string) => Promise.resolve({ data: fn === "get_stats_cache"
    ? { computed_at: at, stale_parts: stale, ghost_stats: RECORD, hiring_trends: rows, trending_categories: [] } : [] }));
  return render(<MemoryRouter><HiringTrends /></MemoryRouter>);
}
const table = () => document.querySelector<HTMLTableElement>("table[data-trends-weeks]");
const rowFor = (week: string) => document.querySelector<HTMLTableRowElement>(`table[data-trends-weeks] tr[data-week="${week}"]`);
const cells = (week: string) => [...(rowFor(week)?.querySelectorAll("th, td") ?? [])].map((c) => (c.textContent ?? "").replace(/\s+/g, " ").trim());
beforeEach(() => { rpc.mockReset(); });
afterEach(() => { vi.useRealTimers(); });

describe("the week-by-week table", () => {
  it("has a row per drawn week, newest first, each with its Monday-to-Sunday span", async () => {
    mount(ROWS);
    await waitFor(() => expect(table()).not.toBeNull());
    const weeks = [...table()!.querySelectorAll("tbody tr")].map((r) => r.getAttribute("data-week"));
    expect(weeks).toEqual(["2026-12-28", "2026-12-21", "2026-12-14", "2026-12-07", "2026-11-30"]);
    expect(cells("2026-12-14")[0]).toContain("Dec 14 – Dec 20");
    // Its headers are real header cells a screen reader announces with each value.
    expect(table()!.querySelectorAll('thead th[scope="col"]').length).toBe(4);
    expect(table()!.querySelectorAll('tbody th[scope="row"]').length).toBe(5);
  });

  it("says each week's state: so far (to the stamp, UTC), filling in (until when), or settled", async () => {
    // Read on that Tuesday: the week of Dec 21 has not yet reached the day it settles.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-29T11:00:00Z"));
    mount(ROWS);
    await waitFor(() => expect(table()).not.toBeNull());
    expect(rowFor("2026-12-28")!.getAttribute("data-week-state")).toBe("so_far");
    expect(cells("2026-12-28")[0]).toContain("so far, counted to 2026-12-29 10:27 UTC");
    expect(rowFor("2026-12-21")!.getAttribute("data-week-state")).toBe("filling_in");
    expect(cells("2026-12-21")[0]).toContain("filling in through Dec 30 (UTC)");
    expect(cells("2026-12-14")[0]).toContain("settled");
    vi.useRealTimers();
  });

  it("read after the settle day, a Tuesday row's filling-in week says it was still filling in when counted", async () => {
    mount(ROWS);
    await waitFor(() => expect(table()).not.toBeNull());
    expect(cells("2026-12-21")[0]).toContain("still filling in when counted");
  });

  it("prints a change only between two settled weeks, and the counts as the tiles print them", async () => {
    mount(ROWS);
    await waitFor(() => expect(table()).not.toBeNull());
    expect(cells("2026-12-14").slice(1)).toEqual(["255,561", "+2%", "109,297"]);
    expect(cells("2026-12-07").slice(1)).toEqual(["251,194", "+5%", "106,457"]);
    // The oldest week has nothing to compare with; the filling-in week and the
    // current week are not compared at all (the -41% is not printed on a Tuesday).
    expect(cells("2026-11-30")[2]).toBe("—");
    expect(cells("2026-12-21")[2]).toBe("—");
    expect(cells("2026-12-28")[2]).toBe("—");
    expect(table()!.textContent).not.toContain("41%");
  });

  it("withholds a takedown count closureVerdict withholds, in words, never its number", async () => {
    const rows = ROWS.map((r) => r.week_start === "2026-12-14" ? { ...r, closed: 806570 } : r);
    mount(rows);
    await waitFor(() => expect(table()).not.toBeNull());
    expect(cells("2026-12-14")[3]).toBe("withheld");
    expect(table()!.textContent).not.toContain("806,570");
  });

  it("a carried series calls its newest ended week still filling in when counted", async () => {
    mount(ROWS, "2026-12-31T23:27:00+00:00", ["hiring_trends"]);
    await waitFor(() => expect(table()).not.toBeNull());
    expect(cells("2026-12-21")[0]).toContain("still filling in when counted");
    // A carried series' rows are older than the stamp: the current week is "so far", not "to" the stamp.
    expect(cells("2026-12-28")[0]).not.toContain("counted to");
  });
});

describe("the drawing", () => {
  it("is hidden from assistive technology, since the table carries its figures", async () => {
    const { container } = mount(ROWS);
    await waitFor(() => expect(table()).not.toBeNull());
    const svg = [...container.querySelectorAll("svg")].find((s) => s.querySelector('rect[fill="transparent"]'));
    expect(svg).toBeTruthy();
    expect(svg!.getAttribute("aria-hidden")).toBe("true");
    expect(svg!.getAttribute("role")).toBeNull();
  });

  it("puts a week's state on its own line under the date, not in the date's line", async () => {
    const { container } = mount(ROWS);
    await waitFor(() => expect(table()).not.toBeNull());
    const texts = [...container.querySelectorAll("svg text")].map((t) => t.textContent ?? "");
    expect(texts).toContain("Dec 21");
    expect(texts).toContain("filling in");
    expect(texts).toContain("so far");
    expect(texts.some((t) => /Dec \d+ \(/.test(t))).toBe(false);
  });
});
