// @vitest-environment node
/**
 * THE CHANGELOG OF 25 DECEMBER SAYS ONLY WHAT IS LIVE.
 *
 * The standing rule (2026-10-10): an entry only for a change that is live and
 * checked live, dated the day it went live, in nine languages. The deploy of
 * 2026-12-25 went live and verified, so:
 *   - the three entries that waited in docs/changelog-pending/dec24.json are
 *     applied, dated 2026-12-25 (their functions are deployed; job-fit is at
 *     a later build that includes them), and the pending file is gone;
 *   - ten entries describe what went live on 25 December: faster first loads,
 *     résumé matching, Check fit round 10 and account rounds 2 to 9;
 *   - account round 10 went live later that day (the site serves 38bd5f537)
 *     and has one entry, the newest of the fourteen: notes that survive
 *     closing the tab, a Your notes line on interviews and the prep sheet, a
 *     résumé file over a scan with Undo, Do next asking for an interview date,
 *     Closed keeping keyboard focus, and the nine-language and screen-reader
 *     pass.
 * Held here: the dates and order, the nine languages (British English the US
 * text with CV for résumé; every other language its own text; German says
 * Sie, never du; Hindi in Devanagari; no AI product named but Claude and
 * ChatGPT, and those only where the connector is the subject; no quotation
 * mark and no internal name in the new text), and section 52m, run in bash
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

// Account round 10, the newest entry of the day.
const R10 = "notesSaveEvenIfYouCloseTheTabAndYourWholeAccountWasCheckedInNineLanguages";
// Newest first, as changelog.ts lists them.
const NEW = [
  "pagesOpenFasterTheJobBoardLoads61FilesInsteadOf101",
  "matchingReadsYourCityWhatToSearchForAndTheYearsAJobAsksFor",
  "checkFitIsEasierOnAPhoneAndSaysWhyACheckDidNotWork",
  "signingUpIsClearerAndAMistypedPasswordNoLongerStartsANewAccount",
  "yourAccountOpensAtOnceAndJobsForYouShowsYourLastListWhileItUpdates",
  "jobsForYouShowsWhatIsNewSinceYesterdayAndSavingAJobHasUndo",
  "yourTrackerListsJobsInTheOrderYouActOnThemAndAsksForTheInterviewDate",
  "backFromAnEmployersSiteYourAccountAsksIfYouApplied",
  "privateNotesOnEveryJobInYourTrackerAndAResumeLineUnderEachInterviewQuestion",
  "accountFixesUndoForSavedSearchesReceiptsOnIPhoneAndAMatchingResumeYouCanEdit",
];
const DEC24 = [
  "checkFitNamesRealSkillsAndCountsYourYearsFromTheDatesOnYourResume",
  "browsingTheJobBoardNoLongerUsesUpYourCheckFit",
  "aSearchForACityAndItsStateStaysInThatState",
];
const APPLIED = [R10, ...NEW, ...DEC24];
const FRESH = [R10, ...NEW];
// The connector is the subject of these, so they may name Claude and ChatGPT.
const CONNECTOR = new Set(["checkFitNamesRealSkillsAndCountsYourYearsFromTheDatesOnYourResume", "aSearchForACityAndItsStateStaysInThatState"]);
const OTHERS = ["de", "es", "fr", "hi", "nl", "pt", "tl"];
// Case-sensitive: the Spanish llama (calls) is not Llama.
const OTHER_AI = /Cursor|Gemini|Copilot|OpenAI|Anthropic|\bGPT\b|GPT-|Perplexity|Mistral|Llama|Grok/;
const quotesIn = (s: string) => s.replace(/(?<=\p{L})[’'](?=\p{L})/gu, "").match(/[“”„«»"‘’‚‹›]/g) ?? [];
// Words a job seeker would not know: our builds, PRs, rounds, files and functions.
// Letter-aware edges (\p{L}), since \b treats the ü of Prüfung as a word's end.
const INTERNAL = /(?<!\p{L})(PR|build|round \d)(?!\p{L})|#\d|job-fit|job-board|fit-score|agent-mcp|application-fit|x-fn-build|supabase|migration|localStorage|\.tsx?(?!\p{L})|\.json|src\/|skeleton|toast|rb_jfy|get-account-data|chunk/iu;
const GERMAN_DU = /\b(du|dich|dir|dein|deine|deinen|deinem|deiner|deines)\b/i;

function checkLanguages(key: string, get: (l: string) => Text, fresh: boolean) {
  const all = (l: string) => `${get(l).title} ${get(l).description}`;
  for (const l of LOCALES) {
    expect(get(l)?.title?.length, `${key} ${l}`).toBeGreaterThan(20);
    expect(get(l)?.description?.length, `${key} ${l}`).toBeGreaterThan(200);
    expect(all(l), `${key} ${l}`).not.toMatch(/DATE_OF_DEPLOY|\{\{/);
    expect(all(l), `${key} ${l}`).not.toMatch(OTHER_AI);
    if (!CONNECTOR.has(key)) expect(all(l), `${key} ${l}`).not.toMatch(/Claude|ChatGPT/);
    if (fresh) {
      expect(quotesIn(all(l)), `${key} ${l}`).toEqual([]);
      expect(all(l), `${key} ${l}`).not.toMatch(INTERNAL);
    }
  }
  expect(all("de"), `${key} de`).not.toMatch(GERMAN_DU);
  expect(all("de"), `${key} de`).toMatch(/\b(Sie|Ihr|Ihre|Ihren|Ihrem|Ihrer|Ihnen)\b/);
  const gb = (s: string) => s.replace(/Résumés/g, "CVs").replace(/résumés/g, "CVs").replace(/Résumé/g, "CV").replace(/résumé/g, "CV");
  for (const f of ["title", "description"] as const) {
    expect(get("en-GB")[f], `${key} en-GB ${f}`).toBe(gb(get("en")[f]));
    for (const l of OTHERS) expect(get(l)[f], `${key} ${l} ${f}`).not.toBe(get("en")[f]);
  }
  expect(all("en-GB").replace(/Resume Booster/g, ""), key).not.toMatch(/résumé|resume/i);
  expect((all("hi").match(/[ऀ-ॿ]/g) ?? []).length, key).toBeGreaterThan(150);
}

describe("the round that went live on 25 December is applied, dated that day", () => {
  const ts = source("src/data/changelog.ts");
  const head = "export const changelog: ChangelogEntry[] = [\n";
  // Later rounds sit above this one (the 26 December round put its entries on
  // top), so the fourteen lines are read as one block starting at this round's
  // first key, in the file's order.
  const body = ts.slice(ts.indexOf(head) + head.length).split("\n");
  const from = body.findIndex((l) => l.includes(`id: "${APPLIED[0]}"`));
  const top = body.slice(Math.max(from, 0), Math.max(from, 0) + APPLIED.length);

  it("fourteen lines in a block of changelog.ts, each dated 2026-12-25, and the queue is empty", () => {
    expect(top.map((l) => /id: "([A-Za-z0-9]+)", date: "2026-12-25"/.exec(l)?.[1])).toEqual(APPLIED);
    expect(existsSync(resolve(ROOT, "docs/changelog-pending/dec24.json"))).toBe(false);
    expect(existsSync(resolve(ROOT, "docs/changelog-pending/dec25.json"))).toBe(false);
  });

  it("every one is in nine languages and keeps the house rules", () => {
    const shards = Object.fromEntries(LOCALES.map((l) => [l, shard(l)]));
    for (const k of APPLIED) checkLanguages(k, (l) => shards[l][k], FRESH.includes(k));
  });

  it("the new entries give the real numbers and say the sign-in change plainly", () => {
    const en = shard("en");
    const t = (k: string) => `${en[k].title} ${en[k].description}`;
    expect(t(NEW[0])).toMatch(/61 files where it used to load 101/);
    expect(t(NEW[1])).toMatch(/all 362, where before we got 182 right/);
    expect(t(NEW[1])).toMatch(/127, up from 82/);
    expect(t(NEW[2])).toMatch(/44 pixels tall, up from 24/);
    expect(t(NEW[3])).toMatch(/If you mistype your password, we tell you the email already has an account and offer to sign in again or reset your password/);
    expect(t(NEW[8])).toMatch(/2,000 characters/);
  });

  it("account round 10 is live, so it has its entry, and it is the newest of 25 December", () => {
    const en = shard("en");
    expect(top[0]).toBe(`  { id: "${R10}", date: "2026-12-25", tags: ["improved", "fixed"] },`);
    const ids = [...ts.matchAll(/id: "([A-Za-z0-9]+)", date: "2026-12-25"/g)].map((m) => m[1]);
    expect(ids[0]).toBe(R10);
    expect(ids.filter((k) => k === R10)).toHaveLength(1);
    const t = `${en[R10].title} ${en[R10].description}`;
    expect(t).toMatch(/saves even if you close the tab/);
    expect(t).toMatch(/Upcoming interviews and the interview prep sheet show a short Your notes line/);
    expect(t).toMatch(/full notes come at the end of the sheet/);
    expect(t).toMatch(/résumé file instead of a scan, your account says so and offers Undo/);
    expect(t).toMatch(/Do next asks for an interview date/);
    expect(t).toMatch(/links each interview to its prep sheet/);
    expect(t).toMatch(/Moving a job to Closed with the keyboard keeps your place/);
    expect(t).toMatch(/all nine languages and with screen readers/);
    expect(t).toMatch(/six labels that still showed in English in Tagalog are now translated/);
    expect(t).toMatch(/compare boxes in your score history now say which scan each one compares/);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// SECTION 52m.
const S52M = "scripts/verify-deploy.d/52m-changelog1225.sh";
const sectionText = () => source(S52M);
const heredoc = (name: string) => (new RegExp(`<<'${name}'\\n([\\s\\S]*?)\\n${name}\\n`).exec(sectionText())?.[1].split("\n") ?? []);

describe("section 52m names what it judges", () => {
  it("the applied keys and English titles, as the tree has them", () => {
    const en = shard("en");
    expect(sectionText()).toContain(`VD52M_KEYS="${APPLIED.join(" ")}"`);
    expect(sectionText()).toContain(`VD52M_FIRST=${APPLIED[0]}\n`);
    expect(heredoc("VD52M_TITLES")).toEqual(APPLIED.map((k) => `${k}|${en[k].title}`));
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
const J_FN = /^J\(\) \{.*\}$/m.exec(source("scripts/verify-deploy.sh"))?.[0] ?? "";
const KEY = "pk_test_SECRET_52m";
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#x27;");
const LANGS = ["en-GB", "de", "es", "fr", "hi", "nl", "pt", "tl"];
const clChunk = (l: string) => `${l}-${l.replace("-", "").toUpperCase()}CL0001.js`;
const ANCHOR = { workdayCompanyPagesLostTheirFacts: { title: "x", description: "y" } };
const chunkOf = (entries: Record<string, unknown>) => `const e=${JSON.stringify({ changelogEntries: entries })};export{e as default};`;
const ENTRY = `const lazy=[()=>import("./rb-en_all-ALL00001.js"),()=>import("./en-CHLG0001.js"),${LANGS.map((l) => `()=>import("./${clChunk(l)}")`).join(",")},()=>import("./Account-ACCT0001.js"),()=>import("./Jobs-JOBS0001.js"),()=>import("./Auth-AUTH0001.js")];export{lazy as a};`;
const q = (k: string) => `t("${k}","x");`;
const BUILDS = { "job-fit": "job-fit.2026-12-24.1", "application-fit": "application-fit.2026-12-22.2", "agent-mcp": "agent-mcp.2026-12-22.2", "public-api": "public-api.2026-12-22.2", "send-search-digest": "send-search-digest.2026-12-22.2", "job-board": "job-board.2026-09-09.118", "job-alerts": "job-alerts.2026-12-22.1" };
const preloadList = (n: number) => `<script>setTimeout(function(){[${Array.from({ length: n }, (_, i) => `"/assets/p${i}-PRE${i}.js"`).join(",")}].forEach(function(f){var l=document.createElement("link");l.rel="modulepreload";l.href=f;document.head.appendChild(l);});},0);</script>`;
const preloadTags = (n: number) => Array.from({ length: n }, (_, i) => `<link rel="modulepreload" crossorigin href="/assets/p${i}-PRE${i}.js">`).join("");
// Production on 2026-12-25, as section 52m read it: the round is served.
const TODAY = {
  jobs: 'const F=()=>import("./FitCheckPanel-FIT00001.js");',
  fit: ["failedOffline", "failedSlow", "limitedHourAt"].map((k) => q(`fitCheck.${k}`)).join(""),
  acc: ["applyAskLabel", "closedRows", "jfyNewCount", "jfyUpdating", "notesSaving", "matchingView", "ivhNotes", "compareThisScan", "doInterviewNoDate", "matchingFileOverScan"].map((k) => q(`accountView.${k}`)).join("") + q("accountTools.prepStartFrom") + q("accountTools.prepNotesTitle"),
  auth: q("auth.create.existing.title"),
  builds: BUILDS as Record<string, string>,
  austx: JSON.stringify({ total: 60, jobs: [{ location: "Austin, TX" }, { location: "Round Rock, TX, United States" }, { location: "Lakeway" }, { location: "Remote, US" }] }),
  pages: { jobs: `<html><head>${preloadList(60)}</head></html>`, "resume-checker": `<html><head>${preloadTags(51)}</head></html>`, pricing: `<html><head>${preloadTags(30)}</head></html>` } as Record<string, string>,
};
type Prod = typeof TODAY;
type Mode = { prod: Prod; published: boolean; langs?: Partial<Record<string, string>>; dated?: string };
const EN = shard("en");
const allEntries = (l: string) => { const s = shard(l); return Object.fromEntries(APPLIED.map((k) => [k, s[k]])); };
const crawlerPage = (date: string) => `<html><body>${APPLIED.map((k) => `<article><p class="x">${date} · Fixed</p><h2 class="y">${esc(EN[k].title)}</h2></article>`).join("")}</body></html>`;

function routesOf(m: Mode) {
  const p = m.prod;
  const S = "https://site\\.test";
  const F = "https://p\\.supabase\\.co/functions/v1";
  return [
    { match: `^GET ${S}/changelog$`, body: m.published ? crawlerPage(m.dated ?? "2026-12-25") : "<html><body></body></html>" },
    { match: `^GET ${S}/$`, body: `<html><head><script type="module" crossorigin src="/assets/index-ENTRY001.js"></script></head></html>` },
    ...Object.entries(p.pages).map(([pg, body]) => ({ match: `^GET ${S}/${pg}$`, body })),
    { match: `^GET ${S}/assets/index-ENTRY001\\.js$`, body: ENTRY },
    { match: `^GET ${S}/assets/rb-en_all-ALL00001\\.js$`, body: "const s={};export{s as default};" },
    { match: `^GET ${S}/assets/en-CHLG0001\\.js$`, body: chunkOf({ ...ANCHOR, ...(m.published ? allEntries("en") : {}) }) },
    ...LANGS.map((l) => ({ match: `^GET ${S}/assets/${clChunk(l).replace(/\./g, "\\.")}$`, body: m.langs?.[l] ?? chunkOf(m.published ? { ...ANCHOR, ...allEntries(l) } : ANCHOR) })),
    { match: `^GET ${S}/assets/Jobs-JOBS0001\\.js$`, body: p.jobs },
    { match: `^GET ${S}/assets/FitCheckPanel-FIT00001\\.js$`, body: p.fit },
    { match: `^GET ${S}/assets/Account-ACCT0001\\.js$`, body: p.acc },
    { match: `^GET ${S}/assets/Auth-AUTH0001\\.js$`, body: p.auth },
    ...Object.entries(p.builds).map(([fn, b]) => ({ match: `^OPTIONS ${F}/${fn}$`, headers: { "x-fn-build": b }, body: "" })),
    { match: `^POST ${F}/job-board .*"location":"Austin, TX"`, body: p.austx },
  ];
}

const dirs: string[] = [];
afterAll(() => { for (const d of dirs) { try { rmSync(d, { recursive: true, force: true }); } catch { /* best effort */ } } });

