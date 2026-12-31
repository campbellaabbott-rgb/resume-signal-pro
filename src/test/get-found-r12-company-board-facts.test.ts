// @vitest-environment node
/**
 * COMPANY PAGES, ROUND 12 OF "GET FOUND" (2026-12-31).
 *
 * Held here:
 *   - the head names a field from the board's OWN fields when the intel read
 *     carries them (board_open, board_categories, board_countries: migration
 *     20261231030000), on any board, a Workday site included; a read without
 *     them is round 11's gate (own-system boards only), so the bake is right
 *     against the database before and after the migration;
 *   - a site of a wider hiring system prints its own fields beside the
 *     system's, so a field its title names is always on the page;
 *   - the field pages' employer lists count a board's own roles when the read
 *     has them;
 *   - 30 listed rows a page (was 10), one read each as before, the United
 *     States first, grouped by place, newest first within a place;
 *   - the head's facts ride in the page's head (rb-company-head-facts), and
 *     the shared builder React calls (companyBoardHead with
 *     parseCompanyHeadFacts) gives the baked head from them, on real files of
 *     an offline bake seeded with intel reads of both shapes.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
  COMPANY_HEAD_FACTS_ID, LANDER_OPENINGS_SHOWN, companyLanderPage, groupListedRows, landerBoardFacts, landerFacts, landerFieldCounts, landerOpenings, listedCountry, openingsFromList,
} from "../../scripts/prerender-pages.mjs";
import { COMPANY_HEAD_FACTS_ID as REACT_ID, companyBoardHead, parseCompanyHeadFacts, type HeadT } from "@/lib/seo/board-heads";
import { possessive } from "@/lib/company-display";
import { FIELD_CITY_PAIRS } from "@/data/field-city-landers";
import { BOARD_CATEGORY_SLUGS } from "@/lib/job-board-categories";

vi.setConfig({ testTimeout: 120_000 });

const ROOT = resolve(__dirname, "../..");
const SITE = "https://resumebooster.work";
const fmt = (n: number) => n.toLocaleString("en-US");
const esc = (s: string) => s;
const enJobs = JSON.parse(readFileSync(resolve(ROOT, "src/i18n/locales/en.json"), "utf8")).jobsPage as Record<string, string>;
const enT: HeadT = (key, defaultValue, vars) => {
  const k = key.replace(/^jobsPage\./, "");
  const s = typeof enJobs[k] === "string" ? enJobs[k] : defaultValue;
  return s.replace(/\{\{\s*(\w+)\s*\}\}/g, (all, v) => (vars && v in vars ? String(vars[v]) : all));
};
const fieldLabel = (s: string) => (s === "other" ? null : s[0].toUpperCase() + s.slice(1));
const countryName = (c: string) => ({ US: "United States", CA: "Canada", GB: "United Kingdom" } as Record<string, string>)[c] ?? null;

// A Workday site whose tenant's fields lead with another site's field.
const TENANT = {
  categories: [{ category: "finance", n: 900 }, { category: "retail", n: 300 }, { category: "logistics", n: 50 }],
  countries: [{ country: "US", n: 1200 }],
};
const WITH_BOARD = { ...TENANT, board_open: 120, board_categories: [{ category: "retail", n: 100 }, { category: "logistics", n: 15 }], board_countries: [{ country: "US", n: 110 }, { country: "CA", n: 10 }] };
const facts = (intel: unknown) => landerFacts(intel, { countryName, fieldLabel });
const page = (o: Record<string, unknown> = {}) => companyLanderPage({
  token: "acme~wd5~Stores", name: "Acme", primaryToken: "acme~wd5~Stores", openN: 120, countedOn: "2026-12-31", intelOn: "2026-12-31",
  facts: facts(WITH_BOARD), openings: [], openingsAt: null, boardCompanies: null, site: SITE, esc, possessive, fmt,
  href: (t: string) => `/jobs/company/${t}`, kind: "employer", ...o,
});

describe("the board's own fields (migration 20261231030000)", () => {
  it("landerBoardFacts reads the three keys, and is null for an answer without them", () => {
    expect(facts(WITH_BOARD).board).toEqual({
      open: 120, fields: [{ slug: "retail", label: "Retail" }, { slug: "logistics", label: "Logistics" }], fieldsTotal: 115, fieldsMore: true,
      countries: [{ code: "US", name: "United States" }, { code: "CA", name: "Canada" }],
    });
    expect(facts(TENANT).board, "the database before the migration").toBeNull();
    expect(landerBoardFacts({ ...WITH_BOARD, board_open: "120" }, { countryName, fieldLabel })).toBeNull();
    expect(landerBoardFacts({ ...WITH_BOARD, board_countries: undefined }, { countryName, fieldLabel })).toBeNull();
    // Fields that hold more roles than the board's own total are no read.
    expect(landerBoardFacts({ ...WITH_BOARD, board_open: 50 }, { countryName, fieldLabel })).toBeNull();
    // "other" is never named; it still makes "and more".
    const other = landerBoardFacts({ ...WITH_BOARD, board_open: 12, board_categories: [{ category: "retail", n: 10 }, { category: "other", n: 2 }] }, { countryName, fieldLabel });
    expect([other?.fields.map((f) => f.slug), other?.fieldsMore]).toEqual([["retail"], true]);
  });

  it("a Workday site's title names its own top field, not its tenant's", () => {
    expect(page().title).toBe("Acme jobs: 120 open roles in Retail and more");
    expect(page().description).toBe("120 open roles at Acme, counted 2026-12-31. Top fields: Retail, Logistics. Top countries: United States, Canada. Read from Acme's own hiring system.");
  });

  it("against the database before the migration the head is round 11's: no field on a Workday site, the read's on an own-system board", () => {
    expect(page({ facts: facts(TENANT) }).title).toBe("Acme jobs: 120 open roles from their own hiring system");
    const own = { ...TENANT, categories: [{ category: "retail", n: 100 }] };
    expect(page({ token: "acme", primaryToken: "acme", facts: facts(own) }).title).toBe("Acme jobs: 120 open roles in Retail and more");
    expect(page({ token: "acme", primaryToken: "acme", facts: facts({ ...own, categories: [{ category: "retail", n: 120 }] }) }).title).toBe("Acme jobs: 120 open roles in Retail");
  });

  it("'in <field>' alone only when one field holds every role the board counts and the page counts", () => {
    const one = (open: number, n: number) => ({ ...WITH_BOARD, board_open: open, board_categories: [{ category: "retail", n }] });
    expect(page({ facts: facts(one(120, 120)) }).title).toBe("Acme jobs: 120 open roles in Retail");
    expect(page({ facts: facts(one(130, 120)) }).title, "the board holds roles outside the field").toBe("Acme jobs: 120 open roles in Retail and more");
    expect(page({ facts: facts(one(110, 110)) }).title, "the page counts more roles than the board's read").toBe("Acme jobs: 120 open roles in Retail and more");
    // A board read that holds under 90% of the roles the page counts names no field.
    expect(page({ facts: facts(one(100, 100)) }).title).toBe("Acme jobs: 120 open roles from their own hiring system");
    expect(page({ facts: facts({ ...WITH_BOARD, board_open: 2, board_categories: [{ category: "retail", n: 1 }] }) }).description).not.toMatch(/Top fields/);
  });

  it("never on a page the board facts do not describe", () => {
    expect(page({ facts: facts({ ...WITH_BOARD, board_open: 200, board_categories: [{ category: "retail", n: 130 }] }) }).title, "fields hold more roles than the page counts").not.toMatch(/ in Retail/);
    expect(page({ facts: facts({ ...WITH_BOARD, board_open: 0, board_categories: [], board_countries: [] }) }).title).not.toMatch(/ in /);
    expect(page({ primaryToken: "acme~wd5~Corporate" }).title, "a board canonicalised to another").not.toMatch(/ in Retail/);
    for (const o of [{ boards: 3 }, { nameShared: true }, { kind: "agency" }, { kind: "usajobs" }, { openN: null }]) expect(page(o).title, JSON.stringify(o)).not.toMatch(/ in Retail/);
  });

  it("a site of a wider system prints its own fields beside the system's, so the title's field is on the page", () => {
    const c = page().content;
    expect(c).toMatch(/across Acme's hiring system: .*Finance/);
    expect(c).toMatch(/<p data-board-fields="">On this board alone, the fields holding the most of its roles: <a href="\/jobs\/company\/acme~wd5~Stores\?category=retail" rel="nofollow">Retail<\/a>, <a [^>]*>Logistics<\/a>; the countries holding the most of them: <a [^>]*>United States<\/a>, <a [^>]*>Canada<\/a>\.<\/p>/);
    // Every country the description names is printed on the page.
    for (const name of ["United States", "Canada"]) expect(page().description).toContain(name), expect(c).toContain(`>${name}</a>`);
    expect(page({ facts: facts(TENANT) }).content).not.toMatch(/data-board-fields/);
    const same = { ...WITH_BOARD, categories: WITH_BOARD.board_categories, countries: WITH_BOARD.board_countries };
    expect(page({ token: "acme", primaryToken: "acme", facts: facts(same) }).content, "an own-system board whose lists are the system's").not.toMatch(/data-board-fields/);
    // A tie broken the other way at third place: the board's own lists are printed, so the head names nothing the page lacks.
    const tie = { ...same, board_categories: [...same.board_categories, { category: "design", n: 5 }], categories: [...same.board_categories, { category: "admin", n: 5 }] };
    expect(page({ token: "acme", primaryToken: "acme", facts: facts(tie) }).content).toMatch(/<p data-board-fields="">[^<]*<a [^>]*>Retail<\/a>, <a [^>]*>Logistics<\/a>, <a [^>]*>Design<\/a>/);
  });

  it("the field pages' employer lists count the board's own roles when the read has them", () => {
    expect(landerFieldCounts(WITH_BOARD)).toEqual([{ category: "retail", n: 100 }, { category: "logistics", n: 15 }]);
    expect(landerFieldCounts(TENANT)).toEqual(TENANT.categories);
    expect(landerFieldCounts({ ...TENANT, categories: [...TENANT.categories, { category: "other", n: 4 }] })).toEqual(TENANT.categories);
    expect(landerFieldCounts(null)).toEqual([]);
    const bake = readFileSync(resolve(ROOT, "scripts/prerender-seo.mjs"), "utf8");
    const block = bake.slice(bake.indexOf("// The field pages' employer lists (SEO-018)"), bake.indexOf("for (const list of fieldEmployers.values())"));
    expect(block).toMatch(/for \(const r of landerFieldCounts\(intelOf\.get\(c\.token\)\)\)/);
  });
});

describe("the head's facts, for React", () => {
  const scriptOf = (html: string) => new RegExp(`<script type="application/json" id="${COMPANY_HEAD_FACTS_ID}">([\\s\\S]*?)</script>`).exec(html)?.[1] ?? null;
  it("one id on both sides; written only when the head names a field", () => {
    expect(REACT_ID).toBe(COMPANY_HEAD_FACTS_ID);
    expect(page().headData).toContain(`id="${COMPANY_HEAD_FACTS_ID}"`);
    expect(page({ facts: facts(TENANT) }).headData).toBeUndefined();
  });

  it("the builder React calls gives the baked head from them, and refuses another page's", () => {
    const cases = [
      page(),
      page({ facts: facts({ ...WITH_BOARD, board_open: 120, board_categories: [{ category: "retail", n: 120 }] }) }),
      page({ countedOn: "2026-10-18" }),
      page({ name: "A Rather Long Employer Name Holdings" }),
      page({ token: "acme", primaryToken: "acme", facts: facts({ ...TENANT, categories: [{ category: "retail", n: 100 }] }) }),
    ];
    for (const p of cases) {
      const f = parseCompanyHeadFacts(scriptOf(p.headData), p.path, 120);
      expect(f, p.title).not.toBeNull();
      const name = /<h1>Open roles at (.*?)<\/h1>/.exec(p.content)![1];
      expect(companyBoardHead({ kind: "employer", name, possessive: possessive(name), n: fmt(120), t: enT, facts: f }), p.title).toEqual({ title: p.title, description: p.description });
    }
    const s = scriptOf(page().headData);
    expect(parseCompanyHeadFacts(s, "/jobs/company/other", 120)).toBeNull();
    expect(parseCompanyHeadFacts(s, "/jobs/company/acme~wd5~Stores", 121), "a count that is not this page's").toBeNull();
    expect(parseCompanyHeadFacts("{", "/jobs/company/acme~wd5~Stores", 120)).toBeNull();
    expect(parseCompanyHeadFacts(null, "/jobs/company/acme~wd5~Stores", 120)).toBeNull();
  });
});

describe("30 rows a page, the United States first, grouped by place", () => {
  const listing = (n: number) => ({
    jobs: Array.from({ length: n }, (_, i) => ({
      id: `workday:acme:${i}`, title: `Role ${i}`,
      location: ["Toronto, ON", "Austin, TX", "Denver, CO", ""][i % 4],
      country: ["CA", "US", "us", null][i % 4],
    })),
  });
  it("reads 30 rows, keeps the stated country, never a guessed one", () => {
    expect(LANDER_OPENINGS_SHOWN).toBe(30);
    const rows = openingsFromList(200, listing(45))!;
    expect(rows).toHaveLength(30);
    expect(rows.slice(0, 4).map((r) => r.country ?? null)).toEqual(["CA", "US", "US", null]);
    expect(listedCountry("United States")).toBeNull();
    expect(listedCountry(" gb ")).toBe("GB");
  });

  it("groups the rows: United States first, the larger place first, a row with no place last, newest first within a place", () => {
    const rows = openingsFromList(200, listing(10))!;
    const { openings } = landerOpenings({ postings: [], cached: { at: "2026-12-31", rows }, today: "2026-12-31" });
    expect(openings.map((o: { title: string }) => o.title)).toEqual([
      "Role 1", "Role 5", "Role 9", // Austin, US (3)
      "Role 2", "Role 6", // Denver, US (2)
      "Role 0", "Role 4", "Role 8", // Toronto (3)
      "Role 3", "Role 7", // no place, no country
    ]);
    expect(groupListedRows([])).toEqual([]);
  });

  it("the page says how the rows are ordered, and says 'United States first' only when a row states its country", () => {
    const rows = openingsFromList(200, listing(10))!;
    const listed = landerOpenings({ postings: [], cached: { at: "2026-12-31", rows }, today: "2026-12-31" });
    expect(page({ openings: listed.openings, openingsAt: listed.at }).content).toMatch(/read 2026-12-31: roles in the United States first, then the rest, grouped by place; within a place, roles with a page of their own on this site first, then the listing's newest first;/);
    const bare = landerOpenings({ postings: [], cached: { at: "2026-12-31", rows: rows.map(({ country: _c, ...r }) => r) }, today: "2026-12-31" });
    expect(page({ openings: bare.openings, openingsAt: bare.at }).content).toMatch(/read 2026-12-31: grouped by place; within a place, roles with a page of their own on this site first, then the listing's newest first;/);
    // Every row outside the United States: no "United States first".
    const gb = landerOpenings({ postings: [], cached: { at: "2026-12-31", rows: rows.map((r) => ({ ...r, country: "GB" })) }, today: "2026-12-31" });
    expect(page({ openings: gb.openings, openingsAt: gb.at }).content).not.toMatch(/United States first/);
  });

  it("inside a place a role with a page of its own on this site leads its place", () => {
    const rows = openingsFromList(200, listing(10))!;
    const { openings } = landerOpenings({ postings: [{ id: "workday:acme:p", path: "/jobs/posting/workday/acme/p", title: "Own page", place: "Denver, CO", country: "US" }], cached: { at: "2026-12-31", rows }, today: "2026-12-31" });
    const titles = openings.map((o: { title: string }) => o.title);
    // Denver now holds 3 rows, as Austin does; the tie goes to the place that came first.
    expect(titles.slice(0, 7)).toEqual(["Own page", "Role 2", "Role 6", "Role 1", "Role 5", "Role 9", "Role 0"]);
    expect(openings.find((o: { title: string; href: string | null }) => o.title === "Own page")!.href).toBe("/jobs/posting/workday/acme/p");
  });

  it("the listing read asks for the rows it prints, in the same one call", () => {
    const bake = readFileSync(resolve(ROOT, "scripts/prerender-seo.mjs"), "utf8");
    expect(bake).toMatch(/action: "list", companies: \[t\], sort: "newest", limit: LANDER_OPENINGS_SHOWN, includeFacets: false/);
    expect(bake).toMatch(/BAKE_BOARD_CALL_BUDGET = 750\b/);
  });
});

// ---- The real bake, offline, with seeded intel reads of both shapes ----

let OUT = "";
let LOG = "";
const BOARD_TOKENS = new Set<string>();
const OLD_TOKENS = new Set<string>();
const SMALL_TOKENS = new Set<string>();
let ROWS_TOKEN = "";
beforeAll(() => {
  OUT = mkdtempSync(join(tmpdir(), "company-r12-"));
  mkdirSync(join(OUT, "dist"), { recursive: true });
  copyFileSync(join(ROOT, "index.html"), join(OUT, "dist", "index.html"));
  const today = new Date().toISOString().slice(0, 10);
  const committed = JSON.parse(readFileSync(join(ROOT, "public/prerender-ledger.json"), "utf8"));
  const openings = Object.fromEntries(Object.entries(committed.openings ?? {}).map(([t, e]) => [t, { ...(e as object), at: today }]));
  // One employer's listing at 35 rows, half of them in the United States.
  ROWS_TOKEN = Object.keys(openings).sort()[0];
  (openings as Record<string, unknown>)[ROWS_TOKEN] = {
    at: today,
    rows: Array.from({ length: 35 }, (_, i) => ({ id: `fixture:${ROWS_TOKEN}:${i}`, title: `Fixture role ${i}`, place: i % 2 ? "Austin, TX" : "London", country: i % 2 ? "US" : "GB" })),
  };
  const rows = Array.from({ length: 20 }, (_, i) => ({ id: `greenhouse:acme3:${710200 + i}`, title: `Fixture opening ${i}`, company: "Acme Fixture", token: "acme3", place: "Chicago, IL", postedOn: today }));
  const fieldCities = Object.fromEntries(FIELD_CITY_PAIRS.map((p) => [p.path, { at: today, total: 1000, rows, towns: [] }]));
  const demandHubs = Object.fromEntries(["/jobs/remote", "/jobs/entry-level", "/jobs/part-time", "/jobs/second-chance"].map((h) => [h, { at: today, total: 10000, atLeast: true, rows: [...rows, ...rows.slice(0, 5)], coverage: null, coverageOn: null }]));
  writeFileSync(join(OUT, "ledger-in.json"), JSON.stringify({ ...committed, openings, fieldCities, demandHubs }));
  // Intel for every company the committed ledger knows: every other
  // multi-site token with the board's own keys (one role in the first field,
  // so the fields never hold more than any page counts), the rest of them in
  // the shape the database answers before the migration.
  const slug = BOARD_CATEGORY_SLUGS[0];
  const intel: Record<string, unknown> = {};
  Object.values(committed.companies as Record<string, { token?: string }>).map((c) => c.token).filter((t): t is string => typeof t === "string").sort().forEach((t, i) => {
    const old = { categories: [{ category: slug, n: 1 }], countries: [{ country: "US", n: 1 }], open_by_source: [] };
    if (t.includes("~") && i % 6 === 2) {
      // The board's read holds 1 role: under 90% of any page's count (every page here counts 3+).
      intel[t] = { ...old, board_open: 1, board_categories: [{ category: slug, n: 1 }], board_countries: [{ country: "US", n: 1 }] };
      SMALL_TOKENS.add(t);
    } else if (t.includes("~") && i % 2 === 0) {
      intel[t] = { ...old, categories: [{ category: BOARD_CATEGORY_SLUGS[1], n: 1 }], board_open: 100000, board_categories: [{ category: slug, n: 1 }], board_countries: [{ country: "US", n: 2 }] };
      BOARD_TOKENS.add(t);
    } else {
      intel[t] = old;
      if (t.includes("~")) OLD_TOKENS.add(t);
    }
  });
  writeFileSync(join(OUT, "intel-in.json"), JSON.stringify(intel));
  LOG = execFileSync("node", [join(ROOT, "scripts/prerender-seo.mjs")], {
    cwd: ROOT,
    env: { ...process.env, PRERENDER_OUT: OUT, PRERENDER_OFFLINE: "1", PRERENDER_LEDGER_IN: join(OUT, "ledger-in.json"), PRERENDER_INTEL_IN: join(OUT, "intel-in.json"), VITE_SUPABASE_URL: "", VITE_SUPABASE_PUBLISHABLE_KEY: "" },
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    maxBuffer: 64 * 1024 * 1024,
  });
}, 300_000);
afterAll(() => {
  if (OUT && OUT.startsWith(tmpdir())) rmSync(OUT, { recursive: true, force: true });
});

type Baked = { token: string; title: string; html: string };
const indexedCompanies = (): Baked[] => {
  const sitemap = readFileSync(join(OUT, "dist", "sitemap.xml"), "utf8");
  return [...sitemap.matchAll(/<loc>[^<]*\/jobs\/company\/([^<]+?)\/?<\/loc>/g)].map((m) => decodeURIComponent(m[1])).map((token) => {
    const file = join(OUT, "dist", `jobs/company/${token}.html`);
    const html = existsSync(file) ? readFileSync(file, "utf8") : "";
    return { token, html, title: /<title>([^<]*)<\/title>/.exec(html)?.[1] ?? "" };
  });
};
const unent = (s: string) => s.replace(/&amp;/g, "&").replace(/&#39;|&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">");

describe("the offline bake with seeded intel", () => {
  it("ran whole and read the seed", () => {
    expect(LOG).not.toMatch(/FAILED \(build continues/);
    expect(LOG).toMatch(/company intel: seeded offline for \d+ of \d+ employer pages/);
    expect(LOG).toMatch(/company verdict: .* (\d+) of them name their top field in the title .*; (\d+) indexable pages' reads carry the board's own fields/);
  });

  it("names a field on Workday and Oracle sites whose read carries the board's own fields, and on none whose read does not", () => {
    const pages = indexedCompanies();
    const fielded = (set: Set<string>) => pages.filter((p) => set.has(p.token) && / open roles in /.test(p.title));
    // Round 11's live sample: 3 of 41 qualified, all own-system boards.
    expect(fielded(BOARD_TOKENS).length).toBeGreaterThan(40);
    expect(fielded(OLD_TOKENS).map((p) => p.token)).toEqual([]);
    expect(fielded(SMALL_TOKENS).map((p) => p.token), "a board read under 90% of the page's count").toEqual([]);
    expect(pages.filter((p) => SMALL_TOKENS.has(p.token)).length).toBeGreaterThan(10);
    for (const p of fielded(BOARD_TOKENS)) {
      expect(p.html, p.token).toMatch(/<p data-board-fields="">On this board alone, the fields holding the most of its roles: /);
    }
  });

  it("every field-titled page carries its head's facts, and the builder React calls gives that head from them", () => {
    const pages = indexedCompanies().filter((p) => / open roles in /.test(p.title));
    expect(pages.length).toBeGreaterThan(40);
    for (const p of pages) {
      const n = Number(/: ([\d,]+) open roles in /.exec(p.title)![1].replace(/,/g, ""));
      const script = new RegExp(`<script type="application/json" id="${COMPANY_HEAD_FACTS_ID}">([\\s\\S]*?)</script>`).exec(p.html)?.[1] ?? null;
      const f = parseCompanyHeadFacts(script, `/jobs/company/${p.token}`, n);
      expect(f, p.token).not.toBeNull();
      const name = unent(/<h1>Open roles at (.*?)<\/h1>/.exec(p.html)![1]);
      const description = unent(/<meta name="description" content="([^"]*)"/.exec(p.html)![1]);
      expect(companyBoardHead({ kind: "employer", name, possessive: possessive(name), n: fmt(n), t: enT, facts: f }), p.token).toEqual({ title: unent(p.title), description });
    }
    // A page whose head names no field carries no script.
    const plain = indexedCompanies().find((p) => !/ open roles in /.test(p.title) && p.html);
    expect(plain!.html).not.toContain(COMPANY_HEAD_FACTS_ID);
  });

  it("lists up to 30 of an employer's rows, United States first", () => {
    const file = join(OUT, "dist", `jobs/company/${ROWS_TOKEN}.html`);
    const html = readFileSync(file, "utf8");
    const listed = [...html.matchAll(/<li>(?:<a [^>]*>)?(Fixture role \d+)/g)].map((m) => m[1]);
    expect(listed).toHaveLength(30);
    expect(html).toMatch(/roles in the United States first, then the rest, grouped by place/);
    const firstLondon = html.indexOf(" — London");
    expect(firstLondon).toBeGreaterThan(html.lastIndexOf(" — Austin, TX"));
  });
});
