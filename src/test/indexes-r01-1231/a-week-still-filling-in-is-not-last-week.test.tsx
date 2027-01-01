// A WEEK STILL FILLING IN IS NOT "LAST WEEK" (indexes round 1, 2026-12-31).
//
// get_hiring_trends admits a posting to the week of its stated date only when
// we first saw it within three days of that date, so a week goes on filling in
// for three days after its Sunday. /hiring-trends called every week but the
// newest "last week" from 00:00 UTC Monday and compared it with the finished
// week before: Monday to Wednesday, the headline and its change read low for
// that reason alone, while the field table on the same page waited the three
// days out. Red before this change: the headline named the week that had just
// ended and printed its change.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { WEEK_ADMIT_DAYS, weekSettled } from "@/lib/hiring-trends-trust";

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

const body = () => document.body.textContent ?? "";
const READY = "new roles posted";
const RECORD = { closed_90d: 1_462_394, observed_days: 170 };
// The live rows of 2026-12-31 (get_stats_cache), plus the week before them.
const ROWS = [
  { week_start: "2026-11-30", new_postings: 240000, entry_new: 20000, remote_new: 9000, closed: 100000, closed_flagged: 2000, live_new: 150000 },
  { week_start: "2026-12-07", new_postings: 251194, entry_new: 21992, remote_new: 9716, closed: 106457, closed_flagged: 2452, live_new: 162641 },
  { week_start: "2026-12-14", new_postings: 255561, entry_new: 25790, remote_new: 11286, closed: 109297, closed_flagged: 2870, live_new: 192153 },
  { week_start: "2026-12-21", new_postings: 150566, entry_new: 17223, remote_new: 7124, closed: 69934, closed_flagged: 1332, live_new: 128428 },
  { week_start: "2026-12-28", new_postings: 113937, entry_new: 11908, remote_new: 5456, closed: 43429, closed_flagged: 1414, live_new: 109988 },
];
const cache = (at: string) => ({ computed_at: at, stale_parts: [], ghost_stats: RECORD, hiring_trends: ROWS, trending_categories: [] });
function mount(c: unknown) {
  rpc.mockImplementation((fn: string) => Promise.resolve({ data: fn === "get_stats_cache" ? c : [] }));
  return render(<MemoryRouter><HiringTrends /></MemoryRouter>);
}
function barLabels(container: HTMLElement): string[] {
  const groups = [...container.querySelectorAll("svg g")].filter((g) => g.querySelector('rect[fill="transparent"]'));
  return groups.map((g) => {
    fireEvent.mouseEnter(g);
    return container.querySelector(".pointer-events-none")?.textContent ?? "";
  });
}
beforeEach(() => { rpc.mockReset(); });

describe("the headline week on a Tuesday", () => {
  // Tuesday: the week of Dec 21 ended on Sunday and admits postings until Thursday.
  const TUESDAY = "2026-12-29T10:27:00+00:00";

  it("is the last settled week, not the one that ended on Sunday", async () => {
    mount(cache(TUESDAY));
    await waitFor(() => expect(body()).toContain(READY));
    expect(body()).toMatch(/new roles posted [a-z ]*\(Dec 14 – Dec 20\)/);
    expect(body()).not.toMatch(/new roles posted [a-z ]*\(Dec 21 – Dec 27\)/);
    // Dec 14 against Dec 7: +2%. The Dec 21 change (-41%) is not printed.
    expect(document.querySelector("[data-trends-answer]")!.textContent).toMatch(/2% more than the week before \(Dec 7 – Dec 13\)/);
    expect(body()).not.toContain("41%");
  });

  it("says the newer week is still filling in, and draws it dimmed with that label", async () => {
    const { container } = mount(cache(TUESDAY));
    await waitFor(() => expect(body()).toContain(READY));
    expect(body()).toMatch(/week of Dec 21 (is still filling in|had not stopped changing)/);
    const labels = barLabels(container);
    expect(labels.find((l) => l.includes("Dec 21"))).toMatch(/filling in/);
    expect(labels.find((l) => l.includes("Dec 28"))).toMatch(/so far/);
  });
});

