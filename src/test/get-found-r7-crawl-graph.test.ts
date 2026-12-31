// @vitest-environment node
/**
 * THE SITE AS A CRAWLER WALKS IT (get-found round 7, internal linking).
 *
 * scripts/crawl-graph-guard.mjs walks the bake's own output from "/" through
 * followed links between indexed pages and fails on: a sitemap URL more than
 * 3 clicks deep, an orphan (no indexed page links it), a sitemap URL no walk
 * reaches, a followed link from an indexed page to a noindex page or to an
 * address the bake did not write (the host's noindex fallback), a visible
 * breadcrumb trail that disagrees with the page's BreadcrumbList, and a page
 * over the link ceiling.
 *
 * Held here:
 *   - the guard's own rules, each able to fail (unit cases);
 *   - the real bake, offline, with a ledger seeded from the 12-31 board reads
 *     of rounds 5 and 6 (50 of 72 field x city pairs over the bar, 19 under,
 *     3 never counted; the 4 live hubs over it): zero failures, deepest 3;
 *   - a negative control on that bake: one injected link to a pair under the
 *     bar is reported by path;
 *   - the posting template's half (no posting page is written offline): the
 *     trail and its markup are one array, and the pair is linked only from the
 *     set of pairs over the bar.
 * Before round 7 the same seeded bake had a page 4 clicks deep, 2 sitemap
 * URLs no walk reached, 160 followed links to 22 noindex pairs, 2 links to
 * unwritten addresses and 513 trails that disagreed with their markup.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
  DIRECTORY_LINK_CEILING, LINK_CEILING, MAX_DEPTH, crawlGraph, judgeBake, markupTrails, pageFacts, sitePath, trailProblems, visibleTrail,
} from "../../scripts/crawl-graph-guard.mjs";
import {
  FIELD_CITY_PAIRS, fieldCityPairForPosting, fieldCityState, parseFieldCityBaked, parsePostingFieldCity, postingFieldCityScript,
} from "@/data/field-city-landers";

vi.setConfig({ testTimeout: 120_000 });

const ROOT = resolve(__dirname, "../..");
const SITE = "https://resumebooster.work";

const ld = (items: Array<[string, string]>) =>
  `<script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: items.map(([name, path], i) => ({ "@type": "ListItem", position: i + 1, name, item: `${SITE}${path}` })) })}</script>`;
const nav = (steps: Array<[string, string | null]>) =>
  `<nav class="text-xs text-muted-foreground mb-4">${steps.map(([n, h], i) => (h && i < steps.length - 1 ? `<a href="${h}" class="hover:text-foreground">${n}</a>` : `<span class="text-foreground">${n}</span>`)).join(" / ")}</nav>`;
const page = ({ head = "", body = "", robots = null as string | null, canonical = null as string | null } = {}) =>
  `<html><head>${robots ? `<meta name="robots" content="${robots}">` : ""}${canonical ? `<link rel="canonical" href="${SITE}${canonical}">` : ""}${head}</head><body><div id="root">${body}</div></body></html>`;
const links = (...hrefs: string[]) => hrefs.map((h) => `<a href="${h}">x</a>`).join("");

describe("the guard's rules", () => {
  it("reads site paths: absolute or relative, query and fragment dropped, trailing slash folded; never another site", () => {
    expect(sitePath(`${SITE}/jobs/field/healthcare?x=1#y`)).toBe("/jobs/field/healthcare");
    expect(sitePath("/jobs/company/careers.ulta.com/")).toBe("/jobs/company/careers.ulta.com");
    expect(sitePath("/")).toBe("/");
    for (const h of ["https://example.com/jobs", "//cdn.example.com/x", "mailto:a@b.c", "#top", ""]) expect(sitePath(h), h).toBeNull();
  });

  it("reads this site under http, https and www alike", () => {
    for (const h of ["http://resumebooster.work/jobs", "https://www.resumebooster.work/jobs", "//resumebooster.work/jobs"]) expect(sitePath(h), h).toBe("/jobs");
    expect(sitePath("https://resumebooster.work.example.com/jobs")).toBeNull();
  });

  it("reads robots and canonical in any attribute order, googlebot as robots", () => {
    const f = pageFacts(`<head><meta content="noindex, follow" name="robots"><link href="${SITE}/b" rel="canonical"></head><body><div id="root"></div></body>`);
    expect(f.robots).toBe("noindex, follow");
    expect(f.canonical).toBe("/b");
    expect(pageFacts(`<head><meta name="googlebot" content="noindex"></head>`).robots).toBe("noindex");
  });

  it("a company or posting link with a dot in its last segment and no trailing slash is a dead link", () => {
    const pages = new Map([
      ["/", pageFacts(page({ body: links("/jobs/company/careers.ulta.com", "/jobs/company/jobs.jcp.com/", "/llms.txt") }))],
      ["/jobs/company/careers.ulta.com", pageFacts(page())],
      ["/jobs/company/jobs.jcp.com", pageFacts(page())],
    ]);
    expect(crawlGraph({ pages, sitemap: ["/"] }).toDottedBare).toEqual([{ from: "/", to: "/jobs/company/careers.ulta.com" }]);
  });

  it("counts only followed links inside #root", () => {
    const f = pageFacts(`<head><link rel="canonical" href="${SITE}/a"><a href="/head-only">x</a></head><body><div id="root"><a href="/b">b</a><a href="/c" rel="nofollow">c</a><a href="https://other.example/d">d</a></div></body>`);
    expect([...f.followed]).toEqual(["/b"]);
    expect([...f.nofollow]).toEqual(["/c"]);
    expect(f.canonical).toBe("/a");
  });

  it("a trail that matches its markup has no problem; a step, a name or a link that differs is one", () => {
    const good = page({ head: ld([["Jobs", "/jobs"], ["Acme", "/jobs/company/acme1"], ["Nurse", "/p"]]), body: nav([["Jobs", "/jobs"], ["Acme", "/jobs/company/acme1"], ["Nurse", null]]) });
    expect(visibleTrail(good)).toEqual([{ name: "Jobs", path: "/jobs" }, { name: "Acme", path: "/jobs/company/acme1" }, { name: "Nurse", path: null }]);
    expect(markupTrails(good)).toHaveLength(1);
    expect(trailProblems("/p", good)).toEqual([]);
    expect(trailProblems("/p", page({ head: ld([["Jobs", "/jobs"], ["Nurse", "/p"]]), body: nav([["Jobs", "/jobs"], ["Acme", "/jobs/company/acme1"], ["Nurse", null]]) }))[0]).toMatch(/3 steps .* the markup 2/);
    expect(trailProblems("/p", page({ head: ld([["Job board", "/jobs"], ["Nurse", "/p"]]), body: nav([["Jobs", "/jobs"], ["Nurse", null]]) }))).toEqual(['/p: step 1 reads "Jobs" on the page and "Job board" in the markup']);
    expect(trailProblems("/p", page({ head: ld([["Jobs", "/companies"], ["Nurse", "/p"]]), body: nav([["Jobs", "/jobs"], ["Nurse", null]]) }))).toEqual(["/p: step 1 links /jobs on the page and /companies in the markup"]);
    expect(trailProblems("/p", page({ head: ld([["Jobs", "/jobs"], ["Nurse", "/q"]]), body: nav([["Jobs", "/jobs"], ["Nurse", null]]) }))).toEqual(["/p: the markup's last step is /q, not this page"]);
    expect(trailProblems("/p", page({ head: ld([["Jobs", "/jobs"], ["Nurse", "/p"]]) }))).toEqual(["/p: a BreadcrumbList in the markup and no trail on the page"]);
    expect(trailProblems("/p", page({ body: nav([["Jobs", "/jobs"], ["Nurse", null]]) }))).toEqual(["/p: a trail on the page and no BreadcrumbList"]);
    expect(trailProblems("/p", page({ body: "<p>no trail</p>" }))).toEqual([]);
  });

  it("reads a labelled breadcrumb list too (the docs pages')", () => {
    const html = page({ head: ld([["Home", "/"], ["Docs", "/docs"]]), body: `<nav aria-label="Breadcrumb" class="x"><ol><li><a href="/">Home</a> ›</li><li aria-current="page">Docs</li></ol></nav>` });
    expect(visibleTrail(html)).toEqual([{ name: "Home", path: "/" }, { name: "Docs", path: null }]);
    expect(trailProblems("/docs", html)).toEqual([]);
  });

  const graph = (spec: Record<string, { links?: string[]; nofollow?: string[]; robots?: string; canonical?: string }>, sitemap: string[]) => {
    const pages = new Map(Object.entries(spec).map(([p, s]) => [p, pageFacts(page({ robots: s.robots ?? null, canonical: s.canonical ?? null, body: links(...(s.links ?? [])) + (s.nofollow ?? []).map((h) => `<a href="${h}" rel="nofollow">n</a>`).join("") }))]));
    return crawlGraph({ pages, sitemap });
  };

  it("measures depth from / and fails past 3", () => {
    const g = graph({ "/": { links: ["/a"] }, "/a": { links: ["/b"] }, "/b": { links: ["/c"] }, "/c": { links: ["/d"] }, "/d": {} }, ["/", "/a", "/b", "/c", "/d"]);
    expect(g.depth.get("/c")).toBe(3);
    expect(g.tooDeep).toEqual([{ path: "/d", depth: 4 }]);
    expect(g.maxDepth).toBe(4);
    expect(MAX_DEPTH).toBe(3);
  });

  it("an orphan, an unreachable pair, and a walk that never steps through a noindex page", () => {
    const g = graph({
      "/": { links: ["/hub"] },
      "/hub": { robots: "noindex, follow", links: ["/behind"] },
      "/behind": {},
      "/x": { links: ["/y"] },
      "/y": { links: ["/x"] },
      "/lonely": {},
    }, ["/", "/behind", "/x", "/y", "/lonely"]);
    expect(g.orphans).toEqual(["/behind", "/lonely"]);
    expect(g.unreachable).toEqual(["/behind", "/x", "/y", "/lonely"]);
    expect(g.toNoindex).toEqual([{ from: "/", to: "/hub" }]);
  });

  it("a nofollow link is no path and no fault; a link to an unwritten address is one", () => {
    const g = graph({ "/": { links: ["/a", "/gone"], nofollow: ["/thin", "/b"] }, "/a": {}, "/b": {}, "/thin": { robots: "noindex, follow" } }, ["/", "/a", "/b"]);
    expect(g.toNoindex).toEqual([]);
    expect(g.toUnwritten).toEqual([{ from: "/", to: "/gone" }]);
    expect(g.orphans).toEqual(["/b"]);
  });

  it("a link to a page whose canonical names another is allowed and counted apart", () => {
    const g = graph({ "/": { links: ["/a", "/a-twin"] }, "/a": {}, "/a-twin": { canonical: "/a" } }, ["/", "/a"]);
    expect(g.toNoindex).toEqual([]);
    expect(g.toCanonicalised).toEqual([{ from: "/", to: "/a-twin" }]);
  });

  it("caps the links one page carries, the two directories higher", () => {
    const many = (n: number) => Array.from({ length: n }, (_, i) => `/p${i}`);
    const g = graph({ "/": { links: ["/companies", "/guides"] }, "/companies": { links: many(LINK_CEILING + 10) }, "/guides": { links: many(LINK_CEILING + 1) } }, ["/"]);
    expect(g.linkHeavy).toEqual([{ path: "/guides", links: LINK_CEILING + 1 }]);
    expect(DIRECTORY_LINK_CEILING).toBeGreaterThan(LINK_CEILING);
  });
});

describe("the pair a posting belongs to", () => {
  it("is its field at its stated metro, as the employer wrote the place", () => {
    expect(fieldCityPairForPosting("healthcare", "Chicago, IL")?.path).toBe("/jobs/field/healthcare/chicago-il");
    expect(fieldCityPairForPosting("healthcare", "Chicago, IL, United States")?.path).toBe("/jobs/field/healthcare/chicago-il");
    expect(fieldCityPairForPosting("engineering", "New York, NY 10001")?.path).toBe("/jobs/field/engineering/new-york-ny");
  });
  it("is never guessed: a suburb, a state spelled out, another state, a field with no pairs, no place", () => {
    for (const [f, l] of [["healthcare", "Evanston, IL"], ["healthcare", "Chicago, Illinois"], ["healthcare", "Dallas, GA"], ["legal", "Chicago, IL"], ["healthcare", ""], ["healthcare", null], [null, "Chicago, IL"], ["healthcare", "Chicago, ILLINOIS"]] as const) {
      expect(fieldCityPairForPosting(f, l), `${f} ${l}`).toBeNull();
    }
  });
  it("rides to the React page in the posting's head, for that posting only", () => {
    const html = postingFieldCityScript("/jobs/posting/greenhouse/acme1/1", "/jobs/field/healthcare/chicago-il");
    const text = /<script[^>]*>([\s\S]*)<\/script>/.exec(html)![1];
    expect(parsePostingFieldCity(text, "/jobs/posting/greenhouse/acme1/1")?.path).toBe("/jobs/field/healthcare/chicago-il");
    expect(parsePostingFieldCity(text, "/jobs/posting/greenhouse/acme1/2")).toBeNull();
    expect(parsePostingFieldCity(JSON.stringify({ path: "/p", pair: "/jobs/field/legal/chicago-il" }), "/p")).toBeNull();
    expect(parsePostingFieldCity("not json", "/p")).toBeNull();
  });
  it("a baked field x city read carries the siblings it linked: pair addresses only, never itself", () => {
    const self = "/jobs/field/healthcare/chicago-il";
    const b = parseFieldCityBaked(JSON.stringify({ path: self, state: "uncounted", at: null, read: null, linked: [self, "/jobs/field/finance/chicago-il", "/elsewhere", 3] }), self);
    expect(b?.linked).toEqual(["/jobs/field/finance/chicago-il"]);
    expect(parseFieldCityBaked(JSON.stringify({ path: self, state: "uncounted", at: null, read: null }), self)?.linked).toBeUndefined();
  });
});

describe("the posting template's half (no posting page is written offline)", () => {
  const bake = readFileSync(resolve(ROOT, "scripts/prerender-seo.mjs"), "utf8");
  const block = bake.slice(bake.indexOf("const lander = landerFor(job.token);"), bake.indexOf("postingPaths.push(path);"));
  it("prints the trail its markup states, from one array", () => {
    expect(block.length).toBeGreaterThan(1000);
    expect(block).toMatch(/\$\{breadcrumbNav\(trail\)\}/);
    expect(block).toMatch(/jsonLd: \[\.\.\.\(ld \? \[ld\] : \[\]\), breadcrumbLd\(trail\)\]/);
    expect(block).not.toMatch(/"@type": "BreadcrumbList"/);
  });
  it("links its employer, its field, and its pair only when the pair cleared the bar this bake", () => {
    expect(block).toMatch(/companyLinkHtml\(job\.token, nm\)/);
    // The trail names the field, never the employer (its page's robots are decided after the postings).
    expect(block).not.toMatch(/name: nm, href: lander\.href/);
    expect(block).toMatch(/\.\.\.\(cityLinked && fieldLabel \? \{ headData: D\.postingFieldCityScript\(path, cityLinked\.path\) \} : \{\}\)/);
    expect(block).toMatch(/href="\/jobs\/field\/\$\{f\[0\]\}"/);
    expect(block).toMatch(/const cityLinked = cityPair && fieldCityIndexedPaths\.has\(cityPair\.path\) \? cityPair : null;/);
    // The states are decided before the first posting is written.
    expect(bake.indexOf("const fieldCityRun = await")).toBeGreaterThan(0);
    expect(bake.indexOf("const fieldCityRun = await")).toBeLessThan(bake.indexOf("const lander = landerFor(job.token);"));
  });
});

// ---- The real bake, offline, seeded with the 12-31 reads ----

/** 12-31 00:27Z facet counts (round 5), fields in FIELD_CITY_FIELDS order, metros in FIELD_CITY_METROS order; null = San Francisco's timed-out facet. */
const COUNTS: Record<string, Array<number | null>> = {
  healthcare: [598, 486, 1210, 571, 336, 412, 195, 520, 270, 467, 552, null],
  engineering: [543, 208, 552, 338, 191, 238, 262, 219, 235, 691, 495, 491],
  operations: [535, 406, 1036, 991, 635, 672, 568, 237, 265, 1130, 748, null],
  finance: [633, 142, 554, 220, 103, 230, 183, 176, 76, 221, 187, null],
  data_ai: [134, 15, 103, 16, 15, 25, 42, 33, 18, 32, 24, 55],
  design: [115, 38, 58, 24, 8, 17, 22, 24, 17, 26, 28, 32],
};
const METRO_ORDER = [...new Set(FIELD_CITY_PAIRS.map((p) => p.metro.slug))];
const fixtureRows = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `greenhouse:acme3:${700100 + i}`, title: `Fixture opening ${i}`, company: "Acme Fixture", token: "acme3", place: "Chicago, IL", postedOn: "2026-12-29" }));

