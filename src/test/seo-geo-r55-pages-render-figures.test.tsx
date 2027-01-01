// SEO + GEO round 55, rendered: /hiring-trends and /pay-transparency draw each
// figure the registry names under its id, with its link, once the figure is
// read -- and none over a figure the read did not carry.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";

const rpc = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: (...a: unknown[]) => rpc(...a),
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) }),
    functions: { invoke: async () => ({ data: {} }) },
  },
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: null, session: null }) }));

import HiringTrends from "../pages/HiringTrends";
import PayTransparencyIndex from "../pages/PayTransparencyIndex";
import { INDEX_FIGURES, figureIdsIn, figureLinkLabel } from "@/lib/citable-figures";

vi.setConfig({ testTimeout: 30_000 });
// The page's own figures (the dated study sections below them carry "<anchor>-<key>" ids of their own).
const PAY = new Set<string>(INDEX_FIGURES["/pay-transparency"]);
const payIds = (el: HTMLElement) => figureIdsIn(el.innerHTML).filter((id) => !/^(study|laws|place)-\d{4}-\d{2}-/.test(id));
const linksIn = (el: HTMLElement) => Array.from(el.querySelectorAll<HTMLAnchorElement>("a[data-figure-link]"), (a) => [a.getAttribute("href"), a.textContent]);
beforeEach(() => { rpc.mockReset(); });

describe("the rendered pages carry their figure ids", () => {
  it("/hiring-trends: the four tiles, each with its link", async () => {
    // The rows and clock indexes-r04's browser-says test reads (a settled week with a prior one).
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-29T11:27:00Z"));
    const WEEKS = [
      { week_start: "2026-11-30", new_postings: 240000, entry_new: 20000, remote_new: 9000, closed: 100000, closed_flagged: 2000, live_new: 150000 },
      { week_start: "2026-12-07", new_postings: 251194, entry_new: 21992, remote_new: 9716, closed: 106457, closed_flagged: 2452, live_new: 162641 },
      { week_start: "2026-12-14", new_postings: 255561, entry_new: 25790, remote_new: 11286, closed: 809297, closed_flagged: 2870, live_new: 192153 },
      { week_start: "2026-12-21", new_postings: 150566, entry_new: 17223, remote_new: 7124, closed: 160000, closed_flagged: 685110, live_new: 128428 },
      { week_start: "2026-12-28", new_postings: 113937, entry_new: 11908, remote_new: 5456, closed: 43429, closed_flagged: 1414, live_new: 109988 },
    ];
    rpc.mockImplementation((fn: string) => Promise.resolve({ data: fn === "get_stats_cache" ? { computed_at: "2026-12-29T10:27:00Z", stale_parts: [], hiring_trends: WEEKS, trending_categories: [] } : null }));
    const { container } = render(<HelmetProvider><MemoryRouter><HiringTrends /></MemoryRouter></HelmetProvider>);
    await waitFor(() => expect(container.querySelector("[data-trends-tiles]")).not.toBeNull());
    expect(figureIdsIn(container.innerHTML)).toEqual([...INDEX_FIGURES["/hiring-trends"]]);
    expect(linksIn(container)).toEqual(INDEX_FIGURES["/hiring-trends"].map((id) => [`#${id}`, `#${id}`]));
    expect(container.querySelector("a[data-figure-link]")!.getAttribute("title")).toBe(figureLinkLabel("en"));
    vi.useRealTimers();
  });

  it("/pay-transparency: both figures when both were read", async () => {
    rpc.mockImplementation((fn: string) => Promise.resolve({
      data: fn === "get_transparency_cache"
        ? { computed_at: new Date().toISOString(), pay: { overall: { total: 1000, pay_pct: 31 }, categories: [], top_companies: [] }, coverage: { overall: { total: 1000, pay_pct: 31, mode_n: 400, mode_pct: 40 }, by_source: [] } }
        : null,
    }));
    const { container } = render(<HelmetProvider><MemoryRouter><PayTransparencyIndex /></MemoryRouter></HelmetProvider>);
    await waitFor(() => expect(container.querySelector("#states-work-mode")).not.toBeNull());
    expect(payIds(container)).toEqual([...INDEX_FIGURES["/pay-transparency"]]);
    expect(container.querySelector("#states-pay")!.textContent).toContain("31%");
    expect(container.querySelector("#states-work-mode")!.textContent).toContain("40%");
    expect(linksIn(container).map(([h]) => h).filter((h) => PAY.has(String(h).slice(1)))).toEqual(["#states-pay", "#states-work-mode"]);
  });

  it("/pay-transparency: no work-mode id when the coverage part was not read", async () => {
    rpc.mockImplementation((fn: string) => Promise.resolve({
      data: fn === "get_transparency_cache" ? { computed_at: new Date().toISOString(), pay: { overall: { total: 1000, pay_pct: 31 }, categories: [], top_companies: [] }, coverage: null } : null,
    }));
    const { container } = render(<HelmetProvider><MemoryRouter><PayTransparencyIndex /></MemoryRouter></HelmetProvider>);
    await waitFor(() => expect(container.querySelector("#states-pay")).not.toBeNull());
    expect(payIds(container)).toEqual(["states-pay"]);
    expect(linksIn(container).map(([h]) => h).filter((h) => PAY.has(String(h).slice(1)))).toEqual(["#states-pay"]);
  });
});
