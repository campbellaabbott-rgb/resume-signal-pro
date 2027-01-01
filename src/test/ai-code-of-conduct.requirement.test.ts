import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const robots = readFileSync("public/robots.txt", "utf8");
const groups = robots.split(/\n(?=User-agent:)/).filter((g) => g.startsWith("User-agent:"));
const group = (ua: string) => groups.find((g) => g.startsWith(`User-agent: ${ua}\n`)) ?? "";

describe("AI may show our jobs in search and answers but not train on them", () => {
  it("Every crawler group says search and AI answers are allowed and training is not", () => {
    expect(groups.length).toBeGreaterThan(10);
    for (const g of groups) expect(g).toContain("Content-Signal: search=yes, ai-input=yes, ai-train=no");
  });
  it("Training-only crawlers may read no page", () => {
    for (const ua of ["GPTBot", "ClaudeBot", "anthropic-ai", "CCBot", "Applebot-Extended"]) expect(group(ua)).toMatch(/^Disallow: \/$/m);
  });
  it("Search and answer crawlers can still read the job pages", () => {
    for (const ua of ["Googlebot", "Bingbot", "OAI-SearchBot", "ChatGPT-User", "PerplexityBot"]) expect(group(ua)).not.toMatch(/^Disallow: \/$/m);
  });
  // AI AGENTS MUST USE THE CONNECTOR (owner, 2026-11-28: "make agent rules
  // that tell agents to strictly use the connector"). The rules sit at the top
  // of llms.txt, before any price or page list, so an agent that reads only the
  // opening reads them; they name the connector's own address (the one the
  // "Connect your agent" entry prints), forbid scraping, headless browsers and
  // the site's own page endpoints, keep the one-shared-page exception, and
  // leave search crawlers to robots.txt.
  describe("AI agents must use the connector", () => {
    const llms = readFileSync("public/llms.txt", "utf8");
    const at = llms.indexOf("## Rules for AI agents");
    const rules = at < 0 ? "" : llms.slice(at, llms.indexOf("\n## ", at + 1));
    const mcp = (llms.match(/MCP server address \(Streamable HTTP\): (https:\/\/[^\s,;)]+?)\.?(?=[\s,;)]|$)/) ?? [])[1] ?? "";
    it("The rules come before the first price or page list", () => {
      expect(at).toBeGreaterThan(0);
      expect(at).toBeLessThan(llms.indexOf("## Prices and limits"));
    });
    it("The connector, at its own address, or the API is required, not preferred", () => {
      expect(rules).toMatch(/Required way in:[^\n]*MUST use[^\n]*\/agents/);
      expect(rules).not.toMatch(/Preferred way in/);
      expect(mcp).toMatch(/\/functions\/v1\/agent-mcp$/);
      expect(rules).toContain(mcp);
      expect(rules).toContain("https://resumebooster.work/data-api");
      expect(rules).toMatch(/\/functions\/v1\/public-api\/v1\b/);
    });
    it("The rules claim no limit the pages do not have", () => {
      // Only the board API is metered; the pages are not rate-limited
      // (scraper-defence plan 2026-11-28). The rules say reads are counted
      // per address and pages may meet a Cloudflare check, both true.
      expect(rules).not.toMatch(/rate-limited/);
      expect(rules).toMatch(/counted per address and may be refused/);
    });
    it("Scraping, headless browsers and the site's own page endpoints are ruled out", () => {
      expect(rules).toMatch(/Do not load the job pages to get job data/);
      expect(rules).toMatch(/no automated or headless browsers/);
      expect(rules).toMatch(/Do not call the addresses this site's own pages call/);
      expect(rules).toMatch(/stop; do not retry from another address/);
    });
    it("A person's one shared page is the only exception, and search crawlers stay with robots.txt", () => {
      expect(rules).toMatch(/One exception: when a person gives you one link/);
      expect(rules).toMatch(/Search crawlers[^\n]*follow robots\.txt/);
    });
    it("The rules never take the place of the /agents entry the connector guards read", () => {
      // a-first-call-with-no-key-gets-an-answer-not-a-wall reads the FIRST
      // line linking "(…/agents)" as the hand-written /agents entry; a rules
      // line in that form came first and broke three of its guards (93d6798b4).
      expect(rules).not.toMatch(/\((?:https:\/\/resumebooster\.work)?\/agents\)/);
    });
    it("robots.txt says the same and sends readers to the full rules", () => {
      expect(robots).toMatch(/# AI AGENTS MUST USE THE CONNECTOR/);
      expect(robots).toMatch(/"Rules for AI agents" in \/llms\.txt/);
    });
  });
});
