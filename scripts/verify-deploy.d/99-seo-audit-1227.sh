# shellcheck shell=bash
# ── 99-seo-audit-1227. THE SEO AUDIT OF 2026-12-27 (branch fix/1227-seo-audit),
# judged on the documents a crawler is served. A FRONTEND + PRERENDER deploy:
# no migration and no edge function. Sourced by scripts/verify-deploy.sh;
# $SITE and $UA are in scope. The register is docs/seo-audit-2026-12-27.md.
#
# THE CLAIMS (the register's ids):
#   T1 (TITLE-1)  /explore's <title> is the 56-character one, and no page in a
#                 sample of the sitemap's non-job pages has a title over 68.
#   L1 (LOC-1)    the translated country pages name their own country in
#                 og:locale: /pt/padroes-cv/portugal pt_PT,
#                 /fr/normes-cv/belgique fr_BE, /de/lebenslauf-standards/schweiz
#                 de_CH, /nl/cv-normen/belgie nl_BE; /pt/padroes-cv/brasil
#                 keeps pt_BR (the positive control).
#   C1 (CRUMB-1)  every /vs/ page in the sitemap, /industries and /guides carry
#                 one BreadcrumbList from Home to themselves and a visible
#                 Home link above the heading.
#   I1 (FALLBACK-1, INFO only) what an unknown address and /analytics serve:
#                 status, robots and canonical. The noindex for those is the
#                 fix/1227-private-noindex branch's, and the 200 is the host's,
#                 so this line reports and never fails.
#
# Read-only: GETs of /sitemap.xml and the pages named above, at most one a
# second, one reader. A 429 or a challenge page stops the section.
echo "== 99-seo-audit-1227. the SEO audit of 2026-12-27: title lengths, country og:locale, comparison and index trails, the fallback's head =="

SITE="$SITE" UA="$UA" VD991227_PACE_MS="${VD991227_PACE_MS:-1000}" node --input-type=module -e '
const SITE = process.env.SITE || "https://resumebooster.work", UA = process.env.UA || "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)";
const out = (lvl, id, msg) => console.log(`${lvl.padEnd(5)} ${id} ${msg}`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let stopped = false;
const get = async (p) => {
  if (stopped) return { status: 0, text: "" };
  await sleep(Number(process.env.VD991227_PACE_MS) || 1000);
  try {
    const r = await fetch(p.startsWith("http") ? p : SITE + p, { headers: { "user-agent": UA } });
    const text = await r.text();
    if (r.status === 429 || /<title>Just a moment/i.test(text)) { stopped = true; out("FAIL", "99-1227", `${p} answered ${r.status === 429 ? "429" : "a challenge page"}; the section stopped reading`); return { status: 0, text: "" }; }
    return { status: r.status, text };
  } catch { return { status: 0, text: "" }; }
};
const html = async (p) => (await get(p)).text;
const decode = (s) => String(s).replace(/&amp;/g, "&").replace(/&#39;/g, "\x27").replace(/&quot;/g, "\"").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
const titleOf = (h) => decode((/<title>([^<]*)<\/title>/.exec(h) || [])[1] ?? "");
const ogLocale = (h) => (/<meta property="og:locale" content="([^"]*)"/.exec(h) || [])[1] ?? "";
const robots = (h) => (/<meta name="robots" content="([^"]*)"/.exec(h) || [])[1] ?? "";
const canon = (h) => (/<link rel="canonical" href="([^"]*)"/.exec(h) || [])[1] ?? "";
const prerendered = (h) => /name="x-prerendered"/.test(h);
const ld = (h) => [...String(h).matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)].flatMap((m) => { try { const j = JSON.parse(m[1]); return Array.isArray(j) ? j : [j]; } catch { return []; } });
const body = (h) => { const i = String(h).indexOf("<body"); return i < 0 ? String(h) : String(h).slice(i); };

const sitemapXml = await html("/sitemap.xml");
const locs = [...sitemapXml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].trim().replace(/^https?:\/\/[^/]+/, "").replace(/\/$/, "") || "/");
if (!locs.length) out("FAIL", "99-1227", "the sitemap could not be read; T1 and C1 below would judge nothing");

