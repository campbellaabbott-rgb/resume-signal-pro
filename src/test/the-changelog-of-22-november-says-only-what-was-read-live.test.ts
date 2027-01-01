// @vitest-environment node
/**
 * THE CHANGELOG OF 22 NOVEMBER SAYS ONLY WHAT WAS READ LIVE.
 *
 * Seven entries for main at 55ea9bc59 (PR #87), which went live and verified
 * on 22 November (docs/deploy-ledger.json, verifiedDeploys 55ea9bc5; the
 * verify run of that morning). They were written on 8 December, after every
 * claim was read again on production, read-only: the frontend's served commit,
 * the published chunks each entry names, agent-mcp's preflight build and the
 * crawler copies of a French guide, a field page and a company page. No
 * sign-in, purchase, scan, model call or mail. What production could not show
 * has no sentence: the interview coach reading the posting, a coach order
 * with no job, the paid retry of an analysis with no score, federal postings
 * in the connector (the live AI line still keeps them on the website), the
 * connector's second round (agent-mcp still answers 2026-11-21.2) and the
 * emailed outcome answer (its mails still promise one click). The limits each
 * read set are held here:
 *   - tracker: every application counted and paged, a stage move dated the day
 *     it moved; no count, no other account page;
 *   - board: narrow when the board pages no further, the résumé named as the
 *     cause of an unordered page, no blame on the employer's listing for our
 *     own check, j and k with a modifier or while composing;
 *   - free report: red flags counted, headings and the industry note in the
 *     reader's language, the specialist and sales director cards, four Gulf
 *     markets, the builder's two inputs; no other card or country;
 *   - homepage scan: notes, not a résumé to send; no guessed gain; the sign-in
 *     ask for a Pro member whose session ended; the board's newest scan. No
 *     price, no promise about the emailed answer;
 *   - paid: the posting's other requirements and the PDF's characters only;
 *   - connector: Claude only, the refusal named and uncounted, both places
 *     for a country that is also a US state; no protocol, no federal jobs;
 *   - pages: translated shells and field page roles and links.
 * In every language: no number, no quotation mark, no AI product but Claude
 * (and Claude only in the connector entry), Portuguese that is Brazilian,
 * Hindi in Devanagari. British English is the US text with CV for résumé, and
 * every translation is pinned by a hash of its reviewed text.
 *
 * Section 52j of the verifier judges the seven on the crawler copy of
 * /changelog once the frontend publish carries them, as 52i does for 21
 * November, and judges what each claims on production at once. Every sentence
 * of each English description carries a claim 52j's VD52J_CLAIMS names, and
 * every claim there has a check that can FAIL. It runs here in bash against a
 * fake curl.
 */
import { afterAll, describe, expect, it } from "vitest";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { changelog } from "../data/changelog";

const ROOT = resolve(__dirname, "../..");
const LOCALES = ["en", "en-GB", "de", "es", "fr", "hi", "nl", "pt", "tl"] as const;
type Locale = (typeof LOCALES)[number];
type Text = { title: string; description: string };
const shard = (l: string) => (JSON.parse(readFileSync(resolve(ROOT, `src/i18n/changelog/${l}.json`), "utf8")) as { changelogEntries: Record<string, Text> }).changelogEntries;
const SHARDS = Object.fromEntries(LOCALES.map((l) => [l, shard(l)])) as Record<Locale, Record<string, Text>>;
const source = (p: string) => readFileSync(resolve(ROOT, p), "utf8");

const TRACKER = "theTrackerListsEveryApplicationAndDatesAMoveTheDayItMoved";
const BOARD = "theBoardSaysWhenToNarrowASearchAndWhenYourResumeIsWhyItCannotOrderByFit";
const REPORT = "theFreeReportCountsEveryRedFlagAndMoreJobTitlesGetTheRightAdvice";
const HOME = "theHomepageScansTailoringIsNotesAndProMembersAreAskedToSignInFirst";
const PAID = "thePaidAnalysisSaysWhatThePostingAsksForAndTheAtsDefensePdfPrintsCleanly";
const CONNECTOR = "ourConnectorInClaudeSaysWhatASearchGotWrong";
const PAGES = "pagesInAnotherLanguageHaveAHeaderAndFooterInThatLanguageAndFieldPagesNameTheirRoles";
const DATE = "2026-11-22";
const ENTRIES: Array<{ id: string; date: string; tags: string[] }> = [
  { id: TRACKER, date: DATE, tags: ["fixed"] },
  { id: BOARD, date: DATE, tags: ["fixed", "improved"] },
  { id: REPORT, date: DATE, tags: ["fixed", "improved"] },
  { id: HOME, date: DATE, tags: ["fixed"] },
  { id: PAID, date: DATE, tags: ["fixed"] },
  { id: CONNECTOR, date: DATE, tags: ["improved", "fixed"] },
  { id: PAGES, date: DATE, tags: ["improved"] },
];
const IDS = ENTRIES.map((e) => e.id);
const AT = changelog.findIndex((e) => e.id === IDS[0]);
const EN = SHARDS.en;
const textOf = (l: Locale, id: string) => `${SHARDS[l][id].title} ${SHARDS[l][id].description}`;
const OTHERS = LOCALES.filter((l) => l !== "en" && l !== "en-GB");

