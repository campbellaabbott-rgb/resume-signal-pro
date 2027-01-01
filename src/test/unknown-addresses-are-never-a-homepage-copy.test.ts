/**
 * AN ADDRESS WE HAVE NO PAGE FOR IS NEVER AN INDEXABLE COPY OF THE HOMEPAGE
 * (get-found round 2: FALLBACK-1, SOFT404-1, GF1-08).
 *
 * Measured live 2026-12-30 with a Googlebot UA: /remote-jobs, /no-degree-jobs,
 * /jobs/field/nursing and /jobs/city/new-york answered 200 with the homepage's
 * title, `index, follow` and a canonical to "/". The host serves dist/index.html
 * for "/" AND for every path with no file of its own, so the build cannot make
 * those bytes say noindex without taking "/" out of search. The fix is the
 * edge worker in cloudflare/unknown-path-status/worker.mjs (an owner step to
 * deploy). This holds it to:
 *   - an unknown address: 404, noindex, follow, no canonical, no homepage body;
 *   - a real route the bake did not write (an unbaked posting, /auth): 200,
 *     and the head the fallback's own scripts give it, nothing more;
 *   - "/", every baked page (a field page, a locale page, a noindex stub) and
 *     anything that is not the fallback: passed through untouched;
 *   - the worker's route table is the router's, so no real page starts
 *     answering 404 when a route is added;
 *   - the user agent changes nothing (no cloaking).
 * The build-gated half (dist/'s homepage, fallback and sitemap pages) is in
 * sitemap-prerender-parity.test.ts.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { scannerAddressScript } from "@/lib/scanner-address";
import { FIELD_CITY_FIELDS, FIELD_CITY_METROS } from "@/data/field-city-landers";
import { CITY_PAGE_SLUGS as CITY_PAGE_SLUGS_D } from "@/data/city-pages";
import { BOARD_CATEGORY_SLUGS } from "@/lib/job-board-categories";
import { composeHtml } from "../../scripts/prerender-seo.mjs";
import worker, {
  ROUTES, SPLAT_ROUTES, FIELD_SLUGS, FIELD_CITY_FIELDS as FIELD_CITY_FIELDS_W, FIELD_CITY_METRO_SLUGS, CITY_PAGE_SLUGS, FALLBACK_MARKER, decide, hasRoute, isFallbackDocument, rewriteFallback,
} from "../../cloudflare/unknown-path-status/worker.mjs";

const ROOT = resolve(__dirname, "../..");
const SITE = "https://resumebooster.work";
const TEMPLATE = readFileSync(resolve(ROOT, "index.html"), "utf8");
const esc = (s: unknown) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const bake = (page: Record<string, unknown>): string =>
  composeHtml(
    { title: "A title", description: "A description", content: "<h1>A page</h1>", ...page } as never,
    { template: TEMPLATE, D: { POSTING_LD_TAG_ID: "posting-jsonld", scannerAddressScript }, esc, shell: (c: string) => c, preloadFor: () => "", publicHref: (p: string) => p, onTruncated: () => {} } as never,
  );

const FALLBACK = bake({
  path: "/",
  isFallback: true,
  title: "Resume Booster — Live Jobs Straight From Employers",
  content: "<h1>Live jobs</h1><p>HOMEPAGE-BODY</p>",
  jsonLd: [{ "@context": "https://schema.org", "@type": "WebApplication", name: "Resume Booster" }],
});

const robotsOf = (html: string) => [...html.matchAll(/<meta name="robots" content="([^"]*)"/g)].map((m) => m[1]);
const canonicalOf = (html: string) => /<link rel="canonical" href="([^"]*)"/.exec(html)?.[1] ?? null;

const UNKNOWN = ["/remote-jobs", "/no-degree-jobs", "/jobs/field/nursing", "/jobs/city/new-york", "/this-page-does-not-exist-1230", "/es", "/de", "/jobs/field", "/jobs/posting", "/jobs/posting/a/b/c/d"];
const REAL_UNBAKED = ["/auth", "/account/", "/jobs/posting/greenhouse/acme/123", "/jobs/posting/greenhouse:acme:123", "/jobs/company/acme", "/JOBS/Field/Healthcare", "/jobs/field/healthcare/", "/v1/anything", "/r/abc", "/privacy", "/terms", "/jobs/company/a%2Fb", "/jobs/company/careers.ulta.com/"];

describe("the worker's route table is the router's", () => {
  const appRoutes = (): string[] => {
    const src = readFileSync(resolve(ROOT, "src/App.tsx"), "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, " ").replace(/^\s*\/\/[^\n]*/gm, " ").replace(/\{\/\*[\s\S]*?\*\/\}/g, " ");
    return [...src.matchAll(/<Route\s+path="([^"]+)"/g)].map((m) => m[1]);
  };

  it("reads every route as a literal top-level path (a path={…} or a relative child would be missed, and 404)", () => {
    const src = readFileSync(resolve(ROOT, "src/App.tsx"), "utf8");
    expect(src).not.toMatch(/<Route[^>]*\spath=\{/);
    expect([...src.matchAll(/<Route\s+path="([^"]+)"/g)].map((m) => m[1]).filter((r) => r !== "*" && !r.startsWith("/"))).toEqual([]);
  });

  it("names every App.tsx route and no other (an absent one would answer a real page 404)", () => {
    const routes = appRoutes().filter((r) => r !== "*");
    expect(routes.length).toBeGreaterThan(40);
    expect([...ROUTES].sort()).toEqual([...new Set(routes)].sort());
  });

  it("knows every route with a splat child", () => {
    const src = readFileSync(resolve(ROOT, "src/App.tsx"), "utf8");
    const parents = [...src.matchAll(/<Route\s+path="(\/[^"]*)">[\s\S]{0,200}?<Route\s+path="\*"/g)].map((m) => m[1]);
    expect(parents.length).toBeGreaterThan(0);
    expect([...SPLAT_ROUTES].sort()).toEqual([...new Set(parents)].sort());
  });

  it("draws the same fields as the board", () => {
    expect([...FIELD_SLUGS]).toEqual([...BOARD_CATEGORY_SLUGS]);
    // get-found round 5: the field x city pairs FieldCityJobs draws.
    expect([...FIELD_CITY_FIELDS_W]).toEqual([...FIELD_CITY_FIELDS]);
    expect([...FIELD_CITY_METRO_SLUGS]).toEqual(FIELD_CITY_METROS.map((m) => m.slug));
    expect(hasRoute("/jobs/field/healthcare/chicago-il")).toBe(true);
    expect(hasRoute("/jobs/field/legal/chicago-il")).toBe(false);
    expect(hasRoute("/jobs/field/healthcare/gotham-ny")).toBe(false);
    // get-found round 16: the city pages CityJobs draws.
    expect([...CITY_PAGE_SLUGS]).toEqual([...CITY_PAGE_SLUGS_D]);
    expect(hasRoute("/jobs/in/chicago-il")).toBe(true);
    expect(hasRoute("/jobs/in/detroit-mi/")).toBe(true);
    expect(hasRoute("/jobs/in/gotham-ny")).toBe(false);
    expect(hasRoute("/jobs/in")).toBe(false);
  });

  it("matches as React Router does: case, trailing slash, one segment per param", () => {
    for (const p of REAL_UNBAKED) expect(hasRoute(p), p).toBe(true);
    for (const p of UNKNOWN) expect(hasRoute(p), p).toBe(false);
  });
});

