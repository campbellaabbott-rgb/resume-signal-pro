// @vitest-environment node
/**
 * SEO + GEO ROUND 53: llms.txt AND llms-full.txt NEVER DRIFT FROM THE PAGES
 * (scripts/llms-facts.mjs, 2027-01-01).
 *
 * Before this round the guard held the board count against /jobs and the
 * addresses against /agents and /data-api, and nothing else: a listed page
 * only had to be baked, not in the sitemap; the "Board figures" lines in
 * llms-full and the page counts ("Role keyword pages (166)", "The 503
 * employers") were never held against the pages that print them. Now:
 *  - every resumebooster.work page either file names, as a link or a bare
 *    path, is in the built sitemap;
 *  - every "Name (url), measured T UTC: text" line is that page's own meta
 *    description and dateModified;
 *  - every page count equals the sitemap's count of that family, and the
 *    employer count equals the baked /companies page's own;
 *  - a dated "Read at bake" block, after Key facts, is written from the
 *    build's own sitemap and pages, with no number typed by hand.
 * The fixtures are hand-built pages in the shapes the bake writes (measured
 * on the 2026-12-28 build: meta description + JSON-LD dateModified).
 */
import { describe, expect, it } from "vitest";
import * as F from "../../scripts/llms-facts.mjs";

const S = "https://resumebooster.work";
const page = (desc: string, modified?: string) =>
  `<html><head><meta name="description" content="${desc}">${modified ? `<script type="application/ld+json">{"@type":"Dataset","dateModified":"${modified}"}</script>` : ""}</head><body><h1>x</h1></body></html>`;

const GHOST_DESC = "782,763 open roles from employers&#39; own job boards, median age 14.1 days by the employer&#39;s stated date, and 1,483,044 closure events logged in 90 days.";
const GHOST_TEXT = "782,763 open roles from employers' own job boards, median age 14.1 days by the employer's stated date, and 1,483,044 closure events logged in 90 days.";
const PAY_DESC = "33.7% of the 794,770 postings we have catalogued state pay, in the employer&#39;s own words — counted, never modelled.";
const COMPANIES_DESC = "503 employers read from their own hiring systems, plus the federal listing site and 4 staffing agencies, labelled; counted 2026-12-28.";
const PAGES: Record<string, string> = {
  "/ghost-job-index": page(GHOST_DESC, "2026-12-28T01:15:00.063Z"),
  "/pay-transparency": page(PAY_DESC, "2026-12-28T01:37:00.035Z"),
  // No figure and no date: the block leaves it out rather than give it one.
  "/hiring-trends": page("Weekly hiring trends from employers' own job boards."),
  "/companies": page(COMPANIES_DESC),
};

const SITEMAP_PATHS = [
  "/", "/jobs", "/jobs/field/engineering", "/jobs/in/new-york-ny", "/companies", "/jobs/company/dominos", "/jobs/company/spacex",
  "/jobs/posting/greenhouse/spacex/1", "/ghost-job-index", "/hiring-trends", "/pay-transparency", "/data-api", "/docs/mcp", "/agents",
  "/trust", "/pricing", "/roles/software-engineer", "/roles/registered-nurse", "/industries", "/industries/technology",
  "/industries/healthcare", "/es/industrias/tecnologia",
];
const sitemapXml = (paths: string[], lastmod = "2026-12-28") =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${paths
    .map((p, i) => `  <url>\n    <loc>${S}${p === "/" ? "" : p}</loc>\n    <lastmod>${i === 3 ? lastmod : "2026-12-01"}</lastmod>\n  </url>`)
    .join("\n")}\n</urlset>\n`;
const XML = sitemapXml(SITEMAP_PATHS);

const LLMS = [
  "# Resume Booster",
  "",
  "> A live job board. Free scan; every copy and its clock: /trust.",
  "",
  "## Key facts (each line restates a sentence further down this file; figures as of 2026-12-28)",
  "",
  "- Size: 1 openings.",
  "",
  "## Data pages",
  "",
  `- [Live job board](${S}/jobs): per-field pages at /jobs/field/{slug}, per-employer pages at /jobs/company/{token}.`,
  `- [Companies with a page of their own](${S}/companies): The 503 employers this site gives a page of their own.`,
  `- [Resume keywords by industry](${S}/industries): 2 industry pages.`,
  "- Role keyword pages (2): /roles/{slug} (e.g. /roles/software-engineer, /roles/registered-nurse).",
  "- Spanish industry pages (1): /es/industrias/{slug}.",
  `- [Connect your agent](${S}/agents#claude): the server; API at ${S}/v1 and consent at ${S}/oauth/consent.`,
  `- [Full text](${S}/llms-full.txt)`,
  "",
].join("\n");
const FULL = [
  "# Resume Booster — full text for AI/answer engines",
  "",
  "## Board figures (each line is its data page's own description, with the moment it was measured)",
  `- Ghost Job Index (${S}/ghost-job-index), measured 2026-12-28 01:15 UTC: ${GHOST_TEXT}`,
  "",
  `- Industry keyword pages (2): ${S}/industries/{slug} — index: ${S}/industries`,
  `- Companies: ${S}/companies — the 503 employers this site gives a page, A–Z.`,
  "",
].join("\n");

