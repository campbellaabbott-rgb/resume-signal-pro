// @vitest-environment node
/**
 * A FAILED BAKE IS AN ALARM (SEO audit 2026-11-28, upgrade 13).
 *
 * The owner's SEO-F10 choice stands: a failed bake never takes the site out
 * of search, and the host answers every address with the app template. That
 * template has no x-prerendered marker and names no page of its own, so every
 * address becomes an indexable copy of the homepage; the post-publish smoke
 * check only printed INFO, on one page. Now the smoke check and verify
 * section 03 share one verdict: a page is baked only with the marker AND a
 * canonical naming its own address. The failed-bake case below is this
 * repository's own index.html, the file the host falls back to.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { ALWAYS_BAKED, bakedPageVerdict } from "../../scripts/baked-page-verdict.mjs";

const SITE = "https://resumebooster.work";
const TEMPLATE = readFileSync("index.html", "utf8");
const baked = (canon: string) =>
  `<!doctype html><html><head><meta name="x-prerendered" content="1" /><link rel="canonical" href="${canon}" /><title>Pricing</title></head><body></body></html>`;

describe("a page is baked only with the marker and its own canonical", () => {
  it("the app template, what a failed bake serves everywhere, fails as no marker", () => {
    const v = bakedPageVerdict(SITE, "/pricing", 200, TEMPLATE);
    expect(v.ok).toBe(false);
    expect(v.detail).toMatch(/no x-prerendered marker/);
  });

  it("the baked homepage answering an unwritten address fails as another page's canonical", () => {
    const v = bakedPageVerdict(SITE, "/pricing", 200, baked(`${SITE}/`));
    expect(v.ok).toBe(false);
    expect(v.detail).toMatch(/canonical names https:\/\/resumebooster\.work\/, not this page/);
  });

  it("a baked page with its own canonical passes", () => {
    expect(bakedPageVerdict(SITE, "/pricing", 200, baked(`${SITE}/pricing`))).toEqual({ ok: true, detail: "/pricing: baked, canonical is its own address" });
    expect(bakedPageVerdict(`${SITE}/`, "/pricing", "200", baked(`${SITE}/pricing`)).ok).toBe(true);
  });

  it("a challenge is named as one, and another status fails with it", () => {
    expect(bakedPageVerdict(SITE, "/about", 403, "<title>Just a moment...</title>", "cf-mitigated: challenge").detail).toMatch(/CDN challenged \(HTTP 403\)/);
    expect(bakedPageVerdict(SITE, "/about", 502, "").detail).toBe("/about: HTTP 502");
  });

  it("the pages read are outside /jobs, and the smoke check and section 03 both use this verdict", () => {
    expect(ALWAYS_BAKED.length).toBeGreaterThanOrEqual(3);
    expect(ALWAYS_BAKED.every((p) => p.startsWith("/") && !p.startsWith("/jobs"))).toBe(true);
    const smoke = readFileSync("scripts/post-publish-smoke.mjs", "utf8");
    expect(smoke).toMatch(/import\("\.\/baked-page-verdict\.mjs"\)/);
    expect(smoke).not.toMatch(/info\("prerendered pages served"/);
    expect(readFileSync("scripts/verify-deploy.d/03-the-bake-served-every-page.sh", "utf8")).toMatch(/from "\.\/scripts\/baked-page-verdict\.mjs"/);
  });
});