// T1: /explore, and a sample of non-job pages, keep a title of 68 or fewer.
{
  const ex = await html("/explore");
  const t = titleOf(ex);
  if (!prerendered(ex)) out("FAIL", "T1", `/explore served no prerendered page (title "${t.slice(0, 70)}")`);
  else out(t === "Explore Every Field on the Board — Live Counts and Roles" ? "PASS" : "FAIL", "T1", `/explore title (${t.length} chars): "${t}"`);
  const pool = locs.filter((p) => !p.startsWith("/jobs/"));
  const step = Math.max(1, Math.floor(pool.length / 30));
  const sample = pool.filter((_, i) => i % step === 0).slice(0, 30);
  const long = []; let read = 0;
  for (const p of sample) {
    const h = await html(p);
    if (!prerendered(h)) continue;
    read++;
    const tt = titleOf(h);
    if (tt.length > 68) long.push(`${p} (${tt.length}: "${tt.slice(0, 50)}…")`);
  }
  if (!read) out("INFO", "T1b", "no sampled non-job sitemap page could be read");
  else out(long.length ? "FAIL" : "PASS", "T1b", long.length ? `${long.length} of ${read} sampled page(s) have a title over 68: ${long.slice(0, 5).join("; ")}` : `${read} sampled non-job sitemap page(s), every title 68 characters or fewer`);
}

// L1: og:locale names the country of a translated country page.
{
  const want = { "/pt/padroes-cv/brasil": "pt_BR", "/pt/padroes-cv/portugal": "pt_PT", "/fr/normes-cv/belgique": "fr_BE", "/de/lebenslauf-standards/schweiz": "de_CH", "/nl/cv-normen/belgie": "nl_BE" };
  const bad = []; let read = 0;
  for (const [p, loc] of Object.entries(want)) {
    const h = await html(p);
    if (!prerendered(h)) { bad.push(`${p} served no prerendered page`); continue; }
    read++;
    if (ogLocale(h) !== loc) bad.push(`${p} og:locale ${ogLocale(h) || "(none)"}, want ${loc}`);
  }
  out(bad.length ? "FAIL" : "PASS", "L1", bad.length ? bad.join("; ") : `${read} translated country pages name their own country in og:locale (pt_BR, pt_PT, fr_BE, de_CH, nl_BE)`);
}

// C1: the comparison pages, /industries and /guides carry a Home trail.
{
  const paths = [...locs.filter((p) => p.startsWith("/vs/")), "/industries", "/guides"];
  const bad = []; let read = 0;
  for (const p of paths) {
    const h = await html(p);
    if (!prerendered(h)) { bad.push(`${p} served no prerendered page`); continue; }
    read++;
    const crumbs = ld(h).filter((b) => b && b["@type"] === "BreadcrumbList");
    const items = crumbs.length === 1 && Array.isArray(crumbs[0].itemListElement) ? crumbs[0].itemListElement.map((x) => x && x.item) : [];
    if (crumbs.length !== 1) bad.push(`${p} carries ${crumbs.length} BreadcrumbList`);
    else if (items.join(" ") !== `${SITE}/ ${SITE}${p}`) bad.push(`${p} trail ${items.join(" > ")}`);
    else if (!/<nav class="text-xs text-muted-foreground mb-4"><a href="\/"[^>]*>Home<\/a>/.test(body(h))) bad.push(`${p} shows no Home trail`);
  }
  if (!read) out("FAIL", "C1", "none of the comparison pages, /industries or /guides could be read");
  else out(bad.length ? "FAIL" : "PASS", "C1", bad.length ? bad.slice(0, 6).join("; ") : `${read} page(s) (${paths.length - 2} comparison, /industries, /guides) carry one Home trail, shown and marked up`);
}

// I1: what the fallback serves (reported, never judged here).
for (const p of ["/this-address-does-not-exist-1227", "/analytics"]) {
  const r = await get(p);
  if (!r.status) continue;
  out("INFO", "I1", `${p}: ${r.status}, robots "${robots(r.text) || "(none)"}", canonical ${canon(r.text) || "(none)"}, title "${titleOf(r.text).slice(0, 50)}" (FALLBACK-1: the noindex is fix/1227-private-noindex, the status the host)`);
}
'
