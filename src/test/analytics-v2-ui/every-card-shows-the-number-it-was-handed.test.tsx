/**
 * EVERY CARD SHOWS THE NUMBER IT WAS HANDED, ON THE BASIS IT NAMES. Each
 * section is drawn from the fixture and every number the owner reads is held
 * to the fixture row it came from: the KPI tiles and their like-for-like
 * deltas, the daily table with its quiet days as explicit zeros (and the days
 * adding up to the range total), search tiles and per-search ratios, source
 * shares on one base, the funnel, lifecycle, agents, data quality, live.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, waitFor, within } from "@testing-library/react";
import { ALL, DAILY, OVERVIEW, PREV_EXISTING, PREV_OVERVIEW, RO, kpi, renderAt, server } from "./fixture";
import { fmt, num, obj, rows } from "@/pages/admin/analytics/api";

beforeEach(() => { (globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= RO; });
afterEach(() => cleanup());

const ready = async (c: HTMLElement) => waitFor(() => expect(c.querySelector('[data-state="loading"]')).toBeNull(), { timeout: 4_000 });
const text = (el: Element | null | undefined) => el?.textContent?.replace(/\s+/g, " ").trim() ?? "";

describe("Overview", () => {
  it("each KPI tile is its fixture field, with the delta and the previous value of the like-for-like period", async () => {
    const { container } = renderAt("?s=overview", server());
    await waitFor(() => expect(text(kpi(container, "visitors")?.querySelector("[data-kpi-value]"))).toBe("61"));
    const ex = obj(ALL.existing);
    const expected: Record<string, number> = {
      visitors: num(OVERVIEW.actors), members: num(OVERVIEW.members), sessions: num(OVERVIEW.sessions), page_views: num(OVERVIEW.page_views),
      searches: num(OVERVIEW.searches), fits: num(OVERVIEW.fits), saves: num(OVERVIEW.saves), applies: num(OVERVIEW.applies),
      sign_ups: num(obj(ex.sign_ups).in_range), interviews: 5 + 2, mcp: 80 + 90, errors: num(OVERVIEW.errors), server_errors: 2 + 3,
    };
    for (const [k, v] of Object.entries(expected)) expect(text(kpi(container, k)?.querySelector("[data-kpi-value]")), k).toBe(fmt(v));
    await waitFor(() => expect(kpi(container, "visitors")?.querySelector("[data-delta]")).not.toBeNull());
    // 61 against the comparison period's 50 (never the server's own previous 999).
    expect(kpi(container, "visitors")!.querySelector("[data-delta]")!.getAttribute("data-delta")).toBe(((61 - 50) / 50).toFixed(3));
    expect(text(kpi(container, "visitors")!.querySelector("[data-kpi-previous]"))).toBe(`vs ${fmt(PREV_OVERVIEW.actors)}`);
    expect(text(kpi(container, "sign_ups")!.querySelector("[data-kpi-previous]"))).toBe(`vs ${fmt(obj(PREV_EXISTING.sign_ups).in_range)}`);
    // A previous of 0 has no percentage: "no earlier data", not "+∞%".
    expect(kpi(container, "sessions")!.querySelector("[data-delta]")).toBeNull();
    // Unfiltered and all-time tiles say so on the tile.
    expect(text(kpi(container, "sign_ups")!.querySelector("[data-basis]"))).toContain("filters don't apply");
    expect(text(kpi(container, "interviews")!.querySelector("[data-basis]"))).toContain("all time");
    expect(text(kpi(container, "mcp")!.querySelector("[data-basis]"))).toContain("UTC days");
    expect(kpi(container, "visitors")!.querySelector("[data-basis]")).toBeNull();
  });

  it("the daily table has one row per New York day, the two quiet days as 0, and its days add up to the totals", async () => {
    const { container } = renderAt("?s=overview", server());
    await ready(container);
    const line = container.querySelector("[data-day-check]")!;
    expect(line.getAttribute("data-day-check")).toBe("equal");
    expect(text(line)).toContain(`events ${fmt(OVERVIEW.events)}`);
    fireEvent.click(within(container.querySelector('section[aria-label="Every day"]') as HTMLElement).getByRole("button", { name: /as a table/ }));
    const table = container.querySelector('[data-table="daily"]')!;
    const body = [...table.querySelectorAll("tbody tr")].map((tr) => [...tr.querySelectorAll("td")].map((td) => text(td)));
    expect(body.map((r) => r[0])).toEqual(["2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24", "2026-12-25", "2026-12-26", "2026-12-27"]);
    expect(body[2].slice(1)).toEqual(["0", "0", "0", "0", "0", "0", "0", "0", "0"]);
    expect(body[5].slice(1).every((v) => v === "0")).toBe(true);
    expect(body[0][1]).toBe(String(DAILY[0].actors));
    expect(text(container.querySelector('[data-basis-line] [data-range-days]'))).toBe("Dec 21 – Dec 27, 2026");
  });

  it("days that do not add up to the total say so instead of passing quietly", async () => {
    const broken = { ...ALL, overview: { ...OVERVIEW, applies: num(OVERVIEW.applies) + 4 } };
    const { container } = renderAt("?s=overview", server({ all: broken }));
    await ready(container);
    const line = container.querySelector("[data-day-check]")!;
    expect(line.getAttribute("data-day-check")).toBe("differ");
    expect(text(line)).toContain("applies 15 by day against 19");
  });

  it("the comparison period is read with the same filters and the like-for-like range", async () => {
    const invoke = server();
    renderAt("?s=overview&country=US", invoke);
    await waitFor(() => expect(invoke.mock.calls.some((c) => c[0] === "overview")).toBe(true));
    const call = invoke.mock.calls.find((c) => c[0] === "overview")!;
    const q = call[1] as { from: string; to: string; filter: { country?: string } };
    expect(q.filter.country).toBe("US");
    expect(q.from).toBe("2026-12-14T05:00:00.000Z");
    expect(q.to).toBe("2026-12-20T15:01:00.000Z");
  });
});

describe("Searches", () => {
  it("tiles, shares of the same base, and ratios that can pass 1 shown as ratios", async () => {
    const { container } = renderAt("?s=searches", server());
    await ready(container);
    const site = obj(obj(ALL.searches).site);
    const tile = (k: string) => container.querySelector(`[data-search-tile="${k}"]`)!;
    expect(text(tile("searches").querySelector("[data-kpi-value]"))).toBe(fmt(site.searches));
    expect(text(tile("with_click"))).toContain(`${((90 / 210) * 100).toFixed(1)}% of searches`);
    expect(text(tile("board_total").querySelector("[data-kpi-value]"))).toBe("2,400");
    const welder = [...container.querySelectorAll('[data-table="search_terms"] tbody tr')].find((tr) => text(tr).startsWith("welder"))!;
    // 12 opens on 8 searches: 1.50 per search, not "150%".
    expect(text(welder)).toContain("1.50");
    expect(text(welder)).not.toContain("150");
    // The callers' shares are of board.total, the same base for every row.
    expect(text(container.querySelector('[data-barlist="Callers"]'))).toContain(`2,000· ${((2000 / 2400) * 100).toFixed(1)}%`);
  });
});

describe("Sources", () => {
  it("every share is of the range's visitors (the Visitors tile), never of the rows' sum", async () => {
    const { container } = renderAt("?s=sources", server());
    await ready(container);
    const list = text(container.querySelector('[data-barlist="Source"]'));
    expect(list).toContain(`40· ${((40 / 61) * 100).toFixed(1)}%`);
    expect(list).toContain(`30· ${((30 / 61) * 100).toFixed(1)}%`);
  });
});

describe("Funnels, Retention", () => {
  it("the funnel's percentages are of its own rows", async () => {
    const { container } = renderAt("?s=funnels", server());
    await waitFor(() => expect(container.querySelector("[data-funnel]")).not.toBeNull());
    const steps = [...container.querySelectorAll("[data-funnel-numbers]")].map(text);
    expect(steps).toEqual(["200 · 100.0% of start", "50 · 25.0% of start · 25.0% of step 1", "5 · 2.5% of start · 10.0% of step 2"]);
  });

  it("the lifecycle tiles are the fixture's, each a share of the same member count", async () => {
    const { container } = renderAt("?s=retention", server());
    await ready(container);
    const life = obj(obj(ALL.insights).lifecycle);
    for (const k of ["new", "active", "quiet", "at_risk", "churned"]) {
      const t = container.querySelector(`[data-lifecycle="${k}"]`)!;
      expect(text(t.querySelector("[data-kpi-value]")), k).toBe(fmt(life[k]));
      expect(text(t)).toContain(`${((num(life[k]) / 20) * 100).toFixed(1)}% of 20 members`);
    }
    expect(container.querySelector('[data-cell="2026-12-14:1"]')?.textContent).toBe("40%");
  });
});

describe("Agents, Data quality, Live", () => {
  it("MCP calls per UTC day: every day of the range, quiet days 0, the sum is the tile's", async () => {
    const { container } = renderAt("?s=agents", server());
    await ready(container);
    expect(text(container.querySelector("[data-mcp-total]"))).toBe("170 calls in 7 UTC days.");
  });

  it("shares, empty hours, freshness ages and the rollup check are the fixture's", async () => {
    const { container } = renderAt("?s=quality", server());
    await waitFor(() => expect(container.querySelector("[data-rollup-check]")).not.toBeNull());
    expect(text(container.querySelector('[data-share="cookieless"]'))).toContain("25.0% of events");
    expect(text(container.querySelector('[data-share="no_visitor"] [data-kpi-value]'))).toBe("0");
    // From the range's start (Dec 21 05:00 UTC) to now (15:00): 154 complete hours, 2 hold rows.
    const hours = container.querySelector("[data-empty-hours]")!;
    expect(rows(obj(ALL.quality).hours)).toHaveLength(2);
    expect(hours.getAttribute("data-empty-hours")).toBe("152");
    expect(text(hours)).toBe("152 of 154 complete hours recorded nothing.");
    const fresh = text(container.querySelector('[data-table="sources_recency"]'));
    expect(fresh).toContain("5 min ago");
    expect(fresh).toContain("2 d ago");
    expect(container.querySelector("[data-rollup-check]")!.getAttribute("data-rollup-check")).toBe("differ");
    expect(text(container.querySelector("[data-rollup-check]"))).toContain("differ by 10");
    expect(container.querySelector('[data-part-errors="none"]')).not.toBeNull();
  });

  it("live: thirty minutes laid out, quiet minutes 0, the events add up", async () => {
    const { container } = renderAt("?s=live", server());
    await waitFor(() => expect(container.querySelector("[data-live-sum]")).not.toBeNull());
    expect(text(container.querySelector("[data-live-sum]"))).toBe("9 events across the 30 minutes shown.");
    expect(text(container.querySelector('[data-live="actors"] [data-kpi-value]'))).toBe("3");
    expect(container.querySelector("[data-live-status]")!.getAttribute("data-live-status")).toBe("running");
  });
});
