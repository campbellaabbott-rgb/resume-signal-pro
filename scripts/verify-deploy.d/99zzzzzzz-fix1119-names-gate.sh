# shellcheck shell=bash
# ── 99zzzzzzz-fix1119-names-gate. THE BUG RECONCILE OF 2026-11-19, LANE
# NAMES-GATE (branch fix/1119-names-gate): S14X-060, owner decision 7 of
# 2026-11-21 (print no employer on the cards of a board named by a file path
# now; the jobs build renames those boards in the catalogue). No function and
# no migration: the name gate (scripts/prerender-names.mjs) runs in the bake
# and, through src/lib/listing/employer.ts, in the board's chunks, so the
# site's publish (its build bakes the pages) carries the whole change.
#
# Named 99zzzzzzz-fix1119-* as the reconcile's sections are: it sorts after
# every 99zzzzzz-* file in byte order and under a locale that ignores the dash.
#
# THE STAGE, read, never assumed: the published bake's date (builtAt in
# /prerender-ledger.json; the build bakes the pages, so it is the bundle's
# date too) against the day this file reached origin/main (git log
# --first-parent). A bake dated after that day is a publish that carries the
# lane. Before it, a missing rule is INFO ("not yet published"); after it, a
# FAIL. A bundle holding the rule is PASS whatever the dates say.
#
# THE CLAIMS, one line each:
#   NG0  this checkout's gate holds the path rule (its two patterns, read from
#        the code lines that declare them) and the fixture of the 16 boards.
#   NG1  the name gate the board loads (the chunk, among the entry, the Jobs
#        chunk and every chunk it imports, that holds the gate's refusals)
#        holds the path rule: both patterns, as this checkout declares them.
#   NG2  no /jobs/company page in the live sitemap is titled or named by a
#        file path: every page's name in the published ledger is judged by the
#        path rule, the page of any of the fixture's 26 path boards that the
#        sitemap lists has its title read, and three pages' titles are read
#        against their ledger names (the control that the ledger's name is the
#        title's). Judged at every stage: no such page is in the sitemap today.
#        A page the site answers with its bot check is unread, never judged,
#        and the reader is never changed to get past it.
#   NG3  INFO: sitemap posting pages whose ledger employer is a file path.
#   NG4  INFO: open roles on the 16 boards, and on any other live board the
#        path rule now refuses, from get_job_board_facets: the cards that now
#        print no employer until the jobs build renames the boards.
#
# NOT PROVABLE FROM OUTSIDE, so proved in the suite: a card, pane or sheet of
# one of these boards prints no employer
# (src/test/a-file-path-is-never-printed-as-an-employer.test.ts, through
# listingEmployer), and every real name with a colon or a slash in the 45,125
# board corpus still prints (the same test's pass list).
#
# READ-ONLY. GETs of the homepage, its entry, the Jobs chunk and the chunks it
# imports, /sitemap.xml (and its children when it is an index),
# /prerender-ledger.json, at most 29 company pages, and an anon GET of
# get_job_board_facets; a git log and reads of this checkout's files. Nothing
# is posted, written or mailed.
echo "== 99zzzzzzz-fix1119-names-gate. reconcile lane names-gate: a board named by a file path prints no employer, and no company page is titled by one =="

