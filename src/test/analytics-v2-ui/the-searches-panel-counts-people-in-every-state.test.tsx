/**
 * ROUND 3'S SEARCHES PANEL IN EVERY STATE. The board's term lists are
 * people's (the site, MCP, API); our own checks are one line, "N searches by
 * our own checks, not counted"; every term links to the jobs we have for it;
 * a zero-result term shows the board's "did you mean". Drawn empty, with one
 * row, huge, failed, from a server older than round 3, and with a split that
 * does not add up.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, waitFor } from "@testing-library/react";
import { ALL, RO, renderAt, server } from "./fixture";
import type { Row } from "@/pages/admin/analytics/api";
import { jobsNowHref, missSplit, searchSplit } from "@/pages/admin/analytics/searches";

beforeEach(() => { (globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= RO; });
afterEach(() => cleanup());
const text = (el: Element | null | undefined) => el?.textContent?.replace(/\s+/g, " ").trim() ?? "";

const SITE = { searches: 0, with_click: 0, with_apply: 0, terms: [], positions: [], suggestions: [] };
const emptyBoard = (): Row => ({
  scope: "people", total: 0, zero: 0, requests: 0, all_calls: 0, own_checks: 0, not_counted: 0, by_class: [], own_check_terms: [],
  top_terms: [], zero_terms: [], places: [], callers: [], agent_terms: [], trend: [],
});
const oneBoard = (): Row => ({
  ...emptyBoard(), total: 1, zero: 1, requests: 1, all_calls: 165, own_checks: 164, not_counted: 164,
  by_class: [{ class: "own_checks", counted: false, calls: 164, searches: 164, zero: 164 }, { class: "site", counted: true, calls: 1, searches: 1, zero: 1 }],
  own_check_terms: [{ q: "desinger", n: 164, zero: 164 }],
  top_terms: [{ q: "welder", n: 1, zero: 1, site: 1, mcp: 0, api: 0, other: 0, supply: 0 }],
  zero_terms: [{ q: "welder", location: "boise", n: 1, site: 1, mcp: 0, api: 0, last_at: "2026-12-26T10:00:00Z", did_you_mean: "welding" }],
  places: [{ location: "boise", n: 1 }], callers: [{ caller: "site", n: 1 }], trend: [{ day: "2026-12-26", n: 1, zero: 1 }],
});
const BIG = 1_234_567_890;
const hugeBoard = (): Row => {
  const terms = Array.from({ length: 500 }, (_, i) => ({ q: `term ${i}`, n: BIG - i, zero: i, site: BIG - i - 2, mcp: 1, api: 1, other: 0, supply: 9_999_999 }));
  return {
    ...emptyBoard(), total: 3 * BIG, zero: 500, requests: 4 * BIG, all_calls: 6 * BIG, own_checks: 2 * BIG, not_counted: 3 * BIG,
    by_class: [{ class: "site", counted: true, calls: 2 * BIG, searches: BIG, zero: 1 }, { class: "mcp", counted: true, calls: BIG, searches: BIG, zero: 0 },
      { class: "own_checks", counted: false, calls: 2 * BIG, searches: 2 * BIG, zero: 0 }, { class: "digest", counted: false, calls: BIG - 1, searches: 0, zero: 0 },
      { class: "unlabelled", counted: false, calls: 1, searches: 1, zero: 1 }],
    callers: [{ caller: "site", n: 2 * BIG }, { caller: "mcp", n: BIG }],
    top_terms: terms, zero_terms: terms.map((t) => ({ q: t.q, location: "", n: t.n, did_you_mean: null })),
    own_check_terms: terms.slice(0, 20).map((t) => ({ q: t.q, n: t.n, zero: 0 })),
  };
};
const at = (board: Row, extra: Row = {}) => renderAt("?s=searches", server({ all: { ...ALL, searches: { site: SITE, board }, ...extra } }));

describe("searchSplit, jobsNowHref, missSplit", () => {
  it("reads people, our own checks and the rest, and checks the split adds up", () => {
    expect(searchSplit(oneBoard())).toMatchObject({ scope: "people", counted: 1, site: 1, mcp: 0, api: 0, allCalls: 165, ownChecks: 164, otherNotCounted: 0, addsUp: true });
    expect(searchSplit(hugeBoard())).toMatchObject({ addsUp: true, otherNotCounted: BIG });
    expect(searchSplit({ ...oneBoard(), all_calls: 166 }).addsUp).toBe(false);
    expect(searchSplit({ ...oneBoard(), callers: [{ caller: "site", n: 2 }] }).addsUp).toBe(false);
    expect(searchSplit({ total: 9 }).scope).toBeNull(); // a server before round 3
  });
  it("links a term (and its place) to the board, and nothing to no words", () => {
    expect(jobsNowHref("registered nurse")).toBe("/jobs?q=registered+nurse");
    expect(jobsNowHref("c++ & rust", "new york")).toBe("/jobs?q=c%2B%2B+%26+rust&location=new+york");
    expect(jobsNowHref("  ")).toBeNull();
    expect(jobsNowHref(null)).toBeNull();
  });
  it("reads the miss log's match", () => {
    expect(missSplit({ board_misses_split: { people: 2, unmatched: 1, own_checks: 5, other: 0 } })).toEqual({ people: 2, unmatched: 1, ownChecks: 5, other: 0, known: true });
    expect(missSplit({}).known).toBe(false);
  });
});

describe("the Searches section", () => {
  it("empty: the tiles are 0, the lists say nothing recorded, and the maintenance line is 0", async () => {
    const { container } = at(emptyBoard());
    await waitFor(() => expect(container.querySelector("[data-own-checks]")).not.toBeNull());
    expect(text(container.querySelector("[data-own-checks]"))).toBe("0 searches by our own checks, not counted.");
    expect(text(container.querySelector('[data-search-tile="board_total"] [data-kpi-value]'))).toBe("0");
    expect(container.querySelector('[data-table="board_terms"]')).toBeNull();
    expect(container.querySelector('[data-table="zero_result_terms"]')).toBeNull();
    expect(container.querySelectorAll('[data-state="empty"]').length).toBeGreaterThanOrEqual(4);
    expect(container.querySelector('[data-split-adds="no"]')).toBeNull();
  });

  it("one row: people's term with its split and link, the did-you-mean, and the 164 probes as one line", async () => {
    const { container } = at(oneBoard());
    await waitFor(() => expect(container.querySelector('[data-table="board_terms"]')).not.toBeNull());
    expect(text(container.querySelector("[data-own-checks]"))).toBe("164 searches by our own checks, not counted.");
    const tile = container.querySelector('[data-search-tile="board_total"]');
    expect(text(tile)).toContain("Board searches by people");
    expect(text(tile)).toContain("site 1 · MCP 0 · API 0");
    const terms = container.querySelector('[data-table="board_terms"]')!;
    expect(text(terms)).not.toContain("desinger");
    expect(terms.querySelector("[data-jobs-now]")?.getAttribute("href")).toBe("/jobs?q=welder");
    const zero = container.querySelector('[data-table="zero_result_terms"]')!;
    expect(text(zero)).toContain("welding");
    expect(zero.querySelector("[data-jobs-now]")?.getAttribute("href")).toBe("/jobs?q=welder&location=boise");
    expect(text(container.querySelector('[data-table="own_check_terms"]'))).toContain("desinger");
    expect(text(container.querySelector('[data-table="search_callers"]'))).toContain("Our own checks");
    expect(text(container.querySelector("[data-calls-total]"))).toBe("165 calls in all.");
    expect(container.querySelector('[data-split-adds="no"]')).toBeNull();
  });

  it("huge: numbers keep their digits, long lists show their first rows, and the split still adds up", async () => {
    const { container } = at(hugeBoard());
    await waitFor(() => expect(container.querySelector('[data-table="board_terms"]')).not.toBeNull());
    expect(text(container.querySelector("[data-own-checks]"))).toBe("2,469,135,780 searches by our own checks, not counted.");
    expect(text(container.querySelector("[data-other-not-counted]"))).toBe("1,234,567,890 more from saved-search digests and calls that named no caller, not counted.");
    expect(text(container.querySelector('[data-search-tile="board_total"] [data-kpi-value]'))).toBe("3,703,703,670");
    expect(container.querySelectorAll('[data-table="board_terms"] tbody tr').length).toBe(20);
    expect(container.querySelectorAll('[data-table="board_terms"] [data-jobs-now]').length).toBe(20);
    expect(text(container.querySelector('[data-table="zero_result_terms"] tbody tr'))).toContain("—"); // no suggestion
    expect(container.querySelector('[data-split-adds="no"]')).toBeNull();
  });

  it("failed: every board figure says failed, and no maintenance line claims a 0", async () => {
    const { searches: _s, ...rest } = ALL;
    const { container } = renderAt("?s=searches", server({ all: { ...rest, errors: { searches: "analytics_searches: boom" } } }));
    await waitFor(() => expect(container.querySelector('[data-search-tile="board_total"] [data-stat="failed"]')).not.toBeNull());
    expect(container.querySelector("[data-own-checks]")).toBeNull();
    expect(container.querySelector("[data-search-scope]")).toBeNull();
    expect(container.querySelectorAll('[data-state="error"]').length).toBeGreaterThanOrEqual(4);
  });

  it("a server before round 3 is named: its numbers include our own checks", async () => {
    const { container } = renderAt("?s=searches", server()); // the shared fixture has no scope
    await waitFor(() => expect(container.querySelector('[data-search-scope="every-caller"]')).not.toBeNull());
    expect(text(container.querySelector('[data-search-tile="board_total"]'))).toContain("All board calls (every caller)");
    expect(container.querySelector("[data-own-checks]")).toBeNull();
  });

  it("a split that does not add up says so", async () => {
    const { container } = at({ ...oneBoard(), all_calls: 999 });
    await waitFor(() => expect(container.querySelector('[data-split-adds="no"]')).not.toBeNull());
  });
});

describe("Jobs demand: the miss log", () => {
  it("shows the match and labels unmatched rows honestly", async () => {
    const existing = { ...(ALL.existing as Row), board_misses: [{ q: "zookeeper", location: "", src: "list", n: 3, people: 1, unmatched: 2 }],
      board_misses_split: { people: 1, unmatched: 2, own_checks: 164, other: 1 } };
    const { container } = renderAt("?s=demand", server({ all: { ...ALL, existing } }));
    await waitFor(() => expect(container.querySelector("[data-miss-split]")).not.toBeNull());
    expect(text(container.querySelector("[data-miss-split]"))).toBe("1 by people · 2 unmatched (may include our own checks) · 164 by our own checks and 1 by digests or unlabelled calls, not listed.");
    const t = container.querySelector('[data-table="board_misses"]')!;
    expect(text(t)).toContain("May include our checks");
    expect(t.querySelector("[data-jobs-now]")?.getAttribute("href")).toBe("/jobs?q=zookeeper");
  });
  it("an older server's misses are labelled as possibly ours", async () => {
    const { container } = renderAt("?s=demand", server());
    await waitFor(() => expect(container.querySelector('[data-miss-split="unknown"]')).not.toBeNull());
  });
});

describe("Every board caller (round 3 review): the owner can count our own checks too", () => {
  it("callers=all sends search_callers: all, names itself as a chip, and the demand card says every caller", async () => {
    const inv = server();
    const { container } = renderAt("?s=demand&callers=all", inv);
    await waitFor(() => expect(container.querySelector('[data-filter-chip="search_callers"]')).not.toBeNull());
    const box = container.querySelector('[data-filter-control="search_callers"]') as HTMLInputElement;
    expect(box.checked).toBe(true);
    const sent = inv.mock.calls.map((c) => (c[1] as { filter?: Record<string, unknown> })?.filter).filter(Boolean);
    expect(sent.length).toBeGreaterThan(0);
    expect(sent.every((f) => f!.search_callers === "all")).toBe(true);
    const demand = () => text(container.querySelector('section[aria-label="Demand against supply, per search term"] [data-basis]'));
    expect(demand()).toContain("every caller: site, API, MCP, our own checks");
  });
  it("by default nothing asks for every caller", async () => {
    const inv = server();
    const { container } = renderAt("?s=demand", inv);
    await waitFor(() => expect(container.querySelector('[data-filter-control="search_callers"]')).not.toBeNull());
    expect((container.querySelector('[data-filter-control="search_callers"]') as HTMLInputElement).checked).toBe(false);
    expect(inv.mock.calls.some((c) => (c[1] as { filter?: Record<string, unknown> })?.filter?.search_callers !== undefined)).toBe(false);
    expect(container.querySelector('[data-filter-chip="search_callers"]')).toBeNull();
    expect(text(container.querySelector('section[aria-label="Demand against supply, per search term"] [data-basis]'))).toContain("people only: site, MCP, API");
  });
});
