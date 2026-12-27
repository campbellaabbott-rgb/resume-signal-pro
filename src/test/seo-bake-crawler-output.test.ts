/**
 * WHAT THE BAKE WRITES, READ AS A CRAWLER READS IT (SEO round, 2026-10-18).
 *
 * Runs the real bake (scripts/prerender-seo.mjs) offline into a scratch
 * directory, the way pd-bake-the-crawler-copy-sells-nothing-retired does, and
 * reads the pages it wrote. An offline bake writes no posting pages (no board
 * read), so the posting markup is held by seo-bake-posting-markup.test.ts and
 * by the bake's own job-markup check, whose clean line this file asserts.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";
import { crawlerText, jsonLdBlocks } from "../../scripts/prerender-retired.mjs";
import { OFF_PAGE_HOST_NAMES, bannedSourcePhrasesIn, bracketsBalanced } from "../../scripts/prerender-copy.mjs";
import { AFFILIATE_PRO_FIRST_MONTH_CENTS, formatUsd } from "@/config/affiliate-commission";
import { mcpServerUrl, publicApiBase } from "@/config/public-endpoints";
import { GUIDES } from "@/data/guides";
import { MCP_REGISTRY_ENTRY_URL } from "@/config/mcp-tools";
import { APP_FOOTER_LINKS, DATA_PAGE_LINKS } from "@/lib/site-links";

// Several reads below walk a few thousand written files; on a loaded machine
// that outruns the 5-second default, which would report a timeout, not a defect.
vi.setConfig({ testTimeout: 120_000 });

const ROOT = resolve(__dirname, "../..");
const SITE = "https://resumebooster.work";
let OUT = "";
let DIST = "";
let LOG = "";

const filesUnder = (dir: string): string[] => {
  const out: string[] = [];
  const walk = (d: string) => {
    for (const name of readdirSync(d)) {
      const p = join(d, name);
      if (statSync(p).isDirectory()) walk(p);
      else out.push(relative(dir, p));
    }
  };
  walk(dir);
  return out;
};
const page = (path: string): string => readFileSync(path === "/" ? join(DIST, "index.html") : join(DIST, ...path.split("/").filter(Boolean), "index.html"), "utf8");
const meta = (html: string, re: RegExp) => (re.exec(html) || [])[1] ?? null;
const robotsOf = (h: string) => meta(h, /<meta name="robots" content="([^"]*)"/);
const canonOf = (h: string) => meta(h, /<link rel="canonical" href="([^"]*)"/);
const descOf = (h: string) => meta(h, /<meta name="description" content="([^"]*)"/);
const lastmodOf = (path: string) => {
  const xml = readFileSync(join(DIST, "sitemap.xml"), "utf8");
  const m = new RegExp(`<loc>${SITE}${path.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}/?</loc>\\s*<lastmod>([^<]+)</lastmod>`).exec(xml);
  return m ? m[1].slice(0, 10) : null;
};
const sitemapPaths = () => [...readFileSync(join(DIST, "sitemap.xml"), "utf8").matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].replace(SITE, "").replace(/\/$/, "") || "/");

beforeAll(() => {
  OUT = mkdtempSync(join(tmpdir(), "seo-bake-"));
  DIST = join(OUT, "dist");
  mkdirSync(DIST, { recursive: true });
  copyFileSync(join(ROOT, "index.html"), join(DIST, "index.html"));
  LOG = execFileSync("node", [join(ROOT, "scripts/prerender-seo.mjs")], {
    cwd: ROOT,
    env: { ...process.env, PRERENDER_OUT: OUT, PRERENDER_OFFLINE: "1", VITE_SUPABASE_URL: "", VITE_SUPABASE_PUBLISHABLE_KEY: "" },
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    maxBuffer: 64 * 1024 * 1024,
  });
}, 300_000);

afterAll(() => {
  if (OUT && OUT.startsWith(tmpdir())) rmSync(OUT, { recursive: true, force: true });
});

describe("the bake ran and checked itself", () => {
  it("wrote its pages and logged its own checks clean", () => {
    expect(LOG).toMatch(/Wrote \d+ static HTML pages/);
    expect(LOG).toMatch(/source-sentence check: no written page or llms file says/);
    expect(LOG).not.toMatch(/BANNED SOURCE PHRASES/);
    expect(LOG).toMatch(/job-markup check: no TELECOMMUTE/);
    expect(LOG).not.toMatch(/JOB MARKUP the bake would not stand behind/);
    expect(LOG).toMatch(/\/terms and \/privacy: full text baked/);
  });
});

describe("SEO-011a: one Organization on every page, and everything that means us points at it", () => {
  it("every written page carries the #org node and the WebSite's @id and publisher", () => {
    let read = 0;
    // A TOMBSTONE IS NOT A PAGE OF OURS TO MARK UP. The bake writes a
    // sub-kilobyte "No longer a page on this site" page, with no app and no
    // JSON-LD by design (prerender-pages.mjs, companyCarryState), for an
    // address whose stub outlived COMPANY_STUB_KEEP_DAYS. The offline bake
    // reads the committed ledger, so its company stubs turned into tombstones
    // on 2026-12-17 (60 days after the ledger was built) and this check began
    // failing on them. Every other written page still carries the #org node.
    const pages = filesUnder(DIST).filter((f) => f.endsWith("index.html"))
      .filter((f) => !readFileSync(join(DIST, f), "utf8").includes("<title>No longer a page on this site</title>"));
    expect(pages.length).toBeGreaterThan(50);
    for (const rel of pages.slice(0, 400)) {
      const blocks = jsonLdBlocks(readFileSync(join(DIST, rel), "utf8")) as Array<Record<string, unknown>>;
      const org = blocks.find((b) => b["@type"] === "Organization" && b["@id"] === `${SITE}/#org`);
      expect(org, rel).toBeTruthy();
      for (const k of ["legalName", "address", "contactPoint", "sameAs"]) expect(org, `${rel} ${k}`).not.toHaveProperty(k);
      const site = blocks.find((b) => b["@type"] === "WebSite");
      expect(site?.["@id"], rel).toBe(`${SITE}/#website`);
      expect(site?.publisher, rel).toEqual({ "@id": `${SITE}/#org` });
      read++;
    }
    expect(read).toBeGreaterThan(300);
  });
  it("no inline publisher, creator or isPartOf names us without the @id", () => {
    for (const p of ["/guides/what-resume-score-means", "/research/ats-score-benchmarks", "/ghost-job-index", "/jobs", "/jobs/company/dominos", "/data-api", "/explore"]) {
      const json = JSON.stringify(jsonLdBlocks(page(p)));
      const inline = [...json.matchAll(/\{"@type":"(?:Organization|WebSite)","name":"Resume Booster"[^}]*\}/g)].map((m) => m[0]).filter((s) => !s.includes("@id"));
      expect(inline, p).toEqual([]);
    }
  });
  it("/agents carries the MCP server as SoftwareApplication with the software's own links", () => {
    const sw = (jsonLdBlocks(page("/agents")) as Array<Record<string, unknown>>).find((b) => b["@type"] === "SoftwareApplication");
    expect(sw).toBeTruthy();
    expect(sw!.sameAs).toEqual(expect.arrayContaining(["https://github.com/campbellaabbott-rgb/resumebooster-mcp"]));
    // GEO-1107-07: the registry's own page for the server, never a search over the registry.
    expect(sw!.sameAs).toEqual(expect.arrayContaining([MCP_REGISTRY_ENTRY_URL]));
    expect(JSON.stringify(sw!.sameAs)).not.toMatch(/\?search=/);
    expect(sw!.publisher).toEqual({ "@id": `${SITE}/#org` });
  });
  it("/about is a page of its own, linked from the footer and listed in the sitemap and llms.txt", () => {
    const about = page("/about");
    expect(canonOf(about)).toBe(`${SITE}/about`);
    expect(robotsOf(about) ?? "index, follow").not.toMatch(/noindex/);
    expect(crawlerText(about)).toMatch(/what the board is/i);
    expect(page("/pricing")).toContain('href="/about"');
    expect(sitemapPaths()).toContain("/about");
    expect(readFileSync(join(DIST, "llms.txt"), "utf8")).toContain(`${SITE}/about`);
  });
});

describe("SEO-014 / SEO-015: the addresses a machine needs, the same everywhere", () => {
  it("/agents and both llms files carry one MCP server address", () => {
    const agents = page("/agents");
    const addr = (/<code>(https:\/\/[^<]*\/functions\/v1\/agent-mcp)<\/code>/.exec(agents) || [])[1];
    expect(addr).toBeTruthy();
    expect(addr).toMatch(/\/functions\/v1\/agent-mcp$/);
    for (const f of ["llms.txt", "llms-full.txt"]) {
      const t = readFileSync(join(DIST, f), "utf8");
      expect(t, f).toContain(`MCP server address (Streamable HTTP): ${addr}`);
      expect(t, f).toContain("work.resumebooster/jobs");
    }
    expect(mcpServerUrl(null)).toMatch(/\/functions\/v1\/agent-mcp$/);
  });
  it("/data-api and both llms files print the API's host; the /v1 paths are noindex pages pointing at it", () => {
    const api = (/<code>(https:\/\/[^<]*\/functions\/v1\/public-api)<\/code>/.exec(page("/data-api")) || [])[1];
    expect(api).toBeTruthy();
    expect(api).toMatch(/\/functions\/v1\/public-api$/);
    for (const f of ["llms.txt", "llms-full.txt"]) expect(readFileSync(join(DIST, f), "utf8"), f).toContain(`${api}/v1`);
    for (const p of ["/v1", "/v1/jobs", "/v1/changes", "/v1/companies", "/v1/stats", "/v1/usage"]) {
      const h = page(p);
      expect(robotsOf(h), p).toBe("noindex, follow");
      expect(h, p).toContain(api);
      expect(h, p).toContain('href="/data-api"');
      expect(sitemapPaths(), p).not.toContain(p);
    }
    expect(publicApiBase(null)).toMatch(/\/functions\/v1\/public-api$/);
  });
});

describe("SEO-005: no company page links /jobs?job=", () => {
  it("holds over every company file the bake wrote", () => {
    const offenders: string[] = [];
    let read = 0;
    for (const rel of filesUnder(join(DIST, "jobs", "company")).filter((f) => f.endsWith("index.html"))) {
      if (/href="\/jobs\?job=/.test(readFileSync(join(DIST, "jobs", "company", rel), "utf8"))) offenders.push(rel);
      read++;
    }
    expect(read).toBeGreaterThan(400);
    expect(offenders).toEqual([]);
  });
});

describe("R5a / R6a / R7a: the source sentence, the re-check's condition and the hosts a seeker page names", () => {
  it("no written page outside the employers' posting text, and neither llms file, carries a banned phrase", () => {
    const offenders: string[] = [];
    for (const rel of filesUnder(DIST).filter((f) => f.endsWith("index.html"))) {
      const path = `/${rel.replace(/\/?index\.html$/, "")}`;
      if (path.startsWith("/jobs/posting/") || path === "/changelog") continue;
      const html = readFileSync(join(DIST, rel), "utf8");
      for (const [claim, m] of bannedSourcePhrasesIn(`${crawlerText(html)} ${JSON.stringify(jsonLdBlocks(html))}`)) offenders.push(`${path}: ${claim} (${m})`);
    }
    for (const f of ["llms.txt", "llms-full.txt"]) for (const [claim, m] of bannedSourcePhrasesIn(readFileSync(join(DIST, f), "utf8"))) offenders.push(`${f}: ${claim} (${m})`);
    expect(offenders).toEqual([]);
  });
  it("/agents and both llms files name only Claude, ChatGPT and Claude Code", () => {
    for (const [what, text] of [["/agents", crawlerText(page("/agents")) + JSON.stringify(jsonLdBlocks(page("/agents")))], ["llms.txt", readFileSync(join(DIST, "llms.txt"), "utf8")], ["llms-full.txt", readFileSync(join(DIST, "llms-full.txt"), "utf8")]] as const) {
      expect(OFF_PAGE_HOST_NAMES.exec(text)?.[0] ?? null, what).toBeNull();
    }
    expect(crawlerText(page("/agents"))).toContain("Setup for other apps is in the install repository on GitHub");
  });
});

describe("SEO-027: llms.txt lists only indexable sitemap pages, its guides and comparisons generated", () => {
  it("every llms.txt URL is in the sitemap and indexable, /shortlist is gone and /vs/chatgpt is there", () => {
    const t = readFileSync(join(DIST, "llms.txt"), "utf8");
    const paths = [...t.matchAll(/https:\/\/resumebooster\.work(\/[^\s)#]*)?/g)].map((m) => (m[1] || "/").replace(/\/$/, "") || "/");
    const sm = new Set(sitemapPaths());
    const missing = paths.filter((p) => p !== "/llms-full.txt" && !sm.has(p));
    expect(missing).toEqual([]);
    expect(t).not.toContain("/shortlist");
    expect(t).toContain(`${SITE}/vs/chatgpt`);
  });
});

describe("SEO-029: /privacy and /terms carry their full text", () => {
  it("bakes every clause, the refund terms and the retention windows included", () => {
    const terms = crawlerText(page("/terms"));
    const privacy = crawlerText(page("/privacy"));
    expect(terms.length).toBeGreaterThan(8000);
    expect(privacy.length).toBeGreaterThan(8000);
    expect(terms).toMatch(/4\. Payment Terms and Refund Policy/);
    expect(privacy).toMatch(/Held in a private temporary store for 24 hours/);
    expect(terms).not.toMatch(/The full text renders at this address in your browser/);
  });
});

describe("S12-133: /affiliates says what the server pays", () => {
  it("prints the mirror's figures and no percentage", () => {
    const h = page("/affiliates");
    const text = `${meta(h, /<title>([^<]*)<\/title>/)} ${descOf(h)} ${crawlerText(h)}`;
    expect(text).not.toMatch(/\b20%/);
    // Wave 4's re-base: one flat amount on a referred first paid month of
    // Pro, and nothing per tool sale (the tools it paid on are not sold).
    expect(text).toContain(formatUsd(AFFILIATE_PRO_FIRST_MONTH_CENTS));
    expect(text).toMatch(/first (paid )?month of Pro/i);
    expect(text).not.toMatch(/per (referred )?tool sale|smaller tools?/i);
  });
});

describe("SEO-034: a page in another language says so, and links its own scan page", () => {
  it("rewrites og:locale, adds content-language, fixes the country phrases and the Spanish CTA", () => {
    const fr = page("/fr/normes-cv/france");
    expect(meta(fr, /<meta property="og:locale" content="([^"]*)"/)).toBe("fr_FR");
    expect(meta(fr, /<meta http-equiv="content-language" content="([^"]*)"/)).toBe("fr");
    expect(meta(page("/pt/padroes-cv/brasil"), /<title>([^<]*)<\/title>/)).toBe("Currículo no Brasil: foto, extensão e formato");
    expect(meta(page("/cv-standards/united-states"), /<title>([^<]*)<\/title>/)).toBe("CV Rules in the United States: Photo, Length, Format");
    const es = page("/es/industrias/healthcare");
    expect(es).toContain('href="/es/revisar-curriculum" class="inline-flex');
    expect((jsonLdBlocks(es) as Array<Record<string, unknown>>).some((b) => b["@type"] === "BreadcrumbList")).toBe(true);
  });
});

describe("SD-09: every guide's Article states when it was first published, and its image", () => {
  it("writes each guide's committed first-publish date, its last change and the share card the page carries", () => {
    for (const g of Object.values(GUIDES)) {
      const html = page(`/guides/${g.slug}`);
      const art = (jsonLdBlocks(html) as Array<Record<string, unknown>>).find((b) => b["@type"] === "Article")!;
      expect(art, g.slug).toBeTruthy();
      expect(art.datePublished, g.slug).toBe(g.published);
      // STRUCTURED-B10: the day the guide prints beside "Updated"; the sitemap may date the page later, never earlier.
      expect(art.dateModified, g.slug).toBe(g.updated);
      expect(html, g.slug).toContain(`Updated ${g.updated}`);
      expect(lastmodOf(`/guides/${g.slug}`) >= g.updated, g.slug).toBe(true);
      expect(art.image, g.slug).toBe(`${SITE}/og-image.png`);
      expect(meta(html, /<meta property="og:image" content="([^"]*)"/), g.slug).toBe(`${SITE}/og-image.png`);
    }
  });
});

describe("SEO-028: the Datasets and the research Article are citable", () => {
  it("brand-qualifies the Ghost Job Index, gives each Dataset an @id and a creator, and dates the research page", () => {
    const ds = (p: string) => (jsonLdBlocks(page(p)) as Array<Record<string, unknown>>).find((b) => b["@type"] === "Dataset")!;
    expect(ds("/ghost-job-index").name).toBe("Resume Booster Ghost Job Index");
    for (const p of ["/ghost-job-index", "/entry-level-index", "/hiring-trends", "/pay-transparency", "/research/ats-score-benchmarks"]) {
      expect(ds(p)["@id"], p).toBe(`${SITE}${p}#dataset`);
      expect(ds(p).creator, p).toEqual({ "@id": `${SITE}/#org` });
      expect(ds(p).variableMeasured, p).toBeTruthy();
      expect(JSON.stringify(ds(p)), p).not.toMatch(/\/v1\/stats/);
    }
    const art = (jsonLdBlocks(page("/research/ats-score-benchmarks")) as Array<Record<string, unknown>>).find((b) => b["@type"] === "Article")!;
    expect(art.datePublished).toBe("2026-07-06");
    expect(art.image).toBe(`${SITE}/og-image.png`);
    expect(crawlerText(page("/research/ats-score-benchmarks"))).toMatch(/How to cite:/);
  });
});

describe("S13-087: the research page says scans logged, not completed scans", () => {
  it("in its copy and its FAQ markup", () => {
    const h = page("/research/ats-score-benchmarks");
    expect(`${crawlerText(h)} ${JSON.stringify(jsonLdBlocks(h))}`).not.toMatch(/completed scans/i);
    expect(JSON.stringify(jsonLdBlocks(h))).toMatch(/scans logged/);
  });
});

describe("SEO-018: a field page links every other field and says its re-check honestly", () => {
  it("links all sixteen siblings and drops 'disappear on the next pass'", () => {
    const h = page("/jobs/field/engineering");
    const fields = new Set([...h.matchAll(/href="\/jobs\/field\/([a-z_]+)"/g)].map((m) => m[1]));
    expect(fields.size).toBe(17);
    expect(crawlerText(h)).not.toMatch(/disappear on the next pass/);
  });
});

describe("OBS-2: the families the report named fit the snippet at the source", () => {
  it("industry, role, Spanish industry, comparison, legal, explore and company descriptions are 160 or fewer", () => {
    const over: string[] = [];
    for (const rel of filesUnder(DIST).filter((f) => f.endsWith("index.html"))) {
      const path = `/${rel.replace(/\/?index\.html$/, "")}`;
      if (!/^\/(industries|roles|es\/industrias|vs|jobs\/company|cv-standards)\//.test(path) && !["/explore", "/privacy", "/terms", "/jobs", "/cv-standards"].includes(path)) continue;
      const d = (descOf(readFileSync(join(DIST, rel), "utf8")) ?? "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'");
      if (d.length > 160 || d.endsWith("…")) over.push(`${path} (${d.length})`);
    }
    expect(over).toEqual([]);
  });
});

describe("no page in the bake carries pay in its job markup", () => {
  it("baseSalary appears nowhere in dist", () => {
    const offenders = filesUnder(DIST).filter((f) => f.endsWith("index.html") && readFileSync(join(DIST, f), "utf8").includes('"baseSalary"'));
    expect(offenders).toEqual([]);
    expect(existsSync(join(DIST, "llms.txt"))).toBe(true);
  });
});

// ---- Integration round (2026-10-24): the hand-offs the builders left for the bake ----

const titleOf = (h: string) => (/<title>([^<]*)<\/title>/.exec(h) || [])[1] ?? "";
const typesOf = (h: string) => jsonLdBlocks(h).map((b) => (b as { "@type"?: string })["@type"]);

describe("SEO-010: /landers.json names the page of every board the bake chose, and a bake with no intel still writes each one", () => {
  it("every board it names has a written page with its own title and canonical", () => {
    const manifest = JSON.parse(readFileSync(join(DIST, "landers.json"), "utf8")) as Record<string, string | null>;
    const named = Object.entries(manifest).filter(([, v]) => typeof v === "string") as Array<[string, string]>;
    expect(named.length).toBeGreaterThan(100);
    const home = titleOf(page("/"));
    const missing: string[] = [];
    for (const [token, href] of named) {
      expect(href.startsWith("/jobs/company/"), `${token} -> ${href}`).toBe(true);
      let h = "";
      try { h = page(href); } catch { missing.push(href); continue; }
      if (!titleOf(h) || titleOf(h) === home || canonOf(h) === `${SITE}/`) missing.push(href);
    }
    expect(missing).toEqual([]);
    // This bake is offline: it asked get_company_intel for nobody, and wrote the pages anyway.
    expect(LOG).toMatch(/intel read for 0 of \d+/);
  });
});

describe("SEO-031: /methodology states no how-to entity", () => {
  it("carries only its breadcrumb", () => {
    const types = typesOf(page("/methodology"));
    expect(types).not.toContain("HowTo");
    expect(types).toContain("BreadcrumbList");
  });
});

describe("SEO-032: a CV-standards page shows the questions its FAQ markup asks", () => {
  it.each(["/cv-standards/united-states", "/cv-standards/germany"])("%s", (path) => {
    const h = page(path);
    const faq = jsonLdBlocks(h).find((b) => (b as { "@type"?: string })["@type"] === "FAQPage") as { mainEntity: Array<{ name: string }> } | undefined;
    expect(faq?.mainEntity.length).toBe(2);
    const visible = [...h.matchAll(/<h3[^>]*>([^<]*)<\/h3>/g)].map((m) => m[1].replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"'));
    for (const q of faq!.mainEntity) expect(visible).toContain(q.name);
  });
});

describe("SEO-019 / S13-089: keyword pages case acronyms only, and no two share a description", () => {
  it("/industries/hr is HR, no chip shouts a plain word, and the keyword pages' descriptions are unique", () => {
    expect(titleOf(page("/industries/hr"))).toBe("HR Resume Keywords — What ATS Systems Look For");
    const descs = new Map<string, string[]>();
    for (const rel of filesUnder(DIST).filter((f) => /^(industries|roles)\/[^/]+\/index\.html$/.test(f))) {
      const h = readFileSync(join(DIST, rel), "utf8");
      expect(h, rel).not.toMatch(/>(WIND|SPAY|SOPS|APIS|RFIS)</);
      const d = descOf(h) ?? "";
      descs.set(d, [...(descs.get(d) ?? []), rel]);
    }
    expect(descs.size).toBeGreaterThan(200);
    expect([...descs.values()].filter((v) => v.length > 1)).toEqual([]);
  });
});

describe("S13-116: a company page says whose places and fields it prints", () => {
  it("never credits them to 'this board'", () => {
    const companies = filesUnder(DIST).filter((f) => f.startsWith("jobs/company/") && f.endsWith("index.html"));
    expect(companies.length).toBeGreaterThan(100);
    expect(companies.filter((f) => /most of its roles on this board/.test(readFileSync(join(DIST, f), "utf8")))).toEqual([]);
  });
});

describe("no two sitemap pages share a title", () => {
  it("holds over every URL the sitemap lists", () => {
    const byTitle = new Map<string, string[]>();
    let read = 0;
    for (const p of sitemapPaths()) {
      let h = "";
      try { h = page(p); } catch { continue; }
      read++;
      byTitle.set(titleOf(h), [...(byTitle.get(titleOf(h)) ?? []), p]);
    }
    expect(read).toBeGreaterThan(500);
    expect([...byTitle.entries()].filter(([, v]) => v.length > 1)).toEqual([]);
  });
});

describe("the round's review: what the bake writes now", () => {
  it("/companies counts employers only, labels USAJOBS and agencies, and says the board's own source sentence", () => {
    const h = page("/companies");
    const t = crawlerText(h);
    expect(t).not.toMatch(/Every posting comes from the company's own hiring system/);
    expect(t).toMatch(/Every posting is read from the hiring system that published it: an employer's own/);
    if (/>USAJOBS</.test(h)) expect(h).toMatch(/>USAJOBS<\/a> <span class="text-muted-foreground">\(the federal listing site\)<\/span>/);
    const rows = [...h.matchAll(/<li><a href="\/jobs\/company\/[^"]+"[^>]*>[^<]*<\/a>( <span class="text-muted-foreground">\((?:the federal listing site|a staffing agency)\)<\/span>)?/g)];
    const employers = rows.filter((m) => !m[1]).length;
    expect(rows.length).toBeGreaterThan(100);
    expect(Number((/<title>([\d,]+) Companies Hiring Now/.exec(h)?.[1] ?? "").replace(/,/g, ""))).toBe(employers);
  });
  it("a field page's description says each opening is read from the hiring system that published it", () => {
    expect(descOf(page("/jobs/field/engineering"))).toMatch(/, each read from the hiring system that published it\.$/);
    expect(descOf(page("/jobs/field/engineering"))).not.toMatch(/employer's own hiring system/);
  });
  it("/agents' MCP server carries a free offer, /about promises no operator, /dev/checkout-test is noindex", () => {
    const sw = jsonLdBlocks(page("/agents")).find((b) => (b as { "@type"?: string })["@type"] === "SoftwareApplication") as { offers?: { price?: string; priceCurrency?: string } } | undefined;
    expect(sw?.offers).toMatchObject({ price: "0", priceCurrency: "USD" });
    expect(descOf(page("/about"))).toMatch(/^What resumebooster\.work is/);
    expect(robotsOf(page("/dev/checkout-test"))).toBe("noindex, nofollow");
    expect(sitemapPaths()).not.toContain("/dev/checkout-test");
    expect(readFileSync(join(DIST, "llms.txt"), "utf8")).toMatch(/the live board asks the employer's system again when you open a posting whose feed it last read more than 6 hours ago, where that system allows it/);
  });
  it("bakes the owner's private pages noindex, nofollow, each with its own head and none in the sitemap (2026-12-27)", () => {
    for (const p of ["/analytics", "/errors", "/health-check", "/scan-metrics", "/admin/claims"]) {
      const h = page(p);
      expect(robotsOf(h), p).toBe("noindex, nofollow");
      expect(h, p).not.toMatch(/<link rel="canonical" href="https:\/\/resumebooster\.work\/"/);
      expect(sitemapPaths(), p).not.toContain(p);
    }
  });
  it("logs the D7 ceiling line", () => {
    expect(LOG).toMatch(/D7 at the ceiling: \d+ board\(s\) indexable today kept near the cut/);
  });
});

// ---- The copy-links round (2026-11-08): B03, B04, B09, GEO-1107-04..07, read off a real bake ----

describe("B04: a crawler that runs no script reaches the guides, the data pages and the legal pages from any page", () => {
  const navHrefs = (h: string, tag: "header" | "footer") => {
    const part = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`).exec(h)?.[1] ?? "";
    return [...part.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
  };
  it("every page's baked footer carries every link the app's footer carries, and its header /guides", () => {
    for (const p of ["/pricing", "/guides/what-resume-score-means", "/ghost-job-index", "/jobs/company/dominos", "/about"]) {
      const h = page(p);
      const footer = navHrefs(h, "footer");
      for (const l of APP_FOOTER_LINKS) expect(footer, `${p} footer ${l.to}`).toContain(l.to);
      for (const extra of ["/guides", "/privacy", "/terms", "/data-api", "/builder", "/research/ats-score-benchmarks", ...DATA_PAGE_LINKS.map((l) => l.to)]) expect(footer, `${p} footer ${extra}`).toContain(extra);
      expect(navHrefs(h, "header"), `${p} header`).toContain("/guides");
    }
  });
  it("every standalone sitemap page has 2 inbound links from outside its family, every company page 1", () => {
    const familyOf = (p: string) => {
      if (p === "/") return "/";
      const seg = p.replace(/^\/|\/$/g, "").split("/");
      return seg.length > 1 && ["jobs", "es", "fr", "pt", "de", "nl", "hi", "tl"].includes(seg[0]) ? seg.slice(0, 2).join("/") : seg[0];
    };
    const paths = sitemapPaths();
    const size = new Map<string, number>();
    for (const p of paths) size.set(familyOf(p), (size.get(familyOf(p)) ?? 0) + 1);
    const inbound = new Map<string, Set<string>>();
    for (const p of paths) {
      let h = "";
      try { h = page(p); } catch { continue; }
      for (const m of h.matchAll(/href="(\/[^"#?]*)/g)) {
        const t = m[1].replace(/\/$/, "") || "/";
        if (familyOf(t) === familyOf(p)) continue;
        if (!inbound.has(t)) inbound.set(t, new Set());
        inbound.get(t)!.add(p);
      }
    }
    const short = paths.filter((p) => p !== "/").flatMap((p) => {
      const need = /^\/jobs\/(?:company|posting)\//.test(p) ? 1 : size.get(familyOf(p)) === 1 ? 2 : 0;
      const n = inbound.get(p)?.size ?? 0;
      return n < need ? [`${p} (${n} of ${need})`] : [];
    });
    expect(short).toEqual([]);
    expect(inbound.get("/agent")?.size ?? 0).toBeGreaterThanOrEqual(2);
  });
  it("/agents and /jobs link /agent, the page on applying with your own AI", () => {
    expect(page("/agents")).toMatch(/<a href="\/agent"/);
    expect(page("/jobs")).toMatch(/<a href="\/agent"/);
  });
});

describe("B04 (F07): the homepage prints its strip's heading only over rows, and links the data pages", () => {
  it("an offline bake writes no posting page, so the homepage prints no heading and says why in the log", () => {
    const home = page("/");
    expect(home).not.toContain("On the board now");
    expect(home).not.toContain("data-home-strip");
    expect(LOG).toMatch(/"\/" strip: 0 posting page\(s\) of 0 written — no row qualifies, so the crawler copy prints no heading/);
  });
  it("links all four data pages under a line that says each is dated by its data", () => {
    const home = page("/");
    expect(crawlerText(home)).toContain("The board's own measurements, each dated by its data:");
    for (const l of DATA_PAGE_LINKS) expect(home, l.to).toContain(`href="${l.to}"`);
  });
});

describe("B03: the homepage and every page's Organization say what Resume Booster is", () => {
  it("the homepage's title and description lead with the name", () => {
    const home = page("/");
    expect(titleOf(home)).toBe("Resume Booster — Live Jobs Straight From Employers");
    expect(descOf(home)).toMatch(/^Resume Booster is a free job board/);
  });
  it("the #org node carries a description and a disambiguating description, and still no sameAs", () => {
    const org = (jsonLdBlocks(page("/pricing")) as Array<Record<string, unknown>>).find((b) => b["@type"] === "Organization" && b["@id"] === `${SITE}/#org`)!;
    expect(String(org.description)).toMatch(/^Resume Booster is a free job board/);
    expect(String(org.disambiguatingDescription)).toMatch(/not affiliated with any employer/);
    expect(org).not.toHaveProperty("sameAs");
  });
});

describe("B09 / GEO-1107-04 / GEO-1107-05: what the data pages say and when they say it changed", () => {
  it("/hiring-trends says a takedown is recorded on the next read, never the moment it happens", () => {
    const t = crawlerText(page("/hiring-trends"));
    expect(t).toContain("We record a takedown when the next read of that company's feed finds the posting gone");
    expect(t).not.toMatch(/the moment/i);
  });
  it("/ghost-job-index carries the brand in its title and H1", () => {
    const h = page("/ghost-job-index");
    expect(titleOf(h)).toBe("Resume Booster Ghost Job Index: how many postings are real?");
    expect(h).toMatch(/<h1[^>]*>Resume Booster Ghost Job Index<\/h1>/);
    // Offline the figures are unread, so there is no answer sentence to print.
    expect(h).not.toContain("data-answer");
  });
  it("every sitemap page's lastmod is the day its own Article or Dataset says it changed; a guide's is never earlier", () => {
    const off: string[] = [];
    let dated = 0;
    for (const p of sitemapPaths()) {
      let h = "";
      try { h = page(p); } catch { continue; }
      for (const b of jsonLdBlocks(h) as Array<Record<string, unknown>>) {
        if ((b["@type"] === "Article" || b["@type"] === "Dataset") && typeof b.dateModified === "string") {
          dated++;
          const day = b.dateModified.slice(0, 10);
          const ok = p.startsWith("/guides/") ? lastmodOf(p) >= day : day === lastmodOf(p);
          if (!ok) off.push(`${p}: ${b.dateModified} vs ${lastmodOf(p)}`);
        }
      }
    }
    expect(dated).toBeGreaterThanOrEqual(Object.keys(GUIDES).length);
    expect(off).toEqual([]);
  });
  it("every sitemap page's description is 70 characters or more, ends a sentence and closes its brackets", () => {
    const bad: string[] = [];
    for (const p of sitemapPaths()) {
      let h = "";
      try { h = page(p); } catch { continue; }
      const d = (descOf(h) ?? "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'");
      if (d.length < 70 || !/[.!?…]["'”’)\]]*$/.test(d) || !bracketsBalanced(d)) bad.push(`${p} (${d.length}): ${d}`);
    }
    expect(bad).toEqual([]);
    expect(descOf(page("/guides/freelance-work-on-resume"))).not.toMatch(/vs\.$/);
  });
  it("the stray address search engines hold gets a noindex page of its own, not the homepage, and no sitemap entry", () => {
    const stray = "/jobs/company/0ebd29d1-d85b-444e-b36b-430da3d7bc58";
    const h = page(stray);
    expect(robotsOf(h)).toMatch(/^noindex/);
    expect(titleOf(h)).not.toBe(titleOf(page("/")));
    expect(sitemapPaths()).not.toContain(stray);
  });
});

describe("GEO-1107-06: both llms files state the prices and limits", () => {
  it("each carries the dated block once, with ChatGPT's per-person figure", () => {
    for (const f of ["llms.txt", "llms-full.txt"]) {
      const t = readFileSync(join(DIST, f), "utf8");
      expect(t.match(/^## Prices and limits \(as of \d{4}-\d{2}-\d{2}\)$/gm), f).toHaveLength(1);
      expect(t, f).toContain("from ChatGPT, 200 calls a day for each person ChatGPT's call names");
    }
    expect(readFileSync(join(DIST, "llms-full.txt"), "utf8")).toContain("from ChatGPT each person has their own 200");
  });
});

// ---- SEO audit 2026-11-18, phase 2 links (CONTENT-N1, N2, N8; STRUCTURED-B12) in the served bytes ----
describe("the links a crawler is served between keyword pages, field landers and data pages", () => {
  const hrefs = (h: string) => [...h.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
  const body = (h: string) => h.slice(h.indexOf("<body"));

  it("an industry page mapped to a board field links its lander, in English and in Spanish", () => {
    expect(hrefs(body(page("/industries/technology")))).toContain("/jobs/field/engineering");
    expect(hrefs(body(page("/industries/healthcare")))).toContain("/jobs/field/healthcare");
    expect(hrefs(body(page("/es/industrias/healthcare")))).toContain("/jobs/field/healthcare");
  });

  it("a field lander links the resume-keyword pages of its industries", () => {
    const h = hrefs(body(page("/jobs/field/data_ai")));
    for (const ind of ["machine_learning", "data_science", "data_engineering"]) expect(h).toContain(`/industries/${ind}`);
  });

  it("a role page links its field's lander", () => {
    expect(hrefs(body(page("/roles/registered-nurse")))).toContain("/jobs/field/healthcare");
  });

  it("every industry page receives at least 4 sibling links from the others", () => {
    const sibs = sitemapPaths().filter((p) => /^\/industries\/[^/]+$/.test(p));
    const incoming = new Map(sibs.map((p) => [p, 0]));
    for (const p of sibs) {
      const nav = /<nav class="mt-8 flex flex-wrap gap-2 text-xs">([\s\S]*?)<\/nav>/.exec(page(p))?.[1] ?? "";
      for (const h of hrefs(nav)) if (incoming.has(h) && h !== p) incoming.set(h, (incoming.get(h) ?? 0) + 1);
    }
    expect([...incoming].filter(([, n]) => n < 4 || n > 16)).toEqual([]);
  });

  it("a translated page's shell: its header, footer and skip link in its own language (CONTENT-N4)", () => {
    const shard = (l: string) => JSON.parse(readFileSync(join(ROOT, "src/i18n/shards/site-shell", `${l}.json`), "utf8")).siteShell.skipToMain as string;
    const loc = (l: string) => JSON.parse(readFileSync(join(ROOT, "src/i18n/locales", `${l}.json`), "utf8"));
    const fr = page("/fr/normes-cv/france");
    expect(fr).toContain(`>${loc("fr").footer.links.companies}</a>`);
    expect(fr).not.toContain(">Companies hiring</a>");
    expect(fr).toMatch(new RegExp(`<a href="#main-content"[^>]* lang="fr">${shard("fr")}</a>`));
    const es = page("/es/industrias/healthcare");
    expect(es).toContain(`>${loc("es").footer.links.companies}</a>`);
    expect(es).toMatch(new RegExp(`<a href="#main-content"[^>]* lang="es">${shard("es")}</a>`));
    // An English page keeps the English shell and the template's skip link.
    const en = page("/industries/healthcare");
    expect(en).toContain(">Companies hiring</a>");
    expect(en).toMatch(/<a href="#main-content"[^>]*>\s*Skip to main content\s*<\/a>/);
  });

  it("/companies and the four data pages show and mark up a Home trail to themselves", () => {
    for (const p of ["/companies", "/ghost-job-index", "/entry-level-index", "/hiring-trends", "/pay-transparency"]) {
      let h = "";
      try { h = page(p); } catch { continue; }
      const crumbs = (jsonLdBlocks(h) as Array<Record<string, unknown>>).find((b) => b["@type"] === "BreadcrumbList") as { itemListElement: Array<{ item: string }> } | undefined;
      expect(crumbs, p).toBeTruthy();
      expect(crumbs!.itemListElement.map((x) => x.item)).toEqual([`${SITE}/`, `${SITE}${p}`]);
      expect(body(h), p).toMatch(/<nav class="text-xs text-muted-foreground mb-4"><a href="\/"[^>]*>Home<\/a>/);
    }
  });
});

/**
 * THE SEO AUDIT OF 2026-12-27, READ ACROSS EVERY PAGE THE BAKE WRITES.
 * Each case below failed on main's bake before the fix it guards, and reads
 * the whole written set, not the one page the audit happened to fetch, so
 * the next page of the same shape cannot slip past it.
 */
