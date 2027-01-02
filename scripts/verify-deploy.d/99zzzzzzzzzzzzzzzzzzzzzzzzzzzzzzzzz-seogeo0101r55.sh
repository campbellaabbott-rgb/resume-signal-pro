# shellcheck shell=bash
# ── 99zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz-seogeo0101r55. CITABLE FIGURES: EVERY
# HEADLINE FIGURE HAS ITS OWN PERMALINK (SEO + GEO round 55,
# src/lib/citable-figures.ts).
#
# THE CLAIMS, one line each:
#   SG55-1  each served index page (/ghost-job-index, /entry-level-index,
#           /hiring-trends, /pay-transparency) whose figures were read at bake
#           carries every id INDEX_FIGURES names for it, on one element each
#           marked data-figure, with a visible link whose href and text are
#           "#<id>"; no id is on two elements;
#   SG55-2  each dated study section those pages serve (data-study /
#           data-laws) carries its headline figure ids, "<anchor>-<key>", each
#           with its visible link.
# Each line judges once ITS patch is in the checkout this run verifies
# (seo-geo-0101/r55/prerender-seo-r55.patch for SG55-1, studies-r55.patch for
# SG55-2): before that it says INFO and names the patch; after, a served page
# without its ids is a FAIL. A figure whose part the bake could not read (the
# re-check lag, the audit, a closure count, the work-mode share) is required
# only beside the sentence that carries it.
#
# READ-ONLY: four public GETs, 3 s apart, with the probe budget header.
echo "== 99zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz-seogeo0101r55. every headline figure has its own permalink =="

VSG55_DIR=/tmp/vd_sg55
rm -rf "$VSG55_DIR"; mkdir -p "$VSG55_DIR"
for VSG55_P in ghost-job-index entry-level-index hiring-trends pay-transparency; do
  curl -s -m 60 -A "$UA" -H "x-rb-budget: probe" -o "$VSG55_DIR/$VSG55_P" "$SITE/$VSG55_P"
  sleep 3
