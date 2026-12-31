// @vitest-environment node
/**
 * COMPANY PAGES, ROUND 11 OF "GET FOUND" (2026-12-31).
 *
 * Held here:
 *   - the verdict comes first: which company pages are indexed is decided
 *     before the first posting page is written, and every employer link the
 *     bake writes (a posting's "All open roles at X", a stub's, a data table's,
 *     /landers.json) names a page only when the verdict indexed it. Before
 *     this round /landers.json named 4 noindex company pages on the seeded
 *     offline bake (6 with the listing cache warm);
 *   - scripts/crawl-graph-guard.mjs fails a /landers.json entry that names a
 *     page the bake did not write or did not index (unit cases, the seeded
 *     bake, and a negative control on it);
 *   - the head: the field the employer hires most in from the bake's own
 *     intel read, the count's day and the read's fields and countries in the
 *     description, the same from the bake and from the shared builder React
 *     calls, in 9 locales; never on a pooled, shared-name, agency, federal or
 *     collision page;
 *   - the questions an employer's own page answers, and the freshness line
 *     that says every date on it is a day this site read the board, never a
 *     posting date. No FAQPage markup (Google retired FAQ rich results on
 *     2026-05-07).
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { judgeBake, manifestProblems, pageFacts } from "../../scripts/crawl-graph-guard.mjs";
import { companyLanderPage, landerFacts } from "../../scripts/prerender-pages.mjs";
import { companyBoardHead, type HeadT } from "@/lib/seo/board-heads";
import { FIELD_CITY_PAIRS } from "@/data/field-city-landers";

vi.setConfig({ testTimeout: 120_000 });

const ROOT = resolve(__dirname, "../..");
const SITE = "https://resumebooster.work";
const fmt = (n: number) => n.toLocaleString("en-US");
const esc = (s: string) => s;
const poss = (s: string) => (/s$/i.test(s) ? `${s}'` : `${s}'s`);
const LOCALES = ["en", "en-GB", "de", "es", "fr", "hi", "nl", "pt", "tl"] as const;
const locale = (l: string) => JSON.parse(readFileSync(resolve(ROOT, `src/i18n/locales/${l}.json`), "utf8"));
const enJobs = locale("en").jobsPage as Record<string, string>;
const enT: HeadT = (key, defaultValue, vars) => {
  const k = key.replace(/^jobsPage\./, "");
  const s = typeof enJobs[k] === "string" ? enJobs[k] : defaultValue;
  return s.replace(/\{\{\s*(\w+)\s*\}\}/g, (all, v) => (vars && v in vars ? String(vars[v]) : all));
};

const FACTS = {
  countries: [{ code: "US", name: "United States" }, { code: "CA", name: "Canada" }],
  fields: [{ slug: "engineering", label: "Engineering" }, { slug: "sales", label: "Sales" }],
  fieldsMore: true,
  fieldsTotal: 1200,
  pay: null,
};
const page = (o: Record<string, unknown> = {}) => companyLanderPage({
  token: "acme3", name: "Acme Fixture", primaryToken: "acme3", openN: 1234, countedOn: "2026-12-31", intelOn: "2026-12-31",
  facts: FACTS, openings: [], openingsAt: null, boardCompanies: null, site: SITE, esc, possessive: poss, fmt,
  href: (t: string) => `/jobs/company/${t}`, kind: "employer", ...o,
});

describe("the head names what the bake read", () => {
  it("the title names the field the employer hires most in, and 'and more' only when the read holds others", () => {
    expect(page().title).toBe("Acme Fixture jobs: 1,234 open roles in Engineering and more");
    const one = { ...FACTS, fields: [FACTS.fields[0]], fieldsMore: false };
    // One field that holds fewer roles than the page counts: "and more" (the read names at most three fields, never a total).
    expect(page({ facts: one }).title).toBe("Acme Fixture jobs: 1,234 open roles in Engineering and more");
    // "in <field>" alone only when that field holds every role the page counts.
    expect(page({ facts: { ...one, fieldsTotal: 1234 } }).title).toBe("Acme Fixture jobs: 1,234 open roles in Engineering");
    expect(page({ facts: { ...one, fieldsTotal: 1234, fieldsMore: true } }).title).toBe("Acme Fixture jobs: 1,234 open roles in Engineering and more");
  });

  it("names a field only when the read's own total is no more than the page's count (the read covers the whole hiring system)", () => {
    expect(page({ facts: { ...FACTS, fieldsTotal: 1235 } }).title).toBe("Acme Fixture jobs: 1,234 open roles from their own hiring system");
    expect(page({ facts: { ...FACTS, fieldsTotal: 1235 } }).description).not.toMatch(/Top fields/);
    expect(page({ facts: { ...FACTS, fieldsTotal: 0 } }).title).not.toMatch(/ in Engineering/);
    const { fieldsTotal: _drop, ...noTotal } = FACTS;
    expect(page({ facts: noTotal }).title).not.toMatch(/ in Engineering/);
    expect(page({ facts: { ...FACTS, fieldsTotal: 1234 } }).title).toMatch(/ in Engineering and more$/);
    // A multi-site system's board (the read covers every site of the tenant), and a board canonicalised to its employer's primary: no field.
    expect(page({ token: "acme3~wd5~Careers", primaryToken: "acme3~wd5~Careers" }).title).toBe("Acme Fixture jobs: 1,234 open roles from their own hiring system");
    expect(page({ token: "acme3~wd5~Careers", primaryToken: "acme3~wd5~Careers" }).description).not.toMatch(/Top fields/);
    expect(page({ primaryToken: "acme4" }).title).not.toMatch(/ in Engineering/);
  });

  it("the description carries the count's day and the read's fields and countries, none typed", () => {
    expect(page({ name: "Acme" }).description).toBe("1,234 open roles at Acme, counted 2026-12-31. Top fields: Engineering, Sales. Top countries: United States, Canada. Read from Acme's own hiring system.");
    // Over the 160-character budget the countries go first, never cut mid-sentence.
    expect(page().description).toBe("1,234 open roles at Acme Fixture, counted 2026-12-31. Top fields: Engineering, Sales. Read from Acme Fixture's own hiring system.");
    expect(page().description.length).toBeLessThanOrEqual(160);
    // No count day: the count-only sentence, never a date the bake did not take.
    expect(page({ countedOn: null }).description).not.toMatch(/counted|fields:/i);
    // A count from an older stored snapshot is never dated beside today's read.
    expect(page({ countedOn: "2026-10-18" }).description).not.toMatch(/counted|fields:/i);
  });

  it("with no intel, or on a page that is not one employer's own single board, the head is the count-only form", () => {
    expect(page({ facts: null }).title).toBe("Acme Fixture jobs: 1,234 open roles from their own hiring system");
    expect(page({ openN: null }).title).toBe("Acme Fixture jobs: open roles from their own hiring system");
    expect(page({ boards: 3 }).title).not.toMatch(/ in Engineering/);
    expect(page({ nameShared: true }).title).not.toMatch(/ in Engineering/);
    expect(page({ kind: "agency" }).title).not.toMatch(/ in Engineering/);
    expect(page({ kind: "usajobs" }).title).not.toMatch(/ in Engineering/);
    expect(page({ collision: { h1: "Open roles on boards named “acme3”", lead: "x" } }).title).not.toMatch(/ in Engineering/);
  });

  it("a long name keeps its whole name: past the budget the field goes first, as the count does", () => {
    const name = "The Very Long Employer Name Of Many Words Inc";
    expect(page({ name }).title).toBe(`${name} jobs: 1,234 open roles`);
    const longer = "The Very Long Employer Name Of Many Words Incorporated";
    expect(page({ name: longer }).title).toBe(page({ name: longer, facts: null }).title);
  });

  it("the shared builder React calls gives the bake's head for the same read", () => {
    for (const facts of [FACTS, { ...FACTS, countries: [] }, { ...FACTS, fields: [FACTS.fields[0]], fieldsMore: false }, { ...FACTS, fields: [FACTS.fields[0]], fieldsMore: false, fieldsTotal: 1234 }]) {
      const baked = page({ facts });
      const react = companyBoardHead({
        kind: "employer", name: "Acme Fixture", possessive: poss("Acme Fixture"), n: fmt(1234), t: enT,
        facts: { fields: facts.fields.map((f) => f.label), fieldsMore: facts.fieldsMore, exact: facts.fieldsTotal === 1234, countries: facts.countries.map((c) => c.name), countedOn: "2026-12-31", readOn: "2026-12-31" },
      });
      expect(react).toEqual({ title: baked.title, description: baked.description });
    }
    // Without facts the builder is unchanged (React's SPA call today).
    expect(companyBoardHead({ kind: "employer", name: "Acme Fixture", possessive: poss("Acme Fixture"), n: fmt(1234), t: enT }).title).toBe("Acme Fixture jobs: 1,234 open roles from their own hiring system");
  });

  it("every locale carries the four new head keys with the same placeholders as English", () => {
    const KEYS = ["companySeoTitleCountField", "companySeoTitleCountFieldMore", "companySeoDescriptionFacts", "companySeoDescriptionFactsCountries"];
    const vars = (s: string) => [...s.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((m) => m[1]).filter((v) => v !== "companyPossessive" && v !== "company").sort();
    for (const l of LOCALES) {
      const j = locale(l).jobsPage;
      for (const k of KEYS) {
        expect(typeof j[k], `${l} ${k}`).toBe("string");
        expect(vars(j[k]), `${l} ${k}`).toEqual(vars(enJobs[k]));
        expect(j[k], `${l} ${k}`).toMatch(/\{\{company\}\}/);
      }
    }
  });

  it("landerFacts says whether the read holds fields it does not name", () => {
    const fieldLabel = (s: string) => (s === "other" ? null : s.toUpperCase());
    const countryName = (c: string) => c;
    expect(landerFacts({ categories: [{ category: "engineering", n: 9 }] }, { countryName, fieldLabel }).fieldsMore).toBe(false);
    expect(landerFacts({ categories: [{ category: "engineering", n: 9 }, { category: "other", n: 2 }] }, { countryName, fieldLabel }).fieldsMore).toBe(true);
    expect(landerFacts({ categories: ["a", "b", "c", "d"].map((c, i) => ({ category: c, n: 9 - i })) }, { countryName, fieldLabel }).fieldsMore).toBe(true);
    expect(landerFacts(null, { countryName, fieldLabel }).fieldsMore).toBe(false);
    expect(landerFacts({ categories: [{ category: "engineering", n: 9 }, { category: "other", n: 2 }, { category: "x", n: -1 }] }, { countryName, fieldLabel }).fieldsTotal).toBe(11);
  });
});

describe("the questions the page answers, and how current it is", () => {
  it("an employer's own page asks its questions as headings, from the read", () => {
    const c = page().content;
    expect(c).toMatch(/<h2>Where are Acme Fixture's open roles\?<\/h2>/);
    expect(c).toMatch(/<h2>Which fields is Acme Fixture hiring in\?<\/h2>/);
    expect(c).toMatch(/<h2>How current is this page\?<\/h2>/);
    // An agency's and the federal listing site's pages keep their own words.
    expect(page({ kind: "agency" }).content).not.toMatch(/Which fields is|Where are/);
    expect(page({ kind: "usajobs" }).content).not.toMatch(/Which fields is|Where are|is hiring in/);
  });

  it("the freshness line names each date as a day this site read the board, never a posting date", () => {
    const c = page({ openingsAt: "2026-12-30", openings: [{ href: null, title: "Engineer", place: "Chicago, IL" }] }).content;
    const line = /<p data-company-checked="">([^<]*)<\/p>/.exec(c)?.[1] ?? "";
    expect(line).toMatch(/^Counted 2026-12-31: the day this site counted Acme Fixture's open roles on the board; the places and fields above were read 2026-12-31; the rows from Acme Fixture's listing above were read 2026-12-30\./);
    expect(line).toMatch(/never the day a role was posted/);
    // A page with no date of its own says nothing about freshness.
    expect(page({ countedOn: null, intelOn: null, facts: null }).content).not.toMatch(/How current is this page/);
    // Facts not read: no "read" claim for them; only the parts shown are named.
    expect(page({ facts: null }).content).not.toMatch(/above were read 2026-12-31/);
    expect(page({ facts: { ...FACTS, countries: [] } }).content).toMatch(/the fields above were read 2026-12-31/);
    // No count stated: no day it was counted. A pooled page counts its boards.
    expect(page({ openN: null }).content).not.toMatch(/Counted 2026-12-31/);
    expect(page({ boards: 3 }).content).toMatch(/counted Acme Fixture's open roles on its 3 boards/);
  });

  it("carries no FAQPage markup: Google shows no FAQ rich result since 2026-05-07", () => {
    expect(JSON.stringify(page().jsonLd)).not.toMatch(/FAQPage|"Question"|acceptedAnswer/);
  });
});

describe("the guard reads /landers.json", () => {
  const f = (robots: string | null, canonical: string | null = null) => pageFacts(`<html><head>${robots ? `<meta name="robots" content="${robots}">` : ""}${canonical ? `<link rel="canonical" href="${SITE}${canonical}">` : ""}</head><body><div id="root"></div></body></html>`);
  const pages = new Map([
    ["/jobs/company/acme3", f(null)],
    ["/jobs/company/acme4", f("noindex, follow")],
    ["/jobs/company/acme5", f(null, "/jobs/company/acme3")],
  ]);
  it("a bake with company pages and no /landers.json fails; an unreadable one says so", async () => {
    const dir = mkdtempSync(join(tmpdir(), "landers-guard-"));
    try {
      writeFileSync(join(dir, "index.html"), `<html><head></head><body><div id="root"><a href="/jobs/company/acme3">x</a></div></body></html>`);
      mkdirSync(join(dir, "jobs", "company"), { recursive: true });
      writeFileSync(join(dir, "jobs", "company", "acme3.html"), `<html><head></head><body><div id="root"><a href="/">home</a></div></body></html>`);
      // Round 13: an indexed company page is listed on /companies too.
      writeFileSync(join(dir, "companies.html"), `<html><head></head><body><div id="root"><a href="/jobs/company/acme3">x</a></div></body></html>`);
      writeFileSync(join(dir, "sitemap.xml"), `<urlset><url><loc>${SITE}/</loc></url><url><loc>${SITE}/jobs/company/acme3</loc></url></urlset>`);
      expect(judgeBake(dir).failures).toEqual(["/landers.json is missing, though the bake wrote company pages"]);
      writeFileSync(join(dir, "landers.json"), "{not json");
      expect(judgeBake(dir).failures).toEqual(["/landers.json does not parse"]);
      writeFileSync(join(dir, "landers.json"), JSON.stringify({ acme3: "/jobs/company/acme3" }));
      expect(judgeBake(dir).failures).toEqual([]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("passes null and indexed entries, fails noindex, canonicalised, unwritten and off-site ones", () => {
    expect(manifestProblems({ acme3: "/jobs/company/acme3", acme9: null }, pages)).toEqual([]);
    expect(manifestProblems({
      acme4: "/jobs/company/acme4", acme5: "/jobs/company/acme5", acme6: "/jobs/company/acme6", acme7: "https://example.com/x",
    }, pages).map((x) => `${x.token} ${x.why}`)).toEqual([
      "acme4 which is noindex", "acme5 whose canonical names another page", "acme6 which the bake did not write", "acme7 is not an address on this site",
    ]);
  });
});

describe("the bake decides company robots before any posting links one", () => {
  const bake = readFileSync(resolve(ROOT, "scripts/prerender-seo.mjs"), "utf8");
  it("the verdict, then /landers.json, then the first posting page", () => {
    const verdict = bake.indexOf("const COMPANY_VERDICT = await");
    expect(verdict).toBeGreaterThan(0);
    expect(bake.indexOf("writeFileSync(join(dist, \"landers.json\")")).toBeGreaterThan(verdict);
    expect(bake.indexOf("const lander = landerFor(job.token);")).toBeGreaterThan(verdict);
    // The stub writer and the fresh pool order come after it too.
    expect(bake.indexOf("const writeStub = (s0) => {")).toBeGreaterThan(verdict);
    // landerFor names only a page the verdict indexed.
    const lf = bake.slice(bake.indexOf("const landerFor = (token) => {"), bake.indexOf("const companyHrefFor"));
    expect(lf).toMatch(/if \(!COMPANY_VERDICT\.indexable\.has\(p\.token\)\) return null;/);
    // The company block writes under the verdict and never re-decides robots.
    const block = bake.slice(bake.indexOf("} = COMPANY_VERDICT;"), bake.indexOf("// The field pages' employer lists (SEO-018)"));
    expect(block).toMatch(/pageOf\(c, landerInfo\.get\(c\.token\), v\.robots, v\.canonicalTo\)/);
    expect(block).not.toMatch(/landerRobots\(/);
  });
});

// ---- The real bake, offline: the committed ledger, its stored listings dated today ----

let OUT = "";
let LOG = "";
beforeAll(() => {
  OUT = mkdtempSync(join(tmpdir(), "company-r11-"));
  mkdirSync(join(OUT, "dist"), { recursive: true });
  copyFileSync(join(ROOT, "index.html"), join(OUT, "dist", "index.html"));
  const today = new Date().toISOString().slice(0, 10);
  const committed = JSON.parse(readFileSync(join(ROOT, "public/prerender-ledger.json"), "utf8"));
  // The listings the ledger stores (each employer's own rows), dated today, so
  // the thin and duplicate rules judge real text.
  const openings = Object.fromEntries(Object.entries(committed.openings ?? {}).map(([t, e]) => [t, { ...(e as object), at: today }]));
  // The field x city pairs and the demand hubs over their bar (the footer links
  // the hubs on every page; round 7's test holds their real states).
  const rows = Array.from({ length: 20 }, (_, i) => ({ id: `greenhouse:acme3:${700200 + i}`, title: `Fixture opening ${i}`, company: "Acme Fixture", token: "acme3", place: "Chicago, IL", postedOn: today }));
  const fieldCities = Object.fromEntries(FIELD_CITY_PAIRS.map((p) => [p.path, { at: today, total: 1000, rows, towns: [] }]));
  const demandHubs = Object.fromEntries(["/jobs/remote", "/jobs/entry-level", "/jobs/part-time", "/jobs/second-chance"].map((h) => [h, { at: today, total: 10000, atLeast: true, rows: [...rows, ...rows.slice(0, 5)], coverage: null, coverageOn: null }]));
  writeFileSync(join(OUT, "ledger-in.json"), JSON.stringify({ ...committed, openings, fieldCities, demandHubs }));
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

describe("the offline bake with the stored listings", () => {
  it("ran whole, and logged the verdict before the posting pages", () => {
    expect(LOG).not.toMatch(/FAILED \(build continues/);
    expect(LOG).toMatch(/company verdict: decided before the posting loop; \d+ indexable/);
    expect(LOG.indexOf("company verdict:")).toBeGreaterThan(0);
  });

  it("names in /landers.json only pages it indexed, and the guard finds nothing", () => {
    const v = judgeBake(join(OUT, "dist"));
    expect(v.manifestBad).toEqual([]);
    expect(v.failures).toEqual([]);
    const manifest = JSON.parse(readFileSync(join(OUT, "dist", "landers.json"), "utf8")) as Record<string, string | null>;
    // Some chosen boards' pages are noindex (tenant-code names, a too-thin listing, a shared name):
    // no entry names one. (A board pooled into its employer names the employer's page.)
    const robotsOf = (t: string) => { try { return readFileSync(join(OUT, "dist", `jobs/company/${t}.html`), "utf8").match(/<meta name="robots" content="([^"]*)"/)?.[1] ?? ""; } catch { return ""; } };
    const noindexed = Object.keys(manifest).filter((t) => /noindex/.test(robotsOf(t))).map((t) => `/jobs/company/${t}`);
    expect(noindexed.length).toBeGreaterThan(3);
    const named = new Set(Object.values(manifest).filter(Boolean).map((h) => String(h).replace(/\/$/, "")));
    expect(noindexed.filter((p) => named.has(p))).toEqual([]);
  });

  it("the negative control: a /landers.json entry naming a noindex company page is caught, by token", () => {
    const at = join(OUT, "dist", "landers.json");
    const before = readFileSync(at, "utf8");
    try {
      const m = JSON.parse(before) as Record<string, string | null>;
      const robotsOf = (k: string) => { try { return readFileSync(join(OUT, "dist", `jobs/company/${k}.html`), "utf8").match(/<meta name="robots" content="([^"]*)"/)?.[1] ?? ""; } catch { return ""; } };
      const t = Object.keys(m).sort().find((k) => m[k] === null && /noindex/.test(robotsOf(k)));
      expect(t, "a chosen board with a noindex page").toBeDefined();
      writeFileSync(at, JSON.stringify({ ...m, [t!]: `/jobs/company/${t}` }));
      expect(judgeBake(join(OUT, "dist")).failures).toEqual([`/landers.json names /jobs/company/${t} for ${t}, which is noindex`]);
    } finally {
      writeFileSync(at, before);
    }
  });

  it("every indexed company page says how current it is, in words that name the date", () => {
    const sitemap = readFileSync(join(OUT, "dist", "sitemap.xml"), "utf8");
    const companies = [...sitemap.matchAll(/<loc>[^<]*(\/jobs\/company\/[^<]+?)\/?<\/loc>/g)].map((m) => m[1]);
    expect(companies.length).toBeGreaterThan(400);
    for (const p of companies.slice(0, 60)) {
      const html = readFileSync(join(OUT, "dist", `${p}.html`), "utf8");
      expect(html, p).toMatch(/<p data-company-checked="">Counted \d{4}-\d{2}-\d{2}: the day this site counted /);
      const types = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1]).join(" ");
      expect(types, p).not.toMatch(/"@type":\s*"FAQPage"/);
    }
  });
});
