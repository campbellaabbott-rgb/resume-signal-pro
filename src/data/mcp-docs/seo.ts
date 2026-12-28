/**
 * THE /docs PAGES' HEAD AND STRUCTURED DATA, ONE SPELLING (feat/1227-mcp-docs).
 *
 * The React pages and the prerender (scripts/prerender-seo.mjs, through
 * ./bake.ts) read the same titles, descriptions, breadcrumbs and JSON-LD from
 * here, so the served HTML and the hydrated page cannot describe the docs two
 * ways. Titles and descriptions are the English shard's (the bake writes
 * English); src/test/mcp-docs-1227 holds them to 60 and 155 characters.
 */
import en from "@/i18n/shards/mcp-docs/en.json";
import { MCP_DOCS_FN_BUILD, MCP_DOCS_VERSIONS } from "./index";

const SITE = "https://resumebooster.work";
const M = en.mcpDocs;

export const DOCS_HUB_PATH = "/docs";
export const DOCS_MCP_PATH = "/docs/mcp";

export const DOCS_HEAD = {
  hub: { path: DOCS_HUB_PATH, title: M.meta.hubTitle, description: M.meta.hubDescription },
  mcp: { path: DOCS_MCP_PATH, title: M.meta.mcpTitle, description: M.meta.mcpDescription },
} as const;

export function docsBreadcrumbLd(items: ReadonlyArray<{ name: string; path: string }>) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((it, i) => ({ "@type": "ListItem", position: i + 1, name: it.name, item: `${SITE}${it.path}` })),
  };
}

export const DOCS_HUB_CRUMBS = [{ name: M.crumbs.home, path: "/" }, { name: M.crumbs.docs, path: DOCS_HUB_PATH }] as const;
export const DOCS_MCP_CRUMBS = [...DOCS_HUB_CRUMBS, { name: M.crumbs.mcp, path: DOCS_MCP_PATH }] as const;

/** The day the documented build reached main: the page's dateModified. */
export const DOCS_MCP_MODIFIED = MCP_DOCS_VERSIONS.find((v) => v.build === MCP_DOCS_FN_BUILD)?.date ?? MCP_DOCS_VERSIONS[0]?.date ?? null;

export function docsTechArticleLd(kind: "hub" | "mcp") {
  const h = DOCS_HEAD[kind];
  return {
    "@context": "https://schema.org",
    "@type": "TechArticle",
    headline: kind === "mcp" ? M.overview.h1 : M.hub.h1,
    name: h.title,
    description: h.description,
    url: `${SITE}${h.path}`,
    inLanguage: "en",
    ...(kind === "mcp" && DOCS_MCP_MODIFIED ? { dateModified: DOCS_MCP_MODIFIED, version: MCP_DOCS_FN_BUILD } : {}),
    proficiencyLevel: "Beginner",
    publisher: { "@type": "Organization", name: "Resume Booster", url: SITE },
  };
}

export const docsJsonLd = (kind: "hub" | "mcp") =>
  [docsTechArticleLd(kind), docsBreadcrumbLd(kind === "mcp" ? DOCS_MCP_CRUMBS : DOCS_HUB_CRUMBS)];
