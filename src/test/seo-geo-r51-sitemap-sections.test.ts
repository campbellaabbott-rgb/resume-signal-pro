/**
 * SEO + GEO ROUND 51: THE SITEMAP, SPLIT BY SECTION UNDER ONE INDEX.
 *
 * /sitemap.xml is one 1,550-URL urlset (2027-01-01). Search Console and Bing
 * Webmaster Tools report indexing per submitted sitemap, so one file says "N
 * of 1,550 indexed" and never which family Google leaves out: postings
 * (496, churning), company pages (508), the board's field/city/town/hub pages
 * (~170) or the standing pages. Round 51's Cloudflare read found genuine
 * Googlebot fetching only 13-45 pages a day; which families it skips is the
 * first thing the owner's GSC read must answer.
 *
 * scripts/sitemap-sections.mjs splits the urlset the bake already writes into
 * /sitemap-<section>.xml files at the site root plus /sitemap-index.xml, each <url> block kept
 * byte for byte (same loc, same lastmod), every URL in exactly one section,
 * and each index entry's lastmod the newest of its section. /sitemap.xml stays
 * as it is, so nothing that reads it changes.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { SITEMAP_SECTIONS, sectionOf, splitSitemap } from "../../scripts/sitemap-sections.mjs";

const SITE = "https://resumebooster.work";
const COMMITTED = readFileSync(resolve(__dirname, "../../public/sitemap.xml"), "utf8");
const locs = (xml: string) => [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
const blocks = (xml: string) => xml.match(/<url>[\s\S]*?<\/url>/g) ?? [];

describe("which section a path belongs to", () => {
  it("files each family in its own section", () => {
    expect(sectionOf("/jobs/posting/greenhouse/spacex/8980270002")).toBe("postings");
    expect(sectionOf("/jobs/company/dominos")).toBe("companies");
    expect(sectionOf("/jobs/company/careers.akima.com/")).toBe("companies");
    expect(sectionOf("/companies")).toBe("companies");
    expect(sectionOf("/companies/a")).toBe("companies");
    expect(sectionOf("/jobs")).toBe("board");
    expect(sectionOf("/jobs/")).toBe("board");
    expect(sectionOf("/jobs/field/engineering")).toBe("board");
    expect(sectionOf("/jobs/field/healthcare/new-york-ny")).toBe("board");
    expect(sectionOf("/jobs/in/new-york-ny")).toBe("board");
    expect(sectionOf("/jobs/in/washington-dc/arlington-va")).toBe("board");
    expect(sectionOf("/jobs/remote/chicago-il")).toBe("board");
    expect(sectionOf("/jobs/entry-level")).toBe("board");
    expect(sectionOf("/")).toBe("pages");
    expect(sectionOf("/ghost-job-index")).toBe("pages");
    expect(sectionOf("/roles/nurse")).toBe("pages");
    expect(sectionOf("/jobsearch-tips")).toBe("pages");
  });

  it("names every section once, with a file under /sitemaps/", () => {
    const names = SITEMAP_SECTIONS.map((s: { name: string }) => s.name);
    expect(new Set(names).size).toBe(names.length);
    expect(names).toEqual(["pages", "board", "companies", "postings"]);
  });
});

describe("the split of the committed sitemap", () => {
  const split = splitSitemap(COMMITTED, SITE);

  it("puts every URL in exactly one section, with its block unchanged", () => {
    const all = split.sections.flatMap((s: { xml: string }) => blocks(s.xml));
    expect(all.length).toBe(blocks(COMMITTED).length);
    expect(new Set(all)).toEqual(new Set(blocks(COMMITTED)));
    const seen = split.sections.flatMap((s: { xml: string }) => locs(s.xml));
    expect(new Set(seen).size).toBe(seen.length);
  });

  it("writes each section as a valid urlset whose count it states", () => {
    for (const s of split.sections) {
      expect(s.path, "at the root: a sitemap may list only URLs under its own directory").toBe(`/sitemap-${s.name}.xml`);
      expect(s.xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">')).toBe(true);
      expect(s.xml.trimEnd().endsWith("</urlset>")).toBe(true);
      expect(blocks(s.xml).length).toBe(s.count);
      expect(s.count).toBeGreaterThan(0);
      for (const l of locs(s.xml)) expect(sectionOf(l.slice(SITE.length) || "/")).toBe(s.name);
    }
  });

  it("indexes every section with the newest lastmod it holds, and no empty one", () => {
    const entries = [...split.index.matchAll(/<sitemap>\s*<loc>([^<]+)<\/loc>\s*<lastmod>([^<]+)<\/lastmod>\s*<\/sitemap>/g)];
    expect(split.index).toContain('<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
    expect(entries.map((m) => m[1])).toEqual(split.sections.map((s: { path: string }) => `${SITE}${s.path}`));
    for (const [i, s] of split.sections.entries()) {
      const newest = [...s.xml.matchAll(/<lastmod>([^<]+)<\/lastmod>/g)].map((m) => m[1]).sort().at(-1);
      expect(entries[i][2]).toBe(newest);
    }
  });

  it("dates each index entry by its own section's newest day", () => {
    const u = (p: string, d: string) => `  <url>\n    <loc>${SITE}${p}</loc>\n    <lastmod>${d}</lastmod>\n  </url>`;
    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${[
      u("/", "2026-10-31"), u("/guides", "2026-12-14"), u("/jobs", "2027-01-01"), u("/jobs/company/acme", "2026-12-20"), u("/jobs/posting/greenhouse/acme/1", "2026-11-02"),
    ].join("\n")}\n</urlset>\n`;
    const got = Object.fromEntries(splitSitemap(xml, SITE).sections.map((s: { name: string; lastmod: string }) => [s.name, s.lastmod]));
    expect(got).toEqual({ pages: "2026-12-14", board: "2027-01-01", companies: "2026-12-20", postings: "2026-11-02" });
  });

  it("leaves out a section with no URL rather than index an empty file", () => {
    const onlyPages = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url>\n    <loc>${SITE}/</loc>\n    <lastmod>2027-01-01</lastmod>\n  </url>\n</urlset>\n`;
    const s = splitSitemap(onlyPages, SITE);
    expect(s.sections.map((x: { name: string }) => x.name)).toEqual(["pages"]);
    expect(s.index.match(/<sitemap>/g)?.length).toBe(1);
  });
});
