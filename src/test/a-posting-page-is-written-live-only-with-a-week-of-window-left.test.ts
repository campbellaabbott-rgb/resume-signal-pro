// @vitest-environment node
/**
 * A POSTING PAGE IS WRITTEN LIVE ONLY WITH A WEEK OF WINDOW LEFT (SEO audit
 * 2026-12-06, upgrade 3).
 *
 * Static pages cannot change between publishes, which come about weekly. Of
 * 50 posting pages sampled from the 12-06 bake, 16 were already 28-30 days
 * past their employer's date: from 12-07 they broke their own "served for at
 * most 30 days" sentence while the sitemap still listed them. Now a carried
 * page with under POSTING_MIN_DAYS_LEFT days of window retires at the bake,
 * and a new pick with under that is not taken.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { POSTING_MIN_DAYS_LEFT, postingHasRunway, postingRunwaySplit } from "../../scripts/prerender-pages.mjs";

const TODAY = "2026-12-06";

describe("a posting page is written live only with a week of window left", () => {
  it("the runway is a week", () => {
    expect(POSTING_MIN_DAYS_LEFT).toBe(7);
  });

  it("a window closing 7 days out has runway; 6 days out does not; an unreadable date is not judged here", () => {
    expect(postingHasRunway("2026-12-13", TODAY)).toBe(true);
    expect(postingHasRunway("2026-12-12", TODAY)).toBe(false);
    expect(postingHasRunway("2026-12-06", TODAY)).toBe(false);
    expect(postingHasRunway(null, TODAY)).toBe(true);
    expect(postingHasRunway("not a date", TODAY)).toBe(true);
  });

  it("the 12-06 sample's case: posted 11-06, window closing 12-06, retires at the 12-06 bake", () => {
    const carried = [{ id: "old", v: "2026-12-06" }, { id: "fresh", v: "2026-12-30" }, { id: "edge", v: "2026-12-13" }, { id: "close", v: "2026-12-09" }];
    const { keep, retire } = postingRunwaySplit(carried, { today: TODAY, validThroughOf: (x) => x.v });
    expect(keep.map((x) => x.id)).toEqual(["fresh", "edge"]);
    expect(retire.map((x) => x.id)).toEqual(["old", "close"]);
  });

  it("the bake retires short-runway carried pages and refuses short-runway new picks, before and after the detail read", () => {
    const bake = readFileSync("scripts/prerender-seo.mjs", "utf8");
    expect(bake).toMatch(/postingRunwaySplit\(detailed, \{ today: TODAY, validThroughOf: \(d\) => D\.postingValidThrough\(d\.job\) \}\)/);
    expect(bake).toMatch(/if \(!eligibleRow\(j\)\) return false;\s*if \(!hasRunway\(j\)\)/);
    expect(bake).toMatch(/!describedEnough\(c\.description\)\) continue;\s*if \(!hasRunway\(c\.job\)\)/);
    // The runway split comes before the carried count the fresh budget is computed from.
    expect(bake.indexOf("postingRunwaySplit(detailed")).toBeLessThan(bake.indexOf("const carriedLive = detailed.length;"));
  });
});
