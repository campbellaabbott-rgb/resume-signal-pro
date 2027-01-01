/**
 * GET FOUND, ROUND 13 (2026-12-31): more company pages, grouped and linked.
 *
 *   - The growth tier (scripts/prerender-pages.mjs LANDER_GROWTH_MAX, owner
 *     decision D7: up to 2,000 indexed under a tightened gate). Past the
 *     500-board ceiling a board ranked inside the first 2,000 gets a page only
 *     on evidence of its own (a listing read inside the cache's age with
 *     LANDER_MIN_OPENINGS openings or more, a name the gate prints), never on
 *     its count; the verdict's thin, duplicate and name rules still judge it;
 *     a page new to the index waits while a breaker is on or /companies is
 *     full (COMPANIES_DIRECTORY_MAX).
 *   - The listing reads (listingReadOrder): chosen pages with no young listing
 *     first, then at most LANDER_GROWTH_READS candidates, then refreshes: the
 *     same LANDER_OPENINGS_READS calls, BAKE_BOARD_CALL_BUDGET unchanged.
 *   - /companies groups by letter (in-page anchors) and by field (the field
 *     pages, each with its three largest employers here).
 *   - Field pages list 25 employers, only indexed ones, each of which links
 *     the field page back (landerFieldLinks).
 *   - The crawl-graph guard fails an indexed company page /companies does not list.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { DIRECTORY_LINK_CEILING, directoryProblems, judgeBake, pageFacts } from "../../scripts/crawl-graph-guard.mjs";
import {
  COMPANIES_DIRECTORY_MAX, LANDER_GROWTH_LIVE, LANDER_GROWTH_MAX, LANDER_GROWTH_READS, LANDER_MIN_OPENINGS, LANDER_OPENINGS_READS,
  companyDirectoryOverflow, growthCandidatesOf, landerFieldLinks, listingReadOrder, selectLanders,
} from "../../scripts/prerender-pages.mjs";
import { BOARD_CATEGORY_SLUGS } from "@/lib/job-board-categories";
import { FIELD_CITY_PAIRS } from "@/data/field-city-landers";

const ROOT = resolve(__dirname, "../..");
const board = (token: string, open: number) => ({ token, name: token.toUpperCase(), open });
const openOf = (c: { open?: number }) => c.open;
const tokens = (xs: { token: string }[]) => xs.map((c) => c.token);

describe("the growth tier past the ceiling", () => {
  const facet = [board("a", 900), board("b", 800), board("c", 700), board("d", 600), board("e", 300), board("f", 200), board("g", 100), board("h", 50)];

  it("without growthMax the ceiling stands as it did", () => {
    expect(tokens(selectLanders(facet, { openOf, max: 3 }))).toEqual(["a", "b", "c"]);
    expect(tokens(selectLanders(facet, { openOf, max: 3, admit: () => true }))).toEqual(["a", "b", "c"]);
  });

  it("a board past the ceiling joins only when admit says its own listing shows openings", () => {
    const chosen = selectLanders(facet, { openOf, max: 3, growthMax: 7, admit: (c: { token: string }) => c.token === "e" || c.token === "g" });
    expect(tokens(chosen)).toEqual(["a", "b", "c", "e", "g"]);
    expect(chosen.filter((c: { growth?: boolean }) => c.growth).map((c: { token: string }) => c.token)).toEqual(["e", "g"]);
    // Its count alone never makes a page.
    expect(tokens(selectLanders(facet, { openOf, max: 3, growthMax: 7, admit: () => false }))).toEqual(["a", "b", "c"]);
  });

  it("never past growthMax boards, and never a board ranked past it however it is admitted", () => {
    expect(tokens(selectLanders(facet, { openOf, max: 3, growthMax: 5, admit: () => true }))).toEqual(["a", "b", "c", "d", "e"]);
    // h ranks 8th: outside growthMax 6 it is not a growth board.
    expect(tokens(selectLanders(facet, { openOf, max: 3, growthMax: 6, admit: (c: { token: string }) => c.token === "h" }))).toEqual(["a", "b", "c"]);
  });

  it("a board indexable today is kept inside the tier with no listing, and no new board is displaced for it", () => {
    const chosen = tokens(selectLanders(facet, { openOf, max: 3, growthMax: 6, keepFloor: 0, keep: new Set(["f"]), admit: () => false }));
    expect(chosen).toEqual(["a", "b", "c", "f"]);
  });

  it("a small page indexable today needs the same evidence, or the keep floor's roles (review M2)", () => {
    const small = [...facet, board("s", 20)];
    expect(tokens(selectLanders(small, { openOf, max: 3, growthMax: 9, keep: new Set(["s"]), admit: () => false }))).toEqual(["a", "b", "c"]);
    expect(tokens(selectLanders(small, { openOf, max: 3, growthMax: 9, keep: new Set(["s"]), admit: (c: { token: string }) => c.token === "s" }))).toEqual(["a", "b", "c", "s"]);
    expect(tokens(selectLanders(small, { openOf, max: 3, growthMax: 9, keep: new Set(["h"]), admit: () => false }))).toEqual(["a", "b", "c", "h"]);
  });

  it("a pinned page is held whatever its rank", () => {
    const chosen = tokens(selectLanders(facet, { openOf, max: 3, growthMax: 4, pin: new Set(["h"]), admit: () => true }));
    expect(chosen).toContain("h");
    expect(chosen.slice(0, 3)).toEqual(["a", "b", "c"]);
  });

  it("the candidates are the boards ranked inside the tier with no page, largest first", () => {
    expect(growthCandidatesOf(facet, new Set(["a", "b", "c"]), { openOf, growthMax: 6 })).toEqual(["d", "e", "f"]);
    expect(growthCandidatesOf(facet, new Set(["a"]), { openOf, growthMax: 4, skip: (c: { token: string }) => c.token === "c" })).toEqual(["b", "d"]);
  });

  it("is the D7 cap, and the reads are the same reads", () => {
    expect(LANDER_GROWTH_MAX).toBe(2000);
    expect(LANDER_OPENINGS_READS).toBe(100);
    expect(LANDER_GROWTH_READS).toBeLessThan(LANDER_OPENINGS_READS);
    // Round 14: the letter pages hold what /companies cannot; the room is D7's cap.
    expect(COMPANIES_DIRECTORY_MAX).toBe(LANDER_GROWTH_MAX);
    const bake = readFileSync(resolve(ROOT, "scripts/prerender-seo.mjs"), "utf8");
    expect(bake).toMatch(/BAKE_BOARD_CALL_BUDGET = 750\b/);
    expect(bake).toMatch(/growthMax: LANDER_GROWTH_MAX, admit: growthAdmit/);
    expect(bake).toMatch(/listingReadOrder\(\{ chosen: listedTokens, candidates: GROWTH_CANDIDATES/);
  });
});

describe("which listings a bake reads", () => {
  const today = "2026-12-31";
  const cache = {
    young1: { at: "2026-12-30", rows: [] },
    young2: { at: "2026-12-20", rows: [] },
    old: { at: "2026-12-01", rows: [] },
    candYoung: { at: "2026-12-29", rows: [] },
  };
  it("stale chosen pages first, then candidates up to their share, then refreshes oldest first", () => {
    const order = listingReadOrder({ chosen: ["young1", "old", "never", "young2"], candidates: ["c1", "candYoung", "c2", "c3"], cache, today, max: 100, candidateMax: 2 });
    expect(order).toEqual(["old", "never", "c1", "c2", "young2", "young1"]);
  });
  it("never more than max reads in all", () => {
    expect(listingReadOrder({ chosen: ["old", "never"], candidates: ["c1", "c2"], cache, today, max: 3, candidateMax: 5 })).toEqual(["old", "never", "c1"]);
  });
});

describe("the directory's room", () => {
  it("past the cap the pages new to the index wait, fewest open roles first; a page indexable today never does", () => {
    const open: Record<string, number> = { a: 10, b: 5, c: 50, d: 1 };
    const out = companyDirectoryOverflow({ indexable: new Set(["a", "b", "c", "d"]), cap: 2, wasIndexable: (t: string) => t === "d", openOf: (t: string) => open[t] });
    expect(out).toEqual(["b", "a"]);
    expect(companyDirectoryOverflow({ indexable: new Set(["a", "b"]), cap: 2 })).toEqual([]);
  });
});

describe("a company page links the field pages that can list it", () => {
  it("the board's own fields when the read carries them, else the read's", () => {
    const fields = [{ slug: "engineering", label: "Engineering & IT" }];
    expect(landerFieldLinks({ fields, board: null }).map((f: { slug: string }) => f.slug)).toEqual(["engineering"]);
    expect(landerFieldLinks({ fields, board: { fields: [{ slug: "healthcare", label: "Healthcare & Clinical" }] } }).map((f: { slug: string }) => f.slug)).toEqual(["healthcare"]);
    expect(landerFieldLinks(null)).toEqual([]);
    // The board's own fields only when the page prints them (review L8).
    expect(landerFieldLinks({ fields, board: { fields: [{ slug: "healthcare", label: "Healthcare & Clinical" }] } }, { boardShown: false }).map((f: { slug: string }) => f.slug)).toEqual(["engineering"]);
  });
});

describe("the guard reads /companies", () => {
  const page = (body: string, robots = "") => pageFacts(`<html><head>${robots ? `<meta name="robots" content="${robots}">` : ""}</head><body><div id="root">${body}</div></body></html>`);
  it("fails an indexed company page the directory does not list, and an unindexed directory", () => {
    const pages = new Map([["/companies", page('<a href="/jobs/company/a">A</a>')], ["/jobs/company/a", page("")], ["/jobs/company/b", page("")]]);
    expect(directoryProblems(pages, ["/jobs/company/a", "/jobs/company/b"])).toEqual(["/jobs/company/b"]);
    pages.set("/companies", page('<a href="/jobs/company/a">A</a><a href="/jobs/company/b">B</a>', "noindex"));
    expect(directoryProblems(pages, ["/jobs/company/a"])).toEqual(["/companies"]);
    expect(directoryProblems(new Map(), ["/about"])).toEqual([]);
  });
});

// ---- The real bake, offline: stored listings re-dated, plus listings for boards past the ceiling ----

let OUT = "";
let LOG = "";
/** The same seed baked with the switch as committed: the dry run. */
let DRY = "";
let DRY_LOG = "";
/** Boards ranked past 500 seeded with a listing of 5 openings (admit), and with 2 (thin: never chosen). */
const GROWN = new Set<string>();
const THIN = new Set<string>();
/** Every board with a young listing of LANDER_MIN_OPENINGS+ rows in the seed. */
const WITH_LISTING = new Set<string>();
let TOP500 = new Set<string>();
/** A board past the ceiling indexable on the live site today, with no listing in the seed (D7: it keeps its index). */
let KEPT_TODAY = "";
beforeAll(() => {
  OUT = mkdtempSync(join(tmpdir(), "company-r13-"));
  mkdirSync(join(OUT, "dist"), { recursive: true });
  copyFileSync(join(ROOT, "index.html"), join(OUT, "dist", "index.html"));
  const today = new Date().toISOString().slice(0, 10);
  const committed = JSON.parse(readFileSync(join(ROOT, "public/prerender-ledger.json"), "utf8"));
  const openings: Record<string, { at: string; rows: unknown[] }> = Object.fromEntries(Object.entries(committed.openings ?? {}).map(([t, e]) => [t, { ...(e as { rows: unknown[] }), at: today }]));
  const snap = JSON.parse(readFileSync(join(ROOT, "scripts/board-facets-snapshot.json"), "utf8"));
  const ranked = [...snap.companiesFacet].sort((a: { open?: number }, b: { open?: number }) => (b.open ?? 0) - (a.open ?? 0));
  TOP500 = new Set(ranked.slice(0, 500).map((c: { token: string }) => c.token));
  const past = ranked.slice(500).map((c: { token: string }) => c.token).filter((t: string) => !openings[t]);
  KEPT_TODAY = past.shift()!;
  const companies = { ...(committed.companies ?? {}), [`/jobs/company/${KEPT_TODAY}`]: { state: "live", token: KEPT_TODAY, name: KEPT_TODAY } };
  const places = ["Austin, TX", "Denver, CO", "Chicago, IL", "Boston, MA", "Seattle, WA"];
  past.forEach((t: string, i: number) => {
    const n = i % 5 === 4 ? 2 : 5;
    (n >= LANDER_MIN_OPENINGS ? GROWN : THIN).add(t);
    openings[t] = { at: today, rows: Array.from({ length: n }, (_, k) => ({ id: `fixture:${t}:${k}`, title: `Fixture role ${k} for ${t}`, place: places[(i + k) % places.length], country: "US" })) };
  });
  for (const [t, e] of Object.entries(openings)) if (Array.isArray(e.rows) && e.rows.length >= LANDER_MIN_OPENINGS) WITH_LISTING.add(t);
  const rows = Array.from({ length: 20 }, (_, i) => ({ id: `greenhouse:acme3:${713200 + i}`, title: `Fixture opening ${i}`, company: "Acme Fixture", token: "acme3", place: "Chicago, IL", postedOn: today }));
  const fieldCities = Object.fromEntries(FIELD_CITY_PAIRS.map((p) => [p.path, { at: today, total: 1000, rows, towns: [] }]));
  const demandHubs = Object.fromEntries(["/jobs/remote", "/jobs/entry-level", "/jobs/part-time", "/jobs/second-chance"].map((h) => [h, { at: today, total: 10000, atLeast: true, rows: [...rows, ...rows.slice(0, 5)], coverage: null, coverageOn: null }]));
  writeFileSync(join(OUT, "ledger-in.json"), JSON.stringify({ ...committed, companies, openings, fieldCities, demandHubs }));
  // Intel for every board in the snapshot: one to three fields each, by its rank.
  const intel: Record<string, unknown> = {};
  ranked.forEach((c: { token: string }, i: number) => {
    const n = 1 + (i % 3);
    intel[c.token] = { categories: Array.from({ length: n }, (_, k) => ({ category: BOARD_CATEGORY_SLUGS[(i + k * 5) % BOARD_CATEGORY_SLUGS.length], n: n - k })), countries: [{ country: "US", n: 3 }], open_by_source: [] };
  });
  writeFileSync(join(OUT, "intel-in.json"), JSON.stringify(intel));
  const bake = (out: string, live: boolean) => execFileSync("node", [join(ROOT, "scripts/prerender-seo.mjs")], {
    cwd: ROOT,
    env: { ...process.env, PRERENDER_OUT: out, PRERENDER_OFFLINE: "1", PRERENDER_LEDGER_IN: join(OUT, "ledger-in.json"), PRERENDER_INTEL_IN: join(OUT, "intel-in.json"), PRERENDER_GROWTH_REPORT: join(out, "growth-dry-run.json"), PRERENDER_GROWTH_LIVE: live ? "1" : "", VITE_SUPABASE_URL: "", VITE_SUPABASE_PUBLISHABLE_KEY: "" },
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    maxBuffer: 64 * 1024 * 1024,
  });
  LOG = bake(OUT, true);
  DRY = mkdtempSync(join(tmpdir(), "company-r13-dry-"));
  mkdirSync(join(DRY, "dist"), { recursive: true });
  copyFileSync(join(ROOT, "index.html"), join(DRY, "dist", "index.html"));
  DRY_LOG = bake(DRY, false);
}, 600_000);
afterAll(() => {
  for (const d of [OUT, DRY]) if (d && d.startsWith(tmpdir())) rmSync(d, { recursive: true, force: true });
});

