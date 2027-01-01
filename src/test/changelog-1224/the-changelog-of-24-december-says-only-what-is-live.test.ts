// @vitest-environment node
/**
 * THE CHANGELOG OF 24 DECEMBER SAYS ONLY WHAT IS LIVE.
 *
 * The owner asked on 2026-12-24 to "update the changelog with everything".
 * The standing rule (2026-10-10): an entry only for a change that is live and
 * checked live, dated the day it went live. So:
 *   - applied, dated: the nine 21 December entries that waited in
 *     docs/changelog-pending/dec21.json (the 12ed70e2c deploy, recorded live
 *     on 2026-12-21), and seven entries for what merged after it and serves
 *     without a function deploy (21, 22, 23 and 24 December);
 *   - held in docs/changelog-pending/dec24.json, dated nothing: three entries
 *     whose change needs functions merged but not deployed on 2026-12-24.
 * Held here: the dates, the nine languages (British English the US text with
 * CV for résumé; every other language its own text; Hindi in Devanagari; no
 * AI product but Claude and ChatGPT, and those only where the connector is
 * the subject; no quotation mark in the new text), the pending file's shape
 * and that the applier takes it, and section 52l, run in bash against a fake
 * production: it judges the applied round, holds the pending one until its
 * builds answer, and fails a claim production stops holding.
 */
import { afterAll, describe, expect, it } from "vitest";
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { applyPending, LOCALES } from "../../../scripts/apply-pending-changelog.mjs";

const ROOT = resolve(__dirname, "../../..");
const source = (p: string) => readFileSync(resolve(ROOT, p), "utf8");
const read = (p: string) => { try { return readFileSync(resolve(ROOT, p), "utf8"); } catch { return null; } };
type Text = { title: string; description: string };
type Entry = { key: string; category: string } & Record<string, Text>;
const shard = (l: string) => JSON.parse(source(`src/i18n/changelog/${l}.json`)).changelogEntries as Record<string, Text>;

