// @vitest-environment node
/**
 * THE CHANGELOG OF THE 19 DECEMBER ROUND WAITS FOR A LIVE READ.
 *
 * Eight entries written on 2026-12-19, before the round they describe was
 * deployed (fix/1219-account-value-audit with land/1219-all and the account
 * round, board/1219-demand-adds, fix/1219-posting-closure). The owner asked
 * for them; the standing rule is that an entry follows a verified deploy,
 * dated the day its change went live. So they wait in
 * docs/changelog-pending/dec19.json, dated DATE_OF_DEPLOY, and
 * scripts/apply-pending-changelog.mjs applies them only once section 52k of
 * the verifier prints PASS for every claim they make.
 *
 * Held here:
 *   - the pending file: eight entries in nine languages, no placeholder, no
 *     AI product but Claude and ChatGPT (and those only in the connector
 *     entry), no quotation mark, British English the US text with CV for
 *     résumé, Hindi in Devanagari, no translation the English copied;
 *   - the tree does not carry them, and the applier takes them as they are;
 *   - section 52k names the same keys and titles, every sentence of every
 *     English description carries a claim it checks, and every claim has a
 *     check;
 *   - run in bash against a fake curl: held with nothing live, every claim is
 *     INFO HOLD and the run is not red; held with everything live, every claim
 *     is PASS and the batch may be applied; applied, a claim production does
 *     not hold is a FAIL; published, each title is judged on the crawler page
 *     and a language that lacks the keys is a FAIL.
 */
import { afterAll, describe, expect, it } from "vitest";
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { applyPending, LOCALES } from "../../scripts/apply-pending-changelog.mjs";

const ROOT = resolve(__dirname, "../..");
const source = (p: string) => readFileSync(resolve(ROOT, p), "utf8");
const read = (p: string) => { try { return readFileSync(resolve(ROOT, p), "utf8"); } catch { return null; } };
const PENDING_PATH = "docs/changelog-pending/dec19.json";
type Text = { title: string; description: string };
type Entry = { key: string; category: string } & Record<string, Text>;
const HELD = existsSync(resolve(ROOT, PENDING_PATH));
const pending = HELD ? (JSON.parse(source(PENDING_PATH)) as { date: string; entries: Entry[] }) : null;

