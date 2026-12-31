// @vitest-environment node
/**
 * THE BUILT PAGES' LANGUAGE ALTERNATES HOLD TOGETHER (get-found round 35).
 *
 * Read from dist after a bake; skipped when there is none (skipWithoutDist, so the
 * built-output CI job, which builds first and sets RB_REQUIRE_DIST=1, picks it and runs it). For every built
 * page that prints hreflang links: each alternate is a built page of its own,
 * written in the language its code names (<html lang>), canonical to itself,
 * indexable, in the sitemap, and printing the very same set back; x-default
 * names the English member; the page lists itself.
 *
 * The rule that a set of one language prints nothing is held in the bake's
 * own test, which ships with the bake change (r35/bake-hreflang.patch).
 */
import { describe, expect, it } from "vitest";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { skipWithoutDist } from "./helpers/built-output";

const ROOT = resolve(__dirname, "../..");
const DIST = resolve(ROOT, "dist");
const SITE = "https://resumebooster.work";
const built = existsSync(join(DIST, "sitemap.xml"));

type Page = { path: string; lang: string | null; canonical: string | null; robots: string; alternates: Map<string, string>; twice: string[] };

/** Every built .html file, as the path it serves. */
function htmlFiles(dir: string, base = ""): Array<{ file: string; path: string }> {
  const out: Array<{ file: string; path: string }> = [];
  for (const name of readdirSync(dir)) {
    if (name === "assets") continue;
    const file = join(dir, name);
    if (statSync(file).isDirectory()) out.push(...htmlFiles(file, `${base}/${name}`));
    else if (name.endsWith(".html")) {
      const stem = name.slice(0, -5);
      out.push({ file, path: stem === "index" ? base || "/" : `${base}/${stem}` });
    }
  }
  return out;
}

function parse(path: string, html: string): Page {
  const head = html.slice(0, html.indexOf("</head>") + 1 || undefined);
  const alternates = new Map<string, string>();
  const twice: string[] = [];
  for (const [, hl, href] of head.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)"/g)) {
    if (alternates.has(hl)) twice.push(hl);
    alternates.set(hl, href);
  }
  return {
    path,
    lang: head.match(/<html lang="([^"]*)"/)?.[1] ?? null,
    canonical: head.match(/<link rel="canonical" href="([^"]+)"/)?.[1] ?? null,
    robots: head.match(/<meta name="robots" content="([^"]*)"/)?.[1] ?? "",
    alternates,
    twice,
  };
}

/** The site path an absolute href names, or the whole href when it is another origin's (which then matches no page). */
const toPath = (href: string) => {
  const u = new URL(href, SITE);
  if (u.origin !== SITE) return href;
  return decodeURI(u.pathname).replace(/\/+$/, "") || "/";
};

describe.skipIf(skipWithoutDist(built))("the built pages' hreflang (dist)", () => {
  const pages = new Map<string, Page>();
  if (built) {
    for (const { file, path } of htmlFiles(DIST)) {
      // A dotted path is served from its own directory's index; the first read wins.
      if (!pages.has(path)) pages.set(path, parse(path, readFileSync(file, "utf8")));
    }
  }
  const sitemap = built ? new Set([...readFileSync(join(DIST, "sitemap.xml"), "utf8").matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, l]) => toPath(l))) : new Set<string>();
  const clustered = [...pages.values()].filter((p) => p.alternates.size > 0);

  it("finds the translated families in the build", () => {
    expect(clustered.some((p) => p.path.startsWith("/es/industrias/"))).toBe(true);
    expect(clustered.some((p) => p.path.startsWith("/fr/normes-cv/"))).toBe(true);
    expect(pages.get("/es/revisar-curriculum")?.alternates.size ?? 0).toBeGreaterThan(0);
  });

  it("no page prints a language code twice", () => {
    for (const page of clustered) expect(page.twice, page.path).toEqual([]);
  });

  it("every alternate is a built, indexable page in its own language that names the same set back", () => {
    for (const page of clustered) {
      const langs = [...page.alternates.keys()].filter((hl) => hl !== "x-default");
      expect(page.alternates.has("x-default"), `${page.path} has no x-default`).toBe(true);
      expect(toPath(page.alternates.get("x-default")!), `${page.path} x-default is not its English member`).toBe(
        page.alternates.has("en") ? toPath(page.alternates.get("en")!) : "",
      );
      expect(page.lang && page.alternates.has(page.lang) ? toPath(page.alternates.get(page.lang)!) : null, `${page.path} does not list itself under <html lang="${page.lang}">`).toBe(page.path);
      for (const hl of langs) {
        const target = toPath(page.alternates.get(hl)!);
        const twin = pages.get(target);
        expect(twin, `${page.path} names ${target} (${hl}), which has no built page`).toBeDefined();
        expect(twin!.lang, `${target} is named as ${hl} but is <html lang="${twin!.lang}">`).toBe(hl);
        expect(twin!.canonical && toPath(twin!.canonical), `${target} is canonical to another page`).toBe(target);
        expect(/noindex/i.test(twin!.robots), `${target} is noindex`).toBe(false);
        expect(sitemap.has(target), `${target} is not in the sitemap`).toBe(true);
        expect(JSON.stringify([...twin!.alternates].sort()), `${target} does not print the set ${page.path} prints`).toBe(
          JSON.stringify([...page.alternates].sort()),
        );
      }
    }
  });

  it("a page canonical to another page prints no alternates", () => {
    for (const page of clustered) {
      expect(page.canonical && toPath(page.canonical), `${page.path} prints hreflang but is canonical elsewhere`).toBe(page.path);
    }
  });
});
