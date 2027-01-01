// THE CRAWLER'S WEEK-BY-WEEK TABLE SAYS WHAT THE BROWSER'S SAYS (indexes round
// 3, 2027-01-01). The bake's figure builder is evaluated alone by its guards
// and cannot import src/lib/trends-weeks.ts, so it mirrors readWeeks; this runs
// both over one grid of stamps, carried states, record ages and rows, and fails
// on any disagreement in a week's state, its change or its takedown cell. It
// also holds the bake's remote figure to the browser's share over live_new
// (audit #15: the bake printed a count "FLOOR" where the page printed a share).
// Red before scripts/prerender-seo.mjs carries indexes-1231/r03's patch: the
// crawler page had no weekly table.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { readWeeks, weekSpanLabel } from "@/lib/trends-weeks";
import { closureVerdict, remoteShareOf, weekInsideFence } from "@/lib/hiring-trends-trust";
import { withTrendsCopy } from "../indexes-r04-0101/trends-copy";

const SRC = readFileSync(resolve(__dirname, "../../../scripts/prerender-seo.mjs"), "utf8");
const START = "// >>> DATA-PAGE FIGURE BUILDER START";
const END = "// <<< DATA-PAGE FIGURE BUILDER END";
const build = (() => {
  const a = SRC.indexOf(START);
  const b = SRC.indexOf(END);
  const raw = new Function(`${SRC.slice(a, b)}; return dataPageFigures;`)() as (p: unknown) => { trends: { html: string } };
  // The real caller hands /hiring-trends its copy (indexes round 4).
  return (p: unknown) => raw(withTrendsCopy(p));
})();
const parse = (html: string) => new DOMParser().parseFromString(`<body>${html}</body>`, "text/html").body;

const ROWS = [
  { week_start: "2026-11-30", new_postings: 240000, entry_new: 20000, remote_new: 9000, closed: 100000, closed_flagged: 2000, live_new: 150000 },
  { week_start: "2026-12-07", new_postings: 251194, entry_new: 21992, remote_new: 9716, closed: 106457, closed_flagged: 2452, live_new: 162641 },
  { week_start: "2026-12-14", new_postings: 255561, entry_new: 25790, remote_new: 11286, closed: 809297, closed_flagged: 2870, live_new: 192153 },
  { week_start: "2026-12-21", new_postings: 150566, entry_new: 17223, remote_new: 7124, closed: 69934, closed_flagged: 1332, live_new: 128428 },
  { week_start: "2026-12-28", new_postings: 113937, entry_new: 11908, remote_new: 5456, closed: 43429, closed_flagged: 1414, live_new: 109988 },
];
const STAMPS = ["2026-12-29T10:27:00Z", "2026-12-30T12:00:00Z", "2026-12-31T23:27:00Z", "2027-01-02T09:00:00Z"];
const SETS = [ROWS, ROWS.slice(1), ROWS.map((r, i) => (i === 1 ? { ...r, new_postings: 0 } : r))];
const GRID = STAMPS.flatMap((at) => [false, true].flatMap((carried) => [30, 170].flatMap((days) =>
  SETS.map((rows) => ({ at, carried, record: { closed_90d: 1_462_394, observed_days: days }, rows })))));

const bakedRows = (g: (typeof GRID)[number]) => {
  const html = build({
    stats: { computed_at: g.at, stale_parts: g.carried ? ["hiring_trends"] : [], ghost_stats: g.record, hiring_trends: g.rows, trending_categories: [] },
    transparency: null, freshness: null,
  }).trends.html;
  const table = parse(html).querySelector("[data-trends-weeks] table");
  // Since indexes round 4 the week cell is a row header (th scope=row), as in the browser's table.
  return [...(table?.querySelectorAll("tbody tr") ?? [])].map((tr) => [tr.querySelector("th")?.textContent ?? "", ...[...tr.querySelectorAll("td")].map((td) => td.textContent ?? ""), tr.getAttribute("data-week-state") ?? ""]);
};
const stateOf = (cell: string) => /so far/.test(cell) ? "so_far" : /filling in/.test(cell) ? "filling_in" : /settled/.test(cell) ? "settled" : "unknown";
const changeOf = (cell: string) => (cell === "—" ? null : Number(cell.replace("%", "").replace("\u2212", "-")));

describe("the baked weekly table and the browser's", () => {
  it.each(GRID.map((g, i) => [i, g] as const))("agree on every week (case %i)", (_i, g) => {
    // The browser draws the rows inside the fence at the stamp; the bake is handed what the SQL returned.
    const rows = g.rows.filter((w) => weekInsideFence(w.week_start, g.at));
    const browser = readWeeks(rows, { at: g.at, carried: g.carried, recordDays: g.record.observed_days }).reverse();
    const baked = bakedRows({ ...g, rows });
    expect(baked.length).toBe(browser.length);
    baked.forEach((cells, i) => {
      const b = browser[i];
      const label = `${b.week.week_start} at ${g.at}${g.carried ? " carried" : ""}`;
      expect(cells[0], label).toContain(weekSpanLabel(b.week.week_start));
      expect(stateOf(cells[0]), label).toBe(b.state);
      expect(cells[4], label).toBe(b.state);
      expect(changeOf(cells[2]), label).toBe(b.change);
      const v = closureVerdict(b.week, g.record);
      expect(cells[3], label).toBe(v.state === "published" ? v.closed.toLocaleString("en-US") : "withheld");
    });
  });

  it("prints the remote figure as the browser's share over the week's still-listed roles", () => {
    const html = build({
      stats: { computed_at: STAMPS[2], stale_parts: [], ghost_stats: { closed_90d: 1_462_394, observed_days: 170 }, hiring_trends: ROWS, trending_categories: [] },
      transparency: null, freshness: null,
    }).trends.html;
    const text = parse(html).textContent ?? "";
    const share = Math.round(100 * remoteShareOf(ROWS[3])!);
    // The browser's tile, in its words (indexes round 4).
    expect(text).toMatch(new RegExp(`(?:^|\\D)${share}%\\s*—\\s*of (?:that|last) week's new roles still on the board state remote`));
    expect(text).not.toMatch(/a FLOOR, not a share/);
  });
});