const problems = (o: Partial<Parameters<typeof F.driftProblems>[0]> = {}) =>
  F.driftProblems({ llms: LLMS, llmsFull: FULL, pages: PAGES, sitemapPaths: F.sitemapPathsOf(XML), ...o });

describe("the pages a fact file names", () => {
  it("are every link and bare path, with families, fragments and non-pages left out", () => {
    expect(F.namedPaths(LLMS)).toEqual(["/agents", "/companies", "/industries", "/jobs", "/roles/registered-nurse", "/roles/software-engineer", "/trust"]);
    expect(F.namedPaths(`${S}/roles/{slug} and ${S}/jobs/field/{engineering,healthcare} and ${S}/agents#<host>`)).toEqual(["/agents"]);
    expect(F.namedPaths("a posting page (/jobs/posting/...) or a company page (/jobs/company/{company})")).toEqual([]);
    expect(F.namedPaths(`/roles/:slug /roles/[slug] /roles/* ${S}/jobs/posting/… ${S}/embed.js ${S}/.well-known/mcp the /functions/v1/public-api path`)).toEqual([]);
    expect(F.namedPaths("see `/trust` and “/pricing” and /About, then /pricing: prices")).toEqual(["/About", "/pricing", "/trust"]);
    expect(F.namedPaths(`GET /v1/jobs, /v1/jobs/{id} at ${S}/v1; ${S}/sitemap-index.xml ${S}/data/ghost-2026-12.csv`)).toEqual([]);
    expect(F.namedPaths(`the home page ${S} and ${S}/pricing.`)).toEqual(["/", "/pricing"]);
  });

  it("pass when the sitemap lists each, and fail a link or a bare path it lacks", () => {
    expect(problems()).toEqual([]);
    expect(problems({ llms: LLMS.replace("(e.g. /roles/software-engineer", "(e.g. /roles/data-wrangler") }).join("\n"))
      .toMatch(/llms\.txt: names \/roles\/data-wrangler, a page the sitemap does not list/);
    expect(problems({ llmsFull: `${FULL}\n- Explore: ${S}/explore — every field.\n` }).join("\n"))
      .toMatch(/llms-full\.txt: names \/explore, a page the sitemap does not list/);
    // With no sitemap to hold them to, nothing is judged missing from it.
    expect(F.driftProblems({ llms: LLMS, llmsFull: FULL, pages: PAGES, sitemapPaths: null })).toEqual([]);
  });
});

describe("the numbers a fact file gives", () => {
  it("fail a page count the sitemap's own count of that family disagrees with", () => {
    expect(problems({ llms: LLMS.replace("Role keyword pages (2)", "Role keyword pages (166)") }).join("\n"))
      .toMatch(/"Role keyword pages \(166\)" but the sitemap lists 2 role keyword pages/);
    expect(problems({ llms: LLMS.replace("2 industry pages", "58 industry pages") }).join("\n"))
      .toMatch(/"58 industry pages" but the sitemap lists 2 industry pages/);
    expect(problems({ llmsFull: FULL.replace("Industry keyword pages (2)", "Industry keyword pages (3)") }).join("\n"))
      .toMatch(/llms-full\.txt: "Industry keyword pages \(3\)"/);
    expect(problems({ llms: LLMS.replace("Spanish industry pages (1)", "Spanish industry pages (15)") }).join("\n"))
      .toMatch(/"Spanish industry pages \(15\)" but the sitemap lists 1 Spanish industry pages/);
  });

  it("fail a figure line whose text or moment is not its page's own", () => {
    expect(problems({ llmsFull: FULL.replace("782,763 open roles", "782,803 open roles") }).join("\n"))
      .toMatch(/the Ghost Job Index line says "782,803 open roles[^"]*"; the baked \/ghost-job-index page says "782,763 open roles/);
    expect(problems({ llmsFull: FULL.replace("01:15 UTC", "01:27 UTC") }).join("\n"))
      .toMatch(/the Ghost Job Index line is measured 2026-12-28 01:27 UTC; the baked \/ghost-job-index page says 2026-12-28 01:15/);
  });

  it("fail an employer count the /companies page does not print, in either file", () => {
    expect(problems({ llms: LLMS.replace("The 503 employers", "The 500 employers") }).join("\n"))
      .toMatch(/llms\.txt: "The 500 employers this site gives a page" but the baked \/companies page counts 503 employers/);
    expect(problems({ llmsFull: FULL.replace("the 503 employers", "the 508 employers") }).join("\n"))
      .toMatch(/llms-full\.txt: "the 508 employers this site gives a page"/);
  });

  it("is part of the build's guard", () => {
    const ps = F.llmsFactProblems({ llms: LLMS.replace("Role keyword pages (2)", "Role keyword pages (9)"), llmsFull: FULL, pages: PAGES, sitemapPaths: F.sitemapPathsOf(XML), requireAnchor: false });
    expect(ps.join("\n")).toMatch(/"Role keyword pages \(9\)" but the sitemap lists 2/);
  });
});

