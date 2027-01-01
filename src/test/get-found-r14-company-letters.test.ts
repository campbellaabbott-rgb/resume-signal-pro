/**
 * GET FOUND, ROUND 14 (2026-12-31): the companies index gets a page per letter.
 *
 *   - /companies/<letter> (src/lib/company/letters.ts): every indexed
 *     company page filed under one letter, baked with its rows for the React
 *     page (src/pages/CompaniesLetter.tsx), in the sitemap, linked from
 *     /companies. A letter with fewer than COMPANY_LETTER_PAGE_MIN companies
 *     gets no page: its companies stay on /companies.
 *   - /companies lists every company while they fit (COMPANIES_INLINE_MAX);
 *     past it, each letter's page and its COMPANIES_LETTER_PREVIEW largest.
 *   - The guard's directoryProblems: every indexed company page is on
 *     /companies or on an indexed letter page /companies links; no letter page
 *     is thin or unlinked. So the directory's room is D7's cap (2,000).
 *   - The route: App.tsx, the worker's route table and its letter list.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { COMPANY_LETTER_PAGE, DIRECTORY_LINK_CEILING, LETTER_PAGE_MIN, directoryProblems, isDirectoryPath, judgeBake, pageFacts } from "../../scripts/crawl-graph-guard.mjs";
import { COMPANIES_DIRECTORY_MAX, COUNT_BEARING, LANDER_GROWTH_LIVE, LANDER_GROWTH_MAX, LANDER_MIN_OPENINGS } from "../../scripts/prerender-pages.mjs";
import { routeChunkPrefix } from "../../scripts/prerender-preload.mjs";
import { COMPANY_LETTER_SLUGS as WORKER_LETTERS, ROUTES, hasRoute } from "../../cloudflare/unknown-path-status/worker.mjs";
import {
  COMPANIES_INLINE_MAX, COMPANIES_LETTER_DATA_ID, COMPANIES_LETTER_PREVIEW, COMPANY_LETTER_PAGE_MIN, COMPANY_LETTER_SLUGS,
  companyLetterCopy, companyLetterOf, groupCompaniesByLetter, parseCompanyLetterBaked, parseCompanyLettersFile,
} from "@/lib/company/letters";
import EN_COMPANY from "@/i18n/shards/company/en.json";
import { BOARD_CATEGORY_SLUGS } from "@/lib/job-board-categories";
import { FIELD_CITY_PAIRS } from "@/data/field-city-landers";

const ROOT = resolve(__dirname, "../..");
/** The bake's reader over the English company shard (prerender-seo.mjs tCompany). */
const tEn = (key: string, defaultValue: string, vars: Record<string, unknown> = {}) => {
  const found = key.split(".").reduce<unknown>((o, k) => (o && typeof o === "object" ? (o as Record<string, unknown>)[k] : undefined), EN_COMPANY);
  return String(typeof found === "string" ? found : defaultValue).replace(/\{\{\s*(\w+)\s*\}\}/g, (all, k) => (vars[k] !== undefined && vars[k] !== null ? String(vars[k]) : all));
};
const decode = (s: string) => s.replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">");