describe("the switch defaults to a dry run (owner decision D7: dry-run first)", () => {
  it("is off as committed, and only an offline test bake can turn it on", () => {
    expect(LANDER_GROWTH_LIVE).toBe(false);
    const bake = readFileSync(resolve(ROOT, "scripts/prerender-seo.mjs"), "utf8");
    expect(bake).toMatch(/const GROWTH_LIVE = LANDER_GROWTH_LIVE === true \|\| \(OFFLINE && process\.env\.PRERENDER_GROWTH_LIVE === "1"\);/);
    expect(bake).toMatch(/const LANDERS = landersWith\(GROWTH_LIVE\);/);
  });

  it("the dry run writes no growth page as indexed, and reports the ones it would choose", () => {
    const sm = readFileSync(join(DRY, "dist", "sitemap.xml"), "utf8");
    const indexed = [...sm.matchAll(/<loc>[^<]*\/jobs\/company\/([^<]+?)\/?<\/loc>/g)].map((m) => decodeURIComponent(m[1]));
    // Past the ceiling only what was there before the tier: the page indexable today (a D7 hold).
    expect(indexed.filter((t) => !TOP500.has(t) && t !== KEPT_TODAY)).toEqual([]);
    expect(indexed.filter((t) => GROWN.has(t))).toEqual([]);
    // A once-published board's carried page may be written, as before the
    // tier (SEO-002), and then it is noindex: none is written indexable.
    const written = [...GROWN].filter((t) => existsSync(join(DRY, "dist", `jobs/company/${t}.html`)));
    expect(written.filter((t) => !/noindex/.test(pageFacts(readFileSync(join(DRY, "dist", `jobs/company/${t}.html`), "utf8")).robots ?? ""))).toEqual([]);
    // And a page indexable today keeps its place (D7).
    expect(indexed).toContain(KEPT_TODAY);
    expect(indexed.length).toBeGreaterThan(480);
    const dir = pageFacts(readFileSync(join(DRY, "dist", "companies.html"), "utf8"));
    expect([...GROWN].filter((t) => dir.followed.has(`/jobs/company/${t}`))).toEqual([]);
    expect(judgeBake(join(DRY, "dist")).failures).toEqual([]);
    const m = /company growth DRY RUN \(LANDER_GROWTH_LIVE is false in scripts\/prerender-pages\.mjs\): (\d+) board\(s\)/.exec(DRY_LOG);
    expect(Number(m?.[1])).toBeGreaterThan(40);
    const report = JSON.parse(readFileSync(join(DRY, "growth-dry-run.json"), "utf8"));
    expect(report.wouldChoose.length).toBe(Number(m?.[1]));
    expect(report.wouldDrop).toEqual([]);
    expect(report.wouldChoose.map((x: { path: string }) => x.path)).toContain(`/jobs/company/${[...GROWN].find((t) => sitemapCompanies().includes(t))}`);
    expect(LOG).not.toMatch(/company growth DRY RUN/);
  });
});

