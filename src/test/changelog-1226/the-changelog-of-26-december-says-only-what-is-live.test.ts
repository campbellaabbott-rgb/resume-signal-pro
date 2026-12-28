// @vitest-environment node
/**
 * THE CHANGELOG OF 26 DECEMBER SAYS ONLY WHAT IS LIVE.
 *
 * The standing rule (2026-10-10): an entry only for a change that is live and
 * checked live, dated the day it went live, in nine languages. The deploy of
 * 2026-12-26 went live and verified (the site serves 180d463bb; job-alerts
 * and send-search-digest 2026-12-25.1, job-fit 2026-12-26.1), so three
 * entries describe it, newest first:
 *   - job alert emails list up to ten jobs in three parts, with a plain-text
 *     version;
 *   - Check fit names real skills, says when a posting has no description,
 *     fits a 320 px phone, links a score saved from the board to its posting,
 *     drops Get started for members and offers a similar search;
 *   - saved jobs say Ready to apply, interviews keep their time of day in
 *     your own time zone, the heading counts what is due today, and buttons
 *     carry the names you see.
 * Held here: the dates and order, the nine languages (British English the US
 * text with CV for résumé; every other language its own text; German says
 * Sie, never du; Hindi in Devanagari; no AI product named; no quotation mark
 * and no internal name in the new text), and section 52n, run in bash
 * against a fake production: it waits for the publish, judges every title
 * once published, and fails a claim production stops holding.
 */
import { afterAll, describe, expect, it } from "vitest";
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { LOCALES } from "../../../scripts/apply-pending-changelog.mjs";

const ROOT = resolve(__dirname, "../../..");
const source = (p: string) => readFileSync(resolve(ROOT, p), "utf8");
type Text = { title: string; description: string };
const shard = (l: string) => JSON.parse(source(`src/i18n/changelog/${l}.json`)).changelogEntries as Record<string, Text>;

