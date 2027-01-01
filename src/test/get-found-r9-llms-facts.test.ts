// @vitest-environment node
/**
 * GET FOUND, ROUND 9: THE FACTS AN ANSWER ENGINE QUOTES ARE THE FACTS THE
 * PAGES PRINT (scripts/llms-facts.mjs).
 *
 * Measured 2026-12-30 on the served llms.txt (the 12-29 bake): the headline
 * said "801,783 openings from 28,623 company job boards (as of 2026-12-29)"
 * and the /explore line, two sections down, "across all 26,000+ company job
 * boards on the board" — two sizes for one quantity in one file. After the
 * bake, the step restates that line from the headline's own reading, adds a
 * Key facts block read from the file's own sentences, and judges both files
 * against the baked pages. These tests hold each half, on the committed
 * template and on hand-built pages, and on the built output when there is one.
 */
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import * as F from "../../scripts/llms-facts.mjs";
import { skipWithoutDist } from "./helpers/built-output";

const ROOT = resolve(__dirname, "../..");
// The checked-in file, with its headline put back to the floor form it is
// committed in: a local live bake writes the restated headline back to
// public/llms.txt, and these tests must not depend on whether one ran. The
// same bake writes the Add to Claude sentence in while MCP_ADD_TO_CLAUDE_LIVE
// is on (withAddToClaudeLine in scripts/prerender-seo.mjs); it is taken out
// here too, and the test that wants it adds its own.
const TEMPLATE = readFileSync(join(ROOT, "public/llms.txt"), "utf8")
  .replace(/ Add to Claude in one step: \S+ opens Claude's custom-connector dialog with the name and the address filled in; you confirm it there\./g, "")
  .replace(/[\d,]+\+? openings from [\d,]+\+? company job boards(?: \(as of [^)]*\))?/, "950,000+ openings from 29,000+ company job boards (as of 2026-10-18)")
  .replace(/across all [\d,]+\+?( company job boards on the board)(?: \(as of [^)]*\))?/, "across all 29,000+$1");
const MCP = /MCP server address \(Streamable HTTP\): (\S+)/.exec(TEMPLATE)![1];
const API = /API address: (\S+)/.exec(TEMPLATE)![1];

/** The template as a live bake writes it: the headline restated, exact and dated. */
const BAKED = TEMPLATE
  .replace(/[\d,]+\+? openings from [\d,]+\+? company job boards(?: \(as of [^)]*\))?/, "801,783 openings from 28,623 company job boards (as of 2026-12-29)")
  .replace(/across all [\d,]+\+ company job boards on the board/, "across all 26,000+ company job boards on the board")
  .replace(/Your AI searches [\d,]+ of the [\d,]+ open postings: ([^.]+)\. Counted [^.]+ UTC\./, "Your AI searches 728,058 of the 801,783 open postings: $1. Counted 29 Dec 2026, 19:31 UTC.");
const FULL = [
  "# Resume Booster — full text for AI/answer engines",
  "",
  "> A live job board.",
  "",
  "> Live job board (/jobs): 801,783 live postings from 28,623 company job boards that have roles open right now (as of 2026-12-29), read from employers' own hiring systems.",
  "",
  "## Prices and limits (as of 2026-10-26)",
  "",
  `- MCP server for AI agents: https://resumebooster.work/agents — address ${MCP}. Cursor pagination and ETags.`,
  "- Role keyword pages (166): https://resumebooster.work/roles/{slug} — each title's core skills.",
  "",
].join("\n");
const AGENTS = `<html><body><h1>Connect your agent</h1><p>Your AI searches 728,058 of the 801,783 open postings.</p><code>${MCP}</code><p>registry name work.resumebooster/jobs</p></body></html>`;
const DATA_API = `<html><body><p>API address: <code>${API}</code></p></body></html>`;
const HOME = "<html><body><p>801,783 open postings &nbsp;·&nbsp; counted 29 Dec 2026, 19:31 UTC</p></body></html>";
const JOBS = "<html><head><meta name=\"description\" content=\"Browse 801,783 live openings across 28,623 company job boards (as of 2026-12-29)\"></head><body><p>across 28,623 company job boards</p></body></html>";
const PAGES = { "/": HOME, "/agents": AGENTS, "/data-api": DATA_API, "/jobs": JOBS };
const figureProblems = (ps: string[]) => ps.filter((p) => !/did not write|prerendered/.test(p));

