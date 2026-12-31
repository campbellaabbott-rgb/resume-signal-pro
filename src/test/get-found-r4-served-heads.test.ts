/**
 * EVERY INDEXED PAGE'S HEAD, JUDGED ON THE BYTES THE BAKE WROTE (get-found
 * round 4, 2026-12-30). Runs in CI's built-output job over dist/ (skips
 * locally without a fresh build): for each sitemap URL, the rules of
 * scripts/seo-head-guard.mjs (a title and description inside their budgets and
 * never cut, every figure printed by the page itself, one H1), no two pages
 * with one description, and one board count across /jobs and the field pages
 * (round 1 found "26,000+" on /jobs beside 28,623 on every field page).
 * Duplicate TITLES are sitemap-prerender-parity.test.ts's.
 */
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { skipWithoutDist } from "./helpers/built-output";
import { headOf, headProblems, sharedHeads } from "../../scripts/seo-head-guard.mjs";

const ROOT = resolve(__dirname, "../..");
const DIST = resolve(ROOT, "dist");
const SITE = "https://resumebooster.work";
const built = existsSync(resolve(DIST, "index.html")) && existsSync(resolve(DIST, "sitemap.xml"));

/** Each sitemap URL's path, without a trailing slash, and the file the host serves for it. */
const sitemapPages = (): Array<[string, string]> => {
  const xml = readFileSync(resolve(DIST, "sitemap.xml"), "utf8");
  const out: Array<[string, string]> = [];
  for (const m of xml.matchAll(/<loc>([^<]+)<\/loc>/g)) {
    const url = m[1].trim();
    if (!url.startsWith(SITE)) continue;
    const path = url.slice(SITE.length).replace(/\/$/, "") || "/";
    const candidates = path === "/" ? [resolve(DIST, "index.html")] : [resolve(DIST, `.${path}/index.html`), resolve(DIST, `.${path}.html`)];
    const file = candidates.find((f) => existsSync(f));
    if (file) out.push([path, readFileSync(file, "utf8")]);
  }
  return out;
};

describe.skipIf(skipWithoutDist(built))("every sitemap page's title, description and H1 hold to its own body", () => {
  const pages = built ? sitemapPages() : [];

  it("read the sitemap's pages", () => {
    expect(pages.length).toBeGreaterThan(100);
  });

  it("gives every page a head inside its budgets, in figures its body prints, with one H1", () => {
    const bad = pages.flatMap(([path, html]) => headProblems(path, html).map((p) => `${path}: ${p}`));
    expect(bad, "Fix the page's write() in scripts/prerender-seo.mjs, or its builder in src/lib/seo/board-heads.ts").toEqual([]);
  });

  it("gives no two sitemap pages the same meta description", () => {
    const dupes = sharedHeads(pages, "description").map(([d, paths]) => `"${d.slice(0, 80)}" <- ${paths.join(", ")}`);
    expect(dupes).toEqual([]);
  });

  it("states one board count on /jobs and on every field page that states one", () => {
    const boardsIn = (d: string | null) => /(?:across|from) ([\d,]+) company job boards/.exec(d ?? "")?.[1] ?? null;
    const counts = new Map<string, string>();
    for (const [path, html] of pages) {
      if (path !== "/jobs" && !path.startsWith("/jobs/field/")) continue;
      const n = boardsIn(headOf(html).description);
      if (n) counts.set(path, n);
    }
    expect(new Set(counts.values()).size, JSON.stringify(Object.fromEntries(counts))).toBeLessThanOrEqual(1);
  });
});