let OUT = "";
let LOG = "";
let TODAY = "";
let SEED: Record<string, unknown> = {};

beforeAll(() => {
  OUT = mkdtempSync(join(tmpdir(), "crawl-graph-"));
  mkdirSync(join(OUT, "dist"), { recursive: true });
  copyFileSync(join(ROOT, "index.html"), join(OUT, "dist", "index.html"));
  TODAY = new Date().toISOString().slice(0, 10);
  const fieldCities: Record<string, unknown> = {};
  for (const p of FIELD_CITY_PAIRS) {
    const n = COUNTS[p.field][METRO_ORDER.indexOf(p.metro.slug)];
    fieldCities[p.path] = typeof n === "number" ? { at: TODAY, total: n, rows: fixtureRows(20), towns: [] } : { triedAt: TODAY };
  }
  const hubRow = fixtureRows(25);
  const demandHubs = Object.fromEntries(["/jobs/remote", "/jobs/entry-level", "/jobs/part-time", "/jobs/second-chance"].map((h) => [h, { at: TODAY, total: 10000, atLeast: true, rows: hubRow, coverage: null, coverageOn: null }]));
  const committed = JSON.parse(readFileSync(join(ROOT, "public/prerender-ledger.json"), "utf8"));
  SEED = { fieldCities, demandHubs };
  writeFileSync(join(OUT, "ledger-in.json"), JSON.stringify({ ...committed, fieldCities, demandHubs }));
  LOG = execFileSync("node", [join(ROOT, "scripts/prerender-seo.mjs")], {
    cwd: ROOT,
    env: { ...process.env, PRERENDER_OUT: OUT, PRERENDER_OFFLINE: "1", PRERENDER_LEDGER_IN: join(OUT, "ledger-in.json"), VITE_SUPABASE_URL: "", VITE_SUPABASE_PUBLISHABLE_KEY: "" },
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    maxBuffer: 64 * 1024 * 1024,
  });
}, 300_000);
afterAll(() => {
  if (OUT && OUT.startsWith(tmpdir())) rmSync(OUT, { recursive: true, force: true });
});

