// @vitest-environment jsdom
/**
 * THE 30-DAY TREND IS OUR SERVED COUNT, AND A SHORT SERIES SAYS NOTHING
 * (/companies round 9, feat/1230-companies-r9).
 *
 * get_company_directory_facts now answers trend_day / trend_n: the open roles
 * our board served on seven days five apart, ending trend_day, or NULL when
 * the reader refuses the series. The page:
 *   - reads it strictly (exactly seven whole non-negative counts and a day,
 *     else no trend; never padded, never clamped), and sums it over a group
 *     only when every board answered one ending the same day;
 *   - prints "Our daily count: A → B in the 30 days to <day>, up/down N" (or
 *     "no change"), wrapping, never truncated, with a basis naming the days
 *     and saying it is our count, not hiring;
 *   - draws a small line whose accessible name lists every day and count,
 *     in the text colour (no meaning carried by colour alone);
 *   - prints nothing without a series, while loading, when the reader
 *     failed, for a shared board name, or in field mode.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";

vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: vi.fn(async () => ({ data: [], error: null })) } }));

import {
  TREND_POINTS, TREND_SPAN_DAYS, TREND_STEP_DAYS, readFactsRow, readTrend, sumFacts, sumTrends, trendChange, trendDays,
  type BoardFacts, type DirectoryRow,
} from "@/components/companies/directory-model";
import { TileInsights } from "@/components/companies/TileInsights";
import { CompanyCard } from "@/components/companies/CompanyCard";

afterEach(() => cleanup());

const NOW = new Date(Date.now() - 60_000).toISOString();
const SERIES = [120, 124, 130, 128, 135, 139, 140];
const raw = (o: Record<string, unknown> = {}) => ({
  company_token: "acme", company: "Acme", field_open_n: null, read_n: 40, remote_n: 4, hybrid_n: 0, onsite_n: 30, pay_n: 10,
  agency: false, top_category: "engineering", top_category_n: 30, countries: [{ country: "US", n: 40 }], read_at: NOW, entry_n: 0,
  trend_day: "2026-12-29", trend_n: SERIES, ...o,
});
const facts = (o: Record<string, unknown> = {}): BoardFacts => readFactsRow(raw(o))!;
const row = (o: Partial<DirectoryRow> = {}): DirectoryRow => ({ token: "acme", name: "Acme", scope: ["acme"], open: 140, group: false, collided: false, openAt: NOW, ...o } as DirectoryRow);
const line = () => document.querySelector('[data-tile-line="trend"]');
const spark = () => document.querySelector("[data-tile-sparkline]");

describe("the shape matches the migration", () => {
  it("seven counts five days apart span thirty days, as tr_ser builds them", () => {
    expect([TREND_POINTS, TREND_STEP_DAYS, TREND_SPAN_DAYS]).toEqual([7, 5, 30]);
    const dir = resolve(__dirname, "../../../supabase/migrations");
    const sql = readFileSync(resolve(dir, readdirSync(dir).find((f) => f.startsWith("20261227150000_"))!), "utf8");
    expect(sql).toContain("% 5 = 0");
    expect(sql).toContain("s.snapshot_date BETWEEN w.day_end - 30 AND w.day_end");
    expect(sql).toContain("cardinality(s.pts) = 7");
    // The served count, never open_roles (which counts rows the board does not serve).
    expect(sql).toMatch(/array_agg\(s\.open_roles_served ORDER BY s\.snapshot_date\)/);
  });
});

describe("reading the series", () => {
  it("keeps a whole series with its end day", () => {
    expect(facts().trend).toEqual({ endDay: "2026-12-29", counts: SERIES });
    expect(readTrend("2026-12-29T00:00:00", SERIES.map(String))).toEqual({ endDay: "2026-12-29", counts: SERIES });
  });

  it.each([
    ["no day", { trend_day: null }],
    ["no counts", { trend_n: null }],
    ["a short series", { trend_n: SERIES.slice(1) }],
    ["a long series", { trend_n: [...SERIES, 141] }],
    ["a negative count", { trend_n: [...SERIES.slice(0, 6), -1] }],
    ["a fractional count", { trend_n: [...SERIES.slice(0, 6), 1.5] }],
    ["a missing count", { trend_n: [...SERIES.slice(0, 6), null] }],
    ["a bad day", { trend_day: "yesterday" }],
  ])("%s is no trend, never padded or clamped", (_, o) => {
    expect(facts(o).trend).toBeNull();
  });

  it("is read even when no dated role was", () => {
    expect(facts({ read_n: 0 }).trend).toEqual({ endDay: "2026-12-29", counts: SERIES });
  });

  it("names the seven days, oldest first, and the two ends' change in plain numbers", () => {
    const t = facts().trend!;
    expect(trendDays(t)).toEqual(["2026-11-29", "2026-12-04", "2026-12-09", "2026-12-14", "2026-12-19", "2026-12-24", "2026-12-29"]);
    expect(trendChange(t)).toEqual({ from: 120, to: 140, change: 20, direction: "up" });
    expect(trendChange({ endDay: "2026-12-29", counts: [50, 60, 40, 30, 30, 30, 35] })).toEqual({ from: 50, to: 35, change: 15, direction: "down" });
    expect(trendChange({ endDay: "2026-12-29", counts: [9, 12, 3, 9, 9, 9, 9] }).direction).toBe("flat");
  });

  it("a group sums day by day only when every board answered one ending the same day", () => {
    const a = facts({ company_token: "a" });
    const b = facts({ company_token: "b", trend_n: [1, 1, 1, 1, 1, 1, 2] });
    expect(sumFacts([a, b])!.trend).toEqual({ endDay: "2026-12-29", counts: [121, 125, 131, 129, 136, 140, 142] });
    expect(sumFacts([a, facts({ company_token: "b", trend_n: null })])!.trend).toBeNull();
    expect(sumFacts([a, facts({ company_token: "b", trend_day: "2026-12-28" })])!.trend).toBeNull();
    expect(sumTrends([])).toBeNull();
    // Nothing dated read on any board: the summed trend still stands.
    expect(sumFacts([facts({ company_token: "a", read_n: 0 }), facts({ company_token: "b", read_n: 0 })])!.trend?.counts[0]).toBe(240);
  });
});

describe("the tile line", () => {
  it("says the two ends and the change, with a dated basis", () => {
    render(<MemoryRouter><TileInsights facts={facts()} trend={facts().trend} /></MemoryRouter>);
    const btn = line()!.querySelector("button")!;
    expect(btn.textContent).toBe("Our daily count: 120 → 140 in the 30 days to 29 Dec 2026, up 20");
    const basis = document.getElementById(btn.getAttribute("aria-describedby") ?? "")?.textContent ?? "";
    expect(basis).toBe("Open roles our board listed for it in our daily count (taken at 02:30 UTC), on 29 Nov 2026 and every 5 days after it up to 29 Dec 2026. Our count of the roles we list, not the employer's own total and not a measure of hiring.");
  });

  it("down and no change are plain words with the numbers", () => {
    const { unmount } = render(<MemoryRouter><TileInsights facts={null} trend={{ endDay: "2026-12-29", counts: [50, 60, 40, 30, 30, 30, 35] }} /></MemoryRouter>);
    expect(line()!.querySelector("button")!.textContent).toBe("Our daily count: 50 → 35 in the 30 days to 29 Dec 2026, down 15");
    unmount();
    render(<MemoryRouter><TileInsights facts={null} trend={{ endDay: "2026-12-29", counts: [9, 12, 3, 9, 9, 9, 9] }} /></MemoryRouter>);
    expect(line()!.querySelector("button")!.textContent).toBe("Our daily count: 9 → 9 in the 30 days to 29 Dec 2026, no change");
  });

  it("the line's picture names every day and count, and carries no colour of its own", () => {
    render(<MemoryRouter><TileInsights facts={facts()} trend={facts().trend} /></MemoryRouter>);
    const svg = spark()!;
    expect(svg.getAttribute("role")).toBe("img");
    expect(svg.getAttribute("aria-label")).toBe(
      "Open roles over 30 days: 29 Nov 2026: 120, 4 Dec 2026: 124, 9 Dec 2026: 130, 14 Dec 2026: 128, 19 Dec 2026: 135, 24 Dec 2026: 139, 29 Dec 2026: 140",
    );
    const poly = svg.querySelector("polyline")!;
    expect(poly.getAttribute("stroke")).toBe("currentColor");
    expect(poly.getAttribute("points")!.split(" ")).toHaveLength(7);
    // Highest count at the top (smallest y), lowest at the bottom.
    const ys = poly.getAttribute("points")!.split(" ").map((p) => Number(p.split(",")[1]));
    expect(Math.min(...ys)).toBe(ys[6]);
    expect(Math.max(...ys)).toBe(ys[0]);
  });

  it("a series that never moved draws level, from a real series only", () => {
    render(<MemoryRouter><TileInsights facts={null} trend={{ endDay: "2026-12-29", counts: [5, 5, 5, 5, 5, 5, 5] }} /></MemoryRouter>);
    const ys = spark()!.querySelector("polyline")!.getAttribute("points")!.split(" ").map((p) => Number(p.split(",")[1]));
    expect(new Set(ys).size).toBe(1);
  });

  it("no series: no line and no picture, and the rest of the tile is unchanged", () => {
    render(<MemoryRouter><TileInsights facts={facts({ trend_n: null })} trend={null} /></MemoryRouter>);
    expect(line()).toBeNull();
    expect(spark()).toBeNull();
    expect(document.querySelector('[data-tile-stat="remote"]')).not.toBeNull();
  });

  it("nothing at all to say: nothing rendered", () => {
    const { container } = render(<MemoryRouter><TileInsights facts={null} trend={null} /></MemoryRouter>);
    expect(container.innerHTML).toBe("");
  });
});

describe("a card's states", () => {
  it("loading: a skeleton, no trend", () => {
    render(<MemoryRouter><CompanyCard row={row()} facts={undefined} growth={null} layoff={null} /></MemoryRouter>);
    expect(document.querySelector("[data-directory-facts-loading]")).not.toBeNull();
    expect(line()).toBeNull();
  });

  it("the reader failed: nothing about it", () => {
    render(<MemoryRouter><CompanyCard row={row()} facts={undefined} factsUnavailable growth={null} layoff={null} /></MemoryRouter>);
    expect(line()).toBeNull();
    expect(document.body.textContent).not.toMatch(/daily count/);
  });

  it("answered: the trend prints on the card", () => {
    render(<MemoryRouter><CompanyCard row={row()} facts={facts()} growth={null} layoff={null} /></MemoryRouter>);
    expect(line()?.textContent).toContain("Our daily count: 120 → 140 in the 30 days to 29 Dec 2026, up 20");
  });

  it("no dated role read but a served series: the trend alone", () => {
    render(<MemoryRouter><CompanyCard row={row()} facts={facts({ read_n: 0 })} growth={null} layoff={null} /></MemoryRouter>);
    expect(line()?.textContent).toContain("Our daily count: 120 → 140 in the 30 days to 29 Dec 2026");
    expect(document.querySelector('[data-tile-stat="remote"]')).toBeNull();
  });

  it("a board name two hiring systems share: nothing", () => {
    render(<MemoryRouter><CompanyCard row={row({ collided: true })} facts={facts()} growth={null} layoff={null} /></MemoryRouter>);
    expect(line()).toBeNull();
  });

  it("field mode counts one field, so the whole board's trend is not printed", () => {
    render(<MemoryRouter><CompanyCard row={row()} facts={facts({ field_open_n: 12 })} field="engineering" growth={null} layoff={null} /></MemoryRouter>);
    expect(line()).toBeNull();
  });
});

describe("the sentence is never clipped", () => {
  it("wraps instead of truncating, so a narrow tile cannot show a cut-off number", () => {
    render(<MemoryRouter><TileInsights facts={null} trend={facts().trend} /></MemoryRouter>);
    const btn = line()!.querySelector("button")!;
    expect(btn.className).not.toMatch(/\btruncate\b/);
    expect(btn.className).toContain("whitespace-normal");
    expect(line()!.className).not.toMatch(/\btruncate\b/);
  });
});
