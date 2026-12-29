/**
 * COPY AUDIT 2026-12-27, ROUND 2: THE FALSE SENTENCES STAY GONE.
 *
 * The round-1 register (docs/copy-audit-1227/register.md) listed copy that
 * said more than the product does: a "30-second" scan, "100% private", "50+
 * ATS systems", unsourced callback and parsing statistics on the progress
 * screen, a "5-category" score that has four parts, "14 industry templates"
 * for 58 industries, interview-chance promises on the paid page, a dead-link
 * banner that called every takedown a fill, a refund line promising a free
 * remake, an empty Purchases list naming the retired Agent Pass, a withdrawal
 * line naming the retired Morning Queue, "We send no newsletters" beside a
 * monthly market pulse, a Ghost Job Index title asking "how many postings are
 * real?", and a "30-day re-optimize guarantee" with no terms.
 *
 * Each old wording is checked absent from all nine locales (every locale file
 * and every shard but the companies shard, which the companies round owns),
 * and the keys that were reworded are checked in every language, since a
 * translation can keep a claim the English dropped.
 */
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";

const ROOT = resolve(__dirname, "../../..");
const LOCALES = ["en", "en-GB", "de", "es", "fr", "hi", "nl", "pt", "tl"] as const;
const SHARDS = resolve(ROOT, "src/i18n/shards");
const GROUPS = readdirSync(SHARDS).filter((g) => g !== "company" && existsSync(resolve(SHARDS, g, "en.json")));

type Json = string | number | boolean | null | Json[] | { [k: string]: Json };
const read = (p: string): Json => JSON.parse(readFileSync(p, "utf8"));
function* strings(o: Json, path = ""): Generator<[string, string]> {
  if (typeof o === "string") yield [path, o];
  else if (Array.isArray(o)) for (let i = 0; i < o.length; i++) yield* strings(o[i], `${path}[${i}]`);
  else if (o && typeof o === "object") for (const [k, v] of Object.entries(o)) yield* strings(v, path ? `${path}.${k}` : k);
}
const bundles = (l: string): Array<[string, Json]> => [
  [`locales/${l}`, read(resolve(ROOT, `src/i18n/locales/${l}.json`))],
  ...GROUPS.filter((g) => existsSync(resolve(SHARDS, g, `${l}.json`))).map((g): [string, Json] => [`shards/${g}/${l}`, read(resolve(SHARDS, g, `${l}.json`))]),
];
const at = (o: Json, key: string): Json | undefined =>
  key.split(".").reduce<Json | undefined>((cur, k) => (cur && typeof cur === "object" && !Array.isArray(cur) ? (cur as Record<string, Json>)[k] : undefined), o);
const valueOf = (l: string, key: string): string => {
  for (const [, b] of bundles(l)) {
    const v = at(b, key);
    if (v !== undefined) return typeof v === "string" ? v : JSON.stringify(v);
  }
  throw new Error(`${l}: ${key} is in no bundle`);
};

/** Old wording → why it was false. Each is matched against every string in every locale. */
const GONE: Array<[RegExp, string]> = [
  [/30-second/i, "the scan's real bound is SCAN_RESULTS_WITHIN_SECONDS"],
  [/100\s?% priv/i, "the scan keeps text 24 hours and the report 7 days"],
  [/\b50\+ (ATS|more|systems)/i, "the vendor checks are VENDOR_CHECK_SYSTEMS, four"],
  [/40\s?% more/i, "an unsourced callback statistic"],
  [/\b3x\b/i, "an unsourced multiplier"],
  [/top third/i, "an unsourced ranking"],
  [/60\s?% of ATS/i, "an unsourced parsing statistic"],
  [/5-categor|five-categor/i, "the score has four parts"],
  [/14 industr/i, "the scanner knows DETECTED_INDUSTRY_COUNT industries"],
  [/interview chances|watch your interview rate/i, "the paid page cannot promise interviews"],
  [/reply to your receipt/i, "nothing remakes a report for free on request"],
  [/filled or taken down/i, "a takedown is never called a hire"],
  [/we send no newsletters/i, "the monthly market pulse is a newsletter, opt-in"],
  [/Standard Contractual Clauses/i, "no SCC is evidenced in the repo"],
  [/re-?optimi[sz]e guarantee/i, "a guarantee with no terms and no mechanism"],
  [/postings are real/i, "the Ghost Job Index never judges a posting real"],
  [/Real Results, Real Improvements/i, "the examples are made up"],
];

describe("the old false wording is in no language", () => {
  it.each(LOCALES)("%s carries none of it", (l) => {
    const hits: string[] = [];
    for (const [file, b] of bundles(l)) {
      for (const [path, s] of strings(b)) {
        for (const [re, why] of GONE) if (re.test(s)) hits.push(`${file} ${path}: ${re} (${why}): "${s.slice(0, 90)}"`);
      }
    }
    expect(hits).toEqual([]);
  });
});

