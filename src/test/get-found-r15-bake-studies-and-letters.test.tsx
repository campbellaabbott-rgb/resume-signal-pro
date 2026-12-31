/**
 * GET FOUND, ROUND 15 (2026-12-31), lane A:
 *
 *   - The data-study bake patches of rounds 21 and 22 (merged into main
 *     12-31): /pay-transparency bakes the dated pay study and the laws
 *     table, the very sections React prints, each with its own Dataset.
 *   - /companies-letters-index.json: the letters alone, so the /companies
 *     letter nav no longer downloads every letter's rows (round 14's L3).
 *   - "1 open role": the letter rows' count has a singular (round 14's L4).
 *   - The ledger's listing cache is packed (each row's key names and its
 *     board's id prefix spelled once) and expands back to the same rows.
 *   - A company page's date ignores a count that only moved.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { companyLanderPage, contentFingerprint, landerFacts, packOpeningsCache, unpackOpeningsCache } from "../../scripts/prerender-pages.mjs";
import { possessive } from "@/lib/company-display";
import { PAY_STUDY_LATEST, payStudyDatasetLd, payStudyHtml } from "@/lib/studies/pay-transparency-study";
import { PAY_LAWS_LATEST, PAY_PLACE_READINGS, payLawsDatasetLd, payLawsHtml } from "@/lib/studies/pay-laws-study";
import DATA_STUDY_EN from "@/i18n/shards/data-study/en.json";
import {
  COMPANIES_LETTERS_INDEX_JSON, COMPANIES_LETTERS_JSON, companyLetterCopy, parseCompanyLettersFile, parseCompanyLettersIndex, resetCompanyLettersForTests,
} from "@/lib/company/letters";
import { CompanyLetterNav } from "@/components/companies/CompanyLetterNav";

const ROOT = resolve(__dirname, "../..");
const SITE = "https://resumebooster.work";
const LOCALES = ["en", "en-GB", "de", "es", "fr", "hi", "nl", "pt", "tl"];
const shard = (loc: string) => JSON.parse(readFileSync(join(ROOT, `src/i18n/shards/company/${loc}.json`), "utf8"));
const tOf = (loc: string) => (key: string, defaultValue: string, vars: Record<string, unknown> = {}) => {
  const found = key.split(".").reduce<unknown>((o, k) => (o && typeof o === "object" ? (o as Record<string, unknown>)[k] : undefined), shard(loc));
  return String(typeof found === "string" ? found : defaultValue).replace(/\{\{\s*(\w+)\s*\}\}/g, (all, k) => (vars[k] !== undefined ? String(vars[k]) : all));
};

describe("the letter rows' count (round 14's L4)", () => {
  it("every language has a singular and a plural, each with the figure", () => {
    for (const loc of LOCALES) {
      const lp = shard(loc).companyProfile.letterPage;
      expect(lp.openRoles, loc).toBeUndefined();
      for (const k of ["openRoles_one", "openRoles_other"]) expect(lp[k], `${loc} ${k}`).toMatch(/\{\{figure\}\}/);
    }
  });
  it("prints the singular for one role and the plural otherwise, by the language's own rule", () => {
    const en = companyLetterCopy({ slug: "a", n: "10", day: null, t: tOf("en") });
    expect(en.openRoles("1", 1)).toBe("1 open role");
    expect(en.openRoles("2", 2)).toBe("2 open roles");
    expect(en.openRoles("0", 0)).toBe("0 open roles");
    expect(en.openRoles("5"), "no count given reads as the plural").toBe("5 open roles");
    const fr = companyLetterCopy({ slug: "a", n: "10", day: null, t: tOf("fr"), lang: "fr" });
    expect(fr.openRoles("1", 1)).toBe("1 poste ouvert");
    expect(fr.openRoles("0", 0), "French takes the singular for 0").toBe("0 poste ouvert");
    expect(fr.openRoles("3", 3)).toBe("3 postes ouverts");
    const de = companyLetterCopy({ slug: "a", n: "10", day: null, t: tOf("de"), lang: "de" });
    expect(de.openRoles("1", 1)).toBe("1 offene Stelle");
  });
  it("the bake and the React page both pass the row's own count", () => {
    expect(readFileSync(join(ROOT, "scripts/prerender-seo.mjs"), "utf8")).toContain("letterWords.openRoles(fmt(r.open), r.open)");
    expect(readFileSync(join(ROOT, "src/pages/CompaniesLetter.tsx"), "utf8")).toContain("words.openRoles(fmtCount(r.open, lng), r.open)");
  });
});

describe("the letters' index file (round 14's L3)", () => {
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); resetCompanyLettersForTests(); });
  it("parses the letters alone, and nothing from a file with none", () => {
    expect(parseCompanyLettersIndex({ at: "2026-12-31", letters: [{ slug: "a", n: 12, page: true }, { slug: "zz", n: 3, page: false }] }))
      .toEqual({ at: "2026-12-31", letters: [{ slug: "a", n: 12, page: true }] });
    expect(parseCompanyLettersIndex({ letters: [] })).toBeNull();
    expect(parseCompanyLettersIndex([])).toBeNull();
  });
  it("the /companies letter nav reads the index, never the whole file", async () => {
    const fetcher = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ at: null, letters: [{ slug: "a", n: 12, page: true }, { slug: "q", n: 2, page: false }] }) });
    vi.stubGlobal("fetch", fetcher);
    render(<MemoryRouter><CompanyLetterNav /></MemoryRouter>);
    expect(await screen.findByRole("link", { name: "A" })).toHaveAttribute("href", "/companies/a");
    expect(screen.queryByRole("link", { name: "Q" })).toBeNull();
    expect(fetcher).toHaveBeenCalledWith(COMPANIES_LETTERS_INDEX_JSON);
    expect(fetcher).not.toHaveBeenCalledWith(COMPANIES_LETTERS_JSON);
  });
});

describe("the ledger's listing cache, packed", () => {
  const cache = {
    acme: { at: "2026-12-30", rows: [
      { id: "greenhouse:acme:1001", title: "Engineer", place: "Austin, TX", country: "US" },
      { id: "greenhouse:acme:1002", title: "Nurse", place: "" },
    ] },
    mixed: { at: "2026-12-29", rows: [{ id: "lever:mixed:a", title: "A", place: "X" }, { id: "ashby:mixed:b", title: "B", place: "Y", country: "CA" }] },
    none: { at: "2026-12-28", rows: [] },
    odd: { at: "2026-12-28", rows: [{ id: "x:odd:1", title: "T", place: "P", extra: 1 }] },
    colonless: { at: "2026-12-28", rows: [{ id: "abc", title: "T", place: "P" }, { id: "abd", title: "U", place: "Q" }] },
  };
  it("expands back to exactly the rows the bake read, whatever their ids", () => {
    const packed = JSON.parse(JSON.stringify(packOpeningsCache(cache)));
    expect(packed.acme).toEqual({ at: "2026-12-30", p: "greenhouse:acme:", rows: [["1001", "Engineer", "Austin, TX", "US"], ["1002", "Nurse", ""]] });
    expect(packed.mixed.p).toBe("");
    expect(packed.colonless.p, "a prefix ends at a colon or is empty").toBe("");
    expect(packed.odd, "a row with a field the packer does not know is kept whole").toEqual(cache.odd);
    expect(unpackOpeningsCache(packed)).toEqual(cache);
  });
  it("reads a ledger written before the packing unchanged", () => {
    expect(unpackOpeningsCache(cache)).toEqual(cache);
    expect(unpackOpeningsCache(null)).toEqual({});
  });
  it("the committed ledger's cache round-trips and shrinks", () => {
    const committed = JSON.parse(readFileSync(join(ROOT, "public/prerender-ledger.json"), "utf8"));
    const packed = packOpeningsCache(committed.openings);
    expect(unpackOpeningsCache(JSON.parse(JSON.stringify(packed)))).toEqual(committed.openings);
    expect(JSON.stringify(packed).length).toBeLessThan(JSON.stringify(committed.openings).length * 0.75);
  });
});

describe("the crawl guard's static files", () => {
  it("counts a file dist or public/ holds, never a folder, and survives a bad escape", async () => {
    const { staticFileExists } = await import("../../scripts/crawl-graph-guard.mjs");
    const dist = mkdtempSync(join(tmpdir(), "r15-guard-"));
    mkdirSync(join(dist, "jobs/company/foo.com"), { recursive: true });
    writeFileSync(join(dist, "a.json"), "{}");
    expect(staticFileExists("/a.json", dist, null)).toBe(true);
    expect(staticFileExists("/data/pay-transparency-2026-12.csv", dist), "public/ holds it").toBe(true);
    expect(staticFileExists("/data/none-such.csv", dist)).toBe(false);
    expect(staticFileExists("/jobs/company/foo.com", dist, null), "a folder is no file").toBe(false);
    expect(staticFileExists("/data/100%.csv", dist)).toBe(false);
    expect(staticFileExists("/jobs", dist)).toBe(false);
    rmSync(dist, { recursive: true, force: true });
  });
});

describe("a company page's date ignores a count that only moved", () => {
  const fmt = (n: number) => n.toLocaleString("en-US");
  const fieldLabel = (s: string) => (s === "other" ? null : s[0].toUpperCase() + s.slice(1));
  const countryName = (c: string) => ({ US: "United States" } as Record<string, string>)[c] ?? null;
  const intel = (n: number) => ({ categories: [{ category: "finance", n: Math.ceil(n * 0.6) }, { category: "retail", n: Math.floor(n * 0.4) }], countries: [{ country: "US", n }], board_open: n, board_categories: [{ category: "retail", n }], board_countries: [{ country: "US", n }] });
  const openings = Array.from({ length: 12 }, (_, k) => ({ href: null, title: `Role ${k}`, place: "Austin, TX, United States", country: "US" }));
  const fp = (n: number, countedOn: string) => {
    const p = companyLanderPage({ token: "acme~wd5~Stores", name: "Acme", primaryToken: "acme~wd5~Stores", openN: n, countedOn, intelOn: countedOn, facts: landerFacts(intel(n), { countryName, fieldLabel }), openings, openingsAt: "2026-12-30", boardCompanies: null, site: SITE, esc: (s: string) => s, possessive, fmt, href: (t: string) => `/jobs/company/${t}`, kind: "employer" });
    return contentFingerprint(`${p.title}\n${p.description}\n${p.content}`, { blindCounts: true });
  };
  it("the same page with another count, or counted another day, keeps its fingerprint", () => {
    for (const [a, b] of [[9, 10], [99, 100], [999, 1000], [120, 121], [9999, 10000]]) expect(fp(b, "2026-12-31"), `${a} -> ${b}`).toBe(fp(a, "2026-12-30"));
  });
});

// ---- One offline bake, then a second from the ledger the first wrote ----

let A = "";
let B = "";
beforeAll(() => {
  A = mkdtempSync(join(tmpdir(), "get-found-r15-a-"));
  B = mkdtempSync(join(tmpdir(), "get-found-r15-b-"));
  for (const d of [A, B]) {
    mkdirSync(join(d, "dist"), { recursive: true });
    copyFileSync(join(ROOT, "index.html"), join(d, "dist", "index.html"));
  }
  const today = new Date().toISOString().slice(0, 10);
  const committed = JSON.parse(readFileSync(join(ROOT, "public/prerender-ledger.json"), "utf8"));
  // The committed listings re-dated to today, so every company page prints them.
  const openings = Object.fromEntries(Object.entries(committed.openings ?? {}).map(([t, e]) => [t, { ...(e as object), at: today }]));
  writeFileSync(join(A, "ledger-in.json"), JSON.stringify({ ...committed, openings }));
  const bake = (out: string, ledgerIn: string) => execFileSync("node", [join(ROOT, "scripts/prerender-seo.mjs")], {
    cwd: ROOT,
    env: { ...process.env, PRERENDER_OUT: out, PRERENDER_OFFLINE: "1", PRERENDER_LEDGER_IN: ledgerIn, PRERENDER_GROWTH_REPORT: join(out, "growth-dry-run.json"), PRERENDER_GROWTH_LIVE: "", PRERENDER_COMPANIES_INLINE_MAX: "", VITE_SUPABASE_URL: "", VITE_SUPABASE_PUBLISHABLE_KEY: "" },
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    maxBuffer: 64 * 1024 * 1024,
  });
  bake(A, join(A, "ledger-in.json"));
  bake(B, join(A, "dist", "prerender-ledger.json"));
}, 600_000);
afterAll(() => {
  for (const d of [A, B]) if (d && d.startsWith(tmpdir())) rmSync(d, { recursive: true, force: true });
});

const distA = () => join(A, "dist");
const pageFile = (dist: string, path: string) => [join(dist, `${path.slice(1)}.html`), join(dist, path.slice(1), "index.html")].find((f) => existsSync(f))!;
const ldOf = (html: string) => [...html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)].flatMap((m) => {
  const j = JSON.parse(m[1]);
  return Array.isArray(j) ? j : j["@graph"] ? j["@graph"] : [j];
});

describe("the bake of /pay-transparency (r21 + r22 patches)", () => {
  it("prints the stored study and the laws table exactly as their modules write them", () => {
    const html = readFileSync(pageFile(distA(), "/pay-transparency"), "utf8");
    const study = payStudyHtml(PAY_STUDY_LATEST, DATA_STUDY_EN.dataStudy, { site: SITE });
    const laws = payLawsHtml(PAY_LAWS_LATEST, DATA_STUDY_EN.dataStudy, { site: SITE, place: PAY_PLACE_READINGS[0] ?? null });
    expect(study.length).toBeGreaterThan(500);
    expect(html).toContain(study);
    expect(html).toContain(laws);
    expect(html.split(`id="study-${PAY_STUDY_LATEST.edition}"`).length - 1, "one study section").toBe(1);
  });
  it("carries each Dataset once, the study's and the laws' as their modules write them", () => {
    const ld = ldOf(readFileSync(pageFile(distA(), "/pay-transparency"), "utf8"));
    const datasets = ld.filter((n) => n["@type"] === "Dataset");
    const study = payStudyDatasetLd(PAY_STUDY_LATEST, SITE, `${SITE}/#org`);
    const laws = payLawsDatasetLd(PAY_LAWS_LATEST, SITE, `${SITE}/#org`);
    const named = (d: { name?: string }) => datasets.filter((n) => n.name === d.name);
    expect(named(study)).toHaveLength(1);
    expect(named(laws)).toHaveLength(1);
    expect(named(study)[0].distribution).toEqual(JSON.parse(JSON.stringify(study.distribution)));
    expect(named(laws)[0].dateModified ?? null).toEqual((laws as { dateModified?: string }).dateModified ?? null);
    const names = datasets.map((n) => n.name);
    expect(new Set(names).size).toBe(names.length);
    const ids = ld.map((n) => n["@id"]).filter(Boolean);
    expect(new Set(ids).size, "no node twice").toBe(ids.length);
    expect(ld.filter((n) => n["@type"] === "BreadcrumbList")).toHaveLength(1);
  });
  it("is in the sitemap once, canonical to itself", () => {
    const sm = readFileSync(join(distA(), "sitemap.xml"), "utf8");
    expect(sm.split(`<loc>${SITE}/pay-transparency</loc>`).length - 1).toBe(1);
    expect(readFileSync(pageFile(distA(), "/pay-transparency"), "utf8")).toContain(`<link rel="canonical" href="${SITE}/pay-transparency"`);
  });
});

describe("the bake's letters index and packed ledger", () => {
  it("writes the letters alone beside the whole file, the same letters", () => {
    const whole = parseCompanyLettersFile(JSON.parse(readFileSync(join(distA(), "companies-letters.json"), "utf8")))!;
    const raw = JSON.parse(readFileSync(join(distA(), "companies-letters-index.json"), "utf8"));
    expect(Object.keys(raw).sort()).toEqual(["at", "letters"]);
    expect(parseCompanyLettersIndex(raw)).toEqual({ at: whole.at, letters: whole.letters });
    expect(JSON.stringify(raw).length).toBeLessThan(4096);
  });
  it("a letter row with one role says role", () => {
    const whole = parseCompanyLettersFile(JSON.parse(readFileSync(join(distA(), "companies-letters.json"), "utf8")))!;
    for (const l of whole.letters.filter((x) => x.page)) {
      const html = readFileSync(join(distA(), `companies/${l.slug}.html`), "utf8");
      expect(html, l.slug).not.toMatch(/— 1 open roles</);
    }
  });
  it("writes the listing cache packed, and a bake reading it writes the same company pages", () => {
    const la = JSON.parse(readFileSync(join(distA(), "prerender-ledger.json"), "utf8"));
    const lb = JSON.parse(readFileSync(join(B, "dist", "prerender-ledger.json"), "utf8"));
    expect(la.openings, "packed rows are never under the key older code reads").toBeUndefined();
    const packedEntries = Object.values(la.openingsPacked as Record<string, { p?: string; rows: unknown[] }>).filter((e) => e.rows.length);
    expect(packedEntries.length).toBeGreaterThan(100);
    expect(packedEntries.every((e) => typeof e.p === "string" && e.rows.every(Array.isArray))).toBe(true);
    expect(unpackOpeningsCache(lb.openingsPacked)).toEqual(unpackOpeningsCache(la.openingsPacked));
    const company = (l: { pages: Record<string, { fp: string }> }) => Object.fromEntries(Object.entries(l.pages).filter(([p]) => p.startsWith("/jobs/company/")).map(([p, e]) => [p, e.fp]));
    expect(Object.keys(company(la)).length).toBeGreaterThan(400);
    expect(company(lb)).toEqual(company(la));
  });
});
