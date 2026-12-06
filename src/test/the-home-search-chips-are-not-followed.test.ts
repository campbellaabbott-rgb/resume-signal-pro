// @vitest-environment node
/**
 * THE HOME SEARCH CHIPS ARE NOT FOLLOWED (SEO audit 2026-12-06, upgrade 5).
 *
 * The homepage's "Try" chips linked /jobs?q=nurse, /jobs?q=data+analyst,
 * /jobs?mode=remote and two more. Every one serves /jobs with canonical /jobs,
 * so the site's strongest page spent five followed links on copies of one
 * page. The chips still take a person to the search they clicked; both the
 * React hero and the baked homepage now mark them rel=TRY_CHIP_REL.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { TRY_CHIP_REL, TRY_CHIPS } from "../lib/home/search";

const HERO = readFileSync("src/components/home/HomeSearchHero.tsx", "utf8");
const BAKE = readFileSync("scripts/prerender-seo.mjs", "utf8");

describe("the home search chips are not followed", () => {
  it("every chip is a /jobs search address, and the shared rel is nofollow", () => {
    expect(TRY_CHIP_REL).toBe("nofollow");
    expect(TRY_CHIPS.length).toBeGreaterThan(0);
    for (const c of TRY_CHIPS) expect(c.to).toMatch(/^\/jobs\?/);
  });

  it("the React hero gives each chip link the shared rel", () => {
    const chip = /\{TRY_CHIPS\.map\(\(c\) => \(\s*<Link([\s\S]*?)>/.exec(HERO);
    expect(chip, "the chip <Link> in HomeSearchHero.tsx").not.toBeNull();
    expect(chip![1]).toMatch(/rel=\{TRY_CHIP_REL\}/);
  });

  it("the baked homepage's chip anchor carries the same rel, and no chip anchor is drawn without it", () => {
    expect(BAKE).toMatch(/export \{ TRY_CHIP_REL, TRY_CHIPS \} from "\.\.\/src\/lib\/home\/search"/);
    const anchors = [...BAKE.matchAll(/D\.TRY_CHIPS\.map\(\(c\) => `(<a [^`]*?>)/g)].map((m) => m[1]);
    expect(anchors.length).toBeGreaterThan(0);
    for (const a of anchors) expect(a).toContain('rel="${D.TRY_CHIP_REL}"');
  });
});