describe("the reworded keys say only what is true, in every language", () => {
  const RETIRED = /Agent Pass|Morning Queue|Ochtendwachtrij|Fila da Manhã|मॉर्निंग क्यू/;
  it.each(LOCALES)("%s: Purchases and the withdrawal panel name no retired product", (l) => {
    expect(valueOf(l, "accountPage.purchasesEmpty")).not.toMatch(RETIRED);
    expect(valueOf(l, "accountPage.withdraw.body")).not.toMatch(RETIRED);
    expect(valueOf(l, "accountPage.withdraw.body")).toContain("{{days}}");
  });

  it.each(LOCALES)("%s: an uploaded CV does not start a switched-off agent", (l) => {
    expect(valueOf(l, "accountView.profileUploadedSaved")).not.toMatch(/agent|agente|एजेंट/i);
  });

  it.each(LOCALES)("%s: the account mail line names the opt-in mail instead of denying it", (l) => {
    const s = valueOf(l, "settingsCards.notif.accountMail");
    expect(s).toMatch(/pulse|Puls|pulso|pouls|पल्स|marktpuls/i);
  });

  it.each(LOCALES)("%s: a dead posting link makes no claim the role was filled", (l) => {
    for (const k of ["jobsPage.deadLinkKnown", "jobsPage.deadLinkUnknown"]) {
      expect(valueOf(l, k), `${l} ${k}`).not.toMatch(/besetzt|se cubrió|pourvu|preenchida|vervuld|napunan|भर गया|filled/i);
    }
    expect(valueOf(l, "jobsPage.deadLinkKnown")).toContain("{{title}}");
  });

  it.each(LOCALES)("%s: the scanner's chips read their figures from config", (l) => {
    expect(valueOf(l, "hero.chips.scan")).toContain("{{seconds}}");
    expect(valueOf(l, "hero.private")).toContain("{{days}}");
    expect(valueOf(l, "hero.benefits.atsCompatible")).toContain("{{vendors}}");
    expect(valueOf(l, "hero.worksOnAllAts")).toContain("{{n}}");
    expect(valueOf(l, "comparison.features.industryTemplates")).toContain("{{n}}");
    expect(valueOf(l, "faq.questions.vsChatGPTTrue.answer")).toContain("{{industries}}");
  });

  it.each(LOCALES)("%s: the progress screen keeps no unsourced statistic tip", (l) => {
    const tips = at(read(resolve(ROOT, `src/i18n/locales/${l}.json`)), "scanProgress.tips") as Record<string, string>;
    expect(Object.keys(tips)).toEqual(expect.arrayContaining(["numbers", "atsReject", "actionVerbs"]));
    expect(tips).not.toHaveProperty("keywords");
    expect(tips).not.toHaveProperty("placement");
  });

  it.each(LOCALES)("%s: the ATS Defense bullets carry no guarantee", (l) => {
    const list = at(read(resolve(ROOT, `src/i18n/locales/${l}.json`)), "productFeatures.atsDefense") as string[];
    expect(list).toHaveLength(6);
  });

  it.each(LOCALES)("%s: the Ghost Job Index title asks nothing the page refuses to judge, and fits the snippet", (l) => {
    const s = valueOf(l, "ghostIndex.seoTitle");
    expect(s).toContain("Resume Booster");
    expect(s.length).toBeLessThanOrEqual(60);
  });

  it.each(LOCALES)("%s: the Trust page's before/after pairs are labelled made up", (l) => {
    expect(valueOf(l, "trustPage.realResultsSubtitle")).not.toMatch(/real|echte|reales|réels|reais|tunay|वास्तविक/i);
  });

  it.each(LOCALES)("%s: the seller lines that show with no address name the contact email", (l) => {
    expect(valueOf(l, "seller.termsContact")).toContain("{{email}}");
    expect(valueOf(l, "seller.controllerContact")).toContain("{{email}}");
    expect(valueOf(l, "seller.soldByName")).toContain("{{name}}");
  });
});

describe("the pages and files outside the locale files", () => {
  const src = (p: string) => readFileSync(resolve(ROOT, p), "utf8");

  it("llms.txt labels model-written expectations and names no résumé given to a live apply agent", () => {
    const llms = src("public/llms.txt");
    expect(llms).toMatch(/O\*NET database where the industry has an entry, otherwise model-written/);
    expect(llms).not.toMatch(/saved to an account or given to the apply agent/);
  });

  it("the Terms forbid bots except the published API and connector", () => {
    expect(src("src/pages/Terms.tsx")).toMatch(/other than our published API and AI connector/);
  });

  it("the Privacy page claims no Standard Contractual Clauses and says sentence searches go to an AI model", () => {
    const p = src("src/pages/Privacy.tsx");
    expect(p).not.toMatch(/Standard Contractual Clauses/);
    expect(p).toMatch(/turn a job search typed as a sentence into search filters/);
  });

  it("the /ats/:vendor pages claim no 'exact checks' and print the check count from config", () => {
    for (const f of ["src/pages/AtsVendorGuide.tsx", "scripts/prerender-seo.mjs"]) {
      const s = src(f);
      expect(s, f).not.toMatch(/runs these exact checks/);
      expect(s, f).not.toMatch(/24\+ other checks/);
    }
    expect(src("scripts/prerender-seo.mjs")).toMatch(/\$\{D\.SCAN_CHECK_COUNT\}-point scan, including formatting checks for \$\{D\.homeAndList\(D\.VENDOR_CHECK_SYSTEMS, "en"\)\}/);
  });

  it("the free report keeps no locked upsell card", () => {
    expect(existsSync(resolve(ROOT, "src/components/LockedPremiumInsight.tsx"))).toBe(false);
    expect(src("src/components/FreeKeywordResults.tsx")).not.toMatch(/<LockedPremiumInsight|gateDeepInsights/);
  });

  it("the tool landings and the comparison say where model-written expectations are used", () => {
    expect(src("src/data/tool-landings.ts")).not.toMatch(/sourced per-occupation/);
    expect(src("src/data/competitors.ts")).not.toMatch(/sourced per-occupation/);
  });
});
