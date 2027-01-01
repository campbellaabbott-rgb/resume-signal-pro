# shellcheck shell=bash
# ── 99zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz-seogeo0101r54. MACHINE-READABLE FACTS SAY WHAT THE PAGE SAYS
# (SEO + GEO round 54, scripts/machine-facts.mjs).
#
# THE CLAIMS, one line each:
#   SG54-1  each index page (Ghost Job Index, Weekly Hiring Trends,
#           Entry-Level Index) serves /data/<page>/facts.json, the page links
#           it, its Dataset names it as a DataDownload, and every heading,
#           figure, table cell, method note, citation and source sentence in
#           the file is printed on the served page (factsProblems);
#   SG54-2  on the served index pages, /, /pay-transparency, one guide and the
#           research page, every JSON-LD date, number, FAQ answer and
#           breadcrumb name is the page's own text (jsonLdProblems). A FAIL on
#           the trends or pay coverage, or on a guide's or the research page's
#           datePublished, means seo-geo-0101/r54/prerender-seo-r54.patch has
#           not landed yet.
#
# READ-ONLY: twelve public GETs, 3 s apart, with the probe budget header.
echo "== 99zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz-seogeo0101r54. machine-readable facts say what the page says =="

VSG54_DIR=/tmp/vd_sg54
rm -rf "$VSG54_DIR"; mkdir -p "$VSG54_DIR"
for VSG54_P in ghost-job-index hiring-trends entry-level-index data/ghost-job-index/facts.json data/hiring-trends/facts.json data/entry-level-index/facts.json pay-transparency guides/why-resumes-get-rejected research/ats-score-benchmarks jobs companies ""; do
  curl -s -m 60 -A "$UA" -H "x-rb-budget: probe" -o "$VSG54_DIR/p_$(echo "$VSG54_P" | tr '/' '_')" "$SITE/$VSG54_P"
  sleep 3
done
VSG54_DIR="$VSG54_DIR" node --input-type=module -e '
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
const M = await import(resolve("scripts/machine-facts.mjs"));
const dir = process.env.VSG54_DIR;
const read = (p) => { try { return readFileSync(join(dir, "p_" + p.replace(/^\//, "").replace(/\//g, "_")), "utf8"); } catch { return ""; } };
const bad1 = [];
let ok1 = 0;
for (const { path } of M.FACT_INDEXES) {
  const html = read(path), json = read(M.factsPathOf(path));
  if (!/<html/i.test(html)) { bad1.push(path + ": page unreadable"); continue; }
  if (!/^\s*\{/.test(json)) { bad1.push(M.factsPathOf(path) + ": not served as JSON (" + JSON.stringify(json.slice(0, 60)) + ")"); continue; }
  const ds = M.jsonLdBlocks(html).map((b) => b.data).find((d) => d && d["@type"] === "Dataset" && String(d["@id"] || "").endsWith(path + "#dataset"));
  const named = [].concat(ds?.distribution || []).some((x) => x && x.contentUrl === "https://resumebooster.work" + M.factsPathOf(path));
  const p = M.factsProblems(json, html, path);
  if (!named) p.push(path + ": its Dataset names no DataDownload at " + M.factsPathOf(path));
  if (p.length) bad1.push(...p); else ok1 += 1;
}
console.log(bad1.length ? "FAIL  SG54-1 " + bad1.slice(0, 6).join(" | ") : "PASS  SG54-1 " + ok1 + " index pages serve, link and name a facts.json whose every string is printed on the page");
const pages = ["/ghost-job-index", "/hiring-trends", "/entry-level-index", "/pay-transparency", "/guides/why-resumes-get-rejected", "/research/ats-score-benchmarks", "/jobs", "/companies", "/"];
const bad2 = [];
let read2 = 0;
for (const path of pages) {
  const html = read(path === "/" ? "" : path);
  if (!/<html/i.test(html)) continue;
  read2 += 1;
  bad2.push(...M.jsonLdProblems(html, { path }));
}
if (!read2) console.log("INFO  SG54-2 no page read");
else console.log(bad2.length ? "FAIL  SG54-2 " + bad2.length + " JSON-LD value(s) the page does not print: " + bad2.slice(0, 6).join(" | ") : "PASS  SG54-2 every JSON-LD date and number on " + read2 + " served pages is printed on its page");
'
