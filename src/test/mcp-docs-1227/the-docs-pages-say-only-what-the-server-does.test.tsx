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
import { docsHead, docsJsonLd, docsOrgRef } from "@/data/mcp-docs/seo";
import { DOCS_EN_HEAD } from "@/data/mcp-docs/bake";
import { retiredClaimsIn, crawlerText } from "../../../scripts/prerender-retired.mjs";
import { orgRef } from "../../../scripts/prerender-copy.mjs";
import { fireEvent, waitFor } from "@testing-library/react";
import { DocsCode } from "@/components/docs/DocsParts";
import { docsHubBakePage, docsMcpBakePage, fill } from "@/data/mcp-docs/bake";
import { MCP_TOOL_NAMES, MCP_PAGE_HOSTS, MCP_ADD_TO_CLAUDE_LIVE } from "@/config/mcp-tools";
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

describe("the page's parts", () => {
  it("the copy button says Copied only when the clipboard took it, and says so aloud", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    const { getByRole, container, unmount } = render(<DocsCode code="abc" label="the address" />);
    fireEvent.click(getByRole("button"));
    await waitFor(() => expect(container.querySelector("[data-copy-status]")!.getAttribute("data-copy-status")).toBe("copied"));
    expect(container.querySelector('[aria-live="polite"]')!.textContent).toMatch(/Copied/);
    unmount();
    Object.defineProperty(navigator, "clipboard", { value: { writeText: vi.fn().mockRejectedValue(new Error("denied")) }, configurable: true });
    const r = render(<DocsCode code="abc" label="the address" />);
    fireEvent.click(r.getByRole("button"));
    await waitFor(() => expect(r.container.querySelector("[data-copy-status]")!.getAttribute("data-copy-status")).toBe("failed"));
    expect(r.container.querySelector('[aria-live="polite"]')!.textContent).not.toMatch(/^Copied$/);
  });
  it("a phone gets a collapsible table of contents, and a #hash link scrolls once the page is on screen", async () => {
    const scrolled: string[] = [];
    const orig = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (this: Element) { scrolled.push(this.id); } as typeof orig;
    try {
      page(<McpDocs />, "/docs/mcp#errors");
      await screen.findByRole("heading", { level: 1 });
      const toc = document.querySelector("[data-toc-mobile] details");
      expect(toc).not.toBeNull();
      expect(toc!.querySelectorAll('a[href^="#"]').length).toBeGreaterThan(5);
      await waitFor(() => expect(scrolled).toContain("errors"));
    } finally {
      Element.prototype.scrollIntoView = orig;
    }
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
    const en = shard("en").mcpDocs.meta as Record<string, string>;
    expect(hub.title).toBe(en.hubTitle);
    expect(mcp.title).toBe(en.mcpTitle);
    expect(mcp.description).toBe(docsHead("mcp", DOCS_EN_HEAD).description);
    for (const p of [hub, mcp]) {
      // write() calls jsonLd with the page's sitemap lastmod: dateModified is that date.
      const ld = p.jsonLd("2026-12-28");
      expect(ld.map((b) => b["@type"])).toEqual(["TechArticle", "BreadcrumbList"]);
      expect((ld[0] as { dateModified?: string }).dateModified).toBe("2026-12-28");
      expect((ld[0] as { publisher: unknown }).publisher).toEqual(orgRef("https://resumebooster.work"));
      expect(p.content).not.toMatch(/\{\{|undefined|\[object Object\]/);
    }
    expect(docsOrgRef("https://resumebooster.work")).toEqual(orgRef("https://resumebooster.work"));
    expect((docsJsonLd("mcp", DOCS_EN_HEAD)[1] as { itemListElement: Array<{ item: string }> }).itemListElement.map((i) => i.item)).toEqual(["https://resumebooster.work/", "https://resumebooster.work/docs", "https://resumebooster.work/docs/mcp"]);
    for (const t of MCP_DOCS_TOOLS) expect(mcp.content).toContain(`id="tool-${t.name}"`);
    for (const e of MCP_DOCS_ERRORS) expect(mcp.content).toContain(`id="error-${e.id}"`);
    expect(mcp.content).toContain(esc(url));
    expect(hub.content).toContain('href="/docs/mcp"');
  });
  it("the crawler copy sells nothing retired: no docs string, no tool data and neither baked page trips RETIRED_CLAIMS", () => {
    const strings = [
      ...leaves(shard("en")), ...leaves(shard("en-GB")),
      ...["tools", "examples", "errors"].flatMap((f) => leaves(JSON.parse(readFileSync(resolve(__dirname, `../../data/mcp-docs/${f}.json`), "utf8")))),
    ];
    const hits = strings.flatMap(([k, v]) => retiredClaimsIn(v).map((h: [string, string]) => `${k}: ${h.join(" / ")}`));
    expect(hits).toEqual([]);
    for (const p of [docsHubBakePage(esc), docsMcpBakePage(esc, mcpServerUrl())]) {
      expect(retiredClaimsIn(crawlerText(`${p.title} ${p.description} ${p.content} ${JSON.stringify(p.jsonLd())}`)), p.path).toEqual([]);
    }
  });
  it("the bake shows what the React page shows: Add to Claude while it is live, the plan rule and every checked date", () => {
    const mcp = docsMcpBakePage(esc, mcpServerUrl());
    for (const h of MCP_PAGE_HOSTS) {
      const links = (h.deeplinks?.({ url: mcpServerUrl(), addToClaude: MCP_ADD_TO_CLAUDE_LIVE }) ?? []).filter((l) => !l.secondary);
      for (const l of links) expect(mcp.content, `${h.id} ${l.label}`).toContain(esc(l.href));
      if (h.planRule) expect(mcp.content).toContain(`data-plan-rule="${h.id}"`);
      if (h.checked) expect(mcp.content, h.id).toContain(fill((shard("en").mcpDocs.quick as Record<string, string>).checked, { date: new Date(`${h.checked}T12:00:00Z`).toLocaleDateString("en", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) }));
    }
    expect(mcp.content).toContain(esc(String((shard("en").mcpDocs.quick as Record<string, string>).noChecked)));
  });
  it("the forms pool is shown as shared and split, from allowance.ts", () => {
    const mcp = docsMcpBakePage(esc, mcpServerUrl());
    const f = ANON_ALLOWANCE.forms;
    const n = (x: number) => x.toLocaleString("en-US");
    expect(mcp.content).toContain(`${n(f.overall)} reads a day shared by everyone, split ${n(f.shares.claude)} for Claude, ${n(f.shares.chatgpt)} for ChatGPT and ${n(f.shares.other)} for every other app`);
    expect(mcp.content).toContain(`gets ${n(f.perBucket)} of its part`);
  });
  it("/docs loads no tool data, and /mcp no docs strings", () => {
    const imports = (f: string) => [...readFileSync(resolve(__dirname, f), "utf8").matchAll(/from "([^"]+)"/g)].map((m) => m[1]);
    for (const f of ["../../pages/docs/DocsHub.tsx", "../../data/mcp-docs/seo.ts", "../../pages/docs/hub-cards.ts", "../../components/docs/DocsCrumbs.tsx"]) {
      expect(imports(f).filter((i) => /mcp-docs\/index|@\/data\/mcp-docs"|\.json$|mcp-tools|DocsParts/.test(i)), f).toEqual([]);
    }
    expect(readFileSync(resolve(__dirname, "../../pages/McpNotHere.tsx"), "utf8").replace(/\/\/[^\n]*/g, "")).not.toMatch(/mcpDocs|useTranslation/);
  });
  it("no shard file is missing a locale", () => {
    expect(readdirSync(SHARD).sort()).toEqual(LOCALES.map((l) => `${l}.json`).sort());
  });
});
