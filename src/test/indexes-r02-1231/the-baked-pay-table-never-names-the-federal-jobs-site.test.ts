// THE BAKED /pay-transparency TABLE NEVER NAMES THE FEDERAL JOBS SITE, AND THE
// BAKED GHOST ANSWER READS THE WINDOW AND THE CARRIED PARTS (indexes round 2,
// review HIGH + MEDIUM; applied with r02/prerender-seo.patch once debug-d2 merges).
//
// The crawler's "By hiring system" table labelled rows with systemLabel, which
// spells the federal feed's key as the site's name, while the browser table
// prints publicSourceLabel. And the bake's answer sentence dated a carried
// median by the row's fresh stamp and typed its window.
// The served English copy the caller hands the builder (indexes rounds 4-5).
import { withTrendsCopy } from "../indexes-r04-0101/trends-copy";
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { publicSourceLabel, FEDERAL_FEED_LABEL } from "@/lib/public-source-label";
import { FRESH_FENCE_DAYS } from "@/lib/hiring-trends-trust";
import { codeOf } from "../helpers/strip-comments";

const BAKE = readFileSync(resolve(__dirname, "../../../scripts/prerender-seo.mjs"), "utf8");
function build(payload: unknown) {
  const a = BAKE.indexOf("// >>> DATA-PAGE FIGURE BUILDER START");
  const b = BAKE.indexOf("// <<< DATA-PAGE FIGURE BUILDER END");
  // eslint-disable-next-line no-new-func
  const [fn] = new Function(`${BAKE.slice(a, b)}; return [dataPageFigures];`)();
  return fn(withTrendsCopy(payload));
}
const at = "2026-12-31T23:00:00Z";
const GHOST = { total_open: 771681, closed_90d: 1, median_days_open: 16, posted_coverage_pct: 98.5, computed_at: at };

describe("the bake", () => {
  it("labels hiring systems with publicSourceLabel and passes the board's window", () => {
    const code = codeOf(BAKE);
    expect(code).toContain('systemName: (source) => D.publicSourceLabel(source)');
    expect(code).toContain("fenceDays: D.FRESH_FENCE_DAYS");
    expect(code).not.toContain("no dated posting older than 30 days${median");
  });

  it("prints the federal feed by description in the pay table", () => {
    const out = build({
      systemName: (s: string) => publicSourceLabel(s) ?? s,
      transparency: {
        computed_at: at, stale_parts: [],
        coverage: { overall: { total: 100, pay_pct: 50, mode_n: 40, mode_pct: 40 }, by_source: [
          { source: "workday", total: 90, pay_pct: 50, mode_pct: 40 }, { source: "usajobs", total: 10, pay_pct: 100, mode_pct: 100 },
        ] },
        pay: { overall: { total: 100, pay_pct: 50 }, categories: [], top_companies: [] },
      },
    });
    expect(out.pay.html).toContain(FEDERAL_FEED_LABEL);
    expect(out.pay.html).not.toMatch(/usajobs/i);
  });

  it("drops a carried median and withholds carried counts in the answer", () => {
    const ans = (parts: string[]) => build({ fenceDays: FRESH_FENCE_DAYS, stats: { computed_at: at, stale_parts: [], ghost_stats: { ...GHOST, stale_parts: parts } } }).ghost.answer ?? null;
    expect(ans([])).toContain(`older than ${FRESH_FENCE_DAYS} days; their median age is 16 days`);
    expect(ans(["median_days_open"])).not.toContain("median age");
    expect(ans(["counts"])).toBeNull();
  });
});