describe("only the fallback document is touched", () => {
  it("the fallback marker is written into the fallback alone", () => {
    expect(isFallbackDocument(FALLBACK)).toBe(true);
    expect(isFallbackDocument(bake({ path: "/jobs/field/healthcare" }))).toBe(false);
    expect(isFallbackDocument(TEMPLATE), "the unbaked template").toBe(false);
    expect(FALLBACK.split(FALLBACK_MARKER).length - 1).toBe(1);
  });

  it("the homepage, at '/' and '/index.html', passes through: index, follow, canonical '/'", () => {
    expect(decide("/", FALLBACK)).toBeNull();
    expect(decide("/index.html", FALLBACK)).toBeNull();
    expect(robotsOf(FALLBACK)).toEqual(["index, follow"]);
    expect(canonicalOf(FALLBACK)).toBe(`${SITE}/`);
  });

  it("a baked page at its own address passes through: a field page, a locale page, a noindex stub, a sitemap posting", () => {
    const pages = [
      bake({ path: "/jobs/field/healthcare" }),
      bake({ path: "/fr/normes-cv/france", lang: "fr", hreflang: null }),
      bake({ path: "/v1/jobs", robots: "noindex, follow" }),
      bake({ path: "/jobs/posting/oracle/eiqg~us2~CX_1/177045" }),
    ];
    const at = ["/jobs/field/healthcare", "/fr/normes-cv/france", "/v1/jobs", "/jobs/posting/oracle/eiqg~us2~CX_1/177045"];
    pages.forEach((html, i) => expect(decide(at[i], html), at[i]).toBeNull());
  });

  it("an unknown address is 404; a real route the bake did not write is 200", () => {
    for (const p of UNKNOWN) expect(decide(p, FALLBACK), p).toEqual({ status: 404, rewrite: true });
    for (const p of REAL_UNBAKED) expect(decide(p, FALLBACK), p).toEqual({ status: 200, rewrite: true });
  });
});