describe("the headline week on a Wednesday, when the fence has dropped the oldest week", () => {
  it("still prints the change between the two settled weeks", async () => {
    // Wednesday 12:00: the week of Nov 30 is past the fence (and the SQL no
    // longer returns it), Dec 21 is still filling in, so Dec 7 is the oldest
    // row and the week before the headline week.
    const rows = ROWS.slice(1);
    rpc.mockImplementation((fn: string) => Promise.resolve({ data: fn === "get_stats_cache"
      ? { computed_at: "2026-12-30T12:00:00+00:00", stale_parts: [], ghost_stats: RECORD, hiring_trends: rows, trending_categories: [] } : [] }));
    render(<MemoryRouter><HiringTrends /></MemoryRouter>);
    await waitFor(() => expect(body()).toContain(READY));
    expect(document.querySelector("[data-trends-answer]")!.textContent).toMatch(/2% more than the week before \(Dec 7 – Dec 13\)/);
  });
});

describe("a carried-forward weekly series", () => {
  it("never calls its newest ended week settled, since its rows are older than the stamp", async () => {
    rpc.mockImplementation((fn: string) => Promise.resolve({ data: fn === "get_stats_cache"
      ? { computed_at: "2026-12-31T23:27:00+00:00", stale_parts: ["hiring_trends"], ghost_stats: RECORD, hiring_trends: ROWS, trending_categories: [] } : [] }));
    render(<MemoryRouter><HiringTrends /></MemoryRouter>);
    await waitFor(() => expect(body()).toContain(READY));
    expect(body()).toMatch(/new roles posted [a-z ]*\(Dec 14 – Dec 20\)/);
    expect(body()).toMatch(/week of Dec 21 had not stopped changing when these weekly figures were counted/);
  });
});

describe("the headline week on Thursday night", () => {
  const THURSDAY = "2026-12-31T23:27:00+00:00";
  it("is the week that ended on Sunday, compared with the one before", async () => {
    mount(cache(THURSDAY));
    await waitFor(() => expect(body()).toContain(READY));
    expect(body()).toMatch(/new roles posted [a-z ]*\(Dec 21 – Dec 27\)/);
    expect(body()).toContain("41%");
    expect(body()).not.toMatch(/still filling in/);
  });

  it("opens with a one-sentence answer: the dated week, its count and the direction against the week before", async () => {
    const { container } = mount(cache(THURSDAY));
    await waitFor(() => expect(container.querySelector("[data-trends-answer]")).not.toBeNull());
    const a = container.querySelector("[data-trends-answer]")!.textContent ?? "";
    expect(a).toContain("Dec 21 – Dec 27");
    expect(a).toContain("150,566");
    expect(a).toMatch(/41% fewer than the week before \(Dec 14 – Dec 20\)/);
    // A fact with a direction, never a verdict on the market.
    expect(a).not.toMatch(/\b(slump|boom|crash|strong|weak|good|bad|healthy)\b/i);
  });
});

describe("the settle rule", () => {
  it("waits seven days plus the admission window from the Monday, judged at the rows' own stamp", () => {
    expect(weekSettled("2026-12-21", "2026-12-30T23:59:59Z")).toBe(false);
    expect(weekSettled("2026-12-21", "2026-12-31T00:00:00Z")).toBe(true);
    expect(weekSettled("not a date", "2026-12-31T00:00:00Z")).toBe(false);
    expect(weekSettled("2026-12-21", null, Date.parse("2027-01-01T00:00:00Z"))).toBe(true);
  });

  it("uses the admission window the SQL that counts the weeks uses", () => {
    const dir = resolve(__dirname, "../../../supabase/migrations");
    const defining = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()
      .filter((f) => /FUNCTION\s+(public\.)?get_hiring_trends\s*\(/.test(readFileSync(resolve(dir, f), "utf8")));
    const sql = readFileSync(resolve(dir, defining[defining.length - 1]), "utf8");
    const windows = [...sql.matchAll(/first_seen\s*-\s*(?:\w+\.)?posted_at\s*<\s*interval\s*'(\d+)\s*days?'/g)].map((m) => Number(m[1]));
    expect(windows.length).toBeGreaterThan(0);
    for (const w of windows) expect(w).toBe(WEEK_ADMIT_DAYS);
  });
});