done
VSG55_DIR="$VSG55_DIR" node --input-type=module -e '
import { readFileSync } from "node:fs";
import { join } from "node:path";
const dir = process.env.VSG55_DIR;
const read = (f) => { try { return readFileSync(join(dir, f), "utf8"); } catch { return ""; } };
// The registry, read from the module the pages print it from (no second list here).
const mod = readFileSync("src/lib/citable-figures.ts", "utf8");
const block = (name) => mod.slice(mod.indexOf(`export const ${name} = {`), mod.indexOf("} as const", mod.indexOf(`export const ${name} = {`)));
const reg = Object.fromEntries([...block("INDEX_FIGURES").matchAll(/"([^"]+)":\s*\[([^\]]*)\]/g)].map((m) => [m[1], [...m[2].matchAll(/"([^"]+)"/g)].map((x) => x[1])]));
const study = Object.fromEntries([...block("STUDY_FIGURES").matchAll(/"([^"]+)":\s*\[([^\]]*)\]/g)].map((m) => [m[1], [...m[2].matchAll(/"([^"]+)"/g)].map((x) => x[1])]));
const figIds = (h) => [...h.matchAll(/<[a-z][^>]*\sdata-figure=""[^>]*>/gi)].map((m) => (/\sid="([^"]+)"/.exec(m[0]) || [])[1]).filter(Boolean);
const allIds = (h) => [...h.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
const linked = (h, id) => new RegExp(`<a href="#${id}" data-figure-link="${id}"[^>]*>#${id}</a>`).test(h);
const pages = Object.fromEntries(Object.keys(reg).map((p) => [p, read(p.slice(1))]));
const readable = Object.entries(pages).filter(([, h]) => /<html/i.test(h));
if (!readable.length) { console.log("FAIL  SG55-1 no index page answered"); console.log("FAIL  SG55-2 no index page answered"); process.exit(0); }
// SHIPPED OR NOT is read from the checkout this run verifies, never from the served page:
// once the patch is in the code, a served page without its ids is a FAIL, not a "not yet".
const src = (f) => { try { return readFileSync(f, "utf8"); } catch { return ""; } };
const bakeIn = /const figLink = \(id\) =>/.test(src("scripts/prerender-seo.mjs"));
const studiesIn = /studyFigureId\(anchor, "listing-age", "dated"\)/.test(src("src/lib/studies/listing-age-study.ts"));
// A figure the page prints only when its part was read: its id is required only beside its carrier.
const CARRIER = {
  "recheck-lag": (h) => /data-ghost-freshness=""/.test(h),
  "recheck-accuracy": (h) => /data-ghost-audit-lead=""/.test(h),
  // The young-record sentence (ghostIndex.closureRecordYoung, English in the bake) prints no count.
  "closure-events": (h) => /data-ghost-closure-text=""/.test(h) && !/fills in over the coming weeks/.test(h),
  "states-work-mode": (h) => /state a definitive work mode/.test(h),
};
if (!bakeIn) console.log(`INFO  SG55-1 not judged: the bake in this checkout has no figure ids yet (seo-geo-0101/r55/prerender-seo-r55.patch not merged); served pages carry ${readable.reduce((n, [, h]) => n + figIds(h).length, 0)} ids`);
else {
  const bad = [], ok = [];
  for (const [p, h] of readable) {
    // A build that could not read the board prints no tiles and no figure; that page is not judged.
    if (!/data-(ghost|entry|trends)-tiles=""|How much of the corpus states pay/.test(h)) { ok.push(`${p} unread (not judged)`); continue; }
    const ids = figIds(h), dup = allIds(h).filter((x, i, a) => a.indexOf(x) !== i);
    const need = reg[p].filter((k) => !CARRIER[k] || CARRIER[k](h));
    const missing = need.filter((k) => !ids.includes(k));
    const stray = ids.filter((k) => reg[p].includes(k) && !need.includes(k));
    const unlinked = ids.filter((k) => !linked(h, k));
    if (missing.length || unlinked.length || dup.length || stray.length) bad.push(`${p}: missing ${missing.join(",") || "none"}; unlinked ${unlinked.join(",") || "none"}; over no figure ${stray.join(",") || "none"}; duplicate ids ${[...new Set(dup)].join(",") || "none"}`);
    else ok.push(`${p} ${need.length}/${reg[p].length}${need.length < reg[p].length ? ` (not printed, part unread: ${reg[p].filter((k) => !need.includes(k)).join(",")})` : ""}`);
  }
  console.log(bad.length ? `FAIL  SG55-1 ${bad.join(" | ")}` : `PASS  SG55-1 every read index page carries its figure ids with their links (${ok.join("; ")})`);
}
if (!studiesIn) console.log("INFO  SG55-2 not judged: the study builders in this checkout have no figure ids yet (seo-geo-0101/r55/studies-r55.patch not merged)");
else {
  const sbad = [], sok = [];
  // The first key of each section always prints; the others where the edition stores them (an audit, a work-mode count).
  const KIND = { "/ghost-job-index": [["listing-age", /<section id="([^"]+)"[^>]*data-study="listing-age-/]], "/entry-level-index": [["entry-share", /<section id="([^"]+)"[^>]*data-study="entry-share-/]],
    "/pay-transparency": [["pay-transparency", /<section id="([^"]+)"[^>]*data-study="\d{4}-\d{2}"/], ["pay-laws", /<section id="([^"]+)"[^>]*data-laws="/], ["pay-by-place", /<div id="([^"]+)" data-place="/]] };
  for (const [p, kinds] of Object.entries(KIND)) {
    const h = pages[p] || "";
    for (const [kind, re] of kinds) {
      const m = re.exec(h);
      // The place split prints only once a place reading is stored; every other section has a stored edition.
      if (!m) { if (kind === "pay-by-place") sok.push(`${p} ${kind}: no reading stored`); else sbad.push(`${p} ${kind}: section not served`); continue; }
      const first = `${m[1]}-${study[kind][0]}`;
      const needFirst = kind !== "pay-by-place" || /data-place="[^"]*"[\s\S]{0,4000}?<p id="/.test(h);
      if (needFirst && (!figIds(h).includes(first) || !linked(h, first))) sbad.push(`${p} ${kind}: ${first} missing or unlinked`);
      else sok.push(`${p} ${kind} ${study[kind].map((k) => `${m[1]}-${k}`).filter((id) => figIds(h).includes(id)).length}`);
    }
  }
  console.log(sbad.length ? `FAIL  SG55-2 ${sbad.join(" | ")}` : `PASS  SG55-2 the study sections carry their figure ids with their links (${sok.join("; ")})`);
}
'
