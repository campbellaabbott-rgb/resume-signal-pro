# shellcheck shell=bash
# ── 99zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz-seogeo0101r53. llms.txt AND llms-full.txt
# NEVER DRIFT FROM THE PAGES (SEO + GEO round 53, scripts/llms-facts.mjs).
#
# THE CLAIMS, one line each:
#   SG53-1  the served llms.txt and llms-full.txt each carry one "## Read at
#           bake" block, and llms.txt's sitemap line gives the served
#           sitemap.xml's own page count and company/posting counts;
#   SG53-2  every resumebooster.work page either served file names is in the
#           served sitemap.xml; every "Name (url), measured T UTC: text" line
#           is that served page's own meta description and dateModified; the
#           page counts equal the sitemap's, and the employer count the served
#           /companies page's (driftProblems, the build's own guard).
#
# READ-ONLY: eight public GETs, 3 s apart, with the probe budget header.
echo "== 99zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz-seogeo0101r53. llms.txt and llms-full.txt never drift from the pages =="

VSG53_DIR=/tmp/vd_sg53
rm -rf "$VSG53_DIR"; mkdir -p "$VSG53_DIR"
for VSG53_P in llms.txt llms-full.txt sitemap.xml companies ghost-job-index hiring-trends entry-level-index pay-transparency; do
  curl -s -m 60 -A "$UA" -H "x-rb-budget: probe" -o "$VSG53_DIR/$(echo "$VSG53_P" | tr '/' '_')" "$SITE/$VSG53_P"
  sleep 3
done
VSG53_DIR="$VSG53_DIR" node --input-type=module -e '
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
const F = await import(resolve("scripts/llms-facts.mjs"));
const dir = process.env.VSG53_DIR;
const read = (f) => { try { return readFileSync(join(dir, f), "utf8"); } catch { return ""; } };
const llms = read("llms.txt"), full = read("llms-full.txt"), sm = read("sitemap.xml");
if (!/^# Resume Booster/.test(llms) || !/<urlset/.test(sm)) {
  console.log("FAIL  SG53-1 llms.txt or sitemap.xml unreadable: " + JSON.stringify(llms.slice(0, 120)) + " / " + JSON.stringify(sm.slice(0, 120)));
  console.log("INFO  SG53-2 not judged: nothing to read");
  process.exit(0);
}
const st = F.sitemapStats(sm);
const n = (x) => Number(x).toLocaleString("en-US");
const heads = (t) => (t.match(/^## Read at bake/gm) || []).length;
const want = st ? `lists ${n(st.total)} pages` : null;
const parts = st ? `${n(st.companies)} company pages (the A–Z index included), ${n(st.postings)} posting pages` : null;
if (heads(llms) === 1 && heads(full) === 1 && want && llms.includes(want) && llms.includes(parts)) console.log(`PASS  SG53-1 both files carry one Read at bake block; llms.txt says the sitemap ${want} (${parts}), as sitemap.xml does`);
else console.log(`FAIL  SG53-1 Read at bake blocks: llms.txt ${heads(llms)}, llms-full.txt ${heads(full)}; want "${want}" and "${parts}" in llms.txt`);
const pages = {};
for (const p of ["/companies", ...F.INDEX_PAGES.map(([, p]) => p)]) { const h = read(p.slice(1).replace(/\//g, "_")); if (/<html/i.test(h)) pages[p] = h; }
const paths = F.sitemapPathsOf(sm);
const named = new Set([...F.namedPaths(llms), ...F.namedPaths(full)]);
const problems = F.driftProblems({ llms, llmsFull: full, pages, sitemapPaths: paths });
if (!named.size || !Object.keys(pages).length) console.log(`INFO  SG53-2 nothing to judge (${named.size} named pages, ${Object.keys(pages).length} pages read)`);
else if (problems.length) console.log(`FAIL  SG53-2 ${problems.length} drift(s): ${problems.slice(0, 6).join(" | ")}`);
else {
  const figs = [...(llms + "\n" + full).matchAll(/^- [^\n(]+ \(https:\/\/resumebooster\.work\/[^)\s]*\)(?:, measured [\d: -]+ UTC)?: /gm)].length;
  console.log(`PASS  SG53-2 ${named.size} named pages all in the sitemap (${paths.length}); page counts equal the sitemap counts; ${figs ? `${figs} figure lines equal their served pages` : "no figure lines served (INFO: nothing to hold to the pages)"}`);
}
'
