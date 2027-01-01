// @vitest-environment node
/**
 * ROBOTS.TXT AND LLMS.TXT SAY THE SAME THING ABOUT WHO MAY READ WHAT
 * (owner, 2026-12-30, Get found round 9: "Do a b and c").
 *
 * Before: llms.txt's "Rules for AI agents" told every assistant not to load
 * the job pages beyond one link a person handed it, while robots.txt let
 * ChatGPT-User read every page, and Claude-User, Claude-SearchBot and
 * Perplexity-User were not named at all (they fell to "*"). An assistant
 * answering "nurse jobs in Chicago" was told not to read the page that answers
 * it. Now an assistant fetching for a person may read the pages that answer
 * the question (/jobs, field, city, company and posting pages), one page per
 * request; crawling, paging and headless browsers stay banned; each such agent
 * has its own robots group that disallows only the private routes; training
 * crawlers still read nothing; Google-Extended stays allowed.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const ROOT = resolve(__dirname, "../..");
const ROBOTS = readFileSync(join(ROOT, "public/robots.txt"), "utf8");
const LLMS = readFileSync(join(ROOT, "public/llms.txt"), "utf8");
const at = LLMS.indexOf("## Rules for AI agents");
const RULES = at < 0 ? "" : LLMS.slice(at, LLMS.indexOf("\n## ", at + 1));

type Rules = { allow: string[]; disallow: string[]; lines: string[] };
/** robots.txt as groups: each agent maps to the rules of every group naming it, merged (RFC 9309). */
function robotsGroups(txt: string): Map<string, Rules> {
  const groups: { agents: string[]; rules: Rules }[] = [];
  let cur: { agents: string[]; rules: Rules } | null = null;
  for (const raw of txt.split("\n")) {
    const line = raw.replace(/#.*$/, "").trim();
    if (!line) continue;
    const [k, ...rest] = line.split(":");
    const key = k.trim().toLowerCase();
    const v = rest.join(":").trim();
    if (key === "user-agent") {
      if (!cur || cur.rules.lines.length) groups.push((cur = { agents: [], rules: { allow: [], disallow: [], lines: [] } }));
      cur.agents.push(v.toLowerCase());
      continue;
    }
    if (!cur) continue;
    cur.rules.lines.push(line);
    if (key === "allow") cur.rules.allow.push(v);
    if (key === "disallow" && v) cur.rules.disallow.push(v);
  }
  const out = new Map<string, Rules>();
  for (const g of groups) {
    for (const a of g.agents) {
      const m = out.get(a) ?? { allow: [], disallow: [], lines: [] };
      m.allow.push(...g.rules.allow); m.disallow.push(...g.rules.disallow); m.lines.push(...g.rules.lines);
      out.set(a, m);
    }
  }
  return out;
}
const GROUPS = robotsGroups(ROBOTS);
const groupOf = (ua: string) => GROUPS.get(ua.toLowerCase()) ?? null;
/** RFC 9309: the longest matching rule wins; allow wins a tie. Plain prefixes (no wildcards in this file's rules). */
function allowed(ua: string, path: string): boolean {
  const g = groupOf(ua) ?? groupOf("*")!;
  const best = (rs: string[]) => Math.max(-1, ...rs.filter((r) => path.startsWith(r)).map((r) => r.length));
  const d = best(g.disallow), a = best(g.allow);
  return d < 0 || a >= d;
}
const listIn = (re: RegExp, text: string) => (re.exec(text)?.[1] ?? "").split(/,\s*/).map((s) => s.trim()).filter(Boolean);

const PERSON_AGENTS = listIn(/Assistants that fetch a page because a person asked \(([^)]+)\)/, RULES);
const SEARCH_CRAWLERS = listIn(/Search crawlers that index pages for search results and AI answers \(([^)]+)\)/, RULES);
const TRAINING = ["GPTBot", "ClaudeBot", "anthropic-ai", "CCBot", "Applebot-Extended", "meta-externalagent"];
const LANDERS = ["/jobs", "/jobs/field/healthcare", "/jobs/field/healthcare/chicago-il", "/jobs/company/acme", "/jobs/posting/greenhouse/acme/123", "/jobs/posting/abc"];