SITE="$SITE" UA="$UA" B="$B" K="$K" node --input-type=module -e '
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
const { SITE, UA, B, K } = process.env;
const out = (lvl, id, msg) => console.log(`${lvl.padEnd(5)} ${id} ${msg}`);
const get = async (url, headers = {}, ms = 60000) => {
  try { const r = await fetch(url, { headers: { "user-agent": UA || "Mozilla/5.0", ...headers }, signal: AbortSignal.timeout(ms) }); return { status: r.status, text: await r.text() }; }
  catch (e) { return { status: 0, text: "", err: String(e && e.message || e) }; }
};
const json = (t) => { try { return JSON.parse(t); } catch { return null; } };
const decode = (s) => String(s).replace(/&amp;/g, "&").replace(/&#39;|&#x27;/g, "\x27").replace(/&quot;/g, "\"").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
const titleOf = (h) => decode(((/<title[^>]*>([^<]*)<\/title>/i.exec(String(h)) || [])[1] || "").trim());

// NG0: the gate in this checkout, its path rule as the code declares it, and the fixture.
let gate = null, src = "", fx = null;
try { gate = await import(pathToFileURL(process.cwd() + "/scripts/prerender-names.mjs").href); } catch {}
try { src = readFileSync("scripts/prerender-names.mjs", "utf8"); } catch {}
try { fx = JSON.parse(readFileSync("src/test/fixtures/path-named-boards-2026-11-18.json", "utf8")); } catch {}
const declared = (name) => { const m = new RegExp("^const " + name + " = (/.+/[a-z]*);$", "m").exec(src); return m ? m[1] : null; };
const LITS = ["PATH_START", "HOME_FOLDER_PATH"].map((n) => ({ n, lit: declared(n) }));
const RES = LITS.filter((l) => l.lit).map((l) => { const i = l.lit.lastIndexOf("/"); return new RegExp(l.lit.slice(1, i), l.lit.slice(i + 1)); });
const pathShaped = (name) => { const n = String(name ?? "").replace(/\s+/g, " ").trim(); return RES.some((re) => re.test(n)); };
const FX_BOARDS = fx && Array.isArray(fx.boards) ? fx.boards : [];
const FX_ALL = FX_BOARDS.concat(fx && Array.isArray(fx.catalogue) ? fx.catalogue : []);
const tokenOf = (board) => String(board).slice(String(board).indexOf(":") + 1);
if (!gate || typeof gate.unpublishableNameReason !== "function" || LITS.some((l) => !l.lit) || FX_BOARDS.length !== 16) {
  out("FAIL", "NG0", `this checkout carries no path rule to judge by (gate ${gate ? "loaded" : "not loaded"}; ${LITS.map((l) => l.n + " " + (l.lit ? "declared" : "missing")).join(", ")}; fixture boards ${FX_BOARDS.length} of 16)`);
  process.exit(0);
}
const wrongFx = FX_ALL.filter((b) => gate.unpublishableNameReason(b.name) !== "file name" || !pathShaped(b.name));
if (wrongFx.length) out("FAIL", "NG0", `the checkout\x27s gate does not refuse ${wrongFx.length} of the fixture\x27s ${FX_ALL.length} path names as a file name: ${wrongFx.slice(0, 3).map((b) => JSON.stringify(b.name)).join(", ")}`);
else out("PASS", "NG0", `the checkout\x27s gate declares the path rule (${LITS.map((l) => l.n + " " + l.lit).join(", ")}) and refuses all ${FX_ALL.length} path names of its fixture as a file name`);

// THE STAGE.
const led = await get(SITE + "/prerender-ledger.json", {}, 90000);
const ledger = led.status === 200 ? json(led.text) : null;
const builtAt = ledger && typeof ledger.builtAt === "string" ? ledger.builtAt : null;
let merged = "";
try { merged = execFileSync("git", ["log", "--first-parent", "-1", "--format=%cs", "origin/main", "--", "scripts/verify-deploy.d/99zzzzzzz-fix1119-names-gate.sh"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim(); } catch {}
const published = !!(builtAt && merged && builtAt > merged);
const stage = `bake ${builtAt || "unread (ledger HTTP " + led.status + ")"}, this lane on origin/main ${merged || "not yet"}`;

// NG1: the gate the board loads holds the path rule.
{
  const home = await get(SITE + "/");
  const entryPath = (/\/assets\/index-[A-Za-z0-9_-]+\.js/.exec(home.text) || [])[0];
  const entry = entryPath ? await get(SITE + entryPath) : { status: 0, text: "" };
  const jobsName = (/assets\/(Jobs-[A-Za-z0-9_-]+\.js)/.exec(entry.text) || [])[1];
  const chunks = [{ name: entryPath || "entry", text: entry.text }];
  if (jobsName) {
    const jobs = await get(SITE + "/assets/" + jobsName);
    chunks.push({ name: jobsName, text: jobs.text });
    const imports = [...new Set([...jobs.text.matchAll(/(?:from|import)"\.\/([A-Za-z0-9_-]+\.js)"/g)].map((m) => m[1]))].filter((c) => !/^index-/.test(c));
    for (const c of imports) chunks.push({ name: c, text: (await get(SITE + "/assets/" + c)).text });
  }
  const gateChunks = chunks.filter((c) => c.text.includes("\"careers site address\"") && c.text.includes("\"file name\""));
  if (!entry.text || !jobsName) out("FAIL", "NG1", `the homepage names no entry or the entry no Jobs chunk (${entryPath || "no entry"}, ${jobsName || "no Jobs chunk"}): the board\x27s gate cannot be found`);
  else if (!gateChunks.length) out("FAIL", "NG1", `none of the ${chunks.length} chunks the board loads (the entry, ${jobsName} and its imports) holds the name gate\x27s refusals: the layout moved, so the rule cannot be judged`);
  else {
    const have = (c) => LITS.every((l) => c.text.includes(l.lit));
    const hit = gateChunks.find(have);
    if (hit) out("PASS", "NG1", `the name gate the board loads (${hit.name}) holds the path rule, both patterns as this checkout declares them: a board named by a file path prints no employer (${stage})`);
    else if (published) out("FAIL", "NG1", `the publish baked ${builtAt} came after this lane reached origin/main (${merged}), and the board\x27s name gate (${gateChunks.map((c) => c.name).join(", ")}) holds no path rule: its cards print a file path as the employer`);
    else out("INFO", "NG1", `not yet published: the board\x27s name gate (${gateChunks.map((c) => c.name).join(", ")}) holds no path rule (${stage})`);
  }
}

// NG2: no company page in the sitemap is titled or named by a file path.
const smap = await get(SITE + "/sitemap.xml", {}, 90000);
let locs = [...smap.text.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => decode(m[1].trim()));
if (/<sitemapindex/.test(smap.text)) {
  const kids = locs.slice(0, 50); locs = [];
  for (const u of kids) locs.push(...[...(await get(u, {}, 90000)).text.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => decode(m[1].trim())));
}
const pathOf = (u) => { try { return decodeURIComponent(new URL(u).pathname).replace(/\/$/, ""); } catch { return ""; } };
const companyPaths = [...new Set(locs.map(pathOf).filter((p) => p.startsWith("/jobs/company/")))];
const postingPaths = [...new Set(locs.map(pathOf).filter((p) => p.startsWith("/jobs/posting/")))];
{
  const companies = ledger && ledger.companies && typeof ledger.companies === "object" ? ledger.companies : null;
  if (!companyPaths.length) out("INFO", "NG2", `the sitemap (HTTP ${smap.status}) lists no /jobs/company page: nothing to judge`);
  else {
    const bad = [];
    const FX_TOKENS = new Set(FX_ALL.map((b) => tokenOf(b.board)));
    const named = companies ? companyPaths.filter((p) => companies[p] && typeof companies[p].name === "string") : [];
    for (const p of named) if (pathShaped(companies[p].name)) bad.push(`${p} named ${JSON.stringify(companies[p].name)} in the ledger`);
    // A page the site answers with its bot check ("Just a moment...") was not
    // read: it is never judged, and the reader is not changed to get past it.
    const readTitle = async (p) => {
      const r = await get(SITE + p);
      const t = titleOf(r.text);
      const challenged = r.status === 403 || r.status === 429 || r.status === 503 || /^just a moment/i.test(t) || /challenge-platform|cf-chl/.test(r.text);
      return { status: r.status, t, challenged };
    };
    const toRead = companyPaths.filter((p) => FX_TOKENS.has(p.slice("/jobs/company/".length)) || (companies && companies[p] && pathShaped(companies[p].name))).slice(0, 26);
    const unread = [];
    for (const p of toRead) {
      const r = await readTitle(p);
      if (r.challenged || r.status !== 200) { unread.push(`${p} (HTTP ${r.status}${r.challenged ? ", bot check" : ""})`); continue; }
      if (/^(?:[A-Za-z]:\S|\\)/.test(r.t) || pathShaped(r.t)) bad.push(`${p} titled ${JSON.stringify(r.t.slice(0, 80))}`);
    }
    let matched = 0, challenged = 0; const missed = [];
    for (const p of named.slice(0, 3)) {
      const r = await readTitle(p);
      if (r.challenged || r.status !== 200) { challenged++; continue; }
      if (r.t.includes(decode(companies[p].name))) matched++;
      else missed.push(`${p}: title ${JSON.stringify(r.t.slice(0, 60))}, ledger ${JSON.stringify(companies[p].name)}`);
    }
    const titles = challenged ? `the site answered ${challenged} title read(s) with its bot check, so the control is unread this run` : `${matched} titles read carry their ledger names`;
    if (bad.length) out("FAIL", "NG2", `${bad.length} company page(s) in the sitemap are titled or named by a file path: ${bad.slice(0, 4).join("; ")}`);
    else if (!companies || !named.length) out("INFO", "NG2", `no title or name of the ${companyPaths.length} sitemap company pages can be judged: the ledger (HTTP ${led.status}) names none of them, and ${toRead.length} path board page(s) are in the sitemap`);
    else if (unread.length) out("INFO", "NG2", `none of ${named.length} sitemap company pages is named by a file path in the ledger, but ${unread.length} path board page(s) the sitemap lists could not be read: ${unread.slice(0, 4).join(", ")}`);
    else if (missed.length) out("INFO", "NG2", `none of ${named.length} sitemap company pages is named by a file path in the ledger, but the ledger\x27s name is not the title on ${missed.length} page(s) read: ${missed.join("; ")}`);
    else out("PASS", "NG2", `none of the ${companyPaths.length} company pages in the sitemap is titled or named by a file path (${named.length} judged by their ledger names, built ${builtAt}; ${toRead.length} path board page(s) listed; ${titles})`);
  }
}

// NG3: posting pages in the sitemap whose ledger employer is a file path.
{
  const postings = ledger && ledger.postings && typeof ledger.postings === "object" ? ledger.postings : null;
  if (!postings || !postingPaths.length) out("INFO", "NG3", `posting pages not judged (ledger ${postings ? "read" : "unread"}, ${postingPaths.length} posting pages in the sitemap)`);
  else {
    const hits = postingPaths.filter((p) => postings[p] && pathShaped(postings[p].company));
    out("INFO", "NG3", `${hits.length} of ${postingPaths.length} sitemap posting pages name a file path as their employer in the ledger${hits.length ? ": " + hits.slice(0, 4).join(", ") : ""}`);
  }
}

// NG4: the open roles the rule takes the employer off.
{
  const f = await get(`${B}/rest/v1/rpc/get_job_board_facets`, { apikey: K, Authorization: `Bearer ${K}` }, 90000);
  const facets = f.status === 200 ? json(f.text) : null;
  if (!facets || !Array.isArray(facets.companiesFacet) || !facets.companiesOpen || typeof facets.companiesOpen !== "object") out("INFO", "NG4", `get_job_board_facets as anon answered HTTP ${f.status} with no company facet: the open roles on the path boards cannot be counted this run`);
  else {
    const open = (t) => Number(facets.companiesOpen[t]) || 0;
    const fxTokens = new Set(FX_BOARDS.map((b) => tokenOf(b.board)));
    const fxOpen = [...fxTokens].reduce((n, t) => n + open(t), 0);
    const fxListed = [...fxTokens].filter((t) => facets.companiesFacet.some((c) => c.token === t)).length;
    const others = facets.companiesFacet.filter((c) => !fxTokens.has(c.token) && pathShaped(c.name));
    const othersOpen = others.reduce((n, c) => n + open(c.token), 0);
    out("INFO", "NG4", `the 16 boards named by a file path: ${fxListed} still on the live board with ${fxOpen.toLocaleString("en-US")} open roles (270 on 2026-11-18); ${others.length} other live board(s) the path rule refuses, ${othersOpen.toLocaleString("en-US")} open roles${others.length ? ": " + others.slice(0, 6).map((c) => JSON.stringify(c.name) + " (" + open(c.token) + ")").join(", ") : ""}. Their cards print no employer until the jobs build renames them in the catalogue (facets as_of ${facets.as_of || "?"})`);
  }
}
'