function run(m: Mode, opts: { pending?: boolean } = {}): { lines: string[]; calls: string[]; env: string } {
  const dir = mkdtempSync(join(tmpdir(), "vd-52m-"));
  dirs.push(dir);
  for (const d of ["bin", "scripts", "docs/changelog-pending", "src/data"]) mkdirSync(join(dir, d), { recursive: true });
  writeFileSync(join(dir, "bin", "curl"), FAKE_CURL);
  chmodSync(join(dir, "bin", "curl"), 0o755);
  copyFileSync(resolve(ROOT, "scripts/verify-us-english.sh"), join(dir, "scripts/verify-us-english.sh"));
  if (opts.pending) writeFileSync(join(dir, "docs/changelog-pending/dec24.json"), JSON.stringify({ date: "DATE_OF_DEPLOY", entries: [] }));
  writeFileSync(join(dir, "src/data/changelog.ts"), source("src/data/changelog.ts"));
  writeFileSync(join(dir, "routes.json"), JSON.stringify(routesOf(m)));
  writeFileSync(join(dir, "calls.log"), "");
  writeFileSync(join(dir, "run.sh"), `set -u\nK=${KEY}; RB=rb_test; B=https://p.supabase.co; SITE=https://site.test; UA=ua\n${BUILD_GE}\n${J_FN}\n` + sectionText().split("/tmp/").join(`${dir}/`) + `\nprintf '%s|%s|%s|%s|%s\\n' "$K" "$RB" "$B" "$SITE" "$UA" > "${dir}/env.out"\n`);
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

describe("section 52m, run against a fake production", () => {
  it("before the publish: every claim is PASS, the entries wait with an INFO, nothing is FAIL, nothing is written", () => {
    const { lines, calls, env } = run({ prod: TODAY, published: false });
    expect(lines.filter((l) => !/^(PASS|FAIL|INFO)  /.test(l) && !l.startsWith("== ")), show(lines)).toEqual([]);
    expect(lines.filter((l) => l.startsWith("FAIL")), show(lines)).toEqual([]);
    for (const id of ["L1", "L2", "L3", "L4", "L5", "L6"]) expect(verdict(lines, id), `${id}${show(lines)}`).toMatch(new RegExp(`^PASS  ${id} `));
    expect(lines.some((l) => /^INFO {2}the 25 December entries are applied but the US English changelog chunk \(en-CHLG0001\.js\) does not carry them yet/.test(l)), show(lines)).toBe(true);
    expect(verdict(lines, "L6")).toContain("/jobs 60, /resume-checker 51, /pricing 30");
    expect(calls.filter((c) => !/^(GET|OPTIONS) /.test(c) && !/^POST https:\/\/p\.supabase\.co\/functions\/v1\/job-board \{"action":"list"/.test(c)), calls.join("\n")).toEqual([]);
    expect(env).toBe(`${KEY}|rb_test|https://p.supabase.co|https://site.test|ua`);
  }, RUN_BUDGET);

  it("published: every title is on the crawler page dated 2026-12-25 and every language carries all fourteen; a missing language is a FAIL", () => {
    const { lines } = run({ prod: TODAY, published: true, langs: { nl: chunkOf(ANCHOR) } });
    for (const k of APPLIED) expect(lines, show(lines)).toContain(`PASS  /changelog serves crawlers "${EN[k].title}", dated 2026-12-25`);
    expect(lines.filter((l) => l.startsWith("FAIL")), show(lines)).toEqual([expect.stringMatching(/^FAIL {2}the nl changelog strings \(nl-NLCL0001\.js\) lack /)]);
    for (const l of LANGS.filter((x) => x !== "nl")) expect(lines, show(lines)).toContain(`PASS  the ${l} changelog strings (${clChunk(l)}) carry all fourteen 25 December entries`);
  }, RUN_BUDGET);

  it("a claim production stops holding is a FAIL, and so are a wrong date and a pending file that came back", () => {
    const broken: Prod = {
      ...TODAY,
      fit: TODAY.fit.replace('"fitCheck.failedSlow"', '"fitCheck.failed"'),
      acc: TODAY.acc.replace('"accountView.notesSaving"', '"accountView.notes"'),
      auth: "",
      builds: { ...BUILDS, "job-fit": "job-fit.2026-12-23.1" },
      austx: JSON.stringify({ total: 3, jobs: [{ location: "Austin, TX" }, { location: "Austin, MN, United States" }] }),
      pages: { ...TODAY.pages, jobs: "<html></html>" },
    };
    const { lines } = run({ prod: broken, published: true, dated: "2026-12-24" }, { pending: true });
    const failed = lines.filter((l) => /^FAIL {2}L\d /.test(l)).map((l) => /^FAIL {2}(L\d) /.exec(l)?.[1]);
    expect(failed.sort(), show(lines)).toEqual(["L1", "L2", "L3", "L4", "L5", "L6"]);
    expect(verdict(lines, "L1")).toContain("fitCheck.failedSlow");
    expect(verdict(lines, "L4")).toContain("job-fit answers job-fit.2026-12-23.1");
    expect(verdict(lines, "L5")).toContain("Austin, MN");
    expect(verdict(lines, "L6")).toContain("/jobs names only 0");
    expect(lines, show(lines)).toContain(`FAIL  /changelog dates "${EN[APPLIED[0]].title}" 2026-12-24, want 2026-12-25, the date changelog.ts gives it`);
    expect(lines.some((l) => /^FAIL {2}docs\/changelog-pending\/dec24\.json is back/.test(l)), show(lines)).toBe(true);
  }, RUN_BUDGET);
});