describe("the Read at bake block", () => {
  const block = F.bakeReadBlock({ sitemapXml: XML, pages: PAGES, hasSitemapIndex: true, builtOn: "2027-01-01" });
  const fullBlock = F.bakeReadBlock({ sitemapXml: XML, pages: PAGES, hasSitemapIndex: true, builtOn: "2027-01-01", full: true });

  it("is dated and states the sitemap's size by section from the sitemap itself", () => {
    const st = F.sitemapStats(XML)!;
    expect(st).toMatchObject({ total: SITEMAP_PATHS.length, companies: 3, postings: 1, board: 3, newest: "2026-12-28" });
    expect(block).toMatch(/^## Read at bake \(2027-01-01: /);
    expect(block).toContain(`- Sitemap: ${S}/sitemap.xml lists ${SITEMAP_PATHS.length} pages (newest lastmod 2026-12-28): 3 company pages (the A–Z index included), 1 posting pages, 3 job-board pages (/jobs, its fields, cities and filtered views) and ${SITEMAP_PATHS.length - 7} other pages; the same pages by section: ${S}/sitemap-index.xml.`);
  });

  it("copies each index page's own figure sentence and moment, and leaves out a page with no dated figure", () => {
    expect(block).toContain(`- Ghost Job Index (${S}/ghost-job-index), measured 2026-12-28 01:15 UTC: ${GHOST_TEXT}`);
    expect(block).toContain(`- Pay Transparency Index (${S}/pay-transparency), measured 2026-12-28 01:37 UTC: 33.7% of the 794,770 postings`);
    expect(block).not.toMatch(/- Weekly Hiring Trends \(/);
    // Not in the sitemap: not read, not linked.
    expect(block).not.toMatch(/entry-level-index/);
    expect(block).toContain(`- Companies with a page of their own (${S}/companies): ${COMPANIES_DESC}`);
    // llms-full carries the index lines as its own Board figures.
    expect(fullBlock).not.toMatch(/, measured \d/);
  });

  it("links the indexes, the data API docs, the MCP docs and the connector only while the sitemap lists them, naming only the three AI tools", () => {
    expect(block).toMatch(/Where to read more: the indexes: Weekly Hiring Trends \(https:\/\/resumebooster\.work\/hiring-trends\); the Hiring Data API docs \(https:\/\/resumebooster\.work\/data-api\); the MCP server docs \(https:\/\/resumebooster\.work\/docs\/mcp\); the connector's setup for Claude, ChatGPT and Claude Code \(https:\/\/resumebooster\.work\/agents\)\./);
    const noDocs = F.bakeReadBlock({ sitemapXml: sitemapXml(SITEMAP_PATHS.filter((p) => p !== "/docs/mcp")), pages: PAGES, builtOn: "2027-01-01" });
    expect(noDocs).not.toMatch(/docs\/mcp/);
    expect(block.match(F.OTHER_AI_TOOLS)).toBeNull();
    expect(block).not.toMatch(/USAJOBS/);
    expect(F.bakeReadBlock({ sitemapXml: "", pages: PAGES })).toBe("");
  });

  it("goes after the rules for AI agents, so an agent reading only the opening reads the rules first", () => {
    const withRules = LLMS.replace("## Data pages", "## Rules for AI agents\n\n- Use the connector.\n\n## Data pages");
    const t = F.withBakeReadBlock(withRules, block);
    expect(t.indexOf("## Rules for AI agents")).toBeGreaterThan(t.indexOf("## Key facts"));
    expect(t.indexOf("## Read at bake")).toBeGreaterThan(t.indexOf("## Rules for AI agents"));
    expect(t.indexOf("## Read at bake")).toBeLessThan(t.indexOf("## Data pages"));
    expect(F.withBakeReadBlock(t, block)).toBe(t);
    expect(F.withBakeReadBlock(t, "")).toBe(withRules);
  });

  it("goes after Key facts when there are no rules, replaces itself on a second run, and passes its own guard", () => {
    const once = F.withBakeReadBlock(LLMS, block);
    expect(once.indexOf("## Read at bake")).toBeGreaterThan(once.indexOf("## Key facts"));
    expect(once.indexOf("## Read at bake")).toBeLessThan(once.indexOf("## Data pages"));
    expect(F.withBakeReadBlock(once, block)).toBe(once);
    expect(F.withBakeReadBlock(once, "")).toBe(LLMS);
    const newer = F.bakeReadBlock({ sitemapXml: XML, pages: PAGES, builtOn: "2027-01-02" });
    const twice = F.withBakeReadBlock(once, newer);
    expect(twice.match(/## Read at bake/g)).toHaveLength(1);
    expect(twice).toContain("## Read at bake (2027-01-02");
    expect(problems({ llms: once, llmsFull: F.withBakeReadBlock(FULL, fullBlock) })).toEqual([]);
    // A line of the block edited by hand is caught like any other figure.
    expect(problems({ llms: once.replace(COMPANIES_DESC, COMPANIES_DESC.replace("503", "510")) }).join("\n"))
      .toMatch(/the Companies with a page of their own line says "510 employers/);
  });
});