describe("SEO audit 2026-12-27: what every written page tells a crawler", () => {
  const written = () =>
    filesUnder(DIST)
      .filter((f) => f.endsWith("index.html"))
      .map((f) => ({ path: f === "index.html" ? "/" : `/${f.replace(/\/index\.html$/, "")}`, html: readFileSync(join(DIST, f), "utf8") }))
      .filter(({ html }) => html.includes('name="x-prerendered"'));
  const body = (h: string) => h.slice(h.indexOf("<body"));
  const decode = (s: string) => s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'");

  // TITLE-1: /explore's 84-character title was cut after "An Exact Live" in a
  // result. 68 is the budget the posting titles already keep
  // (a-posting-page-states-only-what-the-employer-stated) and the line
  // scripts/seo-audit.mjs warns past.
  it("no indexable page's title runs past 68 characters", () => {
    const pages = written().filter(({ html }) => !/<meta name="robots" content="[^"]*noindex/.test(html));
    expect(pages.length).toBeGreaterThan(100);
    const long = pages
      .map(({ path, html }) => ({ path, title: decode(meta(html, /<title>([^<]*)<\/title>/) ?? "") }))
      .filter(({ title }) => title.length > 68);
    expect(long).toEqual([]);
    expect(decode(meta(page("/explore"), /<title>([^<]*)<\/title>/) ?? "")).toBe("Explore Every Field on the Board — Live Counts and Roles");
  });

  // LOC-1: og:locale came from the language alone, so /pt/padroes-cv/portugal
  // said pt_BR and the Belgian, Swiss and Austrian pages named France or
  // Germany. A page in a cluster for one country names that country.
  it("a translated country page's og:locale is its language and its own country", () => {
    const want: Record<string, string> = {
      "/pt/padroes-cv/portugal": "pt_PT", "/pt/padroes-cv/brasil": "pt_BR",
      "/fr/normes-cv/belgique": "fr_BE", "/fr/normes-cv/suisse": "fr_CH", "/fr/normes-cv/france": "fr_FR",
      "/de/lebenslauf-standards/oesterreich": "de_AT", "/de/lebenslauf-standards/schweiz": "de_CH",
      "/nl/cv-normen/belgie": "nl_BE", "/es/normas-cv/mexico": "es_MX", "/es/normas-cv/espana": "es_ES",
    };
    for (const [p, loc] of Object.entries(want)) expect(meta(page(p), /<meta property="og:locale" content="([^"]*)"/), p).toBe(loc);
    // Every page: og:locale's language is the <html lang> language.
    const off = written()
      .map(({ path, html }) => ({ path, lang: (meta(html, /<html lang="([^"]*)"/) ?? "").split("-")[0], og: meta(html, /<meta property="og:locale" content="([^"]*)"/) ?? "" }))
      .filter(({ lang, og }) => og.split("_")[0] !== lang);
    expect(off).toEqual([]);
  });

  // CRUMB-1: /vs/*, /industries and /guides carried no trail and no
  // BreadcrumbList while the pages under and beside them did.
  it("the comparison pages, /industries and /guides show and mark up a Home trail to themselves", () => {
    const vs = sitemapPaths().filter((p) => p.startsWith("/vs/"));
    expect(vs.length).toBeGreaterThan(0);
    for (const p of [...vs, "/industries", "/guides"]) {
      const h = page(p);
      const crumbs = (jsonLdBlocks(h) as Array<Record<string, unknown>>).filter((b) => b["@type"] === "BreadcrumbList") as Array<{ itemListElement: Array<{ item: string }> }>;
      expect(crumbs.length, p).toBe(1);
      expect(crumbs[0].itemListElement.map((x) => x.item), p).toEqual([`${SITE}/`, `${SITE}${p}`]);
      expect(body(h), p).toMatch(/<nav class="text-xs text-muted-foreground mb-4"><a href="\/"[^>]*>Home<\/a>/);
    }
  });
});