describe("letters", () => {
  it("files a name under its first letter, accents folded, anything else under 0-9", () => {
    expect(companyLetterOf("Salesforce")).toBe("s");
    expect(companyLetterOf("  apple")).toBe("a");
    expect(companyLetterOf("Électricité de France")).toBe("e");
    expect(companyLetterOf("Ørsted")).toBe("o");
    expect(companyLetterOf("3M")).toBe("0-9");
    expect(companyLetterOf("@Home")).toBe("0-9");
    expect(companyLetterOf("")).toBe("0-9");
  });

  it("groups A-Z then 0-9, sorted by name, and gives a page only at the minimum", () => {
    const rows = [...Array.from({ length: COMPANY_LETTER_PAGE_MIN }, (_, i) => ({ name: `Beta ${i}` })), { name: "Alpha" }, { name: "7-Eleven" }];
    const { letters, bySlug } = groupCompaniesByLetter(rows);
    expect(letters).toEqual([{ slug: "a", n: 1, page: false }, { slug: "b", n: COMPANY_LETTER_PAGE_MIN, page: true }, { slug: "0-9", n: 1, page: false }]);
    expect(bySlug.get("b")!.map((r) => r.name)[0]).toBe("Beta 0");
  });

  it("the worker, the guard and the app agree on the letters, the minimum and the route", () => {
    expect([...WORKER_LETTERS]).toEqual([...COMPANY_LETTER_SLUGS]);
    expect(LETTER_PAGE_MIN).toBe(COMPANY_LETTER_PAGE_MIN);
    for (const s of COMPANY_LETTER_SLUGS) {
      expect(COMPANY_LETTER_PAGE.test(`/companies/${s}`), s).toBe(true);
      expect(hasRoute(`/companies/${s}`), s).toBe(true);
      expect(isDirectoryPath(`/companies/${s}`)).toBe(true);
      expect(COUNT_BEARING(`/companies/${s}`)).toBe(true);
      expect(routeChunkPrefix(`/companies/${s}`)).toBe("CompaniesLetter");
    }
    expect(hasRoute("/companies/zz")).toBe(false);
    expect(hasRoute("/companies/a/b")).toBe(false);
    expect(ROUTES).toContain("/companies/:letter");
    const app = readFileSync(resolve(ROOT, "src/App.tsx"), "utf8");
    expect(app).toMatch(/<Route path="\/companies\/:letter" element={<CompaniesLetter \/>} \/>/);
  });

  it("the bake's English row labels are the shard's, and the catch-all's label carries its digits as a value", () => {
    const bake = readFileSync(resolve(ROOT, "scripts/prerender-seo.mjs"), "utf8");
    const words = companyLetterCopy({ slug: "0-9", n: "12", day: null, t: tEn });
    expect(bake).toContain(`const KIND_LABEL = { usajobs: "${words.kindFederal}", agency: "${words.kindAgency}" };`);
    expect(words.letter).toBe("0–9 and others");
    expect(words.h1).toBe("Companies starting with 0–9 and others");
  });

  it("parses only what the bake writes", () => {
    const b = { slug: "a", at: "2026-12-31", rows: [{ href: "/jobs/company/acme", name: "Acme", kind: null, open: 12 }, { href: "https://evil.example/", name: "X" }], letters: [{ slug: "a", n: 1, page: true }, { slug: "zz", n: 1, page: true }] };
    expect(parseCompanyLetterBaked(JSON.stringify(b), "a")).toEqual({ slug: "a", at: "2026-12-31", rows: [{ href: "/jobs/company/acme", name: "Acme", kind: null, open: 12 }], letters: [{ slug: "a", n: 1, page: true }] });
    expect(parseCompanyLetterBaked(JSON.stringify(b), "b")).toBeNull();
    expect(parseCompanyLetterBaked("{", "a")).toBeNull();
    expect(parseCompanyLettersFile({ letters: [] })).toBeNull();
    expect(parseCompanyLettersFile({ at: null, letters: b.letters, rows: { a: b.rows } })?.rows.a).toHaveLength(1);
  });
});

describe("the room: the letter pages lift the directory to D7's cap", () => {
  it("is LANDER_GROWTH_MAX, and /companies lists inline only under its ceiling", () => {
    expect(COMPANIES_DIRECTORY_MAX).toBe(LANDER_GROWTH_MAX);
    expect(LANDER_GROWTH_MAX).toBe(2000);
    // Inline: every company plus the page's other links (letters, fields, shell; under 200 measured below).
    expect(COMPANIES_INLINE_MAX + 200).toBeLessThanOrEqual(DIRECTORY_LINK_CEILING);
    // Past it: at most each letter's preview and link, plus the letters too small for a page.
    expect(COMPANY_LETTER_SLUGS.length * (COMPANIES_LETTER_PREVIEW + 1 + (COMPANY_LETTER_PAGE_MIN - 1)) + 200).toBeLessThanOrEqual(DIRECTORY_LINK_CEILING);
  });
});

describe("the guard reads the letter pages", () => {
  const page = (body: string, robots = "") => pageFacts(`<html><head>${robots ? `<meta name="robots" content="${robots}">` : ""}</head><body><div id="root">${body}</div></body></html>`);
  const links = (ps: string[]) => ps.map((p) => `<a href="${p}">x</a>`).join("");
  const rows = Array.from({ length: LETTER_PAGE_MIN }, (_, i) => `/jobs/company/b${i}`);
  it("a company page on a letter page /companies links is held; one on no directory is not", () => {
    const pages = new Map([["/companies", page(links(["/companies/b", "/jobs/company/a"]))], ["/companies/b", page(links(rows))]]);
    expect(directoryProblems(pages, ["/companies/b", "/jobs/company/a", ...rows])).toEqual([]);
    expect(directoryProblems(pages, ["/companies/b", ...rows, "/jobs/company/c"])).toEqual(["/jobs/company/c"]);
  });
  it("fails a letter page /companies does not link, a thin one, and the rows of a noindex one", () => {
    const unlinked = new Map([["/companies", page("")], ["/companies/b", page(links(rows))]]);
    expect(directoryProblems(unlinked, ["/companies/b", ...rows])).toEqual(["/companies/b", ...rows]);
    const thin = new Map([["/companies", page(links(["/companies/b"]))], ["/companies/b", page(links(rows.slice(1)))]]);
    expect(directoryProblems(thin, ["/companies/b", ...rows.slice(1)])).toEqual(["/companies/b", ...rows.slice(1)]);
    const hidden = new Map([["/companies", page(links(["/companies/b"]))], ["/companies/b", page(links(rows), "noindex")]]);
    expect(directoryProblems(hidden, rows)).toEqual(rows);
  });
});