const KEYS = [
  "jobsForYouInYourAccountAndANewAccountGetsThereInOneStep",
  "theTrackerShowsWhatTheBoardKnowsAboutEachApplication",
  "yourMarketAndKnowYourNumberShowWhatPostingsForYourRoleState",
  "interviewPrepFromThePostingAndFollowTheCompaniesYouWant",
  "everyEmailYourAccountCanGetIsInOnePlaceAndSignUpLinksWorkOnAnyDevice",
  "aChicagoSearchCoversItsSuburbsAndSearchesFromYourResumeLookWhereYouLive",
  "ourConnectorInClaudeAndChatGptTakesAJobHoweverItIsSent",
  "arriveLogisticsIbottaAndSpotHeroJoinTheBoardAndTheHomepageLoadsSooner",
];
const CONNECTOR = "ourConnectorInClaudeAndChatGptTakesAJobHoweverItIsSent";
const OTHERS = ["de", "es", "fr", "hi", "nl", "pt", "tl"];
// Case-sensitive: the Spanish llama (calls) is not Llama.
const OTHER_AI = /Cursor|Gemini|Copilot|OpenAI|Anthropic|\bGPT\b|GPT-|Perplexity|Mistral|Llama|Grok/;
const quotesIn = (s: string) => s.replace(/(?<=\p{L})[’'](?=\p{L})/gu, "").match(/[“”„«»"‘’‚‹›]/g) ?? [];

describe.skipIf(!HELD)("the 19 December entries wait in docs/changelog-pending/dec19.json", () => {
  const p = pending!;
  const text = (e: Entry, l: string) => `${e[l].title} ${e[l].description}`;

  it("eight entries, in this order, in nine languages, dated nothing", () => {
    expect(p.date).toBe("DATE_OF_DEPLOY");
    expect(p.entries.map((e) => e.key)).toEqual(KEYS);
    for (const e of p.entries) for (const l of LOCALES) {
      expect(e[l]?.title?.length, `${e.key} ${l}`).toBeGreaterThan(20);
      expect(e[l]?.description?.length, `${e.key} ${l}`).toBeGreaterThan(200);
      expect(text(e, l), `${e.key} ${l}`).not.toMatch(/DATE_OF_DEPLOY|\{\{/);
    }
  });

  it("no AI product but Claude and ChatGPT, and those only in the connector entry; no quotation mark", () => {
    for (const e of p.entries) for (const l of LOCALES) {
      const s = text(e, l);
      expect(s, `${e.key} ${l}`).not.toMatch(OTHER_AI);
      if (e.key === CONNECTOR) expect(s, `${e.key} ${l}`).toMatch(/Claude.*ChatGPT/);
      else expect(s, `${e.key} ${l}`).not.toMatch(/Claude|ChatGPT/);
      expect(quotesIn(s), `${e.key} ${l}`).toEqual([]);
    }
  });

  it("British English is the US text with CV for résumé; every other language is its own text; Hindi is in Devanagari", () => {
    for (const e of p.entries) {
      for (const f of ["title", "description"] as const) {
        expect(e["en-GB"][f]).toBe(e.en[f].replace(/résumé/g, "CV"));
        for (const l of OTHERS) expect(e[l][f], `${e.key} ${l} ${f}`).not.toBe(e.en[f]);
      }
      expect(text(e, "en-GB")).not.toMatch(/résumé|resume/i);
      expect((text(e, "hi").match(/[ऀ-ॿ]/g) ?? []).length, e.key).toBeGreaterThan(200);
    }
  });

  it("the tree does not carry them before the round verifies", () => {
    const ts = source("src/data/changelog.ts");
    for (const k of KEYS) {
      expect(ts, k).not.toMatch(new RegExp(`id: "${k}"`));
      for (const l of LOCALES) expect(Object.keys(JSON.parse(source(`src/i18n/changelog/${l}.json`)).changelogEntries), `${l} ${k}`).not.toContain(k);
    }
  });

  it("the applier takes them as they are: eight lines at the top of changelog.ts, eight keys at the end of each shard", () => {
    const out = applyPending({ pending: p, date: "2026-12-21", read });
    expect(out.error).toBeUndefined();
    const ts = out.files!["src/data/changelog.ts"];
    const head = "export const changelog: ChangelogEntry[] = [\n";
    const added = ts.slice(ts.indexOf(head) + head.length).split("\n").slice(0, KEYS.length);
    expect(added.map((l: string) => /id: "([A-Za-z0-9]+)", date: "2026-12-21"/.exec(l)?.[1])).toEqual(KEYS);
    for (const l of LOCALES) {
      const keys = Object.keys(JSON.parse(out.files![`src/i18n/changelog/${l}.json`]).changelogEntries);
      expect(keys.slice(-KEYS.length), l).toEqual(KEYS);
    }
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// SECTION 52k.
const S52K = "scripts/verify-deploy.d/52k-changelog1219.sh";
const sectionText = () => source(S52K);
const heredoc = (name: string) => (new RegExp(`<<'${name}'\\n([\\s\\S]*?)\\n${name}\\n`).exec(sectionText())?.[1].split("\n") ?? []);
const CLAIMS = () => heredoc("VD52K_CLAIMS").map((x) => { const [check, id, ...rest] = x.split("|"); return { check, id, words: rest.join("|") }; });
const CHECKS = () => [...new Set(CLAIMS().map((c) => c.check))];
const sentencesOf = (d: string) => d.split(/(?<=[.!?])\s+(?=[A-Z])/);
const EN = Object.fromEntries((pending?.entries ?? []).map((e) => [e.key, e.en])) as Record<string, Text>;

describe.skipIf(!HELD)("section 52k pins each entry's claims to a check", () => {
  it("names the same eight keys and English titles as the pending file", () => {
    expect(sectionText()).toContain(`VD52K_KEYS="${KEYS.join(" ")}"`);
    expect(sectionText()).toContain(`VD52K_FIRST=${KEYS[0]}\n`);
    expect(heredoc("VD52K_TITLES")).toEqual(KEYS.map((k) => EN[k].title));
  });

  it("every claim's words are in its entry's English description, and every check is judged", () => {
    for (const c of CLAIMS()) {
      expect(KEYS, c.check).toContain(c.id);
      expect(EN[c.id].description, `${c.check} ${c.id}`).toContain(c.words);
    }
    for (const id of CHECKS()) expect(sectionText(), id).toMatch(new RegExp(`(judge|keysCheck)\\(\\s*"${id}"|\\["${id}",`));
  });

  it("every sentence of every English description carries a claim the section checks", () => {
    for (const k of KEYS) for (const s of sentencesOf(EN[k].description)) {
      expect(CLAIMS().some((c) => c.id === k && s.includes(c.words)), `${k}: no claim reads "${s}"`).toBe(true);
    }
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
const KEY = "pk_test_SECRET_52k";
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#x27;");
const LANGS = ["en-GB", "de", "es", "fr", "hi", "nl", "pt", "tl"];
const clChunk = (l: string) => `${l}-${l.replace("-", "").toUpperCase()}CL0001.js`;
const ANCHOR = { workdayCompanyPagesLostTheirFacts: { title: "x", description: "y" } };
const chunkOf = (entries: Record<string, unknown>) => `const e=${JSON.stringify({ changelogEntries: entries })};export{e as default};`;
const ENTRY = `const lazy=[()=>import("./rb-en_all-ALL00001.js"),()=>import("./en-CHLG0001.js"),${LANGS.map((l) => `()=>import("./${clChunk(l)}")`).join(",")},()=>import("./Account-ACCT0001.js"),()=>import("./Auth-AUTH0001.js"),()=>import("./Jobs-JOBS0001.js")];export{lazy as a};`;
const q = (k: string) => `t("${k}","x");`;
const A = (k: string) => q(`accountView.${k}`), T = (k: string) => q(`accountTools.${k}`);
// The shipped round as the minifier would print it: the account page reaches
// its cards through a lazy chunk, which reaches the tools through a static one.
const LIVE = {
  acc: 'const C=()=>import("./AccountCards-CARD0001.js");' + ["welcomeShowJobs", "cardFailed"].map(A).join("") + q("settingsCards.boundary.failed"),
  cards: 'import{N}from"./AccountTools-TOOL0001.js";import{Xe}from"./application-insights-INSG0001.js";' +
    ["jfyTitle", "jfySubNear", "jfySave", "jfyEmailMe", "fileUpload", "fileCheckTitle", "goalLine", "followUpDraftLabel", "intelChecked", "intelAgeUnstated", "intelHiring", "intelPay", "paceFast", "paceSlow", "insightsTitle", "insightsMonth", "followTitle", "followSearchPh", "followMailOff"].map(A).join("") +
    't("accountView.insightsRateNeed","Shown from {{min}} applications",{min:Xe});r.rpc("get_employer_layoff_filings",{p_tokens:s});' + q("settingsCards.notif.hereTitle") + q("settingsCards.notif.otherTitle") + q("settingsCards.call.timeout"),
  insights: "const Xe=5,Ye=3;export{Xe};",
  tools: ["mktTitle", "mktEmployersTitle", "mktModeTitle", "mktTermAdd", "mktPayLevelLeftOut", "negOpen", "negRangeTitle", "negOfferPlaced", "negNoteTitle", "negLimits", "prepMustTitle", "prepNiceTitle", "prepEvidence", "prepQuestionsTitle", "prepCopy", "prepPrint", "prepPrivate"].map(T).join(""),
  auth: q("auth.confirmAnyDevice") + q("auth.confirm.signupExpired") + q("auth.create.rule") + 'await n.auth.resend({type:"signup",email:a,options:{emailRedirectTo:r}});',
  jobs: q("boardUi.resumePlaceNear"),
  builds: { "job-board": "job-board.2026-09-09.111", "job-fit": "job-fit.2026-12-19.1", "agent-mcp": "agent-mcp.2026-12-19.1" } as Record<string, string>,
  chi: JSON.stringify({ jobs: [], total: 40, locationSearched: ["Chicago, IL", "Chicago", "Naperville", "Schaumburg", "Oak Brook"] }),
  aus: JSON.stringify({ jobs: [], total: 2, locationSearched: ["Austin, MN", "Austin, Minnesota"] }),
  spothero: JSON.stringify({ total: 9, jobs: [{ source: "greenhouse", location: "Chicago, IL" }] }),
  arrive: JSON.stringify({ total: 78, jobs: [{ source: "greenhouse", location: "Austin, TX" }, { source: "greenhouse", location: "Chicago, IL" }] }),
  ibotta: JSON.stringify({ total: 36, jobs: [{ source: "ashby", location: "Denver, CO" }] }),
  homeList: Array.from({ length: 40 }, (_, i) => `h${i}-HASH${i}.js`),
};
// Production before the round: the same pages without any of it.
const BEFORE: typeof LIVE = {
  ...LIVE,
  acc: q("accountView.trackerLoadMore"), cards: "", insights: "", tools: "", auth: q("auth.signIn"), jobs: q("boardUi.orderFitNoResumeTerms"),
  builds: { "job-board": "job-board.2026-09-09.107", "job-fit": "job-fit.2026-11-21.1", "agent-mcp": "agent-mcp.2026-12-12.1" },
  chi: JSON.stringify({ jobs: [], total: 14, locationSearched: ["Chicago, IL", "Chicago, Illinois", "Chicago,IL"] }),
  spothero: JSON.stringify({ jobs: [], total: 0, unknownCompanies: ["spothero"] }),
  arrive: JSON.stringify({ jobs: [], total: 0 }),
  ibotta: JSON.stringify({ total: 3, jobs: [{ source: "workday", location: "Denver, CO" }] }),
  homeList: Array.from({ length: 11 }, (_, i) => `h${i}-HASH${i}.js`),
};
type Prod = typeof LIVE;
type Mode = { prod: Prod; state: "held" | "applied" | "published"; langs?: Partial<Record<string, string>> };
const DATE = "2026-12-21";
const allEntries = (l: string) => Object.fromEntries(KEYS.map((k) => [k, pending!.entries.find((e) => e.key === k)![l]]));
const crawlerPage = () => `<html><head><meta name="description" content="Latest (${DATE}): ${esc(EN[KEYS[0]].title)}."></head><body>${KEYS.map((k) => `<article><p class="x">${DATE} · New</p><h2 class="y">${esc(EN[k].title)}</h2></article>`).join("")}</body></html>`;

function routesOf(m: Mode) {
  const p = m.prod;
  const S = "https://site\\.test";
  const F = "https://p\\.supabase\\.co/functions/v1";
  const pub = m.state === "published";
  const home = `<html><head><link rel="modulepreload" href="/assets/Footer-FOOT0001.js" fetchpriority="low"><script data-home-preload="1">if(location.pathname==="/"){((function(){return location.hash==="#upload"})()?["Index-IDX1.js"]:${JSON.stringify(p.homeList)}).forEach(function(f){});}</script><script type="module" crossorigin src="/assets/index-ENTRY001.js"></script></head></html>`;
  const list = (body: string, needle: string) => ({ match: `^POST ${F}/job-board .*${needle}`, body });
  return [
    { match: `^GET ${S}/changelog$`, body: pub ? crawlerPage() : "<html><body></body></html>" },
    { match: `^GET ${S}/$`, body: home },
    { match: `^GET ${S}/assets/index-ENTRY001\\.js$`, body: ENTRY },
    { match: `^GET ${S}/assets/rb-en_all-ALL00001\\.js$`, body: "const s={};export{s as default};" },
    { match: `^GET ${S}/assets/en-CHLG0001\\.js$`, body: chunkOf(pub ? { ...ANCHOR, ...allEntries("en") } : ANCHOR) },
    ...LANGS.map((l) => ({ match: `^GET ${S}/assets/${clChunk(l).replace(/\./g, "\\.")}$`, body: m.langs?.[l] ?? chunkOf(pub ? { ...ANCHOR, ...allEntries(l) } : ANCHOR) })),
    { match: `^GET ${S}/assets/Account-ACCT0001\\.js$`, body: p.acc },
    { match: `^GET ${S}/assets/AccountCards-CARD0001\\.js$`, body: p.cards },
    { match: `^GET ${S}/assets/AccountTools-TOOL0001\\.js$`, body: p.tools },
    { match: `^GET ${S}/assets/application-insights-INSG0001\\.js$`, body: p.insights },
    { match: `^GET ${S}/assets/Auth-AUTH0001\\.js$`, body: p.auth },
    { match: `^GET ${S}/assets/Jobs-JOBS0001\\.js$`, body: p.jobs },
    ...Object.entries(p.builds).map(([fn, b]) => ({ match: `^OPTIONS ${F}/${fn}$`, headers: { "x-fn-build": b }, body: "" })),
    list(p.chi, '"location":"Chicago, IL"'),
    list(p.aus, '"location":"Austin, MN"'),
    list(p.spothero, '"companies":\\["spothero"\\]'),
    list(p.arrive, '"companies":\\["arrivelogistics"\\]'),
    list(p.ibotta, '"companies":\\["ibotta"\\]'),
  ];
}

const dirs: string[] = [];
afterAll(() => { for (const d of dirs) { try { rmSync(d, { recursive: true, force: true }); } catch { /* best effort */ } } });

/** The section, run in a checkout of its own: held carries the pending file, applied and published carry the dated keys instead. */
function run(m: Mode): { lines: string[]; calls: string[]; env: string } {
  const dir = mkdtempSync(join(tmpdir(), "vd-52k-"));
  dirs.push(dir);
  for (const d of ["bin", "scripts", "docs/changelog-pending", "src/data"]) mkdirSync(join(dir, d), { recursive: true });
  writeFileSync(join(dir, "bin", "curl"), FAKE_CURL);
  chmodSync(join(dir, "bin", "curl"), 0o755);
  copyFileSync(resolve(ROOT, "scripts/verify-us-english.sh"), join(dir, "scripts/verify-us-english.sh"));
  if (m.state === "held") copyFileSync(resolve(ROOT, PENDING_PATH), join(dir, PENDING_PATH));
  const applied = applyPending({ pending: pending!, date: DATE, read }).files!["src/data/changelog.ts"];
  writeFileSync(join(dir, "src/data/changelog.ts"), m.state === "held" ? source("src/data/changelog.ts") : applied);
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
const verdictOf = (lines: string[], id: string) => lines.filter((l) => new RegExp(`^(PASS|FAIL|INFO)  (HOLD )?${id} `).test(l));

describe.skipIf(!HELD)("section 52k, run against a fake production", () => {
  it("held, before the round: every claim is INFO HOLD, nothing is FAIL, and the batch stays held", () => {
    const { lines, calls, env } = run({ prod: BEFORE, state: "held" });
    expect(lines.filter((l) => !/^(PASS|FAIL|INFO)  /.test(l) && !l.startsWith("== ")), show(lines)).toEqual([]);
    expect(lines.filter((l) => l.startsWith("FAIL")), show(lines)).toEqual([]);
    for (const id of CHECKS()) expect(verdictOf(lines, id)[0] ?? "", `${id}${show(lines)}`).toMatch(new RegExp(`^INFO  HOLD ${id} `));
    expect(lines.at(-1)).toBe(`INFO  the 19 December entries stay held: ${CHECKS().length} of ${CHECKS().length} claims are not live yet`);
    // Read-only, and the shared names every later section reads are left as they were.
    expect(calls.filter((c) => !/^(GET|OPTIONS) /.test(c) && !/^POST https:\/\/p\.supabase\.co\/functions\/v1\/job-board \{"action":"list"/.test(c)), calls.join("\n")).toEqual([]);
    expect(env).toBe(`${KEY}|rb_test|https://p.supabase.co|https://site.test|ua`);
  }, RUN_BUDGET);

  it("held, with the round live: every claim is PASS and the closing line says to apply them", () => {
    const { lines } = run({ prod: LIVE, state: "held" });
    expect(lines.filter((l) => l.startsWith("FAIL") || l.includes("HOLD")), show(lines)).toEqual([]);
    for (const id of CHECKS()) expect(verdictOf(lines, id)[0] ?? "", `${id}${show(lines)}`).toMatch(new RegExp(`^PASS  ${id} `));
    expect(lines.at(-1)).toMatch(/^PASS {2}every claim the 19 December entries make is live: apply them with node scripts\/apply-pending-changelog\.mjs docs\/changelog-pending\/dec19\.json/);
  }, RUN_BUDGET);

  it("applied, a claim production stops holding is a FAIL, each on its own check", () => {
    const broken: Prod = {
      ...LIVE,
      tools: LIVE.tools.replace('"accountTools.negLimits"', '"accountTools.negGone"'),
      insights: "const Xe=3,Ye=3;export{Xe};",
      auth: LIVE.auth.replace('resend({type:"signup"', 'resend({type:"email_change"'),
      aus: JSON.stringify({ jobs: [], locationSearched: ["Austin, TX", "Round Rock"] }),
      ibotta: JSON.stringify({ total: 3, jobs: [{ source: "workday", location: "Denver, CO" }] }),
      builds: { ...LIVE.builds, "agent-mcp": "agent-mcp.2026-12-12.1" },
      homeList: LIVE.homeList.slice(0, 11),
    };
    const { lines } = run({ prod: broken, state: "applied" });
    const failed = lines.filter((l) => l.startsWith("FAIL")).map((l) => /^FAIL {2}(\w+) /.exec(l)?.[1]);
    expect(failed.sort(), show(lines)).toEqual(["B4", "E2", "K2", "M1", "P1", "S2", "T3"]);
    expect(lines.some((l) => l.includes("HOLD")), show(lines)).toBe(false);
    expect(verdictOf(lines, "K2")[0]).toContain("accountTools.negLimits");
    expect(verdictOf(lines, "T3")[0]).toContain("not shown from five applications");
  }, RUN_BUDGET);

  it("published, every title is on the crawler page with its date, and a language without the keys is a FAIL", () => {
    const { lines } = run({ prod: LIVE, state: "published", langs: { nl: chunkOf(ANCHOR) } });
    for (const k of KEYS) expect(lines, show(lines)).toContain(`PASS  /changelog serves crawlers "${EN[k].title}", dated ${DATE}`);
    expect(lines.filter((l) => l.startsWith("FAIL")), show(lines)).toEqual([expect.stringMatching(/^FAIL {2}the nl changelog strings \(nl-NLCL0001\.js\) lack /)]);
    for (const l of LANGS.filter((x) => x !== "nl")) expect(lines, show(lines)).toContain(`PASS  the ${l} changelog strings (${clChunk(l)}) carry all eight 19 December entries`);
  }, RUN_BUDGET);
});
