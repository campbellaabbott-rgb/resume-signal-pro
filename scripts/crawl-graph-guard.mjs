// THE SITE AS A CRAWLER WALKS IT (get-found round 7, 2026-12-30). Pure
// functions over the bake's own output: every page it wrote, the links each
// page's body carries, and the sitemap it submitted. The same checks run on an
// offline bake in CI (src/test/get-found-r7-crawl-graph.test.ts) and at the end
// of every real bake, where they are logged, never fatal.
//
// What a search engine does with a sitemap URL depends on how it is linked:
//   - depth: the fewest followed links from the home page. A page more than 3
//     clicks deep is crawled late and ranked as unimportant;
//   - an orphan: a sitemap URL no other indexed page links. It is known only
//     from the sitemap, and judged as a page the site itself does not stand by;
//   - a followed link from an indexed page to a page marked noindex (or one
//     never written, which the host answers with a noindex fallback) spends the
//     crawl on a page we ask not to be shown (rounds 5 and 6: below the bar a
//     page is noindex AND linked from nowhere that is indexed);
//   - a breadcrumb trail a person sees that disagrees with the BreadcrumbList
//     the page's markup states (names or links): the markup must describe the
//     trail on the page, not another one;
//   - a page carrying more followed links than LINK_CEILING.
// Only followed links count (rel=nofollow is not a path a crawler is asked to
// take), only links inside the page's #root, and only this site's own paths.
// The walk goes through indexed pages only: a noindex page is not a step.

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { decodeEntities } from "./seo-head-guard.mjs";

export const SITE = "https://resumebooster.work";
/** The most clicks from "/" a sitemap URL may sit at. */
export const MAX_DEPTH = 3;
/** The most distinct followed internal links one page may carry. */
export const LINK_CEILING = 250;
/**
 * The two directories are what keeps every company and posting page two
 * clicks from "/": /companies links every indexable company page (about 500)
 * and /jobs every live posting page (at most 500). A list of the site's own
 * pages under a heading is a directory, not link spam; their ceiling is the
 * page caps' sum with room.
 */
export const DIRECTORY_LINK_CEILING = 1200;
export const DIRECTORY_PATHS = new Set(["/companies", "/jobs"]);
/**
 * The companies index's letter pages (get-found round 14,
 * src/lib/company/letters.ts): /companies/a … /companies/z and
 * /companies/0-9. Each is a directory too, under the same ceiling.
 */
export const COMPANY_LETTER_PAGE = /^\/companies\/(?:[a-z]|0-9)$/;
/** The fewest company pages an indexed letter page may list (COMPANY_LETTER_PAGE_MIN, held equal by the round 14 test). */
export const LETTER_PAGE_MIN = 10;
/** A page held to DIRECTORY_LINK_CEILING rather than LINK_CEILING. */
export const isDirectoryPath = (p) => DIRECTORY_PATHS.has(p) || COMPANY_LETTER_PAGE.test(String(p));
/** The visible trail breadcrumbNav writes (scripts/prerender-seo.mjs). Matched as written: verify-deploy reads the same opening. */
export const VISIBLE_TRAIL_OPEN = '<nav class="text-xs text-muted-foreground mb-4">';