// ---- Two offline bakes of the round 13 growth seed ----

let OUT = "";
let LOG = "";
/** The same seed, the switch as committed (dry run), /companies inline. */
let DRY = "";
let DRY_LOG = "";
beforeAll(() => {
  OUT = mkdtempSync(join(tmpdir(), "company-r14-"));
  DRY = mkdtempSync(join(tmpdir(), "company-r14-dry-"));
  for (const d of [OUT, DRY]) {
    mkdirSync(join(d, "dist"), { recursive: true });
    copyFileSync(join(ROOT, "index.html"), join(d, "dist", "index.html"));
  }
  const today = new Date().toISOString().slice(0, 10);
  const committed = JSON.parse(readFileSync(join(ROOT, "public/prerender-ledger.json"), "utf8"));
  const openings: Record<string, { at: string; rows: unknown[] }> = Object.fromEntries(Object.entries(committed.openings ?? {}).map(([t, e]) => [t, { ...(e as { rows: unknown[] }), at: today }]));
  const snap = JSON.parse(readFileSync(join(ROOT, "scripts/board-facets-snapshot.json"), "utf8"));
  const ranked = [...snap.companiesFacet].sort((a: { open?: number }, b: { open?: number }) => (b.open ?? 0) - (a.open ?? 0));
  const past = ranked.slice(500).map((c: { token: string }) => c.token).filter((t: string) => !openings[t]);
  const places = ["Austin, TX", "Denver, CO", "Chicago, IL", "Boston, MA", "Seattle, WA"];
  past.forEach((t: string, i: number) => {
    const n = i % 5 === 4 ? 2 : Math.max(5, LANDER_MIN_OPENINGS);
    openings[t] = { at: today, rows: Array.from({ length: n }, (_, k) => ({ id: `fixture:${t}:${k}`, title: `Fixture role ${k} for ${t}`, place: places[(i + k) % places.length], country: "US" })) };
  });
  const rows = Array.from({ length: 20 }, (_, i) => ({ id: `greenhouse:acme3:${713200 + i}`, title: `Fixture opening ${i}`, company: "Acme Fixture", token: "acme3", place: "Chicago, IL", postedOn: today }));
  const fieldCities = Object.fromEntries(FIELD_CITY_PAIRS.map((p) => [p.path, { at: today, total: 1000, rows, towns: [] }]));
  const demandHubs = Object.fromEntries(["/jobs/remote", "/jobs/entry-level", "/jobs/part-time", "/jobs/second-chance"].map((h) => [h, { at: today, total: 10000, atLeast: true, rows: [...rows, ...rows.slice(0, 5)], coverage: null, coverageOn: null }]));
  writeFileSync(join(OUT, "ledger-in.json"), JSON.stringify({ ...committed, openings, fieldCities, demandHubs }));
  const intel: Record<string, unknown> = {};
  ranked.forEach((c: { token: string }, i: number) => {
    const n = 1 + (i % 3);
    intel[c.token] = { categories: Array.from({ length: n }, (_, k) => ({ category: BOARD_CATEGORY_SLUGS[(i + k * 5) % BOARD_CATEGORY_SLUGS.length], n: n - k })), countries: [{ country: "US", n: 3 }], open_by_source: [] };
  });
  writeFileSync(join(OUT, "intel-in.json"), JSON.stringify(intel));
  const bake = (out: string, extra: Record<string, string>) => execFileSync("node", [join(ROOT, "scripts/prerender-seo.mjs")], {
    cwd: ROOT,
    env: { ...process.env, PRERENDER_OUT: out, PRERENDER_OFFLINE: "1", PRERENDER_LEDGER_IN: join(OUT, "ledger-in.json"), PRERENDER_INTEL_IN: join(OUT, "intel-in.json"), PRERENDER_GROWTH_REPORT: join(out, "growth-dry-run.json"), PRERENDER_GROWTH_LIVE: "", PRERENDER_COMPANIES_INLINE_MAX: "", VITE_SUPABASE_URL: "", VITE_SUPABASE_PUBLISHABLE_KEY: "", ...extra },
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    maxBuffer: 64 * 1024 * 1024,
  });
  // Growth live and /companies past its inline bar: the shape of a 2,000-page index.
  LOG = bake(OUT, { PRERENDER_GROWTH_LIVE: "1", PRERENDER_COMPANIES_INLINE_MAX: "200" });
  DRY_LOG = bake(DRY, {});
}, 600_000);
afterAll(() => {
  for (const d of [OUT, DRY]) if (d && d.startsWith(tmpdir())) rmSync(d, { recursive: true, force: true });
});

