// @vitest-environment node
/**
 * THE BAKE PRINTS A LANGUAGE CLUSTER ONLY WHEN IT HAS TWO LANGUAGES
 * (get-found round 35).
 *
 * Live 2026-12-31: /cv-standards/united-states (and 37 more English CV pages
 * with no translated twin) printed hreflang="en" and an x-default naming
 * itself, an alternate set for a page that has none. composeHtml now prints
 * the set only for two languages or more, by the rule React's HreflangLinks
 * follows (src/lib/seo/hreflang.ts).
 */
import { describe, expect, it } from "vitest";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { skipWithoutDist } from "./helpers/built-output";

const ROOT = resolve(__dirname, "../..");
const DIST = resolve(ROOT, "dist");
const TEMPLATE = readFileSync(resolve(ROOT, "index.html"), "utf8");

type Composer = { composeHtml: (page: Record<string, unknown>, deps: Record<string, unknown>) => string };
const load = async (): Promise<Composer> => (await import("../../scripts/prerender-seo.mjs")) as unknown as Composer;

const esc = (s: unknown) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const deps = () => ({
  template: TEMPLATE,
  D: { POSTING_LD_TAG_ID: "posting-ld", scannerAddressScript: () => "false" },
  esc,
  shell: (c: string) => c,
  preloadFor: () => "",
  publicHref: (p: string) => p,
  onTruncated: () => {},
});
const alternates = (html: string) => [...html.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)"/g)].map(([, hl, href]) => `${hl} ${href}`);
const page = (path: string, hreflang: Record<string, string> | null) => ({ path, title: "T", description: "D", content: "<p>x</p>", hreflang });

describe("composeHtml's hreflang", () => {
  it("prints nothing for a cluster of one language", async () => {
    const { composeHtml } = await load();
    expect(alternates(composeHtml(page("/cv-standards/united-states", { en: "/cv-standards/united-states" }), deps()))).toEqual([]);
    expect(alternates(composeHtml(page("/a", { en: "/a", "x-default": "/a" }), deps()))).toEqual([]);
    expect(alternates(composeHtml(page("/a", null), deps()))).toEqual([]);
  });

  it("prints every language and x-default on English for two or more", async () => {
    const { composeHtml } = await load();
    const html = composeHtml(page("/es/industrias/sales", { en: "/industries/sales", es: "/es/industrias/sales" }), deps());
    expect(alternates(html)).toEqual([
      "en https://resumebooster.work/industries/sales",
      "es https://resumebooster.work/es/industrias/sales",
      "x-default https://resumebooster.work/industries/sales",
    ]);
  });
});

/** Every built .html file. */
const htmlFiles = (dir: string): string[] =>
  readdirSync(dir).flatMap((n) => {
    if (n === "assets") return [];
    const f = join(dir, n);
    return statSync(f).isDirectory() ? htmlFiles(f) : n.endsWith(".html") ? [f] : [];
  });

describe.skipIf(skipWithoutDist(existsSync(join(DIST, "sitemap.xml"))))("the built pages (dist)", () => {
  it("no built page prints a cluster of fewer than two languages", () => {
    for (const f of htmlFiles(DIST)) {
      const langs = new Set(alternates(readFileSync(f, "utf8")).map((a) => a.split(" ")[0]).filter((hl) => hl !== "x-default"));
      if (langs.size === 0) continue;
      expect(langs.size, f.slice(DIST.length)).toBeGreaterThanOrEqual(2);
    }
  });
});
