// @vitest-environment node
/**
 * THE CHANGELOG OF 27 DECEMBER SAYS ONLY WHAT IS LIVE.
 *
 * The standing rule (2026-10-10): an entry only for a change that is live and
 * checked live, dated the day it went live, in nine languages. On 2026-12-27
 * the site serves 98f6c2d29 and job-board answers 2026-09-09.119 (catalogue
 * 44,623), so two entries describe what a seeker or member would notice,
 * newest first:
 *   - 31 more employers, chosen from searches that came back thin, on
 *     Personio 13, Workable 11, Greenhouse 6 and Ashby 1, two healthcare
 *     staffing firms carrying the agency label;
 *   - account round 12: Follow-ups to send on Today, the recruiter your notes
 *     name greeted in the draft (its notes column is applied), the interview
 *     ask taking the time and saving on Save, stage and Closed counts over
 *     every row, a saved search saying it could not check, Do next naming a
 *     row ready to apply with I applied: mark it, Companies you follow
 *     retrying once, Unfollow named with the company.
 * Not written: the search-engine work of PR 180 (crawler-only titles,
 * og:locale, breadcrumbs), the admin lockout and owner pages, the analytics
 * and Remote filter work (not merged).
 * Held here: the dates and order, the nine languages (British English the US
 * text with CV for résumé; every other language its own text; German says
 * Sie, never du; Hindi in Devanagari; no AI product named; no quotation mark
 * and no internal name in the new text), and section 52o, run in bash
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
const BOARD = "thirtyOneMoreEmployersOnTheBoardChosenFromSearchesThatFoundFewJobs";
const ACCOUNT = "todayListsEveryFollowUpToSendAndGreetsTheRecruiterYourNotesName";
const APPLIED = [BOARD, ACCOUNT];
const TAGS: Record<string, string> = { [BOARD]: '["new"]', [ACCOUNT]: '["new", "improved"]' };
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

describe("the round that went live on 27 December is applied, dated that day", () => {
  const ts = source("src/data/changelog.ts");
  const head = "export const changelog: ChangelogEntry[] = [\n";
  const topAll = ts.slice(ts.indexOf(head) + head.length).split("\n").slice(0, APPLIED.length + 40);

  it("two lines at the top of changelog.ts, each dated 2026-12-27 with its tags, and 26 December right after", () => {
    // Later days sit above them (31 December's sixteen); 27 December's two still lead what is older.
    const top = topAll.filter((l) => !/date: "2026-12-(2[89]|3[01])"/.test(l));
    expect(top.slice(0, 2)).toEqual(APPLIED.map((k) => `  { id: "${k}", date: "2026-12-27", tags: ${TAGS[k]} },`));
    expect(top[2]).toMatch(/date: "2026-12-26"/);
    const ids = [...ts.matchAll(/id: "([A-Za-z0-9]+)"/g)].map((m) => m[1]);
    for (const k of APPLIED) expect(ids.filter((x) => x === k), k).toHaveLength(1);
    expect(existsSync(resolve(ROOT, "docs/changelog-pending/dec27.json"))).toBe(false);
  });

  it("every one is in nine languages and keeps the house rules", () => {
    const shards = Object.fromEntries(LOCALES.map((l) => [l, shard(l)]));
    for (const k of APPLIED) checkLanguages(k, (l) => shards[l][k]);
  });

  it("the entries say what went live, with the numbers the board shipped", () => {
    const en = shard("en");
    const t = (k: string) => `${en[k].title} ${en[k].description}`;
    const fx = JSON.parse(source("src/test/fixtures/board-1227-jobs-from-searches.json"));
    const by = (v: string) => fx.appended.filter((b: { key: string }) => b.key.startsWith(`${v}:`)).length;
    expect(fx.appended).toHaveLength(31);
    expect(fx.catalogue).toEqual({ before: 44592, after: 44623 });
    expect(t(BOARD)).toMatch(/^31 more employers/);
    expect(t(BOARD)).toContain(`${by("personio")} that post their jobs through Personio, ${by("workable")} through Workable, ${by("greenhouse")} through Greenhouse and ${by("ashby")} through Ashby`);
    expect(fx.appended.filter((b: { agency?: boolean }) => b.agency === true)).toHaveLength(2);
    expect(t(BOARD)).toMatch(/Two are healthcare staffing firms .* carry the agency label/);
    expect(t(BOARD)).toMatch(/at least 3 open jobs, with at least 1 posted in the last 30 days/);
    expect(t(BOARD)).toMatch(/from 20 to 26 December/);
    expect(t(BOARD)).toMatch(/nurse, accountant, software engineer, maintenance technician, data analyst/);
    expect(t(BOARD)).toMatch(/New York, Texas, London and Germany/);
    expect(t(ACCOUNT)).toMatch(/Follow-ups to send list/);
    expect(t(ACCOUNT)).toMatch(/quiet for a week or more/);
    expect(t(ACCOUNT)).toMatch(/Recruiter: Jane Doe, the draft greets that person by name/);
    expect(t(ACCOUNT)).toMatch(/Nothing is sent for you/);
    expect(t(ACCOUNT)).toMatch(/also asks for the time, and saves both when you press Save/);
    expect(t(ACCOUNT)).toMatch(/not only the first 100 on the page/);
    expect(t(ACCOUNT)).toMatch(/could not check for new jobs now says so/);
    expect(t(ACCOUNT)).toMatch(/I applied: mark it/);
    expect(t(ACCOUNT)).toMatch(/tries once more by itself/);
    expect(t(ACCOUNT)).toMatch(/named Unfollow and the company/);
  });

  it("the recruiter part is claimed only because its notes column is applied", () => {
    const journal = source("drizzle/migrations/meta/_journal.json");
    expect(journal).toContain("20261225100000");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// SECTION 52o.
const S52O = "scripts/verify-deploy.d/52o-changelog1227.sh";
const sectionText = () => source(S52O);
const heredoc = (name: string) => (new RegExp(`<<'${name}'\\n([\\s\\S]*?)\\n${name}\\n`).exec(sectionText())?.[1].split("\n") ?? []);

describe("section 52o names what it judges", () => {
  it("the applied keys and English titles, as the tree has them", () => {
    const en = shard("en");
    expect(sectionText()).toContain(`VD52O_KEYS="${APPLIED.join(" ")}"`);
    expect(sectionText()).toContain(`VD52O_FIRST=${APPLIED[0]}\n`);
    expect(heredoc("VD52O_TITLES")).toEqual(APPLIED.map((k) => `${k}|${en[k].title}`));
  });

  it("the keys it looks for are the ones the live code reads", () => {
    const acc = JSON.parse(source("src/i18n/shards/account/en.json")).accountView;
    expect(acc.fuqTitle_other).toBe("{{n}} follow-ups to send");
    expect(acc.followUpHiName).toBeTruthy();
    expect(acc.ivAskTime).toBe("Time (optional)");
    expect(acc.ssUnchecked).toBeTruthy();
    expect(acc.ssQuietUnchecked).toBeTruthy();
    expect(acc.readyDoMarkApplied).toBe("I applied: mark it");
    expect(acc.unfollowLabel).toBe("Unfollow: {{company}}");
    expect(source("src/components/account/FollowUpQueue.tsx")).toContain('t("accountView.fuqTitle"');
    expect(source("src/lib/follow-up-queue.ts")).toContain('t("accountView.followUpHiName"');
    expect(source("src/pages/Account.tsx")).toContain('t("accountView.ivAskTime"');
    expect(source("src/pages/Account.tsx")).toContain('t("accountView.closedMoreOlder"');
    expect(source("src/pages/Account.tsx")).toContain('t("accountView.doReady"');
    expect(source("src/components/account/ApplyReadyLine.tsx")).toContain('t("accountView.readyDoMarkApplied"');
    expect(source("src/components/account/SavedSearchNews.tsx")).toContain('t("accountView.ssQuietUnchecked"');
    expect(source("src/components/account/SavedSearchesCard.tsx")).toContain('t("accountView.ssUnchecked"');
    expect(source("src/components/account/CompaniesYouFollow.tsx")).toContain('"Unfollow: {{company}}"');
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
const KEY = "pk_test_SECRET_52o";
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#x27;");
const LANGS = ["en-GB", "de", "es", "fr", "hi", "nl", "pt", "tl"];
const clChunk = (l: string) => `${l}-${l.replace("-", "").toUpperCase()}CL0001.js`;
const ANCHOR = { workdayCompanyPagesLostTheirFacts: { title: "x", description: "y" } };
const chunkOf = (entries: Record<string, unknown>) => `const e=${JSON.stringify({ changelogEntries: entries })};export{e as default};`;
const ENTRY = `const lazy=[()=>import("./rb-en_all-ALL00001.js"),()=>import("./en-CHLG0001.js"),${LANGS.map((l) => `()=>import("./${clChunk(l)}")`).join(",")},()=>import("./Account-ACCT0001.js")];export{lazy as a};`;
const q = (k: string) => `t("${k}","x");`;
const ACC_KEYS = ["accountView.fuqTitle", "accountView.followUpHiName", "accountView.ivAskTime", "accountView.ssUnchecked", "accountView.ssQuietUnchecked", "accountView.readyDoMarkApplied", "accountView.doReady", "accountView.closedMoreOlder"];
const ROWS = (agency: boolean, n = 3) => JSON.stringify({ total: n, jobs: Array.from({ length: n }, (_, i) => ({ id: `v${i}`, company: "VitalHire", agency })) });
// Production on 2026-12-27, as section 52o read it: the round is served.
const TODAY = {
  acc: 'const Q=()=>import("./FollowUpQueue-FUQ00001.js");' + ACC_KEYS.slice(2).map(q).join("") + 't("accountView.unfollowLabel","Unfollow: {{company}}",{company:n});',
  fuq: q("accountView.fuqTitle") + q("accountView.followUpHiName"),
  jobBoard: "job-board.2026-09-09.119",
  catalog: 44623,
  agencyRows: ROWS(true),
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
    { match: `^GET ${S}/changelog$`, body: m.published ? crawlerPage(m.dated ?? "2026-12-27") : "<html><body></body></html>" },
    { match: `^GET ${S}/$`, body: `<html><head><script type="module" crossorigin src="/assets/index-ENTRY001.js"></script></head></html>` },
    { match: `^GET ${S}/assets/index-ENTRY001\\.js$`, body: ENTRY },
    { match: `^GET ${S}/assets/rb-en_all-ALL00001\\.js$`, body: "const s={};export{s as default};" },
    { match: `^GET ${S}/assets/en-CHLG0001\\.js$`, body: chunkOf({ ...ANCHOR, ...(m.published ? allEntries("en") : {}) }) },
    ...LANGS.map((l) => ({ match: `^GET ${S}/assets/${clChunk(l).replace(/\./g, "\\.")}$`, body: m.langs?.[l] ?? chunkOf(m.published ? { ...ANCHOR, ...allEntries(l) } : ANCHOR) })),
    { match: `^GET ${S}/assets/Account-ACCT0001\\.js$`, body: p.acc },
    { match: `^GET ${S}/assets/FollowUpQueue-FUQ00001\\.js$`, body: p.fuq },
    { match: `^OPTIONS ${F}/job-board$`, headers: { "x-fn-build": p.jobBoard }, body: "" },
    { match: `^POST ${F}/job-board \\{"action":"status"\\}$`, body: JSON.stringify({ catalogSize: p.catalog }) },
    { match: `^POST ${F}/job-board \\{"action":"list","companies":\\["vitalhire","workfitstaffing"\\]`, body: p.agencyRows },
  ];
}

const dirs: string[] = [];
afterAll(() => { for (const d of dirs) { try { rmSync(d, { recursive: true, force: true }); } catch { /* best effort */ } } });