const sitemapOf = (dist: string) => [...readFileSync(join(dist, "sitemap.xml"), "utf8").matchAll(/<loc>https:\/\/resumebooster\.work([^<]+?)\/?<\/loc>/g)].map((m) => decodeURIComponent(m[1]));
const letterFile = (dist: string, slug: string) => join(dist, `companies/${slug}.html`);

/** Both bakes: what holds whatever /companies' mode. */
const bothBakes = (name: string, distOf: () => string, logOf: () => string) => describe(name, () => {
  it("writes a page for each letter with enough companies, and none for the rest", () => {
    const dist = distOf();
    const file = JSON.parse(readFileSync(join(dist, "companies-letters.json"), "utf8"));
    const parsed = parseCompanyLettersFile(file)!;
    expect(parsed.letters.length).toBeGreaterThan(15);
    const sm = new Set(sitemapOf(dist));
    for (const l of parsed.letters) {
      expect(l.page, l.slug).toBe(l.n >= COMPANY_LETTER_PAGE_MIN);
      expect(parsed.rows[l.slug]).toHaveLength(l.n);
      expect(existsSync(letterFile(dist, l.slug)), l.slug).toBe(l.page);
      expect(sm.has(`/companies/${l.slug}`), l.slug).toBe(l.page);
    }
    // Every indexed company page is on exactly one letter's rows.
    const companies = [...sm].filter((p) => p.startsWith("/jobs/company/"));
    const filed = Object.values(parsed.rows).flat().map((r) => decode(r.href).replace(/\/$/, ""));
    expect(new Set(filed).size).toBe(filed.length);
    expect([...companies].sort()).toEqual([...filed].map((h) => decodeURIComponent(h)).sort());
    expect(logOf()).toMatch(/\[prerender-seo\] \/companies: [\d,]+ indexed company page\(s\), .*; \d+ letter page\(s\) \(10\+ companies each\)/);
  });

  it("each letter page lists its letter's rows, says the shard's words, and its baked read is those rows", () => {
    const dist = distOf();
    const file = parseCompanyLettersFile(JSON.parse(readFileSync(join(dist, "companies-letters.json"), "utf8")))!;
    for (const l of file.letters.filter((x) => x.page)) {
      const html = readFileSync(letterFile(dist, l.slug), "utf8");
      const f = pageFacts(html);
      expect(f.robots ?? "", l.slug).not.toMatch(/noindex/);
      expect(f.canonical).toBe(`/companies/${l.slug}`);
      const words = companyLetterCopy({ slug: l.slug, n: l.n.toLocaleString("en-US"), day: file.at, t: tEn });
      expect(decode(/<title>([^<]*)<\/title>/.exec(html)![1])).toBe(words.title);
      expect(decode(/<h1[^>]*>([^<]*)<\/h1>/.exec(html)![1])).toBe(words.h1);
      expect(decode(html)).toContain(words.intro);
      const block = /data-companies-letter-rows="">([\s\S]*?)<\/ul>/.exec(html)![1];
      const hrefs = [...block.matchAll(/<a href="([^"]+)"/g)].map((m) => m[1]);
      expect(hrefs).toEqual(file.rows[l.slug].map((r) => r.href));
      expect(hrefs.length).toBeGreaterThanOrEqual(COMPANY_LETTER_PAGE_MIN);
      const baked = /<script type="application\/json" id="rb-companies-letter">([\s\S]*?)<\/script>/.exec(html)![1];
      expect(COMPANIES_LETTER_DATA_ID).toBe("rb-companies-letter");
      expect(parseCompanyLetterBaked(baked, l.slug)!.rows).toEqual(file.rows[l.slug]);
      // The trail: Home > Companies > letter, shown and marked up alike.
      expect(html).toContain(`<a href="/companies" class="hover:text-foreground">Companies</a>`);
      // Every other letter page, and back to /companies.
      for (const o of file.letters.filter((x) => x.page && x.slug !== l.slug)) expect(f.followed.has(`/companies/${o.slug}`)).toBe(true);
      expect(f.followed.has("/companies")).toBe(true);
    }
  });

  it("/companies links every letter page, and lists every company of a letter too small for one", () => {
    const dist = distOf();
    const file = parseCompanyLettersFile(JSON.parse(readFileSync(join(dist, "companies-letters.json"), "utf8")))!;
    const dir = pageFacts(readFileSync(join(dist, "companies.html"), "utf8"));
    for (const l of file.letters) {
      if (l.page) expect(dir.followed.has(`/companies/${l.slug}`), l.slug).toBe(true);
      else for (const r of file.rows[l.slug]) expect(dir.followed.has(decode(r.href).replace(/\/$/, "")), r.href).toBe(true);
    }
    expect(dir.followed.size).toBeLessThanOrEqual(DIRECTORY_LINK_CEILING);
  });

  it("the crawl graph is clean: every company page reachable, no thin or unlinked letter page", () => {
    const v = judgeBake(distOf());
    expect(v.failures).toEqual([]);
    expect(v.offDirectory).toEqual([]);
    for (const p of sitemapOf(distOf()).filter((x) => x.startsWith("/companies/"))) expect(v.depth.get(p), p).toBeLessThanOrEqual(2);
  });
});