const dist = () => join(OUT, "dist");
const read = (p: string) => readFileSync(join(dist(), p), "utf8");
const sitemapCompanies = () => [...read("sitemap.xml").matchAll(/<loc>[^<]*\/jobs\/company\/([^<]+?)\/?<\/loc>/g)].map((m) => decodeURIComponent(m[1]));
const companyFile = (t: string) => join(dist(), `jobs/company/${t}.html`);

describe("the offline bake with listings past the ceiling", () => {
  it("ran whole and logged the growth tier", () => {
    expect(LOG).not.toMatch(/FAILED \(build continues/);
    expect(LOG).toMatch(/company growth \(D7 cap 2,000\): \d+ board\(s\) chosen, (\d+) of them past the 500-board ceiling/);
  });

  it("indexes boards past the ceiling only with a listing of their own, and more than 500 in all", () => {
    const indexed = sitemapCompanies();
    expect(indexed.length).toBeGreaterThan(500);
    const past = indexed.filter((t) => !TOP500.has(t));
    expect(past.length).toBeGreaterThan(40);
    expect(past.filter((t) => !WITH_LISTING.has(t) && t !== KEPT_TODAY)).toEqual([]);
    // A board past the ceiling whose listing holds 2 openings gets no indexed page.
    expect(indexed.filter((t) => THIN.has(t))).toEqual([]);
    for (const t of [...THIN].slice(0, 10)) {
      if (!existsSync(companyFile(t))) continue;
      expect(pageFacts(readFileSync(companyFile(t), "utf8")).robots ?? "", t).toMatch(/noindex/);
    }
  });

  it("a page indexable today past the ceiling keeps its index without a listing, and goes on the dry run (D7)", () => {
    expect(sitemapCompanies()).toContain(KEPT_TODAY);
    expect(LOG).toContain(`/jobs/company/${KEPT_TODAY} (past the 500-board ceiling with no young listing or intel read of its own this bake)`);
  });

  it("every growth page prints its own listing", () => {
    const grown = sitemapCompanies().filter((t) => GROWN.has(t));
    expect(grown.length).toBeGreaterThan(40);
    for (const t of grown.slice(0, 20)) expect(readFileSync(companyFile(t), "utf8"), t).toContain(`Fixture role 0 for ${t}`);
  });

  it("the crawl graph is clean and /companies lists every indexed company page under its ceiling", () => {
    const v = judgeBake(dist());
    expect(v.failures).toEqual([]);
    const dir = pageFacts(read("companies.html"));
    expect(dir.followed.size).toBeLessThanOrEqual(DIRECTORY_LINK_CEILING);
    for (const t of sitemapCompanies()) expect(dir.followed.has(`/jobs/company/${t}`), t).toBe(true);
  });

  it("/companies groups by letter and by field, linking only pages the bake indexes", () => {
    const html = read("companies.html");
    expect(html).toMatch(/data-companies-letters="">Jump to a letter: /);
    const letterIds = [...html.matchAll(/<a href="#(companies-[a-z]+)"/g)].map((m) => m[1]);
    expect(letterIds.length).toBeGreaterThan(10);
    for (const id of letterIds) expect(html).toContain(`id="${id}"`);
    const fieldList = /data-companies-fields="">([\s\S]*?)<\/ul>/.exec(html)?.[1] ?? "";
    for (const slug of BOARD_CATEGORY_SLUGS) expect(fieldList).toContain(`<li id="field-${slug}"><a href="/jobs/field/${slug}"`);
    const indexed = new Set(sitemapCompanies().map((t) => `/jobs/company/${t}`));
    const companyLinks = [...fieldList.matchAll(/href="(\/jobs\/company\/[^"]+?)\/?"/g)].map((m) => m[1]);
    expect(companyLinks.length).toBeGreaterThan(17);
    expect(companyLinks.filter((p) => !indexed.has(p))).toEqual([]);
  });

  it("each field page lists up to 25 indexed employers, and each links that field page back", () => {
    const indexed = new Set(sitemapCompanies().map((t) => `/jobs/company/${t}`));
    let listed = 0;
    for (const slug of BOARD_CATEGORY_SLUGS) {
      const html = read(`jobs/field/${slug}.html`);
      const block = /<h2>Employers with the most [^<]+<\/h2>[\s\S]*?<ul>([\s\S]*?)<\/ul>/.exec(html)?.[1] ?? "";
      const links = [...block.matchAll(/href="(\/jobs\/company\/[^"]+?)\/?"/g)].map((m) => m[1]);
      expect(links.length, slug).toBeLessThanOrEqual(25);
      listed += links.length;
      for (const p of links) {
        expect(indexed.has(p), `${slug} lists ${p}`).toBe(true);
        expect(readFileSync(join(dist(), `${p}.html`), "utf8"), `${p} links /jobs/field/${slug}`).toContain(`<a href="/jobs/field/${slug}">`);
      }
      if (links.length) expect(html).toContain(`<a href="/companies">the companies index</a>`);
    }
    expect(listed).toBeGreaterThan(17 * 10);
  });
});