describe("the offline bake, seeded with the 12-31 reads", () => {
  it("wrote the pairs and hubs in the states the reads put them in", () => {
    const states = FIELD_CITY_PAIRS.map((p) => fieldCityState((SEED.fieldCities as Record<string, never>)[p.path], ((SEED.fieldCities as Record<string, { at?: string }>)[p.path])?.at, TODAY));
    expect(states.filter((s) => s === "indexed")).toHaveLength(50);
    expect(LOG).toMatch(/field x city pages: 72 written, 50 indexed .* 19 below the bar, 0 stale, 3 never counted/);
    expect(LOG).toMatch(/demand hubs: 4 written, 4 indexed/);
  });

  it("has no orphan, nothing past 3 clicks, no link to a noindex or unwritten page, and every trail is its markup", () => {
    const v = judgeBake(join(OUT, "dist"));
    expect(v.failures).toEqual([]);
    expect(v.maxDepth).toBeLessThanOrEqual(3);
    expect(v.sitemapCount).toBeGreaterThan(800);
    // Every field x city page over the bar is in the sitemap and reached.
    const robotsOf = (path: string) => readFileSync(join(OUT, "dist", `${path}.html`), "utf8").match(/<meta name="robots" content="([^"]*)"/)?.[1] ?? "";
    const over = FIELD_CITY_PAIRS.filter((p) => !/noindex/.test(robotsOf(p.path)));
    expect(over).toHaveLength(50);
    for (const p of over) expect(v.depth.get(p.path), p.path).toBeLessThanOrEqual(3);
    // The bake logged the same verdict.
    expect(LOG).toMatch(/\[prerender-seo\] crawl graph: \d+ sitemap URLs, depth .*0 orphan\(s\), 0 unreachable, 0 indexed->noindex link\(s\), 0 link\(s\) to unwritten paths, 0 breadcrumb mismatch\(es\)/);
    expect(LOG).not.toMatch(/WARN crawl graph/);
  });

  it("a pair under the bar keeps its page, noindex, and no indexed page links it", () => {
    const thin = "/jobs/field/design/phoenix-az";
    const html = readFileSync(join(OUT, "dist", `${thin}.html`), "utf8");
    expect(html).toMatch(/<meta name="robots" content="noindex, follow"/);
    const v = judgeBake(join(OUT, "dist"));
    expect(v.inlinks.get(thin)?.size ?? 0).toBe(0);
    // Its own page still links the pairs over the bar, and names them in its baked read.
    const read = /<script type="application\/json" id="rb-field-city-read">([\s\S]*?)<\/script>/.exec(html)![1];
    const linked = parseFieldCityBaked(read, thin)!.linked!;
    expect(linked).toContain("/jobs/field/design/new-york-ny");
    expect(linked).not.toContain("/jobs/field/design/houston-tx");
  });

  it("a company page shows the trail React prints, and its markup states the same", () => {
    const v = judgeBake(join(OUT, "dist"));
    const company = [...v.depth.keys()].find((p) => p.startsWith("/jobs/company/") && !/noindex/.test(readFileSync(join(OUT, "dist", `${p}.html`), "utf8").match(/<meta name="robots" content="([^"]*)"/)?.[1] ?? ""))!;
    const html = readFileSync(join(OUT, "dist", `${company}.html`), "utf8");
    const trail = visibleTrail(html)!;
    expect(trail.slice(0, 2)).toEqual([{ name: "Jobs", path: "/jobs" }, { name: "Companies", path: "/companies" }]);
    expect(trailProblems(company, html)).toEqual([]);
  });

  it("the negative control: one injected link to a pair under the bar is caught, by path", () => {
    const at = join(OUT, "dist", "jobs/field/healthcare.html");
    const before = readFileSync(at, "utf8");
    try {
      writeFileSync(at, before.replace("</main>", '<a href="/jobs/field/design/phoenix-az">x</a></main>'));
      expect(judgeBake(join(OUT, "dist")).failures).toEqual(["/jobs/field/healthcare links /jobs/field/design/phoenix-az, which is noindex"]);
    } finally {
      writeFileSync(at, before);
    }
  });
});