describe("the board reading", () => {
  it("is taken only from an exact, dated headline", () => {
    expect(F.boardAnchor(BAKED)).toEqual({ total: 801783, boards: 28623, asOf: "2026-12-29" });
    expect(F.boardAnchor("950,000+ openings from 29,000+ company job boards (as of 2026-10-18)")).toBeNull();
    expect(F.boardAnchor("801,783 openings from 28,623 company job boards")).toBeNull();
  });

  it("is never taken from the committed template, which a live bake restates and an offline one keeps", () => {
    // The template's headline is a dated floor; nothing is restated from it.
    expect(F.boardAnchor(TEMPLATE)).toBeNull();
    expect(F.restateFactFiles({ llms: TEMPLATE }).llms).toBe(TEMPLATE);
  });
});

describe("the /explore line", () => {
  it("names the headline's exact board count and its day, not a floor", () => {
    const out = F.restateFactFiles({ llms: BAKED }).llms;
    expect(out).toContain("across all 28,623 company job boards on the board (as of 2026-12-29)");
    expect(out).not.toMatch(/\d[\d,]*\+ company job boards/);
  });

  it("accepts the form the bake writes and the form this step wrote, so it matches on every build", () => {
    const a = F.boardAnchor(BAKED);
    expect(F.restateExploreBoards("across all 26,000+ company job boards on the board, showing", a)).toBe("across all 28,623 company job boards on the board (as of 2026-12-29), showing");
    expect(F.restateExploreBoards("across all 28,000 company job boards on the board (as of 2026-12-01), showing", a)).toBe("across all 28,623 company job boards on the board (as of 2026-12-29), showing");
    // The bake's own pattern still finds its line in the template (prerender-seo.mjs).
    expect(TEMPLATE).toMatch(/across all [\d,]+\+ (?:companies|company job boards) on the board/);
  });
});

