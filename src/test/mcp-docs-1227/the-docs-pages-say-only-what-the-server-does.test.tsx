/**
 * THE /docs PAGES SAY ONLY WHAT THE SERVER DOES (feat/1227-mcp-docs).
 *
 * The tool data is held to the server by the-mcp-docs-are-the-servers-own-answers;
 * this file holds the pages that render it: every listed tool has a card with
 * its arguments and example, every refusal a row with a fix, every figure is
 * the server's constant, seeker copy names only Claude, ChatGPT and Claude
 * Code, the heads fit their limits, the shard is whole in nine languages, and
 * the version history ends at the build the server answers.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { ANON_ALLOWANCE } from "../../../supabase/functions/agent-mcp/allowance";
import { MCP_DOCS_ERRORS, MCP_DOCS_ERROR_GROUPS, MCP_DOCS_EXAMPLES, MCP_DOCS_FN_BUILD, MCP_DOCS_LIMITS, MCP_DOCS_TOOLS, MCP_DOCS_VERSIONS } from "@/data/mcp-docs";
import { DOCS_HEAD, docsJsonLd } from "@/data/mcp-docs/seo";
import { docsHubBakePage, docsMcpBakePage } from "@/data/mcp-docs/bake";
import { MCP_TOOL_NAMES } from "@/config/mcp-tools";
import { mcpServerUrl } from "@/config/public-endpoints";
import McpDocs from "@/pages/docs/McpDocs";
import DocsHub from "@/pages/docs/DocsHub";
import McpNotHere from "@/pages/McpNotHere";

vi.setConfig({ testTimeout: 30_000 });
afterEach(cleanup);

const SHARD = resolve(__dirname, "../../i18n/shards/mcp-docs");
const LOCALES = ["en", "en-GB", "de", "es", "fr", "hi", "nl", "pt", "tl"];
const shard = (l: string) => JSON.parse(readFileSync(resolve(SHARD, `${l}.json`), "utf8")) as { mcpDocs: Record<string, unknown> };
const leaves = (o: unknown, p = ""): Array<[string, string]> =>
  o && typeof o === "object" ? Object.entries(o as Record<string, unknown>).flatMap(([k, v]) => leaves(v, p ? `${p}.${k}` : k)) : [[p, String(o)]];
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const page = (el: JSX.Element, path: string) => render(<HelmetProvider><MemoryRouter initialEntries={[path]}>{el}</MemoryRouter></HelmetProvider>);

describe("the data", () => {
  it("documents exactly the tools the /agents mirror names", () => {
    expect(MCP_DOCS_TOOLS.map((t) => t.name).sort()).toEqual([...MCP_TOOL_NAMES].filter((n) => n !== "debug_search").sort());
  });
  it("every figure is the server's constant", () => {
    expect(MCP_DOCS_LIMITS.overall).toBe(ANON_ALLOWANCE.overallPerDay);
    expect(MCP_DOCS_LIMITS.claude + MCP_DOCS_LIMITS.chatgpt + MCP_DOCS_LIMITS.other).toBe(ANON_ALLOWANCE.overallPerDay);
    expect(MCP_DOCS_LIMITS.rows).toBe(ANON_ALLOWANCE.searchRows);
    // The tool descriptions the server serves carry the same figures the access section prints.
    const desc = (n: string) => MCP_DOCS_TOOLS.find((t) => t.name === n)!.description;
    expect(desc("check_jobs_open")).toContain(`Up to ${MCP_DOCS_LIMITS.ids} ids a call with no key, ${MCP_DOCS_LIMITS.keyedIds} with one`);
    expect(desc("search_jobs")).toContain(`one page of ${MCP_DOCS_LIMITS.rows} rows to offset ${MCP_DOCS_LIMITS.offset}; a key pages up to ${MCP_DOCS_LIMITS.keyedRows}`);
    expect(desc("fit_resume")).toContain(`${MCP_DOCS_LIMITS.fitFree} scorings a day`);
    expect(desc("fit_resume")).toContain(MCP_DOCS_LIMITS.fitFull.toLocaleString("en-US"));
    expect(desc("get_jobs")).toContain(`up to ${MCP_DOCS_LIMITS.getJobsMax} job ids`);
  });
  it("every refusal is in one group, and has the server's fix or the page's", () => {
    const grouped = MCP_DOCS_ERROR_GROUPS.flatMap((g) => g.ids);
    expect([...grouped].sort()).toEqual(MCP_DOCS_ERRORS.map((e) => e.id).sort());
    const en = shard("en").mcpDocs.errors as { case: Record<string, string>; fix: Record<string, string> };
    for (const e of MCP_DOCS_ERRORS) {
      expect(en.case[e.id], `${e.id} has no "when"`).toBeTruthy();
      expect(e.fix || en.fix[e.id], `${e.id} has no fix`).toBeTruthy();
    }
  });
  it("the version history ends at the build the server answers", () => {
    expect(MCP_DOCS_VERSIONS[0].build).toBe(MCP_DOCS_FN_BUILD);
    const src = readFileSync(resolve(__dirname, "../../../supabase/functions/agent-mcp/index.ts"), "utf8");
    expect(src).toContain(`const FN_BUILD = "${MCP_DOCS_FN_BUILD}";`);
  });
});

describe("the shard", () => {
  const en = leaves(shard("en"));
  it.each(LOCALES)("%s has every key, the same placeholders and nothing else", (l) => {
    const got = leaves(shard(l));
    expect(got.map(([k]) => k)).toEqual(en.map(([k]) => k));
    const ph = (s: string) => [...s.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort();
    for (const [i, [k, v]] of got.entries()) expect(ph(v), `${l} ${k}`).toEqual(ph(en[i][1]));
  });
  it("en-GB says CV, en says résumé, de says Sie", () => {
    expect(JSON.stringify(shard("en-GB"))).not.toMatch(/résumé/i);
    expect(JSON.stringify(shard("en-GB"))).toMatch(/\bCV\b/);
    expect(JSON.stringify(shard("en"))).not.toMatch(/\bCV\b/);
    expect(JSON.stringify(shard("de"))).toMatch(/\bSie\b/);
    expect(JSON.stringify(shard("de"))).not.toMatch(/\b(du|dein|deine|dir)\b/);
  });
  it.each(LOCALES)("%s's heads fit: titles at most 60 characters, descriptions at most 155", (l) => {
    const m = shard(l).mcpDocs.meta as Record<string, string>;
    expect(m.hubTitle.length).toBeLessThanOrEqual(60);
    expect(m.mcpTitle.length).toBeLessThanOrEqual(60);
    expect(m.hubDescription.length).toBeLessThanOrEqual(155);
    expect(m.mcpDescription.length).toBeLessThanOrEqual(155);
  });
  it.each(LOCALES)("%s names no chat app but Claude, ChatGPT and Claude Code", (l) => {
    expect(JSON.stringify(shard(l))).not.toMatch(/\b(Cursor|VS Code|Gemini|Codex|Copilot|Zed|Windsurf|Perplexity)\b/);
  });
});

describe("/docs/mcp", () => {
  it("renders every tool with its arguments and example, every refusal, and the server's figures", async () => {
    page(<McpDocs />, "/docs/mcp");
    await screen.findByRole("heading", { level: 1 });
    for (const t of MCP_DOCS_TOOLS) {
      const card = document.querySelector(`[data-tool="${t.name}"]`);
      expect(card, t.name).not.toBeNull();
      expect(card!.textContent).toContain(t.description);
      for (const arg of Object.keys(t.inputSchema.properties ?? {})) expect(card!.textContent, `${t.name}.${arg}`).toContain(arg);
      expect(card!.textContent).toContain(`"name": "${t.name}"`);
      expect(MCP_DOCS_EXAMPLES[t.name]).toBeTruthy();
    }
    for (const e of MCP_DOCS_ERRORS) expect(document.querySelector(`[data-error="${e.id}"]`), e.id).not.toBeNull();
    const text = document.body.textContent ?? "";
    expect(text).toContain(mcpServerUrl(import.meta.env.VITE_SUPABASE_URL));
    expect(text).toContain("claude mcp add --transport http --scope user resumebooster");
    expect(text).toContain(MCP_DOCS_LIMITS.overall.toLocaleString("en-US"));
    expect(text).toContain(MCP_DOCS_FN_BUILD);
    expect(text).not.toMatch(/\b(Cursor|VS Code|Gemini|Codex)\b/);
    expect(text).not.toMatch(/\{\{|mcpDocs\./);
    const links = [...document.querySelectorAll("a")].map((a) => a.getAttribute("href"));
    expect(links).toContain("/privacy");
    expect(links).toContain("/data-api");
  });
});

describe("/docs", () => {
  it("links the MCP docs first, and every card to a page that exists", async () => {
    page(<DocsHub />, "/docs");
    await screen.findByRole("heading", { level: 1 });
    const cards = [...document.querySelectorAll("[data-docs-card]")].map((a) => a.getAttribute("href"));
    expect(cards[0]).toBe("/docs/mcp");
    const app = readFileSync(resolve(__dirname, "../../App.tsx"), "utf8");
    for (const href of cards.slice(1)) expect(app, href!).toContain(`path="${href!.split("#")[0]}"`);
  });
});

describe("/mcp", () => {
  it("still says it is not the server address, and links the docs", async () => {
    page(<McpNotHere />, "/mcp");
    await screen.findByRole("heading", { level: 1, name: "This is not the server address" });
    expect([...document.querySelectorAll("a")].map((a) => a.getAttribute("href"))).toContain("/docs/mcp");
  });
});

describe("the bake", () => {
  it("serves both pages' heads, the TechArticle and BreadcrumbList, and the same tool reference", () => {
    const url = mcpServerUrl();
    const hub = docsHubBakePage(esc);
    const mcp = docsMcpBakePage(esc, url);
    expect(hub.title).toBe(DOCS_HEAD.hub.title);
    expect(mcp.description).toBe(DOCS_HEAD.mcp.description);
    for (const p of [hub, mcp]) {
      expect(p.jsonLd.map((b) => b["@type"])).toEqual(["TechArticle", "BreadcrumbList"]);
      expect(p.content).not.toMatch(/\{\{|undefined|\[object Object\]/);
    }
    expect((docsJsonLd("mcp")[1] as { itemListElement: Array<{ item: string }> }).itemListElement.map((i: { item: string }) => i.item)).toEqual(["https://resumebooster.work/", "https://resumebooster.work/docs", "https://resumebooster.work/docs/mcp"]);
    for (const t of MCP_DOCS_TOOLS) expect(mcp.content).toContain(`id="tool-${t.name}"`);
    for (const e of MCP_DOCS_ERRORS) expect(mcp.content).toContain(`id="error-${e.id}"`);
    expect(mcp.content).toContain(esc(url));
    expect(hub.content).toContain('href="/docs/mcp"');
  });
  it("no shard file is missing a locale", () => {
    expect(readdirSync(SHARD).sort()).toEqual(LOCALES.map((l) => `${l}.json`).sort());
  });
});