describe("the rewritten fallback", () => {
  const out = rewriteFallback(FALLBACK);

  it("says noindex, follow once, names no canonical, and carries no homepage block or body", () => {
    expect(robotsOf(out)).toEqual(["noindex, follow"]);
    expect(canonicalOf(out)).toBeNull();
    expect(out).not.toContain('data-home-only="1"');
    expect(out).not.toContain("HOMEPAGE-BODY");
    expect(out).toContain('<div id="root"></div>');
  });

  it("keeps everything the app needs to run: its scripts, the fallback scripts, the rest of the head", () => {
    expect(out).toContain('<script type="module"');
    expect(out).toContain(FALLBACK_MARKER);
    expect(out).toContain("<script data-fallback-noindex>");
    expect(out).toContain('<meta name="x-prerendered" content="1" />');
    expect(out.length).toBeGreaterThan(FALLBACK.length / 4);
  });

  it("is what the fallback's own scripts leave in a browser at that address (no change for a person)", () => {
    window.history.replaceState({}, "", "/remote-jobs");
    const run = (html: string) => {
      const doc = new DOMParser().parseFromString(html, "text/html");
      document.head.innerHTML = doc.head.innerHTML;
      document.body.innerHTML = doc.body.innerHTML;
      for (const s of [...doc.querySelectorAll("script")]) {
        if (s.getAttribute("src") || (s.getAttribute("type") ?? "") !== "") continue;
        new Function(s.textContent ?? "")();
      }
      return {
        robots: [...document.head.querySelectorAll('meta[name="robots"]')].map((m) => m.getAttribute("content")),
        canonical: document.head.querySelector('link[rel="canonical"]'),
        root: document.getElementById("root")?.innerHTML,
        ld: document.querySelectorAll('script[type="application/ld+json"][data-home-only]').length,
      };
    };
    const browser = run(FALLBACK);
    const edge = run(out);
    expect(edge).toEqual(browser);
    expect(browser.robots).toEqual(["noindex, follow"]);
    window.history.replaceState({}, "", "/");
  });
});

describe("the fetch handler", () => {
  afterEach(() => vi.unstubAllGlobals());
  const html = (body: string, status = 200, type = "text/html; charset=utf-8") =>
    new Response(body, { status, headers: { "content-type": type, "content-encoding": "gzip", etag: '"x"' } });
  const call = async (url: string, body: string, init: RequestInit = {}, status = 200, type?: string) => {
    vi.stubGlobal("fetch", vi.fn(async () => html(body, status, type)));
    return worker.fetch(new Request(url, init));
  };

  it("answers an unknown address 404 with the rewritten document", async () => {
    const r = await call(`${SITE}/remote-jobs`, FALLBACK);
    expect(r.status).toBe(404);
    const text = await r.text();
    expect(robotsOf(text)).toEqual(["noindex, follow"]);
    expect(canonicalOf(text)).toBeNull();
    expect(r.headers.get("content-encoding")).toBeNull();
    expect(r.headers.get("x-rb-fallback")).toBe("unknown-path");
  });

  it("answers a real unbaked route 200, noindex", async () => {
    const r = await call(`${SITE}/jobs/posting/greenhouse/acme/123?utm=x`, FALLBACK);
    expect(r.status).toBe(200);
    expect(robotsOf(await r.text())).toEqual(["noindex, follow"]);
  });

  it("passes '/', a baked page, a non-HTML answer, an error and a POST through untouched", async () => {
    const home = await call(`${SITE}/?ref=abc`, FALLBACK);
    expect(home.status).toBe(200);
    expect(robotsOf(await home.text())).toEqual(["index, follow"]);
    const page = bake({ path: "/jobs/field/healthcare" });
    expect(await (await call(`${SITE}/jobs/field/healthcare`, page)).text()).toBe(page);
    expect((await call(`${SITE}/assets/x.js`, FALLBACK, {}, 200, "application/javascript")).status).toBe(200);
    expect((await call(`${SITE}/nope.html`, "Not found", {}, 404, "text/plain")).status).toBe(404);
    const err = await call(`${SITE}/remote-jobs`, FALLBACK, {}, 500);
    expect(err.status, "an origin error carrying the fallback is passed through").toBe(500);
    expect(await err.text()).toBe(FALLBACK);
    expect((await call(`${SITE}/remote-jobs`, FALLBACK, { method: "POST", body: "x" })).status).toBe(200);
  });

  it("answers a HEAD with the GET's status and no body", async () => {
    const r = await call(`${SITE}/remote-jobs`, FALLBACK, { method: "HEAD" });
    expect(r.status).toBe(404);
    expect(await r.text()).toBe("");
  });

  it("gives a crawler and a person the same status and bytes", async () => {
    const as = async (ua: string) => {
      const r = await call(`${SITE}/no-degree-jobs`, FALLBACK, { headers: { "user-agent": ua } });
      return [r.status, await r.text()];
    };
    expect(await as("Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)"))
      .toEqual(await as("Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 Chrome/131 Safari/537.36"));
  });

  it("fails open: a body it cannot read leaves the origin's answer", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => {
      const r = html(FALLBACK);
      Object.defineProperty(r, "clone", { value: () => { throw new Error("boom"); } });
      return r;
    }));
    const r = await worker.fetch(new Request(`${SITE}/remote-jobs`));
    expect(r.status).toBe(200);
  });
});
