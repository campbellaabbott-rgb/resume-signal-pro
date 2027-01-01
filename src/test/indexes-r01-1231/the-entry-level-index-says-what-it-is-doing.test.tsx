// THE ENTRY-LEVEL INDEX SAYS WHAT IT IS DOING (indexes round 1, 2026-12-31).
//
// Three defects, judged on the mounted page:
//  1. LOADING LOOKED LIKE NO DATA. Every tile printed "—" while the read was in
//     flight and the same "—" when it failed, with nothing to tell the two
//     apart -- the Ghost Job Index fixed this shape months ago.
//  2. THE METHOD PROMISED A RE-CHECK THE BOARD DOES NOT MAKE. "is re-checked
//     live when you click Apply": the live board asks the employer's system
//     again when a posting is OPENED and our last read is older than
//     VERIFY_ON_VIEW_AFTER_HOURS, where the system allows it -- the sentence
//     the Ghost Job Index already prints. "is dropped after 30 days" was also
//     wider than the rule, which drops a DATED posting past 30 days.
//  3. THE H1 SAT UNDER THE FIXED HEADER. py-10 left 40px above a heading that
//     a 56-64px fixed bar covers; /hiring-trends had the same fault.
// Red before this change: every case below.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";
import { VERIFY_ON_VIEW_AFTER_HOURS } from "@/lib/seo/source-copy";

const rpc = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: (...a: unknown[]) => rpc(...a),
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) }),
    functions: { invoke: async () => ({ data: {} }) },
  },
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: null, session: null }) }));

import EntryLevelIndex from "@/pages/EntryLevelIndex";
import HiringTrends from "@/pages/HiringTrends";

const mount = (el: JSX.Element) => render(<HelmetProvider><MemoryRouter>{el}</MemoryRouter></HelmetProvider>);
beforeEach(() => { rpc.mockReset(); });

describe("the Entry-Level Index tiles", () => {
  it("draw a busy skeleton, not a dash, while the read is in flight", () => {
    rpc.mockImplementation(() => new Promise(() => {}));
    const { container } = mount(<EntryLevelIndex />);
    const tiles = container.querySelector("[data-entry-tiles]")!;
    expect(tiles.getAttribute("aria-busy")).toBe("true");
    const figures = [...tiles.querySelectorAll(".text-2xl")].map((f) => f.textContent);
    expect(figures).toHaveLength(4);
    for (const f of figures) expect(f).not.toContain("—");
  });

  it("say the figures could not be read when every read fails, instead of four dashes", async () => {
    rpc.mockImplementation(() => Promise.resolve({ data: null }));
    const { container } = mount(<EntryLevelIndex />);
    await waitFor(() => expect(container.querySelector("[data-entry-unavailable]")).not.toBeNull(), { timeout: 4000 });
    expect(container.querySelector("[data-entry-tiles]")).toBeNull();
    expect(container.querySelector("[data-entry-unavailable]")!.textContent).toMatch(/could not read/i);
  }, 10_000);
});

describe("the Entry-Level Index leaderboard", () => {
  it("prints its counts with the thousands separator the bake prints (1,390 of 1,600, not 1390 of 1600)", async () => {
    rpc.mockImplementation((fn: string) => Promise.resolve({
      data: fn === "get_stats_cache"
        ? { computed_at: "2026-12-31T23:27:00Z", stale_parts: [], entry_stats: { total_entry: 100310, total_open: 771652, companies_with_entry: 12656, remote_entry: 4790, by_category: {} },
            entry_companies: [{ company: "Acme Health", company_token: "acmehealth", entry_roles: 1390, open_roles: 1600 }] }
        : null,
    }));
    const { container } = mount(<EntryLevelIndex />);
    await waitFor(() => expect(container.textContent).toContain("Acme Health"));
    expect(container.textContent).toContain("1,390 of 1,600 open");
    expect(container.textContent).not.toContain("1390 of 1600");
    // The opener described the ranking the RPC stopped doing in 20260908134000.
    expect(container.textContent).not.toMatch(/ranks the companies that post the most/);
    expect(container.textContent).toMatch(/ranks each job board by the share of its open roles that are early-career/);
  });
});

describe("the Entry-Level Index method", () => {
  it("states the re-check the board makes, on opening and past its hours, not on clicking Apply", async () => {
    rpc.mockImplementation(() => Promise.resolve({ data: null }));
    const { container } = mount(<EntryLevelIndex />);
    const text = container.textContent ?? "";
    expect(text).not.toMatch(/re-checked live when you click Apply/);
    expect(text).not.toMatch(/is dropped after 30 days/);
    expect(text).toContain(`more than ${VERIFY_ON_VIEW_AFTER_HOURS} hours ago`);
  });
});

describe("the headings clear the fixed header", () => {
  it.each([["/entry-level-index", <EntryLevelIndex key="e" />], ["/hiring-trends", <HiringTrends key="h" />]])(
    "%s: main is the skip link's target and leaves the header's height above the H1",
    (_path, el) => {
      rpc.mockImplementation(() => new Promise(() => {}));
      const { container } = mount(el);
      const main = container.querySelector("main")!;
      expect(main.id).toBe("main-content");
      expect(main.getAttribute("tabindex")).toBe("-1");
      expect(main.className).toMatch(/\bpt-24\b/);
      expect(main.className).not.toMatch(/\bpy-10\b/);
    },
  );
});
