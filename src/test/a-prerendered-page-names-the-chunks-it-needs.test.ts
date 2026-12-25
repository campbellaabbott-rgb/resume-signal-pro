import { describe, expect, it } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { skipWithoutDist } from "./helpers/built-output";
import { deferredPreloadFiles, preloadCapFor, preloadClosure } from "../../scripts/prerender-preload.mjs";

/**
 * A PRERENDERED PAGE NAMED ONE SCRIPT AND NEEDED THREE.
 *
 * Measured on the built output 2026-08-24: dist/jobs/index.html referenced
 * exactly one asset, the 808KB entry chunk. A phone therefore had to download
 * it, parse it, and only THEN let the router discover Jobs-*.js (176KB) — and
 * after parsing that, Footer-*.js (92KB). Three sequential round trips before
 * the board could paint, on a page whose server response already takes ~2.3s.
 *
 * modulepreload collapses them into one parallel fetch. It is a hint, not a
 * behaviour change: a stale or wrong filename costs one ignored request and
 * never a broken page, which is why the filenames are read from the build
 * output rather than written down.
 *
 * Since the SEO audit of 2026-11-18 (PERFORMANCE-1) the board's own pages
 * write those hints from a small script at the end of <body> once the first
 * frame is painted, not in the head, where they shared the line with the
 * render-blocking stylesheet; the files they name are the same.
 */
const ROOT = resolve(__dirname, "../..");
const SCRIPT = readFileSync(resolve(ROOT, "scripts/prerender-seo.mjs"), "utf8");

describe("a prerendered page names the chunks it needs", () => {
  it("chunk filenames are discovered from the build, never hardcoded", () => {
    // Hashes change every deploy; a literal would rot into a 404 hint.
    expect(SCRIPT).toMatch(/const chunkFor = \(prefix\) =>/);
    expect(SCRIPT).toMatch(/assetFiles\.find\(\(f\) => f\.startsWith\(`\$\{prefix\}-`\) && f\.endsWith\("\.js"\)\)/);
    expect(SCRIPT).not.toMatch(/modulepreload[^`]*assets\/Jobs-[A-Za-z0-9]{6}/);
  });

  it("each route preloads the chunk it runs (SEO-023: a posting page preloaded Jobs, never JobPosting)", () => {
    // The map from a page to its route chunk is scripts/prerender-preload.mjs
    // routeChunkPrefix, tested in seo-bake-helpers.test.ts; the bake reads it.
    expect(SCRIPT).toMatch(/const prefix = routeChunkPrefix\(path\);/);
    expect(SCRIPT).toMatch(/preloadClosure\(route, \{ readChunk, entry: ENTRY_CHUNK, cap: preloadCapFor\(prefix\) \}\)/);
  });

  it("every route chunk names its whole static closure, the homepage's (first-visit round, 2026-12-19) and every other baked route's (load-time round, 2026-12-24)", () => {
    for (const p of ["HomePage", "Jobs", "JobPosting", "PricingPage", "Index"]) expect(preloadCapFor(p), p).toBeGreaterThanOrEqual(64);
    // A page with no route chunk keeps the old twelve.
    expect(preloadCapFor(null)).toBe(12);
    // A board chunk importing 70 files: all of them, where twelve were named before.
    const deps = Array.from({ length: 70 }, (_, i) => `d${i}-x.js`);
    const chunks: Record<string, string> = { "Jobs-h.js": deps.map((d) => `import"./${d}";`).join("") };
    const readChunk = (f: string) => chunks[f] ?? "";
    expect(preloadClosure("Jobs-h.js", { readChunk, cap: preloadCapFor("Jobs") })).toHaveLength(71);
    expect(preloadClosure("Jobs-h.js", { readChunk })).toHaveLength(12);
  });

  it("a missing chunk warns instead of emitting a broken hint", () => {
    expect(SCRIPT).toMatch(/preload hint skipped/);
  });

  it("the hints are actually injected: into the head, or, on the board's pages, at the end of <body>", () => {
    expect(SCRIPT).toMatch(/headExtra \+= preloadFor\(path, \{ fallback: isFallback \}\);/);
    expect(SCRIPT).toMatch(/html = putVerbatim\(html, "<\/body>", `\$\{routeTail\}<\/body>`\);/);
  });

  // Only meaningful after a build; skipped rather than failed on a clean tree,
  // because the source assertions above already hold the contract.
  const jobsHtml = resolve(ROOT, "dist/jobs/index.html");
  it.skipIf(skipWithoutDist(existsSync(jobsHtml)))("the built /jobs page carries both hints", () => {
    const html = readFileSync(jobsHtml, "utf8");
    // In the head, or written after the first paint (PERFORMANCE-1).
    const hints = [...[...html.matchAll(/<link rel="modulepreload" href="\/assets\/([^"]+)"/g)].map((m) => m[1]), ...deferredPreloadFiles(html)];
    expect(hints.some((h) => h.startsWith("Jobs-")), `hints were ${JSON.stringify(hints)}`).toBe(true);
    expect(hints.some((h) => h.startsWith("Footer-")), `hints were ${JSON.stringify(hints)}`).toBe(true);
    // Every hinted file must exist, or the browser wastes a request.
    for (const h of hints) {
      expect(existsSync(resolve(ROOT, "dist/assets", h)), `${h} is hinted but not built`).toBe(true);
    }
  });
});