describe("the Key facts block", () => {
  const out = F.restateFactFiles({ llms: BAKED, llmsFull: FULL });
  const block = /## Key facts[^\n]*\n[\s\S]*?(?=\n## )/.exec(out.llms)?.[0] ?? "";

  it("reads every value from a sentence the committed template carries, so it is never empty", () => {
    const s = F.readSources(BAKED);
    expect(s.sources).toMatch(/Workday/);
    expect(s.mcpUrl).toBe(MCP);
    expect(s.apiUrl).toBe(API);
    expect(s.registry).toBe("work.resumebooster/jobs");
    expect(s.neverSubmits).toBe(true);
    expect(s.tools.map(([p]: [string, string]) => p)).toEqual(["/resume-checker", "/jobs", "/builder"]);
    expect(s.pricingLinked && s.agentsLinked && s.dataApiLinked).toBe(true);
  });

  it("states what the site is, its dated size, where jobs come from, the free tools, the MCP server and the API", () => {
    expect(block).toMatch(/^## Key facts .*as of 2026-12-29\)/);
    expect(block).toContain("801,783 openings on 28,623 company job boards, as of 2026-12-29");
    expect(block).toContain("live job board of jobs straight from employers' own hiring systems; searching it is free, with no account");
    expect(block).toMatch(/each employer's own hiring system \(Workday[^)]*\), not copied from other job boards/);
    expect(block).toContain("Resume Booster never submits an application for anyone");
    expect(block).toContain("https://resumebooster.work/resume-checker");
    expect(block).toContain(`MCP server at ${MCP}`);
    expect(block).toContain(`JSON API at ${API}`);
    expect(block).toContain("The server searches 728,058 of the 801,783 open postings (counted 29 Dec 2026, 19:31 UTC)");
    expect(block).toMatch(/ChatGPT's free plan cannot add a custom connector \(OpenAI's pricing page, read [^)]+\); Claude's free plan can\./);
  });

  it("sits before the first section, once, and a second run changes nothing", () => {
    expect(out.llms.indexOf("## Key facts")).toBeLessThan(out.llms.indexOf("## Rules for AI agents"));
    expect(out.llms.match(/## Key facts/g)).toHaveLength(1);
    const again = F.restateFactFiles({ llms: out.llms, llmsFull: out.llmsFull });
    expect(again.llms).toBe(out.llms);
    expect(again.llmsFull).toBe(out.llmsFull);
    // Only the gap the block leaves is collapsed; other blank runs stay.
    const spaced = BAKED.replace("## Rules for AI agents", "\n\n## Rules for AI agents");
    const once = F.restateFactFiles({ llms: spaced }).llms;
    expect(F.restateFactFiles({ llms: once }).llms).toBe(once);
  });

  it("goes into llms-full.txt only when its own board sentence reads the same, saying its lines come from /llms.txt", () => {
    expect(out.llmsFull).toContain("## Key facts (each line restates a sentence of /llms.txt;");
    const other = F.restateFactFiles({ llms: BAKED, llmsFull: FULL.replace("801,783 live postings", "800,000 live postings") });
    expect(other.llmsFull).not.toContain("## Key facts");
  });

  it("leaves out a fact whose source sentence is gone, and types no figure of its own", () => {
    const noApi = BAKED.replace(/API address: \S+/, "API address withheld");
    expect(F.keyFactsBlock(noApi)).not.toContain("Data API:");
    expect(F.keyFactsBlock(TEMPLATE)).toBe("");
    // A tool is named only while the sentence that offers it is there.
    const noFit = BAKED.replace(/Free deterministic resume-fit scoring against any posting/, "Resume-fit scoring");
    expect(F.keyFactsBlock(noFit)).not.toContain("résumé-fit scoring");
    expect(F.keyFactsBlock(BAKED.replace(/with free self-serve keys/g, "with keys"))).not.toContain("free self-serve keys");
    expect(F.keyFactsBlock(BAKED.replace(/A read-only JSON API/g, "A JSON API"))).not.toContain("read-only");
    expect(F.keyFactsBlock(BAKED.replace(/steps are for Claude, ChatGPT and Claude Code/g, "steps are elsewhere"))).toContain("your AI can search the board");
    const code = readFileSync(join(ROOT, "scripts/llms-facts.mjs"), "utf8").replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, "");
    // No count of postings or boards is written into the module.
    expect(code).not.toMatch(/\b\d{1,3},\d{3}\b/);
  });

  it("names no AI tool beyond Claude, ChatGPT and Claude Code", () => {
    expect(block).toMatch(/Claude, ChatGPT and Claude Code/);
    expect(block.match(F.OTHER_AI_TOOLS)).toBeNull();
  });
});

describe("the guard", () => {
  const good = F.restateFactFiles({ llms: BAKED, llmsFull: FULL });
  const run = (o: Partial<Parameters<typeof F.llmsFactProblems>[0]> = {}) =>
    F.llmsFactProblems({ llms: good.llms, llmsFull: good.llmsFull, pages: PAGES, ...o });

  it("passes the restated files against pages that print the same reading", () => {
    expect(run()).toEqual([]);
  });

  it("fails a floor beside the exact reading, as the served file had it", () => {
    expect(run({ llms: BAKED }).join("\n")).toMatch(/"26,000\+ company job boards" is a floor beside the exact reading of 28,623/);
    expect(run({ llms: `${good.llms}\nacross all 26,000+ companies on the board` }).join("\n")).toMatch(/"26,000\+ companies on the board" is a floor/);
  });

  it("fails a board count or a total that disagrees with the headline, in either file", () => {
    expect(run({ llms: good.llms.replace("28,623 company job boards, as of", "28,000 company job boards, as of") }).join("\n")).toMatch(/"28,000 company job boards" disagrees/);
    expect(run({ llmsFull: good.llmsFull!.replace("801,783 live postings", "799,000 live postings") }).join("\n")).toMatch(/llms-full\.txt: "799,000 live postings from" disagrees/);
    expect(run({ llmsFull: good.llmsFull!.replace("right now (as of 2026-12-29)", "right now (as of 2026-12-28)") }).join("\n")).toMatch(/dated 2026-12-28/);
  });

  it("fails an address or a reach figure the baked /agents page does not print", () => {
    expect(run({ pages: { ...PAGES, "/agents": AGENTS.replace(MCP, "https://elsewhere.example/agent-mcp") } }).join("\n")).toMatch(/MCP server address .* is not the one the baked \/agents page prints/);
    expect(run({ pages: { ...PAGES, "/agents": AGENTS.replace("728,058 of the", "700,000 of the") } }).join("\n")).toMatch(/disagrees with the baked \/agents page/);
    expect(run({ pages: { ...PAGES, "/data-api": "<p>no address</p>" } }).join("\n")).toMatch(/API address .* is not on the baked \/data-api page/);
    const withAdd = good.llms.replace(`Streamable HTTP): ${MCP}`, `Streamable HTTP): ${MCP} — x. Add to Claude in one step: https://claude.ai/customize/connectors?modal=add-custom-connector&connectorUrl=x opens`);
    expect(run({ llms: withAdd }).join("\n")).toMatch(/Add to Claude link the baked \/agents page does not carry/);
  });

  it("fails an exact /jobs board figure that disagrees, and leaves the connector's own read to /agents", () => {
    // The reach total is a separate read with its own time: it is judged
    // against /agents, never against the board reading.
    const otherRead = good.llms.replace(/728,058 of the 801,783 open postings/g, "728,000 of the 801,500 open postings");
    expect(run({ llms: otherRead, pages: { ...PAGES, "/agents": AGENTS.replace("728,058 of the 801,783", "728,000 of the 801,500") } })).toEqual([]);
    expect(run({ pages: { ...PAGES, "/jobs": JOBS.replace(/28,623/g, "28,000") } }).join("\n")).toMatch(/\/jobs prints "28,000 company job boards"/);
  });

  it("fails a listed page the build did not write, and the prerendered claim when a sitemap page is unbaked", () => {
    const missing = new Set(["/explore"]);
    const exists = (p: string) => !missing.has(p);
    expect(run({ exists }).join("\n")).toMatch(/lists \/explore, a page this build did not write/);
    // A templated address names a family of pages, not the index above it.
    expect(F.listedPaths(FULL, { full: true })).not.toContain("/roles");
    expect(F.listedPaths("- [x](https://resumebooster.work/roles/{slug})")).toEqual([]);
    // The sitemap lists every page the files name (round 53 holds that too,
    // src/test/seo-geo-r53-llms-drift.test.ts), and the template's page counts.
    const named = [...new Set([...F.namedPaths(good.llms), ...F.namedPaths(good.llmsFull ?? ""), "/", "/terms"])];
    const fam = (re: RegExp, prefix: string) => Array.from({ length: Number(re.exec(good.llms)?.[1] ?? 0) }, (_, i) => `${prefix}${i}`);
    const sitemap = [...named.filter((p) => !/^\/(?:roles|industries|es\/industrias)\/./.test(p)), ...fam(/Role keyword pages \((\d+)\)/, "/roles/r").map((p, i) => ["/roles/software-engineer", "/roles/registered-nurse"][i] ?? p), ...fam(/(\d+) industry pages/, "/industries/i"), ...fam(/Spanish industry pages \((\d+)\)/, "/es/industrias/e")];
    expect(run({ exists: () => true, sitemapPaths: sitemap })).toEqual([]);
    expect(run({ exists: (p: string) => p !== "/terms", sitemapPaths: sitemap }).join("\n")).toMatch(/every sitemap page is prerendered; 1 are not \(\/terms\)/);
  });

  it("fails an AI tool beyond the three, and not a crawler name or the API's cursor paging", () => {
    expect(figureProblems(run({ llms: `${good.llms}\nWorks in Gemini and Cursor.` })).join("\n")).toMatch(/names "Gemini"[\s\S]*names "Cursor"/);
    expect(good.llms).toMatch(/PerplexityBot/);
    expect(good.llmsFull).toMatch(/Cursor pagination/);
    expect(run().join("\n")).not.toMatch(/PerplexityBot|"Cursor"/);
  });

  it("names a headline that is not an exact dated reading, unless told the bake was offline", () => {
    expect(F.llmsFactProblems({ llms: TEMPLATE }).join("\n")).toMatch(/headline is not an exact dated board reading/);
    expect(F.llmsFactProblems({ llms: TEMPLATE, requireAnchor: false }).join("\n")).not.toMatch(/headline/);
    // An offline bake of a public/llms.txt a local live bake left exact: not
    // this build's reading, so no figure is judged against it.
    expect(F.llmsFactProblems({ llms: good.llms, pages: { ...PAGES, "/jobs": JOBS.replace(/28,623/g, "28,400") }, requireAnchor: false })).toEqual([]);
  });
});

describe("the build", () => {
  it("runs the step after the bake and its critical-CSS pass, and a failure of it never fails a publish", () => {
    const vite = readFileSync(join(ROOT, "vite.config.ts"), "utf8");
    const bake = vite.indexOf('execSync("node scripts/prerender-seo.mjs"');
    const css = vite.indexOf('execSync("node scripts/inline-critical-css.mjs"');
    const step = vite.indexOf('execSync("node scripts/llms-facts.mjs"');
    expect(bake).toBeGreaterThan(-1);
    expect(step).toBeGreaterThan(css);
    expect(css).toBeGreaterThan(bake);
    expect(vite.slice(css, step)).toMatch(/try \{\s*$/);
  });

  it("finds a page in either layout the bake writes", () => {
    expect(F.sitemapPathsOf("<loc>https://resumebooster.work</loc><loc>https://resumebooster.work/jobs/</loc>")).toEqual(["/", "/jobs"]);
  });
});

const DIST = resolve(ROOT, "dist");
describe.skipIf(skipWithoutDist(existsSync(join(DIST, "llms.txt"))))("the built fact files", () => {
  it("agree with the baked pages, list only baked pages and name only the three AI tools", () => {
    // An offline bake keeps the committed floor headline by design, so the
    // figure checks run only when the build restated it from a live read.
    const r = F.runOnDist(DIST, { write: false, requireAnchor: false });
    expect(r.problems).toEqual([]);
  });
});