const NEW: Record<string, string> = {
  checkFitRemembersYourResumeForAWeekAndWaitsForASlowDescription: "2026-12-24",
  yourTrackerChecksYourFitOnEveryJobScoresPastedLinksAndLetsYouUndo: "2026-12-24",
  interviewsOpenTheirPrepSheetAndAddToYourCalendar: "2026-12-24",
  jobPagesShowAWholeTitleInSearchResults: "2026-12-23",
  checkFitScoresAJobRightWhereYouClickedIt: "2026-12-22",
  downloadedReportsCarryOurNameAndJobsForYouFollowsYourField: "2026-12-22",
  citySpellingsDayRatesAndAllYourMatchesInJobsForYou: "2026-12-21",
};
const DEC21 = [
  "yourAccountIsFourShortViewsTodayApplicationsResumeAndSettings",
  "addAJobToYourTrackerByPastingItsLink",
  "iDidNotApplyTakesBackTheMarkAndSavingASearchIsOneTapOnAPhone",
  "hourlyJobsShowUnderTheHourlyFilterAndPayPerVisitIsNoYearlySalary",
  "aSearchFromYourResumeStartsInYourCityAndSaysWhenItWidens",
  "jobAlertsWorkWithAZipCodeAndLateOrFailedSendsAreFixed",
  "signingOutOnASharedComputerClearsMoreAndTheAccountKeepsTheRightDays",
  "aRefusedResumeFileSaysWhyAndInterviewQuestionsFitThePosting",
  "moreEmployers264WithNursingAndCareJobs",
];
const APPLIED = [...Object.keys(NEW), ...DEC21];
const HELD_KEYS = [
  "checkFitNamesRealSkillsAndCountsYourYearsFromTheDatesOnYourResume",
  "browsingTheJobBoardNoLongerUsesUpYourCheckFit",
  "aSearchForACityAndItsStateStaysInThatState",
];
// The connector is the subject of these, so they may name Claude and ChatGPT.
const CONNECTOR = new Set(["jobAlertsWorkWithAZipCodeAndLateOrFailedSendsAreFixed", "checkFitNamesRealSkillsAndCountsYourYearsFromTheDatesOnYourResume", "aSearchForACityAndItsStateStaysInThatState"]);
const OTHERS = ["de", "es", "fr", "hi", "nl", "pt", "tl"];
// Case-sensitive: the Spanish llama (calls) is not Llama.
const OTHER_AI = /Cursor|Gemini|Copilot|OpenAI|Anthropic|\bGPT\b|GPT-|Perplexity|Mistral|Llama|Grok/;
const quotesIn = (s: string) => s.replace(/(?<=\p{L})[’'](?=\p{L})/gu, "").match(/[“”„«»"‘’‚‹›]/g) ?? [];
const PENDING_PATH = "docs/changelog-pending/dec24.json";
const HELD = existsSync(resolve(ROOT, PENDING_PATH));
const pending = HELD ? (JSON.parse(source(PENDING_PATH)) as { date: string; entries: Entry[] }) : null;

function checkLanguages(key: string, get: (l: string) => Text, fresh: boolean) {
  const all = (l: string) => `${get(l).title} ${get(l).description}`;
  for (const l of LOCALES) {
    expect(get(l)?.title?.length, `${key} ${l}`).toBeGreaterThan(20);
    expect(get(l)?.description?.length, `${key} ${l}`).toBeGreaterThan(200);
    expect(all(l), `${key} ${l}`).not.toMatch(/DATE_OF_DEPLOY|\{\{/);
    expect(all(l), `${key} ${l}`).not.toMatch(OTHER_AI);
    if (!CONNECTOR.has(key)) expect(all(l), `${key} ${l}`).not.toMatch(/Claude|ChatGPT/);
    if (fresh) expect(quotesIn(all(l)), `${key} ${l}`).toEqual([]);
  }
  if (!fresh) return;
  const gb = (s: string) => s.replace(/Résumés/g, "CVs").replace(/résumés/g, "CVs").replace(/Résumé/g, "CV").replace(/résumé/g, "CV");
  for (const f of ["title", "description"] as const) {
    expect(get("en-GB")[f], `${key} en-GB ${f}`).toBe(gb(get("en")[f]));
    for (const l of OTHERS) expect(get(l)[f], `${key} ${l} ${f}`).not.toBe(get("en")[f]);
  }
  expect(all("en-GB").replace(/Resume Booster/g, ""), key).not.toMatch(/résumé|resume/i);
  expect((all("hi").match(/[ऀ-ॿ]/g) ?? []).length, key).toBeGreaterThan(150);
}

describe("the round that is live is applied, dated the day it went live", () => {
  const ts = source("src/data/changelog.ts");
  const head = "export const changelog: ChangelogEntry[] = [\n";
  // Later rounds sit above this one (the 25 December round applied dec24.json
  // and its own entries on top), so the sixteen lines are read as one block
  // starting at this round's first key, in the file's order.
  const body = ts.slice(ts.indexOf(head) + head.length).split("\n");
  const from = body.findIndex((l) => l.includes(`id: "${APPLIED[0]}"`));
  const top = body.slice(Math.max(from, 0), Math.max(from, 0) + APPLIED.length);

  it("sixteen lines in a block of changelog.ts, newest first, each with its own date", () => {
    expect(top.map((l) => /id: "([A-Za-z0-9]+)"/.exec(l)?.[1])).toEqual(APPLIED);
    for (const [k, d] of Object.entries(NEW)) expect(ts, k).toContain(`{ id: "${k}", date: "${d}"`);
    // The 21 December round went live with the 12ed70e2c deploy (roadmap.md, 2026-12-21).
    for (const k of DEC21) expect(ts, k).toContain(`{ id: "${k}", date: "2026-12-21"`);
    expect(existsSync(resolve(ROOT, "docs/changelog-pending/dec21.json"))).toBe(false);
  });

  it("every one is in nine languages, and the new ones keep the house rules", () => {
    const shards = Object.fromEntries(LOCALES.map((l) => [l, shard(l)]));
    for (const k of APPLIED) checkLanguages(k, (l) => shards[l][k], k in NEW);
  });

  it("no new entry promises what waits for a function deploy", () => {
    const en = shard("en");
    const text = Object.keys(NEW).map((k) => `${en[k].title} ${en[k].description}`).join(" ");
    // Junk skill chips and month-range years (fit-score, 2026-12-22.2), the
    // reader's own Check fit allowance (job-fit 2026-12-23.1) and a city with
    // its state (job-board .117) are dec24.json's.
    expect(text).not.toMatch(/real skills|template|date ranges|own allowance|hourly allowance|Austin, MN|another state/i);
  });
});

describe.skipIf(!HELD)("what waits for its deploy is held in docs/changelog-pending/dec24.json", () => {
  const p = pending!;
  it("three entries, in nine languages, dated nothing, and not in the tree", () => {
    expect(p.date).toBe("DATE_OF_DEPLOY");
    expect(p.entries.map((e) => e.key)).toEqual(HELD_KEYS);
    for (const e of p.entries) checkLanguages(e.key, (l) => e[l], true);
    const ts = source("src/data/changelog.ts");
    for (const k of HELD_KEYS) {
      expect(ts, k).not.toMatch(new RegExp(`id: "${k}"`));
      for (const l of LOCALES) expect(Object.keys(shard(l)), `${l} ${k}`).not.toContain(k);
    }
  });

  it("the applier takes them as they are: three lines at the top, three keys at the end of each shard", () => {
    const out = applyPending({ pending: p, date: "2026-12-26", read });
    expect(out.error).toBeUndefined();
    const ts = out.files!["src/data/changelog.ts"];
    const head = "export const changelog: ChangelogEntry[] = [\n";
    const added = ts.slice(ts.indexOf(head) + head.length).split("\n").slice(0, HELD_KEYS.length);
    expect(added.map((l: string) => /id: "([A-Za-z0-9]+)", date: "2026-12-26"/.exec(l)?.[1])).toEqual(HELD_KEYS);
    for (const l of LOCALES) expect(Object.keys(JSON.parse(out.files![`src/i18n/changelog/${l}.json`]).changelogEntries).slice(-3), l).toEqual(HELD_KEYS);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// SECTION 52l.
const S52L = "scripts/verify-deploy.d/52l-changelog1224.sh";
const sectionText = () => source(S52L);
const heredoc = (name: string) => (new RegExp(`<<'${name}'\\n([\\s\\S]*?)\\n${name}\\n`).exec(sectionText())?.[1].split("\n") ?? []);

describe("section 52l names what it judges", () => {
  it("the applied keys and English titles, and the held keys, as the tree and the pending file have them", () => {
    const en = shard("en");
    expect(sectionText()).toContain(`VD52L_KEYS="${APPLIED.join(" ")}"`);
    expect(sectionText()).toContain(`VD52L_FIRST=${APPLIED[0]}\n`);
    expect(sectionText()).toContain(`VD52L_HELDKEYS="${HELD_KEYS.join(" ")}"`);
    expect(heredoc("VD52L_TITLES")).toEqual(APPLIED.map((k) => `${k}|${en[k].title}`));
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
const KEY = "pk_test_SECRET_52l";
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#x27;");
const LANGS = ["en-GB", "de", "es", "fr", "hi", "nl", "pt", "tl"];
const clChunk = (l: string) => `${l}-${l.replace("-", "").toUpperCase()}CL0001.js`;
const ANCHOR = { workdayCompanyPagesLostTheirFacts: { title: "x", description: "y" } };
const chunkOf = (entries: Record<string, unknown>) => `const e=${JSON.stringify({ changelogEntries: entries })};export{e as default};`;
const ENTRY = `const lazy=[()=>import("./rb-en_all-ALL00001.js"),()=>import("./en-CHLG0001.js"),${LANGS.map((l) => `()=>import("./${clChunk(l)}")`).join(",")},()=>import("./Account-ACCT0001.js"),()=>import("./Jobs-JOBS0001.js")];export{lazy as a};`;
const q = (k: string) => `t("${k}","x");`;
const OLD_BUILDS = { "job-board": "job-board.2026-09-09.116", "job-fit": "job-fit.2026-12-21.1", "application-fit": "application-fit.2026-12-19.1", "agent-mcp": "agent-mcp.2026-12-21.1", "public-api": "public-api.2026-12-21.1", "send-search-digest": "send-search-digest.2026-12-20.1", "job-alerts": "job-alerts.2026-12-20.1" };
const NEW_BUILDS = { "job-board": "job-board.2026-09-09.118", "job-fit": "job-fit.2026-12-23.1", "application-fit": "application-fit.2026-12-22.2", "agent-mcp": "agent-mcp.2026-12-22.2", "public-api": "public-api.2026-12-22.2", "send-search-digest": "send-search-digest.2026-12-22.2", "job-alerts": "job-alerts.2026-12-22.1" };
// Production on 2026-12-24: the frontend round is served, the functions are not.
const TODAY = {
  // The board reaches the panel through a lazy chunk, as the minifier prints it.
  jobs: 'const F=()=>import("./FitCheckPanel-FIT00001.js");' + q("jobsPage.notScoredChip"),
  fit: ["stillAsking", "forgetResume", "openPosting", "retry", "needTitle"].map((k) => q(`fitCheck.${k}`)).join(""),
  acc: ["markNoResponse", "notInterested", "undo", "rowFitPct"].map((k) => q(`accountView.${k}`)).join("") + ["ivCalAdd", "ivCalGoogle", "ivCalPrep"].map((k) => q(`accountTools.${k}`)).join(""),
  builds: OLD_BUILDS as Record<string, string>,
  stl: JSON.stringify({ jobs: [], total: 1467, locationSearched: ["Saint Louis", "St. Louis"] }),
  ymca: JSON.stringify({ total: 254, jobs: [{ company: "YMCA of Greater Boston", location: "Roxbury YMCA" }] }),
  austx: JSON.stringify({ total: 64, jobs: [{ location: "Austin, TX" }, { location: "Austin, MN, United States" }, { location: "Lakeway" }] }),
};
type Prod = typeof TODAY;
const DEPLOYED: Prod = { ...TODAY, builds: NEW_BUILDS, austx: JSON.stringify({ total: 60, jobs: [{ location: "Austin, TX" }, { location: "Round Rock, TX, United States" }, { location: "Lakeway" }, { location: "Remote, US" }] }) };
type Mode = { prod: Prod; published: boolean; held: boolean; langs?: Partial<Record<string, string>>; heldServed?: boolean };
const EN = shard("en");
const DATE_OF = (k: string) => NEW[k] ?? "2026-12-21";
const allEntries = (l: string) => { const s = shard(l); return Object.fromEntries(APPLIED.map((k) => [k, s[k]])); };
const crawlerPage = () => `<html><body>${APPLIED.map((k) => `<article><p class="x">${DATE_OF(k)} · Fixed</p><h2 class="y">${esc(EN[k].title)}</h2></article>`).join("")}</body></html>`;

function routesOf(m: Mode) {
  const p = m.prod;
  const S = "https://site\\.test";
  const F = "https://p\\.supabase\\.co/functions/v1";
  const enEntries = { ...ANCHOR, ...(m.published ? allEntries("en") : {}), ...(m.heldServed ? { [HELD_KEYS[1]]: { title: "x", description: "y" } } : {}) };
  const list = (body: string, needle: string) => ({ match: `^POST ${F}/job-board .*${needle}`, body });
  return [
    { match: `^GET ${S}/changelog$`, body: m.published ? crawlerPage() : "<html><body></body></html>" },
    { match: `^GET ${S}/$`, body: `<html><head><script type="module" crossorigin src="/assets/index-ENTRY001.js"></script></head></html>` },
    { match: `^GET ${S}/assets/index-ENTRY001\\.js$`, body: ENTRY },
    { match: `^GET ${S}/assets/rb-en_all-ALL00001\\.js$`, body: "const s={};export{s as default};" },
    { match: `^GET ${S}/assets/en-CHLG0001\\.js$`, body: chunkOf(enEntries) },
    ...LANGS.map((l) => ({ match: `^GET ${S}/assets/${clChunk(l).replace(/\./g, "\\.")}$`, body: m.langs?.[l] ?? chunkOf(m.published ? { ...ANCHOR, ...allEntries(l) } : ANCHOR) })),
    { match: `^GET ${S}/assets/Jobs-JOBS0001\\.js$`, body: p.jobs },
    { match: `^GET ${S}/assets/FitCheckPanel-FIT00001\\.js$`, body: p.fit },
    { match: `^GET ${S}/assets/Account-ACCT0001\\.js$`, body: p.acc },
    ...Object.entries(p.builds).map(([fn, b]) => ({ match: `^OPTIONS ${F}/${fn}$`, headers: { "x-fn-build": b }, body: "" })),
    list(p.stl, '"location":"Saint Louis"'),
    list(p.ymca, '"q":"YMCA of Greater Boston"'),
    list(p.austx, '"location":"Austin, TX"'),
  ];
}

const dirs: string[] = [];
afterAll(() => { for (const d of dirs) { try { rmSync(d, { recursive: true, force: true }); } catch { /* best effort */ } } });

function run(m: Mode): { lines: string[]; calls: string[]; env: string } {
  const dir = mkdtempSync(join(tmpdir(), "vd-52l-"));
  dirs.push(dir);
  for (const d of ["bin", "scripts", "docs/changelog-pending", "src/data"]) mkdirSync(join(dir, d), { recursive: true });
  writeFileSync(join(dir, "bin", "curl"), FAKE_CURL);
  chmodSync(join(dir, "bin", "curl"), 0o755);
  copyFileSync(resolve(ROOT, "scripts/verify-us-english.sh"), join(dir, "scripts/verify-us-english.sh"));
  if (m.held) writeFileSync(join(dir, PENDING_PATH), JSON.stringify({ date: "DATE_OF_DEPLOY", entries: [] }));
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
const verdict = (lines: string[], id: string) => lines.find((l) => new RegExp(`^(PASS|FAIL|INFO)  (HOLD )?${id} `).test(l)) ?? "";

describe("section 52l, run against a fake production", () => {
  it("today, before the publish and the deploy: the live claims PASS, the held ones are INFO HOLD, nothing is FAIL, nothing is written", () => {
    const { lines, calls, env } = run({ prod: TODAY, published: false, held: true });
    expect(lines.filter((l) => !/^(PASS|FAIL|INFO)  /.test(l) && !l.startsWith("== ")), show(lines)).toEqual([]);
    expect(lines.filter((l) => l.startsWith("FAIL")), show(lines)).toEqual([]);
    for (const id of ["L1", "L2", "L3", "L4", "L5"]) expect(verdict(lines, id), `${id}${show(lines)}`).toMatch(new RegExp(`^PASS  ${id} `));
    for (const id of ["P1", "P2", "P3"]) expect(verdict(lines, id), `${id}${show(lines)}`).toMatch(new RegExp(`^INFO  HOLD ${id} `));
    expect(verdict(lines, "P3")).toContain("job-board.2026-09-09.117");
    expect(lines.at(-1)).toBe("INFO  the 24 December pending entries stay held: 3 of 3 claims are not live yet");
    expect(calls.filter((c) => !/^(GET|OPTIONS) /.test(c) && !/^POST https:\/\/p\.supabase\.co\/functions\/v1\/job-board \{"action":"list"/.test(c)), calls.join("\n")).toEqual([]);
    expect(env).toBe(`${KEY}|rb_test|https://p.supabase.co|https://site.test|ua`);
  }, RUN_BUDGET);

  it("after the deploy: every held claim is PASS and the closing line says to apply dec24.json", () => {
    const { lines } = run({ prod: DEPLOYED, published: false, held: true });
    expect(lines.filter((l) => l.startsWith("FAIL") || l.includes("HOLD")), show(lines)).toEqual([]);
    expect(lines.at(-1)).toMatch(/^PASS {2}every claim the held 24 December entries make is live: apply them with node scripts\/apply-pending-changelog\.mjs docs\/changelog-pending\/dec24\.json/);
  }, RUN_BUDGET);

  it("a deploy that still serves Austin, MN for Austin, TX holds P3; applied, a claim production stops holding is a FAIL", () => {
    const half = run({ prod: { ...DEPLOYED, austx: TODAY.austx }, published: false, held: true });
    expect(verdict(half.lines, "P3"), show(half.lines)).toMatch(/^INFO  HOLD P3 1 Austin, TX rows name another state: Austin, MN/);
    const broken: Prod = { ...TODAY, acc: TODAY.acc.replace('"accountView.undo"', '"accountView.undone"'), stl: JSON.stringify({ jobs: [], locationSearched: ["Saint Louis"] }) };
    const { lines } = run({ prod: broken, published: false, held: false });
    const failed = lines.filter((l) => l.startsWith("FAIL")).map((l) => /^FAIL {2}(\w+) /.exec(l)?.[1]);
    expect(failed.sort(), show(lines)).toEqual(["L2", "L4", "P1", "P2", "P3"]);
    expect(verdict(lines, "L2")).toContain("accountView.undo");
  }, RUN_BUDGET);

  it("published: every title is on the crawler page with its own date, a language without the keys is a FAIL, and a held entry served early is a FAIL", () => {
    const { lines } = run({ prod: TODAY, published: true, held: true, langs: { nl: chunkOf(ANCHOR) }, heldServed: true });
    for (const k of APPLIED) expect(lines, show(lines)).toContain(`PASS  /changelog serves crawlers "${EN[k].title}", dated ${DATE_OF(k)}`);
    expect(lines.filter((l) => l.startsWith("FAIL")), show(lines)).toEqual([
      expect.stringMatching(/^FAIL {2}the nl changelog strings \(nl-NLCL0001\.js\) lack /),
      expect.stringMatching(/^FAIL {2}the US English changelog chunk carries browsingTheJobBoardNoLongerUsesUpYourCheckFit while this checkout still holds them/),
    ]);
    for (const l of LANGS.filter((x) => x !== "nl")) expect(lines, show(lines)).toContain(`PASS  the ${l} changelog strings (${clChunk(l)}) carry all sixteen 24 December entries`);
  }, RUN_BUDGET);
});