function run(m: Mode): { lines: string[]; calls: string[]; env: string } {
  const dir = mkdtempSync(join(tmpdir(), "vd-52o-"));
  dirs.push(dir);
  for (const d of ["bin", "scripts", "src/data"]) mkdirSync(join(dir, d), { recursive: true });
  writeFileSync(join(dir, "bin", "curl"), FAKE_CURL);
  chmodSync(join(dir, "bin", "curl"), 0o755);
  copyFileSync(resolve(ROOT, "scripts/verify-us-english.sh"), join(dir, "scripts/verify-us-english.sh"));
  writeFileSync(join(dir, "src/data/changelog.ts"), source("src/data/changelog.ts"));
  writeFileSync(join(dir, "routes.json"), JSON.stringify(routesOf(m)));
  writeFileSync(join(dir, "calls.log"), "");
  writeFileSync(join(dir, "run.sh"), `set -u\nK=${KEY}; RB=rb_test; B=https://p.supabase.co; SITE=https://site.test; UA=ua\n${J_FN}\n${BUILD_GE}\n` + sectionText().split("/tmp/").join(`${dir}/`) + `\nprintf '%s|%s|%s|%s|%s\\n' "$K" "$RB" "$B" "$SITE" "$UA" > "${dir}/env.out"\n`);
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

describe("section 52o, run against a fake production", () => {
  it("before the publish: every claim is PASS, the entries wait with an INFO, nothing is FAIL, nothing is written", () => {
    const { lines, calls, env } = run({ prod: TODAY, published: false });
    expect(lines.filter((l) => !/^(PASS|FAIL|INFO)  /.test(l) && !l.startsWith("== ")), show(lines)).toEqual([]);
    expect(lines.filter((l) => l.startsWith("FAIL")), show(lines)).toEqual([]);
    for (const id of ["L1", "L2"]) expect(verdict(lines, id), `${id}${show(lines)}`).toMatch(new RegExp(`^PASS  ${id} `));
    expect(verdict(lines, "L1")).toContain("job-board.2026-09-09.119 carries 44623 boards; 3 rows from VitalHire, every one labelled agency");
    expect(lines.some((l) => /^INFO {2}the 27 December entries are applied but the US English changelog chunk \(en-CHLG0001\.js\) does not carry them yet/.test(l)), show(lines)).toBe(true);
    // Only reads: GETs, preflights, and the board's two probe reads.
    expect(calls.filter((c) => !/^(GET|OPTIONS) /.test(c)).map((c) => /"action":"(\w+)"/.exec(c)?.[1]), calls.join("\n")).toEqual(["status", "list"]);
    expect(env).toBe(`${KEY}|rb_test|https://p.supabase.co|https://site.test|ua`);
  }, RUN_BUDGET);

  it("published: every title is on the crawler page dated 2026-12-27 and every language carries both; a missing language is a FAIL", () => {
    const { lines } = run({ prod: TODAY, published: true, langs: { hi: chunkOf(ANCHOR) } });
    expect(lines, show(lines)).toContain("PASS  the US English changelog chunk (en-CHLG0001.js) carries the 27 December entries: every line about them is judged");
    for (const k of APPLIED) expect(lines, show(lines)).toContain(`PASS  /changelog serves crawlers "${EN[k].title}", dated 2026-12-27`);
    expect(lines.filter((l) => l.startsWith("FAIL")), show(lines)).toEqual([expect.stringMatching(/^FAIL {2}the hi changelog strings \(hi-HICL0001\.js\) lack /)]);
    for (const l of LANGS.filter((x) => x !== "hi")) expect(lines, show(lines)).toContain(`PASS  the ${l} changelog strings (${clChunk(l)}) carry both 27 December entries`);
  }, RUN_BUDGET);

  it("a new board with no row yet is INFO, not a FAIL", () => {
    const { lines } = run({ prod: { ...TODAY, agencyRows: JSON.stringify({ total: 0, jobs: [] }) }, published: false });
    expect(verdict(lines, "L1"), show(lines)).toMatch(/^PASS {2}L1 .*no row yet from either staffing firm/);
    expect(lines.some((l) => /^INFO {2}L1 neither staffing firm/.test(l)), show(lines)).toBe(true);
    expect(lines.filter((l) => l.startsWith("FAIL")), show(lines)).toEqual([]);
  }, RUN_BUDGET);

  it("a claim production stops holding is a FAIL, and so is a wrong date", () => {
    const broken: Prod = {
      ...TODAY,
      fuq: TODAY.fuq.replace('"accountView.followUpHiName"', '"accountView.followUpHi"'),
      agencyRows: ROWS(false),
    };
    const { lines } = run({ prod: broken, published: true, dated: "2026-12-26" });
    const failed = lines.filter((l) => /^FAIL {2}L\d /.test(l)).map((l) => /^FAIL {2}(L\d) /.exec(l)?.[1]);
    expect(failed.sort(), show(lines)).toEqual(["L1", "L2"]);
    expect(verdict(lines, "L1")).toContain("3 of 3 rows from the two staffing firms do not carry the agency label");
    expect(verdict(lines, "L2")).toContain("accountView.followUpHiName");
    expect(verdict(lines, "L2")).not.toContain("accountView.fuqTitle");
    expect(lines, show(lines)).toContain(`FAIL  /changelog dates "${EN[APPLIED[0]].title}" 2026-12-26, want 2026-12-27, the date changelog.ts gives it`);
  }, RUN_BUDGET);

  it("a board that has not shipped the 31 employers is a FAIL, and makes no board read", () => {
    const { lines, calls } = run({ prod: { ...TODAY, jobBoard: "job-board.2026-09-09.118" }, published: false });
    expect(verdict(lines, "L1"), show(lines)).toBe("FAIL  L1 job-board answers job-board.2026-09-09.118, not yet 2026-09-09.119, so the 31 employers are not served");
    expect(calls.filter((c) => c.startsWith("POST ")), calls.join("\n")).toEqual([]);
  }, RUN_BUDGET);

  it("a catalogue smaller than the one shipped is a FAIL", () => {
    const { lines } = run({ prod: { ...TODAY, catalog: 44592 }, published: false });
    expect(verdict(lines, "L1"), show(lines)).toContain("carries 44592 boards, fewer than the 44,623");
  }, RUN_BUDGET);
});