// Newest first, as changelog.ts lists them.
const ALERTS = "jobAlertEmailsShowUpTo10JobsNewMatchesStillOpenOnesAndSimilarRoles";
const FIT = "checkFitShowsRealSkillsSaysWhenAJobHasNoDescriptionAndSuggestsASimilarSearch";
const ACCOUNT = "savedJobsSayWhenYouAreReadyToApplyAndInterviewsKeepTheirTimeOfDay";
const APPLIED = [ALERTS, FIT, ACCOUNT];
const TAGS: Record<string, string> = { [ALERTS]: '["new", "improved"]', [FIT]: '["improved", "fixed"]', [ACCOUNT]: '["new", "improved"]' };
const OTHERS = ["de", "es", "fr", "hi", "nl", "pt", "tl"];
// Case-sensitive: the Spanish llama (calls) is not Llama.
const OTHER_AI = /Cursor|Gemini|Copilot|OpenAI|Anthropic|\bGPT\b|GPT-|Perplexity|Mistral|Llama|Grok|Claude|ChatGPT/;
const quotesIn = (s: string) => s.replace(/(?<=\p{L})[’'](?=\p{L})/gu, "").match(/[“”„«»"‘’‚‹›]/g) ?? [];
// Words a job seeker would not know: our builds, PRs, rounds, files and functions.
// Letter-aware edges (\p{L}), since \b treats the ü of Prüfung as a word's end.
const INTERNAL = /(?<!\p{L})(PR|build|round \d|Workday|digest|aria)(?!\p{L})|#\d|job-fit|job-board|job-alerts|send-search-digest|fit-score|agent-mcp|application-fit|x-fn-build|supabase|migration|localStorage|\.tsx?(?!\p{L})|\.json|\.ics|src\/|skeleton|toast|chunk/iu;
const GERMAN_DU = /\b(du|dich|dir|dein|deine|deinen|deinem|deiner|deines)\b/i;

function checkLanguages(key: string, get: (l: string) => Text) {
  const all = (l: string) => `${get(l).title} ${get(l).description}`;
  for (const l of LOCALES) {
    expect(get(l)?.title?.length, `${key} ${l}`).toBeGreaterThan(20);
    expect(get(l)?.description?.length, `${key} ${l}`).toBeGreaterThan(200);
    expect(all(l), `${key} ${l}`).not.toMatch(/DATE_OF_DEPLOY|\{\{/);
    expect(all(l), `${key} ${l}`).not.toMatch(OTHER_AI);
    expect(quotesIn(all(l)), `${key} ${l}`).toEqual([]);
    expect(all(l), `${key} ${l}`).not.toMatch(INTERNAL);
  }
  expect(all("de"), `${key} de`).not.toMatch(GERMAN_DU);
  expect(all("de"), `${key} de`).toMatch(/\b(Sie|Ihr|Ihre|Ihren|Ihrem|Ihrer|Ihnen)\b/);
  const gb = (s: string) => s.replace(/Résumés/g, "CVs").replace(/résumés/g, "CVs").replace(/Résumé/g, "CV").replace(/résumé/g, "CV");
  for (const f of ["title", "description"] as const) {
    expect(get("en-GB")[f], `${key} en-GB ${f}`).toBe(gb(get("en")[f]));
    for (const l of OTHERS) expect(get(l)[f], `${key} ${l} ${f}`).not.toBe(get("en")[f]);
  }
  expect(all("en-GB").replace(/Resume Booster/g, ""), key).not.toMatch(/résumé|resume/i);
  expect(all("en").replace(/Resume Booster/g, ""), key).not.toMatch(/resume/i);
  expect((all("hi").match(/[ऀ-ॿ]/g) ?? []).length, key).toBeGreaterThan(150);
}

describe("the round that went live on 26 December is applied, dated that day", () => {
  const ts = source("src/data/changelog.ts");
  const head = "export const changelog: ChangelogEntry[] = [\n";
  // Later rounds sit above this one (the 27 December round put its entries on
  // top), so the three lines are read as one block starting at this round's
  // first key, in the file's order, with 25 December right after.
  const body = ts.slice(ts.indexOf(head) + head.length).split("\n");
  const from = body.findIndex((l) => l.includes(`id: "${APPLIED[0]}"`));
  const top = body.slice(Math.max(from, 0), Math.max(from, 0) + APPLIED.length + 1);

  it("three lines in a block of changelog.ts, each dated 2026-12-26 with its tags, and 25 December right after", () => {
    expect(top.slice(0, 3)).toEqual(APPLIED.map((k) => `  { id: "${k}", date: "2026-12-26", tags: ${TAGS[k]} },`));
    expect(top[3]).toMatch(/date: "2026-12-25"/);
    const ids = [...ts.matchAll(/id: "([A-Za-z0-9]+)"/g)].map((m) => m[1]);
    for (const k of APPLIED) expect(ids.filter((x) => x === k), k).toHaveLength(1);
    expect(existsSync(resolve(ROOT, "docs/changelog-pending/dec26.json"))).toBe(false);
  });

  it("every one is in nine languages and keeps the house rules", () => {
    const shards = Object.fromEntries(LOCALES.map((l) => [l, shard(l)]));
    for (const k of APPLIED) checkLanguages(k, (l) => shards[l][k]);
  });

  it("the entries say what went live, with the numbers checked live", () => {
    const en = shard("en");
    const t = (k: string) => `${en[k].title} ${en[k].description}`;
    expect(t(ALERTS)).toMatch(/at most 5 new jobs\. It now lists up to 10, in three parts/);
    expect(t(ALERTS)).toMatch(/Still open and matching your search/);
    expect(t(ALERTS)).toMatch(/Similar roles near you/);
    expect(t(ALERTS)).toMatch(/a search for staff accountant also finds accountant jobs/);
    expect(t(ALERTS)).toMatch(/only when there is something new/);
    expect(t(ALERTS)).toMatch(/plain-text version/);
    expect(t(FIT)).toMatch(/no longer show generic words or the job's own title/);
    expect(t(FIT)).toMatch(/financial statements, reconciliation, Excel and CPA/);
    expect(t(FIT)).toMatch(/does not share a job's full description/);
    expect(t(FIT)).toMatch(/320 pixels/);
    expect(t(FIT)).toMatch(/links its fit score to that posting/);
    expect(t(FIT)).toMatch(/Signed-in members no longer see Get started/);
    expect(t(FIT)).toMatch(/staff accountant in Chicago suggested accountant, with 22 openings/);
    expect(t(ACCOUNT)).toMatch(/Ready to apply line/);
    expect(t(ACCOUNT)).toMatch(/the posting saved, your résumé, and your fit checked, plus an application kit if you have Pro/);
    expect(t(ACCOUNT)).toMatch(/One button takes you to the next step/);
    expect(t(ACCOUNT)).toMatch(/keeps the time of day you pick, and shows it in your own time zone/);
    expect(t(ACCOUNT)).toMatch(/calendar file you download and in the Google Calendar link/);
    expect(t(ACCOUNT)).toMatch(/1 thing to do today/);
    expect(t(ACCOUNT)).toMatch(/for screen readers and voice control/);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// SECTION 52n.
const S52N = "scripts/verify-deploy.d/52n-changelog1226.sh";
const sectionText = () => source(S52N);
const heredoc = (name: string) => (new RegExp(`<<'${name}'\\n([\\s\\S]*?)\\n${name}\\n`).exec(sectionText())?.[1].split("\n") ?? []);

describe("section 52n names what it judges", () => {
  it("the applied keys and English titles, as the tree has them", () => {
    const en = shard("en");
    expect(sectionText()).toContain(`VD52N_KEYS="${APPLIED.join(" ")}"`);
    expect(sectionText()).toContain(`VD52N_FIRST=${APPLIED[0]}\n`);
    expect(heredoc("VD52N_TITLES")).toEqual(APPLIED.map((k) => `${k}|${en[k].title}`));
  });

  it("the keys it looks for are the ones the live code reads", () => {
    const board = JSON.parse(source("src/i18n/shards/board-ui/en.json")).boardUi;
    const listing = JSON.parse(source("src/i18n/shards/listing/en.json")).listing;
    const acc = JSON.parse(source("src/i18n/shards/account/en.json")).accountView;
    expect(board.trySimilarSearch).toBeTruthy();
    expect(listing.fitNoDescriptionSite).toBeTruthy();
    expect(acc.readyAll).toBe("Ready to apply");
    expect(acc.readyCount).toBeTruthy();
    expect(acc.pageTitleToDo_one).toBe("1 thing to do today");
    expect(source("src/pages/Jobs.tsx")).toContain('t("boardUi.trySimilarSearch"');
    expect(source("src/components/jobs/fit/FitCheckPanel.tsx")).toContain('t("listing.fitNoDescriptionSite"');
    expect(source("src/components/account/ApplyReadyLine.tsx")).toContain('t("accountView.readyAll"');
    expect(source("src/pages/Account.tsx")).toContain('t("accountView.pageTitleToDo"');
  });
});

const FAKE_CURL = `#!/usr/bin/env node
const fs=require("fs");const a=process.argv.slice(2);
let method="GET",url="",D=null,o=null,w=null,data=null;
for(let i=0;i<a.length;i++){const x=a[i];
  if(x==="-X")method=a[++i];else if(x==="-D")D=a[++i];else if(x==="-o")o=a[++i];else if(x==="-w")w=a[++i];
  else if(x==="-d"||x==="--data")data=a[++i];else if(["-H","-m","-A"].includes(x))i++;
  else if(/^https?:/.test(x))url=x;}
if(data!==null&&method==="GET")method="POST";
const key=method+" "+url+(data!==null?" "+data:"");
fs.appendFileSync(process.env.VD_CALLS,key+"\\n");
const routes=JSON.parse(fs.readFileSync(process.env.VD_ROUTES,"utf8"));
const r=routes.find((x)=>new RegExp(x.match).test(key))||{status:404,body:""};
const st=r.status??200;
const body=Buffer.from(r.body??"","utf8");
if(D){const hdr="HTTP/2 "+st+"\\r\\n"+Object.entries(r.headers||{}).map(([k,v])=>k+": "+v+"\\r\\n").join("")+"\\r\\n";if(D==="-")process.stdout.write(hdr);else fs.writeFileSync(D,hdr);}
if(o&&o!=="/dev/null")fs.writeFileSync(o,body);else if(!o)process.stdout.write(body);
if(w)process.stdout.write(w.replace("%{http_code}",String(st)));
`;
const BUILD_GE = /^build_ge\(\) \{[\s\S]*?^\}$/m.exec(source("scripts/verify-deploy.sh"))?.[0] ?? "";
const KEY = "pk_test_SECRET_52n";
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#x27;");
const LANGS = ["en-GB", "de", "es", "fr", "hi", "nl", "pt", "tl"];
const clChunk = (l: string) => `${l}-${l.replace("-", "").toUpperCase()}CL0001.js`;
const ANCHOR = { workdayCompanyPagesLostTheirFacts: { title: "x", description: "y" } };
const chunkOf = (entries: Record<string, unknown>) => `const e=${JSON.stringify({ changelogEntries: entries })};export{e as default};`;
const ENTRY = `const lazy=[()=>import("./rb-en_all-ALL00001.js"),()=>import("./en-CHLG0001.js"),${LANGS.map((l) => `()=>import("./${clChunk(l)}")`).join(",")},()=>import("./Account-ACCT0001.js"),()=>import("./Jobs-JOBS0001.js")];export{lazy as a};`;
const q = (k: string) => `t("${k}","x");`;
const BUILDS = { "job-alerts": "job-alerts.2026-12-25.1", "send-search-digest": "send-search-digest.2026-12-25.2", "job-fit": "job-fit.2026-12-26.1" };
// Production on 2026-12-26, as section 52n read it: the round is served.
const TODAY = {
  jobs: 'const F=()=>import("./FitCheckPanel-FIT00001.js");' + q("boardUi.trySimilarSearch"),
  fit: q("listing.fitNoDescriptionSite"),
  acc: 'const R=()=>import("./ApplyReadyLine-RDY00001.js");' + q("accountView.pageTitleToDo"),
  ready: q("accountView.readyAll") + q("accountView.readyCount"),
  builds: BUILDS as Record<string, string>,
};
type Prod = typeof TODAY;
type Mode = { prod: Prod; published: boolean; langs?: Partial<Record<string, string>>; dated?: string };
const EN = shard("en");
const allEntries = (l: string) => { const s = shard(l); return Object.fromEntries(APPLIED.map((k) => [k, s[k]])); };
const crawlerPage = (date: string) => `<html><body>${APPLIED.map((k) => `<article><p class="x">${date} · New · Improved</p><h2 class="y">${esc(EN[k].title)}</h2></article>`).join("")}</body></html>`;

function routesOf(m: Mode) {
  const p = m.prod;
  const S = "https://site\\.test";
  const F = "https://p\\.supabase\\.co/functions/v1";
  return [
    { match: `^GET ${S}/changelog$`, body: m.published ? crawlerPage(m.dated ?? "2026-12-26") : "<html><body></body></html>" },
    { match: `^GET ${S}/$`, body: `<html><head><script type="module" crossorigin src="/assets/index-ENTRY001.js"></script></head></html>` },
    { match: `^GET ${S}/assets/index-ENTRY001\\.js$`, body: ENTRY },
    { match: `^GET ${S}/assets/rb-en_all-ALL00001\\.js$`, body: "const s={};export{s as default};" },
    { match: `^GET ${S}/assets/en-CHLG0001\\.js$`, body: chunkOf({ ...ANCHOR, ...(m.published ? allEntries("en") : {}) }) },
    ...LANGS.map((l) => ({ match: `^GET ${S}/assets/${clChunk(l).replace(/\./g, "\\.")}$`, body: m.langs?.[l] ?? chunkOf(m.published ? { ...ANCHOR, ...allEntries(l) } : ANCHOR) })),
    { match: `^GET ${S}/assets/Jobs-JOBS0001\\.js$`, body: p.jobs },
    { match: `^GET ${S}/assets/FitCheckPanel-FIT00001\\.js$`, body: p.fit },
    { match: `^GET ${S}/assets/Account-ACCT0001\\.js$`, body: p.acc },
    { match: `^GET ${S}/assets/ApplyReadyLine-RDY00001\\.js$`, body: p.ready },
    ...Object.entries(p.builds).map(([fn, b]) => ({ match: `^OPTIONS ${F}/${fn}$`, headers: { "x-fn-build": b }, body: "" })),
  ];
}

const dirs: string[] = [];
afterAll(() => { for (const d of dirs) { try { rmSync(d, { recursive: true, force: true }); } catch { /* best effort */ } } });

function run(m: Mode): { lines: string[]; calls: string[]; env: string } {
  const dir = mkdtempSync(join(tmpdir(), "vd-52n-"));
  dirs.push(dir);
  for (const d of ["bin", "scripts", "src/data"]) mkdirSync(join(dir, d), { recursive: true });
  writeFileSync(join(dir, "bin", "curl"), FAKE_CURL);
  chmodSync(join(dir, "bin", "curl"), 0o755);
  copyFileSync(resolve(ROOT, "scripts/verify-us-english.sh"), join(dir, "scripts/verify-us-english.sh"));
  writeFileSync(join(dir, "src/data/changelog.ts"), source("src/data/changelog.ts"));
  writeFileSync(join(dir, "routes.json"), JSON.stringify(routesOf(m)));
  writeFileSync(join(dir, "calls.log"), "");
  writeFileSync(join(dir, "run.sh"), `set -u\nK=${KEY}; RB=rb_test; B=https://p.supabase.co; SITE=https://site.test; UA=ua\n${BUILD_GE}\n` + sectionText().split("/tmp/").join(`${dir}/`) + `\nprintf '%s|%s|%s|%s|%s\\n' "$K" "$RB" "$B" "$SITE" "$UA" > "${dir}/env.out"\n`);
  let out = "";
  try {
    out = execFileSync("bash", [join(dir, "run.sh")], {
      cwd: dir,
      env: { ...process.env, PATH: `${join(dir, "bin")}:${dirname(process.execPath)}:${process.env.PATH ?? ""}`, VD_ROUTES: join(dir, "routes.json"), VD_CALLS: join(dir, "calls.log") },
      encoding: "utf8", timeout: 80_000, stdio: ["ignore", "pipe", "pipe"],
    });
  } catch (e) { out = String((e as { stdout?: string }).stdout ?? ""); }
  const env = existsSync(join(dir, "env.out")) ? readFileSync(join(dir, "env.out"), "utf8").trim() : "";
  return { lines: out.split("\n").filter(Boolean), calls: readFileSync(join(dir, "calls.log"), "utf8").split("\n").filter(Boolean), env };
}
const RUN_BUDGET = 90_000;
const show = (lines: string[]) => `\n${lines.join("\n")}`;
const verdict = (lines: string[], id: string) => lines.find((l) => new RegExp(`^(PASS|FAIL|INFO)  ${id} `).test(l)) ?? "";

describe("section 52n, run against a fake production", () => {
  it("before the publish: every claim is PASS, the entries wait with an INFO, nothing is FAIL, nothing is written", () => {
    const { lines, calls, env } = run({ prod: TODAY, published: false });
    expect(lines.filter((l) => !/^(PASS|FAIL|INFO)  /.test(l) && !l.startsWith("== ")), show(lines)).toEqual([]);
    expect(lines.filter((l) => l.startsWith("FAIL")), show(lines)).toEqual([]);
    for (const id of ["L1", "L2", "L3"]) expect(verdict(lines, id), `${id}${show(lines)}`).toMatch(new RegExp(`^PASS  ${id} `));
    expect(lines.some((l) => /^INFO {2}the 26 December entries are applied but the US English changelog chunk \(en-CHLG0001\.js\) does not carry them yet/.test(l)), show(lines)).toBe(true);
    expect(verdict(lines, "L1")).toContain("send-search-digest.2026-12-25.2");
    expect(calls.filter((c) => !/^(GET|OPTIONS) /.test(c)), calls.join("\n")).toEqual([]);
    expect(env).toBe(`${KEY}|rb_test|https://p.supabase.co|https://site.test|ua`);
  }, RUN_BUDGET);

  it("published: every title is on the crawler page dated 2026-12-26 and every language carries all three; a missing language is a FAIL", () => {
    const { lines } = run({ prod: TODAY, published: true, langs: { hi: chunkOf(ANCHOR) } });
    expect(lines, show(lines)).toContain("PASS  the US English changelog chunk (en-CHLG0001.js) carries the 26 December entries: every line about them is judged");
    for (const k of APPLIED) expect(lines, show(lines)).toContain(`PASS  /changelog serves crawlers "${EN[k].title}", dated 2026-12-26`);
    expect(lines.filter((l) => l.startsWith("FAIL")), show(lines)).toEqual([expect.stringMatching(/^FAIL {2}the hi changelog strings \(hi-HICL0001\.js\) lack /)]);
    for (const l of LANGS.filter((x) => x !== "hi")) expect(lines, show(lines)).toContain(`PASS  the ${l} changelog strings (${clChunk(l)}) carry all three 26 December entries`);
  }, RUN_BUDGET);

  it("a claim production stops holding is a FAIL, and so is a wrong date", () => {
    const broken: Prod = {
      ...TODAY,
      jobs: TODAY.jobs.replace('"boardUi.trySimilarSearch"', '"boardUi.trySimilar"'),
      ready: TODAY.ready.replace('"accountView.readyAll"', '"accountView.ready"'),
      builds: { ...BUILDS, "job-fit": "job-fit.2026-12-25.3" },
    };
    const { lines } = run({ prod: broken, published: true, dated: "2026-12-25" });
    const failed = lines.filter((l) => /^FAIL {2}L\d /.test(l)).map((l) => /^FAIL {2}(L\d) /.exec(l)?.[1]);
    expect(failed.sort(), show(lines)).toEqual(["L1", "L2", "L3"]);
    expect(verdict(lines, "L1")).toContain("job-fit answers job-fit.2026-12-25.3");
    expect(verdict(lines, "L2")).toContain("boardUi.trySimilarSearch");
    expect(verdict(lines, "L2")).not.toContain("listing.fitNoDescriptionSite");
    expect(verdict(lines, "L3")).toContain("accountView.readyAll");
    expect(lines, show(lines)).toContain(`FAIL  /changelog dates "${EN[APPLIED[0]].title}" 2026-12-25, want 2026-12-26, the date changelog.ts gives it`);
  }, RUN_BUDGET);
});