/** A site path for an href, or null for another site, a fragment, mail or a script. Query and fragment dropped, trailing slash folded. */
export function sitePath(href) {
  let h = decodeEntities(String(href ?? "")).trim();
  if (!h) return null;
  // This site under any scheme or the www name is this site.
  const own = /^(?:https?:)?\/\/(?:www\.)?resumebooster\.work(?=[/?#]|$)/i.exec(h);
  if (own) h = h.slice(own[0].length) || "/";
  if (!h.startsWith("/") || h.startsWith("//")) return null;
  h = h.replace(/[?#].*$/, "");
  if (h.length > 1) h = h.replace(/\/+$/, "");
  return h || "/";
}

const attr = (tag, name) => {
  const m = new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, "i").exec(tag);
  return m ? (m[2] ?? m[3] ?? "") : null;
};

/** The #root body of a page (the shell's header, main and footer), scripts out. */
export function bodyOf(html) {
  const s = String(html ?? "");
  const at = s.indexOf('<div id="root">');
  return (at >= 0 ? s.slice(at) : s).replace(/<script[\s\S]*?<\/script>/gi, " ");
}

/** The breadcrumb trail a person sees: [{ name, path|null }], the last step unlinked, or null when the page shows none. */
export function visibleTrail(html) {
  const body = bodyOf(html);
  // breadcrumbNav's trail, or a <nav aria-label="Breadcrumb"> list (the docs pages' DocsCrumbs).
  const plain = body.indexOf(VISIBLE_TRAIL_OPEN);
  const labelled = /<nav\b[^>]*aria-label="Breadcrumb"[^>]*>/i.exec(body);
  const at = plain >= 0 && (!labelled || plain < labelled.index) ? plain : labelled ? labelled.index : -1;
  if (at < 0) return null;
  const open = at === plain ? VISIBLE_TRAIL_OPEN.length : labelled[0].length;
  const end = body.indexOf("</nav>", at);
  const inner = body.slice(at + open, end < 0 ? undefined : end);
  const steps = [];
  const text = (h) => decodeEntities(h.replace(/<[^>]+>/g, "")).trim();
  for (const m of inner.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>|<span\b[^>]*>([\s\S]*?)<\/span>|<li\b[^>]*aria-current="page"[^>]*>([\s\S]*?)<\/li>/gi)) {
    if (m[1] !== undefined) steps.push({ name: text(m[2]), path: sitePath(attr(`<a ${m[1]}>`, "href")) });
    else steps.push({ name: text(m[3] ?? m[4]), path: null });
  }
  return steps;
}

/** Every BreadcrumbList the head states: [[{ name, path }]]. */
export function markupTrails(html) {
  const out = [];
  for (const m of String(html ?? "").matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)) {
    let j;
    try { j = JSON.parse(m[1]); } catch { continue; }
    const nodes = Array.isArray(j) ? j : Array.isArray(j?.["@graph"]) ? j["@graph"] : [j];
    for (const n of nodes) {
      const type = n ? (Array.isArray(n["@type"]) ? n["@type"] : [n["@type"]]) : [];
      if (type.includes("BreadcrumbList") && Array.isArray(n.itemListElement)) {
        out.push([...n.itemListElement].sort((a, b) => (a.position ?? 0) - (b.position ?? 0)).map((it) => ({ name: String(it.name ?? "").trim(), path: sitePath(typeof it.item === "string" ? it.item : it.item?.["@id"]) })));
      }
    }
  }
  return out;
}

/**
 * Where the visible trail and the markup disagree, as sentences; [] when they
 * agree or the page has neither. Each step's name must be the same, and each
 * linked step must link the markup's item for it; the last step is the page.
 */
export function trailProblems(path, html) {
  const seen = visibleTrail(html);
  const marked = markupTrails(html);
  if (!seen && !marked.length) return [];
  if (marked.length > 1) return [`${path}: ${marked.length} BreadcrumbList blocks`];
  if (!seen) return [`${path}: a BreadcrumbList in the markup and no trail on the page`];
  if (!marked.length) return [`${path}: a trail on the page and no BreadcrumbList`];
  const m = marked[0];
  if (seen.length !== m.length) return [`${path}: the page's trail has ${seen.length} steps (${seen.map((s) => s.name).join(" / ")}), the markup ${m.length} (${m.map((s) => s.name).join(" / ")})`];
  const out = [];
  seen.forEach((s, i) => {
    if (s.name !== m[i].name) out.push(`${path}: step ${i + 1} reads "${s.name}" on the page and "${m[i].name}" in the markup`);
    if (i < seen.length - 1 && s.path !== m[i].path) out.push(`${path}: step ${i + 1} links ${s.path ?? "nothing"} on the page and ${m[i].path} in the markup`);
  });
  const last = m[m.length - 1];
  if (last && last.path !== path) out.push(`${path}: the markup's last step is ${last.path}, not this page`);
  return out;
}

/** One page's facts: robots, canonical path, its followed and nofollow site links. */
export function pageFacts(html) {
  const s = String(html ?? "");
  // Any attribute order; a googlebot directive counts as robots does.
  const metas = [...s.matchAll(/<meta\b[^>]*>/gi)].map((m) => m[0]).filter((t) => /^(robots|googlebot)$/i.test(attr(t, "name") ?? ""));
  const robots = metas.length ? metas.map((t) => attr(t, "content") ?? "").join(", ") : null;
  const canonTag = [...s.matchAll(/<link\b[^>]*>/gi)].map((m) => m[0]).find((t) => (attr(t, "rel") ?? "").toLowerCase() === "canonical");
  const canonicalHref = canonTag ? attr(canonTag, "href") : null;
  const followed = new Set();
  const nofollow = new Set();
  /** Company and posting links whose last segment holds a dot and no trailing slash: the host 404s those (SEO-030, publicHref). */
  const dottedBare = new Set();
  for (const m of bodyOf(s).matchAll(/<a\b[^>]*>/gi)) {
    const p = sitePath(attr(m[0], "href"));
    if (!p) continue;
    const rel = (attr(m[0], "rel") ?? "").toLowerCase();
    const isNofollow = rel.split(/\s+/).includes("nofollow");
    (isNofollow ? nofollow : followed).add(p);
    const raw = decodeEntities(attr(m[0], "href") ?? "").replace(/[?#].*$/, "");
    if (!isNofollow && /^\/jobs\/(?:company|posting)\//.test(p) && /\.[^/]*$/.test(raw)) dottedBare.add(p);
  }
  return { robots, canonical: canonicalHref ? sitePath(canonicalHref) : null, followed, nofollow, dottedBare };
}

/** Indexable: no noindex, and no canonical naming another page. */
export const isIndexed = (path, f) => !!f && !/\b(?:noindex|none)\b/i.test(f.robots ?? "") && (!f.canonical || f.canonical === path);

/**
 * The walk. `pages`: Map(path -> pageFacts); `sitemap`: the paths it submits.
 * Returns the depth of every reachable indexed page, and the problems.
 */
export function crawlGraph({ pages, sitemap, home = "/", maxDepth = MAX_DEPTH, linkCeiling = LINK_CEILING }) {
  const indexed = (p) => isIndexed(p, pages.get(p));
  const depth = new Map();
  if (pages.has(home)) depth.set(home, 0);
  const queue = pages.has(home) ? [home] : [];
  while (queue.length) {
    const at = queue.shift();
    if (!indexed(at)) continue;
    for (const to of pages.get(at).followed) {
      if (depth.has(to) || !pages.has(to)) continue;
      depth.set(to, depth.get(at) + 1);
      queue.push(to);
    }
  }
  const inlinks = new Map();
  for (const [from, f] of pages) {
    if (!indexed(from)) continue;
    for (const to of f.followed) {
      if (to === from) continue;
      if (!inlinks.has(to)) inlinks.set(to, new Set());
      inlinks.get(to).add(from);
    }
  }
  const sm = [...new Set(sitemap)];
  const unwritten = sm.filter((p) => !pages.has(p));
  const sitemapNoindex = sm.filter((p) => pages.has(p) && !indexed(p));
  const orphans = sm.filter((p) => p !== home && pages.has(p) && !(inlinks.get(p)?.size));
  const unreachable = sm.filter((p) => pages.has(p) && !depth.has(p));
  const tooDeep = sm.filter((p) => depth.has(p) && depth.get(p) > maxDepth).map((p) => ({ path: p, depth: depth.get(p) }));
  const toNoindex = [];
  const toUnwritten = [];
  /** Followed links to a page whose canonical names another: allowed (the page exists for people), counted. */
  const toCanonicalised = [];
  const linkHeavy = [];
  const toDottedBare = [];
  for (const [from, f] of pages) {
    if (!indexed(from)) continue;
    for (const to of f.dottedBare ?? []) toDottedBare.push({ from, to });
    if (f.followed.size > (isDirectoryPath(from) ? DIRECTORY_LINK_CEILING : linkCeiling)) linkHeavy.push({ path: from, links: f.followed.size });
    for (const to of f.followed) {
      if (!pages.has(to)) toUnwritten.push({ from, to });
      else if (/\b(?:noindex|none)\b/i.test(pages.get(to).robots ?? "")) toNoindex.push({ from, to });
      else if (!indexed(to)) toCanonicalised.push({ from, to });
    }
  }
  const histogram = {};
  for (const p of sm) {
    const d = depth.has(p) ? String(depth.get(p)) : "unreached";
    histogram[d] = (histogram[d] ?? 0) + 1;
  }
  const maxSeen = Math.max(0, ...sm.filter((p) => depth.has(p)).map((p) => depth.get(p)));
  return { depth, inlinks, histogram, maxDepth: maxSeen, sitemapCount: sm.length, unwritten, sitemapNoindex, orphans, unreachable, tooDeep, toNoindex, toUnwritten, toCanonicalised, toDottedBare, linkHeavy };
}

/** Every page a bake wrote under `dist` (the <path>.html layout, and "/" from index.html), and its sitemap's paths. */
export function readBake(dist, { withHtml = false } = {}) {
  const pages = new Map();
  const html = new Map();
  const xmlAt = join(dist, "sitemap.xml");
  const xml = existsSync(xmlAt) ? readFileSync(xmlAt, "utf8") : "";
  const sitemap = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => sitePath(m[1].trim())).filter(Boolean);
  // Only the sitemap's pages' text is kept (their trails are judged); every page's links are.
  const keep = new Set(sitemap);
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const full = join(dir, name);
      const st = statSync(full);
      if (st.isDirectory()) { walk(full); continue; }
      if (!name.endsWith(".html")) continue;
      const rel = relative(dist, full).split(sep).join("/");
      // <path>/index.html is the same file as <path>.html; "/" is the root index.
      if (rel !== "index.html" && rel.endsWith("/index.html")) continue;
      const path = rel === "index.html" ? "/" : `/${rel.slice(0, -5)}`;
      const text = readFileSync(full, "utf8");
      pages.set(path, pageFacts(text));
      if (withHtml && keep.has(path)) html.set(path, text);
    }
  };
  walk(dist);
  return { pages, sitemap, html };
}

/**
 * THE APP'S EMPLOYER LINKS (get-found round 11). The bake publishes
 * /landers.json (board token -> the employer page the app links, or null for
 * the live board filtered to it; src/lib/seo/lander-manifest.ts), and every
 * posting page's "All open roles at X" link takes the same answer. Before
 * round 11 that answer was decided before the company pages' robots, and it
 * named noindex company pages. Each non-null entry must be a page the bake
 * wrote and indexed (no noindex, no canonical naming another page).
 */
export function manifestProblems(manifest, pages) {
  const out = [];
  if (!manifest || typeof manifest !== "object" || Array.isArray(manifest)) return out;
  for (const [token, href] of Object.entries(manifest)) {
    if (href === null) continue;
    const p = typeof href === "string" ? sitePath(href) : null;
    if (!p) out.push({ token, href, why: "is not an address on this site" });
    else if (!pages.has(p)) out.push({ token, href, why: "which the bake did not write" });
    else if (!isIndexed(p, pages.get(p))) out.push({ token, href, why: /\b(?:noindex|none)\b/i.test(pages.get(p).robots ?? "") ? "which is noindex" : "whose canonical names another page" });
  }
  return out;
}

/**
 * THE DIRECTORY LISTS EVERY INDEXED COMPANY PAGE (get-found round 13; letter
 * pages, round 14). The growth tier (prerender-pages.mjs LANDER_GROWTH_MAX)
 * can index more company pages than any one page links, so /companies lists
 * every one while they fit and, past that, links each letter's page
 * (/companies/<letter>), which lists every company filed under it. Every
 * sitemap company page must be a followed link on /companies or on a letter
 * page that is indexed and that /companies links; /companies must be indexed
 * when any company page is; every sitemap letter page must be linked from
 * /companies and list at least LETTER_PAGE_MIN company pages (no thin letter
 * page). Returns the paths that break a rule: a company page no directory
 * lists, "/companies", or a letter page.
 */
export function directoryProblems(pages, sitemap) {
  const sm = [...new Set(sitemap)];
  const companies = sm.filter((p) => p.startsWith("/jobs/company/"));
  const letterPages = sm.filter((p) => COMPANY_LETTER_PAGE.test(p));
  if (!companies.length && !letterPages.length) return [];
  const dir = pages.get("/companies");
  if (!dir || !isIndexed("/companies", dir)) return ["/companies"];
  const listed = new Set(dir.followed);
  const badLetters = [];
  for (const p of new Set([...letterPages, ...[...dir.followed].filter((x) => COMPANY_LETTER_PAGE.test(x))])) {
    const f = pages.get(p);
    if (!f || !isIndexed(p, f)) continue;
    const rows = [...f.followed].filter((x) => x.startsWith("/jobs/company/"));
    if (!dir.followed.has(p) || rows.length < LETTER_PAGE_MIN) { badLetters.push(p); continue; }
    for (const x of rows) listed.add(x);
  }
  return [...badLetters.sort(), ...companies.filter((p) => !listed.has(p))];
}

/** The guard's verdict over a bake: the walk, the breadcrumb problems, and one list of failures. */
/**
 * A STATIC FILE IS NOT A MISSING PAGE (get-found round 15). The data studies
 * link their free CSVs (/data/pay-transparency-2026-12.csv); the bake writes
 * no page there because the file is in public/, which the build copies into
 * dist. A link to a non-HTML file counts as written when dist or public/
 * holds that file; one that neither holds is still a failure.
 */
const PUBLIC_DIR = (() => {
  try { return resolve(fileURLToPath(new URL(".", import.meta.url)), "..", "public"); } catch { return resolve(process.cwd(), "public"); }
})();
export const staticFileExists = (path, dist, publicDir = PUBLIC_DIR) => {
  const p = String(path ?? "");
  if (!/^\/[^?#]*\.[a-z0-9]{1,8}$/i.test(p) || /\.html?$/i.test(p) || p.includes("..")) return false;
  let rel;
  try { rel = decodeURIComponent(p.slice(1)); } catch { return false; }
  // A file, never a folder: a dotted company token's folder exists when a
  // deeper page was written under it (review L1).
  const isFile = (f) => !!statSync(f, { throwIfNoEntry: false })?.isFile();
  return isFile(join(dist, rel)) || (!!publicDir && isFile(join(publicDir, rel)));
};

export function judgeBake(dist, opts = {}) {
  const { pages, sitemap, html } = readBake(dist, { withHtml: true });
  const g0 = crawlGraph({ pages, sitemap, ...opts });
  const g = { ...g0, toUnwritten: g0.toUnwritten.filter((x) => !staticFileExists(x.to, dist, opts.publicDir)) };
  const trails = [];
  for (const p of sitemap) if (html.has(p)) trails.push(...trailProblems(p, html.get(p)));
  const manifestAt = join(dist, "landers.json");
  let manifest = null;
  const manifestBad = [];
  if (!existsSync(manifestAt)) {
    // A bake that wrote company pages always writes the app's answer too.
    if (sitemap.some((p) => p.startsWith("/jobs/company/")) || [...pages.keys()].some((p) => p.startsWith("/jobs/company/"))) manifestBad.push({ token: "(none)", href: "/landers.json", why: "is missing, though the bake wrote company pages" });
  } else {
    try { manifest = JSON.parse(readFileSync(manifestAt, "utf8")); } catch { manifestBad.push({ token: "(all)", href: "/landers.json", why: "does not parse" }); }
  }
  manifestBad.push(...manifestProblems(manifest, pages));
  const offDirectory = directoryProblems(pages, sitemap);
  const failures = [
    ...g.unwritten.map((p) => `sitemap names ${p}, which the bake did not write`),
    ...g.sitemapNoindex.map((p) => `sitemap names ${p}, which is not indexable`),
    ...g.orphans.map((p) => `${p} is an orphan: no indexed page links it`),
    ...g.unreachable.filter((p) => !g.orphans.includes(p)).map((p) => `${p} cannot be reached from / through indexed pages`),
    ...g.tooDeep.map((x) => `${x.path} is ${x.depth} clicks from /`),
    ...g.toNoindex.map((x) => `${x.from} links ${x.to}, which is noindex`),
    // No baked file: the host answers the address with the noindex fallback (round 2's worker).
    ...g.toUnwritten.map((x) => `${x.from} links ${x.to}, which the bake did not write (a noindex fallback)`),
    ...g.toDottedBare.map((x) => `${x.from} links ${x.to} without its trailing slash, which the host answers 404`),
    ...g.linkHeavy.map((x) => `${x.path} carries ${x.links} followed links (ceiling ${isDirectoryPath(x.path) ? DIRECTORY_LINK_CEILING : opts.linkCeiling ?? LINK_CEILING})`),
    ...trails,
    ...manifestBad.map((x) => (x.href === "/landers.json" ? `/landers.json ${x.why}` : `/landers.json names ${x.href} for ${x.token}, ${x.why}`)),
    ...offDirectory.map((p) => (p === "/companies" ? "company pages are indexed and /companies is not written or not indexed" : COMPANY_LETTER_PAGE.test(p) ? `${p} is an indexed letter page /companies does not link, or it lists fewer than ${LETTER_PAGE_MIN} company pages` : `${p} is indexed and neither /companies nor an indexed letter page it links lists it`)),
  ];
  return { ...g, pagesWritten: pages.size, trails, manifestBad, offDirectory, failures };
}

/** One line for a bake log. */
export function summaryLine(v) {
  const hist = Object.entries(v.histogram).sort(([a], [b]) => (a === "unreached" ? 1 : b === "unreached" ? -1 : Number(a) - Number(b))).map(([d, n]) => `${d}:${n}`).join(" ");
  return `crawl graph: ${v.sitemapCount} sitemap URLs, depth ${hist} (deepest ${v.maxDepth}, ceiling ${MAX_DEPTH}); ${v.orphans.length} orphan(s), ${v.unreachable.length} unreachable, ${v.toNoindex.length} indexed->noindex link(s), ${v.toUnwritten.length} link(s) to unwritten paths, ${v.trails.length} breadcrumb mismatch(es), ${v.linkHeavy.length} page(s) over the link ceiling, ${(v.manifestBad ?? []).length} /landers.json employer link(s) to a page not indexed, ${(v.offDirectory ?? []).length} indexed company or letter page(s) the companies index does not hold`;
}

// CLI: node scripts/crawl-graph-guard.mjs <dist> [--json]; exit 1 on any failure.
if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const dist = process.argv[2] ?? "dist";
  const v = judgeBake(dist);
  if (process.argv.includes("--json")) {
    console.log(JSON.stringify({ histogram: v.histogram, maxDepth: v.maxDepth, sitemapCount: v.sitemapCount, pagesWritten: v.pagesWritten, orphans: v.orphans, unreachable: v.unreachable, tooDeep: v.tooDeep, toNoindex: v.toNoindex, toUnwritten: v.toUnwritten.slice(0, 200), toUnwrittenCount: v.toUnwritten.length, trails: v.trails, linkHeavy: v.linkHeavy, manifestBad: v.manifestBad, failures: v.failures.length }, null, 1));
  } else {
    console.log(summaryLine(v));
    for (const f of v.failures.slice(0, 80)) console.log(`  ${f}`);
    if (v.failures.length > 80) console.log(`  … ${v.failures.length - 80} more`);
  }
  process.exit(v.failures.length ? 1 : 0);
}
