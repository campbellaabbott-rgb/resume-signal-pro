/**
 * THE /docs PAGES' HEAD AND STRUCTURED DATA, ONE SPELLING (feat/1227-mcp-docs).
 *
 * The React pages and the prerender (scripts/prerender-seo.mjs, through
 * ./bake.ts) build their titles, descriptions, breadcrumbs and JSON-LD here,
 * from the same mcpDocs strings: the bake hands in the English shard, a page
 * hands in its t(). This module imports nothing, so /docs (whose chunk loads
 * it) pulls no tool data, no shard and no config to write its head.
 * src/test/mcp-docs-1227 holds the titles to 60 and the descriptions to 155
 * characters in every locale.
 */

export const DOCS_SITE = "https://resumebooster.work";
export const DOCS_HUB_PATH = "/docs";
export const DOCS_MCP_PATH = "/docs/mcp";

/** The mcpDocs strings a head needs, read by key ("meta.hubTitle") from whichever source the caller has. */
export interface DocsHeadText {
  hubTitle: string; hubDescription: string; mcpTitle: string; mcpDescription: string;
  hubH1: string; mcpH1: string; home: string; docs: string; mcp: string;
}
export const docsHeadText = (get: (key: string) => string): DocsHeadText => ({
  hubTitle: get("meta.hubTitle"), hubDescription: get("meta.hubDescription"),
  mcpTitle: get("meta.mcpTitle"), mcpDescription: get("meta.mcpDescription"),
  hubH1: get("hub.h1"), mcpH1: get("overview.h1"),
  home: get("crumbs.home"), docs: get("crumbs.docs"), mcp: get("crumbs.mcp"),
});

export type DocsKind = "hub" | "mcp";

export const docsHead = (kind: DocsKind, T: DocsHeadText) =>
  kind === "mcp"
    ? { path: DOCS_MCP_PATH, title: T.mcpTitle, description: T.mcpDescription }
    : { path: DOCS_HUB_PATH, title: T.hubTitle, description: T.hubDescription };

export const docsCrumbs = (kind: DocsKind, T: DocsHeadText) => [
  { name: T.home, path: "/" },
  { name: T.docs, path: DOCS_HUB_PATH },
  ...(kind === "mcp" ? [{ name: T.mcp, path: DOCS_MCP_PATH }] : []),
];

/** The bake's organisation reference (scripts/prerender-copy.mjs orgRef), spelled here so this module imports nothing; a test holds the two equal. */
export const docsOrgRef = (site: string) => ({ "@type": "Organization", "@id": `${site}/#org`, name: "Resume Booster", url: `${site}/` });

export function docsBreadcrumbLd(items: ReadonlyArray<{ name: string; path: string }>) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((it, i) => ({ "@type": "ListItem", position: i + 1, name: it.name, item: `${DOCS_SITE}${it.path}` })),
  };
}

/**
 * The TechArticle and BreadcrumbList. `modified` is the page's dateModified:
 * the bake passes the sitemap's lastmod for the page (write() calls a jsonLd
 * function with it), so the two dates are one; a page off the bake passes
 * the day the documented build reached main.
 */
export function docsJsonLd(kind: DocsKind, T: DocsHeadText, o: { modified?: string | null; version?: string | null } = {}) {
  const h = docsHead(kind, T);
  return [
    {
      "@context": "https://schema.org",
      "@type": "TechArticle",
      headline: kind === "mcp" ? T.mcpH1 : T.hubH1,
      name: h.title,
      description: h.description,
      url: `${DOCS_SITE}${h.path}`,
      inLanguage: "en",
      ...(o.modified ? { dateModified: o.modified } : {}),
      ...(kind === "mcp" && o.version ? { version: o.version } : {}),
      proficiencyLevel: "Beginner",
      publisher: docsOrgRef(DOCS_SITE),
    },
    docsBreadcrumbLd(docsCrumbs(kind, T)),
  ];
}