bothBakes("the dry-run bake (as committed): /companies inline, letter pages beside it", () => join(DRY, "dist"), () => DRY_LOG);
bothBakes("the growth bake past the inline bar: letter pages hold what /companies does not", () => join(OUT, "dist"), () => LOG);

describe("the dry run keeps today's set (D7) and /companies lists it whole", () => {
  it("the switch is off and every indexed company page is still on /companies", () => {
    expect(LANDER_GROWTH_LIVE).toBe(false);
    const dist = join(DRY, "dist");
    const dir = pageFacts(readFileSync(join(dist, "companies.html"), "utf8"));
    const companies = sitemapOf(dist).filter((p) => p.startsWith("/jobs/company/"));
    expect(companies.length).toBeGreaterThan(480);
    for (const p of companies) expect(dir.followed.has(p), p).toBe(true);
    expect(DRY_LOG).toMatch(/every one listed inline/);
    expect(DRY_LOG).toMatch(/company growth DRY RUN/);
  });
});

describe("past the inline bar", () => {
  it("/companies names at most the preview under a letter with a page, and the letter pages hold the rest", () => {
    const dist = join(OUT, "dist");
    expect(LOG).toMatch(/past 200: 12 per letter page, every one on its letter's page/);
    const html = readFileSync(join(dist, "companies.html"), "utf8");
    const dir = pageFacts(html);
    const companies = sitemapOf(dist).filter((p) => p.startsWith("/jobs/company/"));
    expect(companies.length).toBeGreaterThan(500);
    const onDir = companies.filter((p) => dir.followed.has(p));
    expect(onDir.length).toBeLessThan(companies.length);
    const file = parseCompanyLettersFile(JSON.parse(readFileSync(join(dist, "companies-letters.json"), "utf8")))!;
    for (const l of file.letters.filter((x) => x.page)) {
      const section = new RegExp(`id="companies-${l.slug === "0-9" ? "other" : l.slug}">[\\s\\S]*?<ul[^>]*>([\\s\\S]*?)</ul>`).exec(html)![1];
      const shown = [...section.matchAll(/<li>/g)].length;
      expect(shown, l.slug).toBe(Math.min(l.n, COMPANIES_LETTER_PREVIEW));
      // The preview is the letter's largest.
      const largest = [...file.rows[l.slug]].sort((a, b) => (b.open ?? -1) - (a.open ?? -1))[0];
      expect(section).toContain(`href="${largest.href}"`);
    }
  });

  it("at D7's 2,000, the largest letter's share stays far under a letter page's ceiling", () => {
    const file = parseCompanyLettersFile(JSON.parse(readFileSync(join(OUT, "dist", "companies-letters.json"), "utf8")))!;
    const total = file.letters.reduce((s, l) => s + l.n, 0);
    const share = Math.max(...file.letters.map((l) => l.n)) / total;
    // A letter page carries its rows plus ~60 other links (letters, trail, shell).
    expect(Math.ceil(share * LANDER_GROWTH_MAX) + 60).toBeLessThan(DIRECTORY_LINK_CEILING);
    // And the page's own other links stay small.
    const s = pageFacts(readFileSync(letterFile(join(OUT, "dist"), file.letters.find((l) => l.page)!.slug), "utf8"));
    const own = [...s.followed].filter((p) => !p.startsWith("/jobs/company/")).length;
    expect(own).toBeLessThan(80);
  });
});