describe("the agents a person's question may send to the job pages", () => {
  it("are named in llms.txt's rules: ChatGPT-User, Claude-User and Perplexity-User", () => {
    expect(PERSON_AGENTS).toEqual(["ChatGPT-User", "Claude-User", "Perplexity-User"]);
  });

  it("each has a robots.txt group of its own, never only the * group", () => {
    for (const ua of PERSON_AGENTS) expect(groupOf(ua), ua).not.toBeNull();
  });

  it("may read every lander robots.txt-wise, and none of the private routes", () => {
    for (const ua of PERSON_AGENTS) {
      for (const p of LANDERS) expect(allowed(ua, p), `${ua} ${p}`).toBe(true);
      for (const p of ["/account", "/auth", "/admin/claims", "/oauth/consent"]) expect(allowed(ua, p), `${ua} ${p}`).toBe(false);
    }
  });

  it("are the same list in robots.txt's comment as in llms.txt's rules", () => {
    const comment = /an assistant fetching for a person\s*\n?#?\s*who gave it a link or asked a question \(([^)]+)\)/.exec(ROBOTS.replace(/\n# /g, " "))?.[1] ?? "";
    expect(comment.split(/,\s*/).map((s) => s.trim())).toEqual(PERSON_AGENTS);
  });

  it("are told which pages, one per request, and that paging and bulk reads go through the connector", () => {
    expect(RULES).toMatch(/One exception: when a person gives you one link[^\n]*or asks you a question one of our pages answers/);
    for (const p of ["/jobs (one search for their question, not its further pages)", "/jobs/field/{field}, or a city page under one", "/jobs/company/{company}", "/jobs/posting/"]) expect(RULES).toContain(p);
    expect(RULES).toMatch(/one page for each thing the person asks/);
    expect(RULES).toMatch(/For anything more \(paging through results, reading many postings[^)]*\), use the connector/);
    expect(ROBOTS.replace(/\n# /g, " ")).toMatch(/one page for each thing the person asks, never paging through results/);
  });
});

describe("the robots reader", () => {
  it("merges a second group for the same agent, as Google and Bing do, so a hidden Disallow is seen", () => {
    const g = robotsGroups("User-agent: Claude-User\nDisallow: /jobs\n\nUser-agent: Claude-User\nDisallow: /auth\n");
    expect(g.get("claude-user")!.disallow).toEqual(["/jobs", "/auth"]);
  });
});

describe("what stays banned", () => {
  it("crawling, scraping, paging and headless browsers on the job pages, and the site's own addresses", () => {
    expect(RULES).toMatch(/Do not load the job pages to get job data in bulk: no crawling, scraping or paging through \/jobs, the field pages \(and any city page under one\), the company and posting pages/);
    expect(RULES).toMatch(/no automated or headless browsers on this site/);
    expect(RULES).toMatch(/Do not call the addresses this site's own pages call/);
    expect(RULES).toMatch(/Required way in:[^\n]*MUST use[^\n]*\/agents/);
  });

  it("training crawlers read nothing, and llms.txt allows none of them", () => {
    for (const ua of TRAINING) {
      expect(groupOf(ua)?.disallow, ua).toContain("/");
      expect(allowed(ua, "/jobs"), ua).toBe(false);
      expect(PERSON_AGENTS.concat(SEARCH_CRAWLERS)).not.toContain(ua);
    }
  });
});

describe("search crawlers", () => {
  it("named in llms.txt each have a robots group and may read the landers, Claude-SearchBot included", () => {
    expect(SEARCH_CRAWLERS).toContain("Claude-SearchBot");
    for (const ua of SEARCH_CRAWLERS) {
      expect(groupOf(ua), ua).not.toBeNull();
      for (const p of LANDERS) expect(allowed(ua, p), `${ua} ${p}`).toBe(true);
    }
  });

  it("Google-Extended stays allowed, and every group keeps the same Content-Signal", () => {
    expect(groupOf("Google-Extended")).not.toBeNull();
    expect(allowed("Google-Extended", "/jobs")).toBe(true);
    for (const [ua, g] of GROUPS) expect(g.lines.some((l) => l.startsWith("Content-Signal:")), ua).toBe(true);
    const signals = new Set([...GROUPS.values()].flatMap((g) => g.lines.filter((l) => l.startsWith("Content-Signal:"))));
    expect([...signals]).toEqual(["Content-Signal: search=yes, ai-input=yes, ai-train=no"]);
  });
});