describe("the seven entries", () => {
  it("sit together, newest first, dated the day their deploy went live, with nothing older above them and the 21 November entries next", () => {
    expect(AT, `${IDS[0]} is missing from changelog.ts`).toBeGreaterThanOrEqual(0);
    expect(changelog.slice(AT, AT + ENTRIES.length)).toEqual(ENTRIES);
    for (const e of changelog.slice(0, AT)) expect(e.date >= DATE, `${e.id} (${e.date}) sits above the 22 November entries but is older`).toBe(true);
    expect(changelog[AT + ENTRIES.length].id, "the 21 November entries come next").toBe("boardSearchesReadBothSpellingsAndListMoreEmployers");
  });

  it("carry text in all nine languages, with no placeholder, and no translation is the English copied", () => {
    for (const l of LOCALES) for (const id of IDS) {
      expect(textOf(l, id), `${l} ${id}`).not.toMatch(/\{\{|DATE_OF_DEPLOY/);
      expect(SHARDS[l][id].description.length, `${l} ${id}`).toBeGreaterThan(40);
    }
    for (const l of OTHERS) for (const id of IDS) {
      expect(SHARDS[l][id].title, `${l} ${id} title`).not.toBe(EN[id].title);
      expect(SHARDS[l][id].description, `${l} ${id} description`).not.toBe(EN[id].description);
    }
  });

  it("each shard lists them in this order right after the 21 November entries, with only newer batches after them", () => {
    const later = new Set(changelog.slice(0, AT).map((e) => e.id));
    for (const l of LOCALES) {
      const keys = Object.keys(SHARDS[l]);
      const at = keys.indexOf(IDS[0]);
      expect(keys.slice(at, at + IDS.length), l).toEqual(IDS);
      expect(keys[at - 1], l).toBe("affiliateBannersAreTheSizeTheirLabelsSay");
      for (const k of keys.slice(at + IDS.length)) expect(later.has(k), `${l}: ${k} follows the 22 November entries but is not newer`).toBe(true);
    }
  });

  it("wait in no pending file: the changelog step applied them", () => {
    const dir = resolve(ROOT, "docs/changelog-pending");
    const pending = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".json")) : [];
    for (const f of pending) {
      const keys = (JSON.parse(readFileSync(resolve(dir, f), "utf8")).entries ?? []).map((e: { key: string }) => e.key);
      for (const id of IDS) expect(keys, `${f} still carries ${id}`).not.toContain(id);
    }
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// THE LIMITS, AS PURE CHECKS. breaches() lists what a text says that the live
// read did not hold, so the cases below run it on the shipped text (nothing)
// and on overclaims (something).
const OTHER_AI = /ChatGPT|Cursor|Gemini|Copilot|OpenAI|Anthropic|\bGPT|Perplexity|Mistral|Llama/i;
/** What production could not show on 8 December, in any of the nine languages' own words. */
const DROPPED: Array<[string, RegExp]> = [
  ["the interview coach", /coach|Coach|entrenador|entraîneur|कोच|interviewcoach|treinador/],
  ["a score of zero out of a hundred", /0\s*\/\s*100|zero out of|null von hundert/i],
  ["a stand-in job title", /stand-in|Target Position|Platzhalter-Jobtitel/i],
  ["federal postings", /federal|USAJOBS|फ़ेडरल|pederal/i],
  ["the protocol", /protocol|Protokoll|protocolo|protocole|प्रोटोकॉल/i],
  ["a price", /\$|€|£|₹|dollar/i],
  ["the emailed outcome answer", /one click|einem Klick|un clic|un solo clic|एक क्लिक|één klik|um clique|isang click/i],
];
/** Every number a text writes. Pure. */
const numbersIn = (s: string) => s.match(/[0-9०-९]+/g) ?? [];
/** Every quotation mark a text writes; an apostrophe inside a word is not one. Pure. */
const quotesIn = (s: string) => s.replace(/(?<=\p{L})[’'](?=\p{L})/gu, "").match(/[“”„«»"‘’‚‹›]/g) ?? [];
function breaches(id: string, l: Locale, t: Text): string[] {
  const s = `${t.title} ${t.description}`;
  const out: string[] = [];
  if (OTHER_AI.test(s)) out.push("names an AI product other than Claude");
  if (/Claude/.test(s) && id !== CONNECTOR) out.push("names Claude outside the connector entry");
  if (id === CONNECTOR && !/Claude/.test(s)) out.push("the connector entry does not say it is Claude's");
  for (const [what, re] of DROPPED) if (re.test(s)) out.push(`says ${what}, which production did not show`);
  if (numbersIn(s).length) out.push(`writes a number: ${numbersIn(s).join(", ")}`);
  if (quotesIn(s).length) out.push(`quotes: ${quotesIn(s).join(" ")}`);
  if (l === "en-GB" && /résumé|\bdialog\b/.test(s)) out.push("British English says résumé");
  return out;
}

describe("each entry keeps to what production showed, in every language", () => {
  it.each(IDS)("%s", (id) => {
    for (const l of LOCALES) expect(breaches(id, l, SHARDS[l][id]), l).toEqual([]);
  });

  it("British English is the US text with CV for résumé, and nothing else changed", () => {
    const toGB = (s: string) => s.replace(/résumé/g, "CV");
    for (const id of IDS) expect(SHARDS["en-GB"][id], id).toEqual({ title: toGB(EN[id].title), description: toGB(EN[id].description) });
  });

  it("the paid entry keeps only the posting's requirements and the PDF, the two sentences production shows", () => {
    expect(EN[PAID].description.split(/(?<=[.!?])\s+(?=[A-Z])/)).toHaveLength(2);
    for (const l of LOCALES) expect(textOf(l, PAID), l).not.toMatch(/retr|erneut|de nuevo|à nouveau|फिर से|opnieuw|novamente|ulit/i);
  });

  it("the Portuguese is Brazilian", () => {
    const pt = IDS.map((id) => textOf("pt", id)).join(" ");
    expect(pt).not.toMatch(/ficheiro|ecrã|telemóvel|registad|separador|utilizador|\bestá a [a-z]+r\b|«|»|\bpor si\b|\bnuma?\b/i);
    expect(pt).toMatch(/você/);
  });

  it("the Hindi is in Devanagari", () => {
    for (const id of IDS) expect(textOf("hi", id), id).toMatch(/[ऀ-ॿ]{3}/);
  });
});

describe("the checks catch an overclaim", () => {
  const swap = (l: Locale, id: string, add: string): Text => ({ ...SHARDS[l][id], description: `${SHARDS[l][id].description} ${add}` });
  it("another AI, Claude outside the connector, a dropped sentence, a number, a quote or a résumé in British English", () => {
    expect(breaches(TRACKER, "en", swap("en", TRACKER, "It also works in ChatGPT."))).toContain("names an AI product other than Claude");
    expect(breaches(BOARD, "de", swap("de", BOARD, "Auch in Claude."))).toContain("names Claude outside the connector entry");
    expect(breaches(PAID, "en", swap("en", PAID, "The interview coach now prepares for the posting."))).toContain("says the interview coach, which production did not show");
    expect(breaches(PAID, "es", swap("es", PAID, "Un análisis sin puntuación ya no se entrega como 0/100."))).toEqual(expect.arrayContaining(["says a score of zero out of a hundred, which production did not show"]));
    expect(breaches(CONNECTOR, "fr", swap("fr", CONNECTOR, "Les offres fédérales de USAJOBS y sont aussi."))).toContain("says federal postings, which production did not show");
    expect(breaches(HOME, "en", swap("en", HOME, "The Full Analysis costs $5."))[0]).toMatch(/price|number/);
    expect(breaches(REPORT, "nl", swap("nl", REPORT, "Nu ook voor 12 landen."))).toContain("writes a number: 12");
    expect(breaches(PAGES, "pt", swap("pt", PAGES, "Clique em “Ver vagas”."))).toEqual(["quotes: “ ”"]);
    expect(breaches(TRACKER, "en-GB", swap("en-GB", TRACKER, "Your résumé too."))).toContain("British English says résumé");
    expect(breaches(CONNECTOR, "en", { title: "Our connector says what a search got wrong", description: "It names the setting." })).toContain("the connector entry does not say it is Claude's");
    expect(quotesIn("l’analyse de l’offre")).toEqual([]);
  });
});

// "<title>\n<description>", per language, in the order of IDS. A change to any
// of them fails here until the new text is read against production and its
// hash is written in.
const REVIEWED: Record<Locale, string[]> = {
  en: ["14a831e5144e", "b8ee5f596369", "077816f5a08f", "58556b96853b", "604ee5a35d2a", "e4be927f1f87", "45b3517d8f4b"],
  "en-GB": ["14a831e5144e", "2800447ee65f", "0ab18e33776b", "9fe1df5fa172", "88b6b9269a8d", "e4be927f1f87", "45b3517d8f4b"],
  de: ["b35daed9ce07", "fc4fb115c683", "563027436e07", "d102cc9d3608", "b4d0bc3a0537", "3b5b14b24641", "f9a7a91eb8d6"],
  es: ["5cd024469e72", "034cb1f17bc4", "d1b701caf63e", "9b9719f6511a", "771080af3146", "ddd3a4401ff3", "2f9f5bc9d063"],
  fr: ["a2f0316a41fc", "2413c4de4bf0", "b871ee70394f", "3c4221f84e3d", "aa476ad88411", "7a5c5e1c530c", "06567e007d23"],
  hi: ["2d7e7ade8cd5", "a29445c7c547", "320cbf4c92f9", "62ee1b63c5a1", "72df312a26c2", "f70dfeadba69", "e36b1cb52367"],
  nl: ["4243f0156edc", "d39c01146985", "57873882539e", "8886d8437099", "a072d75902b9", "c70686a0b1e0", "158ddd03b33b"],
  pt: ["8b4006b73871", "a3a54d3ae759", "c02613e40ed9", "66067b8e03ed", "6b06dd8c489e", "d4660bd08013", "d8bdd1c7b725"],
  tl: ["58c5989aa4ef", "40d23a04f6bf", "f9aa0b2a7fed", "212174db6a26", "c9785bf56d9c", "2928c99a87dd", "bed26a213d02"],
};
const hash = (t: Text) => createHash("sha256").update(`${t.title}\n${t.description}`).digest("hex").slice(0, 12);

describe("every translation is the text that was reviewed", () => {
  it.each(LOCALES)("%s", (l) => {
    expect(IDS.map((id) => hash(SHARDS[l][id])), `${l}: a reworded entry must be read again against production, then its hash updated`).toEqual(REVIEWED[l]);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// SECTION 52j, run in bash against a fake curl that answers from a route table
// and logs every call, as the 21 November test runs section 52i.
const FAKE_CURL = `#!/usr/bin/env node
const fs=require("fs");const a=process.argv.slice(2);
let method="GET",url="",D=null,o=null,w=null,data=null;
for(let i=0;i<a.length;i++){const x=a[i];
  if(x==="-X")method=a[++i];else if(x==="-D")D=a[++i];else if(x==="-o")o=a[++i];else if(x==="-w")w=a[++i];
  else if(x==="-d"||x==="--data")data=a[++i];else if(["-H","-m","-A"].includes(x))i++;
  else if(/^https?:/.test(x))url=x;}
if(data!==null&&method==="GET")method="POST";
const key=method+" "+url;
fs.appendFileSync(process.env.VD_CALLS,key+"\\n");
const routes=JSON.parse(fs.readFileSync(process.env.VD_ROUTES,"utf8"));
const r=routes.find((x)=>new RegExp(x.match).test(key))||{status:404,body:""};
const st=r.status??200;
const body=Buffer.from(r.body??"","utf8");
if(D){const hdr="HTTP/2 "+st+"\\r\\n"+Object.entries(r.headers||{}).map(([k,v])=>k+": "+v+"\\r\\n").join("")+"\\r\\n";if(D==="-")process.stdout.write(hdr);else fs.writeFileSync(D,hdr);}
if(o&&o!=="/dev/null")fs.writeFileSync(o,body);else if(!o)process.stdout.write(body);
if(w)process.stdout.write(w.replace("%{http_code}",String(st)));
`;

const S52J = "52j-changelog-nov-22.sh";
const sectionText = () => source(`scripts/verify-deploy.d/${S52J}`);
const heredoc = (name: string) => (new RegExp(`<<'${name}'\\n([\\s\\S]*?)\\n${name}\\n`).exec(sectionText())?.[1].split("\n") ?? []);
/** The claims section 52j checks: each check's id, the entry it backs, and the words of that entry's English description it backs. */
const CLAIMS = () => heredoc("VD52J_CLAIMS").map((x) => { const [check, id, ...rest] = x.split("|"); return { check, id, words: rest.join("|") }; });
const CHECKS = () => [...new Set(CLAIMS().map((c) => c.check))];
const MUSTS = () => heredoc("VD52J_MUST").map((x) => ({ id: x.split("|")[0], must: x.split("|").slice(1).join("|") }));
const sentencesOf = (d: string) => d.split(/(?<=[.!?])\s+(?=[A-Z])/);

const BUILD_GE = /^build_ge\(\) \{[\s\S]*?^\}$/m.exec(source("scripts/verify-deploy.sh"))?.[0] ?? "";
const KEY = "pk_test_SECRET_52j";
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const re = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const TAG_LABEL: Record<string, string> = { new: "New", improved: "Improved", fixed: "Fixed" };
type Row = { date: string; title: string; tags?: string[] };
const article = (r: Row) => `<article class="rounded-xl border border-border bg-card p-4"><p class="text-xs text-muted-foreground mb-1">${r.date} · ${(r.tags ?? ["fixed"]).map((t) => TAG_LABEL[t]).join(" · ")}</p><h2 class="text-sm font-semibold text-foreground mb-1">${esc(r.title)}</h2><p class="text-xs text-muted-foreground">x</p></article>`;
const clamp160 = (d: string) => (d.length > 160 ? d.slice(0, 157).replace(/\s+\S*$/, "") + "…" : d);
const crawler = (rows: Row[]) => `<html><head><meta name="description" content="${esc(clamp160(`What changed and when, newest first — including honest postmortems. Latest (${rows[0]?.date}): ${rows[0]?.title ?? ""}.`))}"></head><body><main><h1>Changelog</h1><div class="space-y-4">${rows.map(article).join("")}</div></main></body></html>`;
const rowsOf = (from: number, to: number): Row[] => changelog.slice(from, to).map((e) => ({ date: e.date, title: EN[e.id].title, tags: e.tags }));
const PUBLISHED_PAGE = crawler(rowsOf(AT, AT + 30));
const BEFORE_PAGE = crawler(rowsOf(AT + IDS.length, AT + IDS.length + 30));
const chunkOf = (entries: Record<string, unknown>) => `const e=${JSON.stringify({ changelogEntries: entries })};export{e as default};`;
const PUBLISHED = chunkOf(EN);
const NOT_YET = new Set(changelog.slice(0, AT + IDS.length).map((e) => e.id));
const UNPUBLISHED = chunkOf(Object.fromEntries(Object.entries(EN).filter(([k]) => !NOT_YET.has(k))));
const LANGS = ["en-GB", "de", "es", "fr", "hi", "nl", "pt", "tl"] as const;
const clChunk = (l: string) => `${l}-${l.replace("-", "").toUpperCase()}CL0001.js`;

// Production on 8 December, cut to what section 52j reads: the code as the
// minifier printed the shipped build.
const ENTRY = [
  `const lazy=[()=>import("./rb-en_all-ALL00001.js"),()=>import("./en-CHLG0001.js"),${LANGS.map((l) => `()=>import("./${clChunk(l)}")`).join(",")}`,
  `()=>import("./Jobs-JOBS0001.js"),()=>import("./Account-ACCT0001.js"),()=>import("./Success-SUCC0001.js"),()=>import("./ProductSuccess-PSUC0001.js"),()=>import("./ResumeBuilder-RBLD0001.js")];export{lazy as a};`,
].join(",");
const GOOD = {
  acc: 'n.from("user_applications").select("*",{count:"exact"}).order("created_at",{ascending:!1}).range(a,b);t("accountView.trackerLoadMore","Load older applications");i.update({status:s,applied_at:d(s)});',
  jobs: 'import{q}from"./listing-LIST0001.js";import{b}from"./index-ENTRY001.js";if(e.metaKey||e.ctrlKey||e.altKey||e.isComposing)return;if(e.key==="j")n();',
  listing: 'if(r.error==="offset_too_deep")x();t("boardUi.orderFitNoResumeTerms");const c=v==="page-capped";',
  idx: 'const F=()=>import("./FreeKeywordResults-FKRS0001.js"),T=()=>import("./TailoredResumeModal-TRMD0001.js");const M=[["SA","Saudi Arabia (GCC)"],["KW","Kuwait"],["QA","Qatar"],["BH","Bahrain"],["OM","Oman"]];t("auth.checkout.signInFirstTitle");sessionStorage.removeItem("rb_board_resume");',
  fkr: 'import{R}from"./roles-ROLE0001.js";const f=[r.issue,r.title,r.flag];t("freeScanPage.report.breakdown");t("freeScanPage.detection.body");',
  roles: 'const R=[{name:"Physician",aliases:["physician","doctor","md"]},{name:"Sales Representative",aliases:["sales representative","account executive"]}];',
  trm: 't("homeScan.tailoringNotes.download");const s={downloadPdfToSend:"Download PDF to Send"};',
  succ: 't("paidAnalysis.alsoAskedInPosting");',
  ps: 'd.text("ATS Defense Complete Report",m,y);d.text(p+"% -> Target: "+q,m,y);d.save("ats-defense-report.pdf");',
  rb: 'x("input",{placeholder:t("resumeBuilder.tagList.typeToAdd"),"aria-label":h,value:v});',
  fr: '<html lang="fr"><body><h2>Entreprises qui recrutent</h2></body></html>',
  field: '<html><body><a href="/jobs/posting/icims/talent.cooperhealth.org/89305">registered nurse</a></body></html>',
  company: '<html><body><a href="/jobs/field/healthcare">Santé</a></body></html>',
};
type Bodies = typeof GOOD;
type Over = { changelog?: string; chunk?: string; langs?: Partial<Record<string, string>>; bodies?: Partial<Bodies>; build?: string | null };
function routesOf(o: Over) {
  const b = { ...GOOD, ...(o.bodies ?? {}) };
  const S = "https://site\\.test";
  const P = "https://p\\.supabase\\.co";
  return [
    { match: `^GET ${S}/changelog$`, body: o.changelog ?? PUBLISHED_PAGE },
    { match: `^GET ${S}/$`, body: `<html><head><script type="module" crossorigin src="/assets/index-ENTRY001.js"></script></head><body></body></html>` },
    { match: `^GET ${S}/assets/index-ENTRY001\\.js$`, body: ENTRY },
    { match: `^GET ${S}/assets/rb-en_all-ALL00001\\.js$`, body: `const s={header:{jobs:"Jobs"}};export{s as default};` },
    { match: `^GET ${S}/assets/en-CHLG0001\\.js$`, body: o.chunk ?? PUBLISHED },
    ...LANGS.map((l) => ({ match: `^GET ${S}/assets/${re(clChunk(l))}$`, body: o.langs?.[l] ?? chunkOf(SHARDS[l]) })),
    { match: `^GET ${S}/assets/Account-ACCT0001\\.js$`, body: b.acc },
    { match: `^GET ${S}/assets/Jobs-JOBS0001\\.js$`, body: b.jobs },
    { match: `^GET ${S}/assets/listing-LIST0001\\.js$`, body: b.listing },
    { match: `^GET ${S}/assets/Success-SUCC0001\\.js$`, body: b.succ },
    { match: `^GET ${S}/assets/ProductSuccess-PSUC0001\\.js$`, body: b.ps },
    { match: `^GET ${S}/assets/ResumeBuilder-RBLD0001\\.js$`, body: b.rb },
    { match: `^GET ${S}/resume-checker$`, body: `<html><head><link rel="modulepreload" crossorigin href="/assets/Index-IDXX0001.js"></head></html>` },
    { match: `^GET ${S}/assets/Index-IDXX0001\\.js$`, body: b.idx },
    { match: `^GET ${S}/assets/FreeKeywordResults-FKRS0001\\.js$`, body: b.fkr },
    { match: `^GET ${S}/assets/roles-ROLE0001\\.js$`, body: b.roles },
    { match: `^GET ${S}/assets/TailoredResumeModal-TRMD0001\\.js$`, body: b.trm },
    { match: `^GET ${S}/fr/normes-cv/france$`, body: b.fr },
    { match: `^GET ${S}/jobs/field/healthcare$`, body: b.field },
    { match: `^GET ${S}/jobs/company/dominos$`, body: b.company },
    { match: `^OPTIONS ${P}/functions/v1/agent-mcp$`, status: 200, headers: o.build === null ? {} : { "x-fn-build": o.build ?? "agent-mcp.2026-11-21.2" }, body: "" },
  ];
}

const dirs: string[] = [];
afterAll(() => { for (const d of dirs) { try { rmSync(d, { recursive: true, force: true }); } catch { /* best effort */ } } });

function run(over: Over = {}): { lines: string[]; calls: string[]; env: string } {
  const dir = mkdtempSync(join(tmpdir(), "vd-52j-"));
  dirs.push(dir);
  mkdirSync(join(dir, "bin"));
  writeFileSync(join(dir, "bin", "curl"), FAKE_CURL);
  chmodSync(join(dir, "bin", "curl"), 0o755);
  writeFileSync(join(dir, "routes.json"), JSON.stringify(routesOf(over)));
  writeFileSync(join(dir, "calls.log"), "");
  // The shared names every later section reads are printed after the section,
  // so a section that overwrote one shows it.
  writeFileSync(join(dir, "run.sh"), `set -u\nK=${KEY}; RB=rb_test; B=https://p.supabase.co; SITE=https://site.test; UA=ua\n${BUILD_GE}\n` + sectionText().split("/tmp/").join(`${dir}/`) + `\nprintf '%s|%s|%s|%s|%s\\n' "$K" "$RB" "$B" "$SITE" "$UA" > "${dir}/env.out"\n`);
  let out = "";
  try {
    out = execFileSync("bash", [join(dir, "run.sh")], {
      cwd: ROOT,
      env: { ...process.env, PATH: `${join(dir, "bin")}:${dirname(process.execPath)}:${process.env.PATH ?? ""}`, VD_ROUTES: join(dir, "routes.json"), VD_CALLS: join(dir, "calls.log") },
      encoding: "utf8", timeout: 55_000, stdio: ["ignore", "pipe", "pipe"],
    });
  } catch (e) { out = String((e as { stdout?: string }).stdout ?? ""); }
  const env = existsSync(join(dir, "env.out")) ? readFileSync(join(dir, "env.out"), "utf8").trim() : "";
  return { lines: out.split("\n").filter(Boolean), calls: readFileSync(join(dir, "calls.log"), "utf8").split("\n").filter(Boolean), env };
}
/** One bash run of the section takes a few seconds on a loaded machine; each case gets room for its runs. */
const RUN_BUDGET = 30_000;
const memo = <T,>(f: () => T) => { let v: T | undefined; return () => (v ??= f()); };
const PUBLISHED_RUN = memo(() => run());
const BEFORE_RUN = memo(() => run({ changelog: BEFORE_PAGE, chunk: UNPUBLISHED }));
const fails = (lines: string[]) => lines.filter((l) => l.startsWith("FAIL"));
const show = (lines: string[]) => `\n${lines.join("\n")}`;
const verdictOf = (lines: string[], check: string) => lines.filter((l) => new RegExp(`^(PASS|FAIL|INFO) {2}${check} `).test(l));
const TITLES = ENTRIES.map((e) => ({ date: e.date, title: EN[e.id].title }));
const onPage = (t: { date: string; title: string }) => `PASS  /changelog serves crawlers "${t.title}", dated ${t.date}`;

describe("section 52j pins each entry's claims to a check", () => {
  it("lists exactly the seven titles, in order, each with the date their deploy went live", () => {
    expect(heredoc("VD52J_TITLES")).toEqual(TITLES.map((t) => `${t.date}|${t.title}`));
  });

  it("lists one string per entry that holds its claims, each in that entry's description and found once in the whole US shard", () => {
    const listed = MUSTS();
    expect(listed.map((x) => x.id)).toEqual(IDS);
    const whole = source("src/i18n/changelog/en.json");
    for (const { id, must } of listed) {
      expect(EN[id].description, id).toContain(must);
      expect(whole.split(must).length - 1, `${must} is found once in the US shard`).toBe(1);
      expect(must, `${must} is plain ASCII with no quote mark, which the bundle never escapes`).toMatch(/^[\x20-\x26\x28-\x7e]+$/);
    }
    expect(sectionText()).toContain(`VD52J_KEYS="${IDS.join(" ")}"`);
  });

  it("names a claim for every entry, each claim's words once in its entry's English description", () => {
    const claims = CLAIMS();
    expect([...new Set(claims.map((c) => c.id))]).toEqual(IDS);
    for (const c of claims) expect(EN[c.id].description.split(c.words).length - 1, `${c.check} ${c.id}: "${c.words}"`).toBe(1);
    expect(CHECKS()).toEqual(["A1", "A2", "A3", "J1", "J2", "J3", "J4", "F1", "F2", "F3", "F4", "F5", "F6", "H1", "H2", "H3", "H4", "P1", "P2", "M1", "S1", "S2", "S3"]);
  });

  it("every sentence of every English description carries a claim the section checks, so no sentence ships unread", () => {
    for (const id of IDS) {
      const mine = CLAIMS().filter((c) => c.id === id);
      for (const s of sentencesOf(EN[id].description)) expect(mine.some((c) => s.includes(c.words)), `${id}: "${s}" carries no claim 52j checks`).toBe(true);
    }
  });

  it("every check the claims name prints its own verdict line", () => {
    const text = sectionText();
    for (const c of CHECKS()) expect(text, c).toMatch(new RegExp(`judge\\("${c}"|VD52J_${c}=|"(PASS|FAIL)  ${c} `));
  });
});

describe("section 52j judges the seven entries on the crawler page, as 52i does", () => {
  it("before the publish every line about the entries is INFO, every claim is judged and passes, and only GETs and one agent-mcp preflight are sent, never to en-GB", () => {
    const { lines, calls } = BEFORE_RUN();
    expect(fails(lines), show(lines)).toEqual([]);
    expect(lines.some((l) => /^INFO .*does not carry the 22 November entries yet/.test(l)), show(lines)).toBe(true);
    expect(lines.filter((l) => l.startsWith("PASS") && !/^PASS {2}[A-Z]\d /.test(l)), show(lines)).toEqual([]);
    for (const c of CHECKS()) expect(verdictOf(lines, c), `${c}${show(lines)}`).toEqual([expect.stringMatching(/^PASS /)]);
    for (const c of calls) expect(c, c).toMatch(/^(GET |OPTIONS https:\/\/p\.supabase\.co\/functions\/v1\/agent-mcp$)/);
    expect(calls.filter((c) => c.startsWith("OPTIONS"))).toHaveLength(1);
    for (const l of LANGS) expect(calls.some((c) => c.includes(`/assets/${l}-`)), l).toBe(false);
    expect(lines.join("\n")).not.toContain(KEY);
  }, RUN_BUDGET);

  it("after the publish each title, description and language passes, the description names an entry of 22 November as newest, and every claim passes", () => {
    const { lines } = PUBLISHED_RUN();
    expect(fails(lines), show(lines)).toEqual([]);
    for (const t of TITLES) expect(lines, show(lines)).toContain(onPage(t));
    for (const { id, must } of MUSTS()) expect(lines, show(lines)).toContain(`PASS  the US English changelog strings describe ${id} with "${must}"`);
    for (const l of LANGS) expect(lines, show(lines)).toContain(`PASS  the ${l} changelog strings (${clChunk(l)}) carry all seven 22 November entries`);
    expect(lines, show(lines)).toContain(`PASS  /changelog's description names an entry of ${DATE} as the newest, no older than this batch's ${DATE}`);
    for (const c of CHECKS()) expect(verdictOf(lines, c), `${c}${show(lines)}`).toEqual([expect.stringMatching(/^PASS /)]);
    for (const l of lines) expect(l, l).toMatch(/^(PASS|FAIL|INFO|==) /);
  }, RUN_BUDGET);

  it("leaves the key, the project, the site and the user agent every later section reads as it found them", () => {
    for (const r of [PUBLISHED_RUN(), BEFORE_RUN()]) expect(r.env, show(r.lines)).toBe(`${KEY}|rb_test|https://p.supabase.co|https://site.test|ua`);
  }, RUN_BUDGET);

  it("a description reworded under the same title FAILs, though its title passes", () => {
    const m = MUSTS().find((x) => x.id === CONNECTOR)!;
    const reworded = { ...EN, [CONNECTOR]: { ...EN[CONNECTOR], description: EN[CONNECTOR].description.replace(m.must, "answers every question") } };
    const { lines } = run({ chunk: chunkOf(reworded) });
    expect(fails(lines), show(lines)).toEqual([`FAIL  the US English changelog strings carry no "${m.must}" for ${CONNECTOR}: its description is not the one read live on 8 December`]);
    expect(lines, show(lines)).toContain(onPage(TITLES[5]));
  }, RUN_BUDGET);

  it("an entry missing in any language FAILs", () => {
    const noHi = Object.fromEntries(Object.entries(SHARDS.hi).filter(([k]) => k !== PAID));
    const { lines } = run({ langs: { hi: chunkOf(noHi) } });
    expect(fails(lines), show(lines)).toEqual([`FAIL  the hi changelog strings (${clChunk("hi")}) lack ${PAID}: the publish did not ship the 22 November entries in hi`]);
  }, RUN_BUDGET);

  it("a wrong date FAILs", () => {
    const wrongDate = crawler(rowsOf(AT, AT + 30).map((r, i) => (i === 0 ? { ...r, date: "2026-12-08" } : r)));
    const { lines } = run({ changelog: wrongDate });
    expect(fails(lines), show(lines)).toContain(`FAIL  /changelog dates "${TITLES[0].title}" 2026-12-08, want ${DATE}, the day its deploy went live`);
  }, RUN_BUDGET);
});

describe("section 52j fails each claim the entries make when production stops holding it", () => {
  const failing = (bodies: Partial<Bodies>, build?: string | null) => fails(run({ changelog: BEFORE_PAGE, chunk: UNPUBLISHED, bodies, build }).lines).map((l) => l.slice(6, 8));
  it("the old tracker, board, report, scanner and builder", () => {
    expect(failing({
      acc: 'n.from("user_applications").select("*").order("created_at",{ascending:!1}).limit(100);i.update({status:s,status_changed_at:d});',
      listing: "const c=1;",
      jobs: 'import{q}from"./listing-LIST0001.js";if(e.key==="j")n();',
      fkr: 'import{R}from"./roles-ROLE0001.js";const f=r.title||r.flag;"Score Breakdown";"it changes every recommendation below";',
      roles: 'const R=[{name:"Physician",aliases:["physician","specialist"]},{name:"Sales Representative",aliases:["sales director"]}];',
      idx: 'const F=()=>import("./FreeKeywordResults-FKRS0001.js"),T=()=>import("./TailoredResumeModal-TRMD0001.js");const M=[["SA","Saudi Arabia (GCC)"]];',
      rb: 'x("input",{placeholder:t("resumeBuilder.tagList.typeToAdd"),value:v});',
    })).toEqual(["A1", "A2", "A3", "J1", "J2", "J3", "J4", "F1", "F2", "F3", "F4", "F5", "F6", "H3", "H4"]);
  }, RUN_BUDGET);

  it("the old tailoring modal, paid pages, connector build and pages", () => {
    expect(failing({
      trm: 't("tailoredResumeModal.downloadPdfToSend");const n="Your Name";a("Cover Letter Opening");"+12% better ATS keyword match";',
      succ: 't("analysisResults.jdKeywordsOnResume");',
      ps: 'd.text("ATS Defense Complete Report",m,y);d.text(p+"% → Target: "+q,m,y);d.save("ats-defense-report.pdf");',
      fr: "<html><body><h2>Companies hiring</h2></body></html>",
      field: "<html><body><p>registered nurse</p></body></html>",
      company: "<html><body></body></html>",
    }, "agent-mcp.2026-11-18.2")).toEqual(["H1", "H2", "P1", "P2", "M1", "S1", "S2", "S3"]);
  }, RUN_BUDGET);

  it("no connector build at all FAILs", () => {
    expect(failing({}, null)).toEqual(["M1"]);
  }, RUN_BUDGET);
});
