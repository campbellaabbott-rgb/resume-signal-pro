// THE SITEMAP, SPLIT BY SECTION UNDER ONE INDEX (SEO + GEO round 51). Pure:
// the caller hands in the urlset the bake wrote and writes what comes back.
//
// Search Console and Bing Webmaster Tools report indexing per submitted
// sitemap. One 1,550-URL urlset says "N of 1,550 indexed" and never which
// family a search engine leaves out. Round 51's Cloudflare read found genuine
// Googlebot fetching 13-45 pages a day (2026-12-25..31), so which families it
// skips is the first question the owner's Search Console read must answer.
//
// splitSitemap keeps every <url> block byte for byte (same loc, lastmod,
// changefreq, priority) and files each in exactly one section; each index
// entry's lastmod is the newest its section holds, and a section with no URL
// is left out. /sitemap.xml itself is untouched: the sections are an extra
// view of the same URLs, submitted through /sitemap-index.xml. Each section
// sits at the site root (/sitemap-<name>.xml): a sitemap may list only URLs
// under its own directory, so /sitemaps/pages.xml could not list "/".

const BOARD = /^\/jobs(?:\/?$|\/(?:field|in|remote|entry-level|part-time|second-chance|no-degree)(?:\/|$))/;

/** In index order. A path belongs to the first section whose test it passes. */
export const SITEMAP_SECTIONS = [
  { name: "pages", test: () => true },
  { name: "board", test: (p) => BOARD.test(p) },
  { name: "companies", test: (p) => p.startsWith("/jobs/company/") || p === "/companies" || p.startsWith("/companies/") },
  { name: "postings", test: (p) => p.startsWith("/jobs/posting/") },
];

const MATCH_ORDER = ["postings", "companies", "board", "pages"];

/** The section a site path ("/jobs/in/x", never a full URL) is filed in. */
export function sectionOf(path) {
  const p = String(path ?? "/");
  for (const name of MATCH_ORDER) {
    if (SITEMAP_SECTIONS.find((s) => s.name === name).test(p)) return name;
  }
  return "pages";
}

const HEAD = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">';

/**
 * urlsetXml: the sitemap the bake wrote. site: "https://resumebooster.work".
 * Returns { sections: [{ name, path, xml, count, lastmod }], index }.
 */
export function splitSitemap(urlsetXml, site) {
  const blocks = String(urlsetXml ?? "").match(/<url>[\s\S]*?<\/url>/g) ?? [];
  const by = new Map(SITEMAP_SECTIONS.map((s) => [s.name, []]));
  for (const b of blocks) {
    const loc = (b.match(/<loc>([^<]+)<\/loc>/) ?? [])[1] ?? "";
    const path = loc.startsWith(site) ? loc.slice(site.length) || "/" : loc;
    by.get(sectionOf(path)).push(b);
  }
  const sections = [];
  for (const { name } of SITEMAP_SECTIONS) {
    const list = by.get(name);
    if (!list.length) continue;
    // W3C dates of one form (YYYY-MM-DD, as the bake writes) sort as strings.
    const lastmod = list.map((b) => (b.match(/<lastmod>([^<]+)<\/lastmod>/) ?? [])[1]).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d ?? "")).sort().at(-1) ?? null;
    const xml = `${HEAD}\n  ${list.join("\n  ")}\n</urlset>\n`;
    sections.push({ name, path: `/sitemap-${name}.xml`, xml, count: list.length, lastmod });
  }
  const index = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...sections.map((s) => `  <sitemap>\n    <loc>${site}${s.path}</loc>${s.lastmod ? `\n    <lastmod>${s.lastmod}</lastmod>` : ""}\n  </sitemap>`),
    "</sitemapindex>",
    "",
  ].join("\n");
  return { sections, index };
}
