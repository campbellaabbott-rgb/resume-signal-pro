/**
 * GET FOUND, ROUND 4: THE TITLE, THE DESCRIPTION AND THE H1 OF EACH TEMPLATE
 * SAY WHAT THE SEARCHER GETS, IN NUMBERS THE PAGE PRINTS (2026-12-30).
 *
 * Round 1 (~/.config/resumebooster/get-found-1230/round1.md) read the 12-29
 * build with a Googlebot UA: field titles named a category ("Healthcare &
 * Clinical Jobs") and none of the roles people search (nurse ~221 a week,
 * software engineer ~124, warehouse <=106, accountant <=66); /jobs said
 * "26,000+" boards in its description beside 28,623 on every field page of the
 * same bake, under a 67-character title; a posting snippet carried a whole
 * office address. This file holds the builders the bake and React share
 * (src/lib/seo/board-heads.ts, postingPageDescription) and the rules of the
 * served-head guard (scripts/seo-head-guard.mjs) that the built-output suite
 * (get-found-r4-served-heads.test.ts) runs over every sitemap page.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fieldBoardHead, jobsBoardHead, jobsBoardPhrase, roleProse, roleTitleCase, SERP_TITLE_MAX, type HeadT } from "@/lib/seo/board-heads";
import { FIELD_ROLES } from "@/data/field-roles";
import { FIELD_SEARCHED_FIRST, fieldHeadRoles } from "@/data/field-search-roles";
import { postingPageDescription, postingPageDescriptionAvoiding, postingPostedSentence, type PostingRow } from "@/components/jobs/posting-page";
import EN from "@/i18n/locales/en.json";
import {
  figuresIn, h1Count, headOf, headProblems, sharedHeads, textOf, unbackedFigures,
} from "../../scripts/seo-head-guard.mjs";

const ROOT = resolve(__dirname, "../..");
const read = (p: string) => readFileSync(resolve(ROOT, p), "utf8");

/** The bake's t over en.json (scripts/prerender-seo.mjs enT), the same lookup and fill. */
const enT: HeadT = (key, defaultValue, vars = {}) => {
  const found = key.split(".").reduce<unknown>((o, k) => (o && typeof o === "object" ? (o as Record<string, unknown>)[k] : undefined), EN);
  const template = typeof found === "string" ? found : defaultValue;
  return template.replace(/\{\{\s*(\w+)\s*\}\}/g, (all, k) => (vars[k] !== undefined && vars[k] !== null ? String(vars[k]) : all));
};
/** The bake's margined "+" claim (plusClaim, CHURN_MARGIN 0.93). */
const plus = (n: number, step: number) => `${(Math.floor((n * 0.93) / step) * step).toLocaleString("en-US")}+`;
const fmt = (n: number) => n.toLocaleString("en-US");

/** The 12-29 live figures (round 1) and the roles each field page linked an opening for. */
const LIVE: Array<[slug: string, label: string, n: number, linked: string[]]> = [
  ["healthcare", "Healthcare & Clinical", 122462, ["registered nurse", "medical assistant", "physical therapist", "nurse practitioner", "licensed practical nurse"]],
  ["engineering", "Engineering & IT", 73644, ["software engineer", "electrical engineer", "project engineer", "systems engineer"]],
  ["operations", "Operations & Logistics", 134883, ["warehouse associate"]],
  ["finance", "Finance & Accounting", 36588, ["accountant"]],
  ["data_ai", "Data & AI", 8195, ["analytics manager", "ai engineer"]],
  ["hospitality_retail", "Hospitality & Retail", 64968, ["store manager", "server", "cook"]],
  ["customer", "Customer Service & Support", 31610, ["customer service representative", "support engineer"]],
  ["design", "Design", 3613, []],
  ["security", "Security & Cybersecurity", 7599, []],
];
const BOARDS = 28623;
const bakedField = (slug: string, label: string, n: number, linked: string[]) => fieldBoardHead({
  label, t: enT, n: plus(n, n >= 10000 ? 1000 : 100), exact: fmt(n), boards: fmt(BOARDS), countsDay: "counted 2026-12-29", roles: fieldHeadRoles(slug, linked),
});

describe("a field page's head names the roles people search, only ones the page links, in numbers it prints", () => {
  it("names the most-searched linked role, and the count, inside 60 characters", () => {
    const h = bakedField("healthcare", "Healthcare & Clinical", 122462, LIVE[0][3]);
    expect(h.title).toBe("113,000+ Healthcare & Clinical Jobs: Registered Nurse & More");
    expect(h.description).toBe("122,462 live Healthcare & Clinical openings, counted 2026-12-29, including registered nurse roles, each read from the hiring system that published it.");
    expect(bakedField("operations", "Operations & Logistics", 134883, ["warehouse associate"]).title).toBe("Operations & Logistics Jobs: Warehouse Associate & More");
    expect(bakedField("engineering", "Engineering & IT", 73644, LIVE[1][3]).title).toBe("68,000+ Engineering & IT Jobs: Software Engineer & More");
    expect(bakedField("finance", "Finance & Accounting", 36588, ["accountant"]).title).toBe("34,000+ Finance & Accounting Jobs: Accountant & More");
  });

  it("holds every field to the budgets: title <= 60, description <= 160, never cut", () => {
    for (const [slug, label, n, linked] of LIVE) {
      const h = bakedField(slug, label, n, linked);
      expect(h.title.length, h.title).toBeLessThanOrEqual(SERP_TITLE_MAX);
      expect(h.description.length, h.description).toBeLessThanOrEqual(160);
      expect(h.title).not.toMatch(/…$/);
      expect(h.description).toMatch(/\.$/);
      // The exact count and its day are the description's own; the "+" sits under it.
      expect(h.description).toContain(fmt(n));
      const claim = figuresIn(h.title).find((f) => f.plus);
      if (claim) {
        expect(claim.value).toBeLessThanOrEqual(n);
        expect(claim.value).toBeGreaterThanOrEqual(0.85 * n);
      }
    }
  });

  it("never names a role the page does not link, and names none when it links none", () => {
    for (const [slug, label, n, linked] of LIVE) {
      const h = bakedField(slug, label, n, linked);
      const named = FIELD_ROLES[slug].filter((r) => h.title.includes(roleTitleCase(r)) || h.description.includes(` ${roleProse(r)} `) || h.description.includes(` ${roleProse(r)},`));
      for (const r of named) expect(linked, `${slug}: ${r} is in the head but the page links no opening for it`).toContain(r);
      if (!linked.length) {
        expect(h.title).toBe(`${label} Jobs — ${plus(n, n >= 10000 ? 1000 : 100)} Live Openings`);
        expect(h.description).not.toMatch(/including/);
      }
    }
  });

  it("orders by search demand, then the page's own order, at most two", () => {
    expect(fieldHeadRoles("healthcare", ["medical assistant", "nurse practitioner", "registered nurse"])).toEqual(["registered nurse", "nurse practitioner"]);
    expect(fieldHeadRoles("operations", ["operations manager", "warehouse associate"])).toEqual(["warehouse associate", "operations manager"]);
    expect(fieldHeadRoles("data_ai", ["analytics manager"])).toEqual(["analytics manager"]);
    expect(fieldHeadRoles("design", [])).toEqual([]);
    for (const [slug, names] of Object.entries(FIELD_SEARCHED_FIRST)) {
      for (const r of names) expect(FIELD_ROLES[slug], `${slug}: ${r}`).toContain(r);
    }
  });

  it("prints acronyms as a reader expects them", () => {
    expect(roleTitleCase("ai engineer")).toBe("AI Engineer");
    expect(roleTitleCase("hr business partner")).toBe("HR Business Partner");
    expect(roleTitleCase("ux designer")).toBe("UX Designer");
    expect(roleTitleCase("trust and safety analyst")).toBe("Trust and Safety Analyst");
    expect(roleProse("ai engineer")).toBe("AI engineer");
    expect(roleProse("registered nurse")).toBe("registered nurse");
  });

  it("is what React prints on a navigation: no count and no role, the sentences it printed before, inside 60", () => {
    expect(fieldBoardHead({ label: "Design", t: enT }).title).toBe("Design Jobs — Live Openings from Company Boards");
    const h = fieldBoardHead({ label: "Healthcare & Clinical", t: enT });
    // 62 characters in the long form: the short one (review, round 4).
    expect(h.title).toBe("Healthcare & Clinical Jobs — Live Openings");
    expect(h.description).toBe("Live Healthcare & Clinical openings, each read from the hiring system that published it.");
    for (const label of ["Customer Service & Support", "Security & Cybersecurity", "Operations & Logistics"]) {
      expect(fieldBoardHead({ label, t: enT }).title.length, label).toBeLessThanOrEqual(SERP_TITLE_MAX);
      expect(fieldBoardHead({ label, t: enT, roles: ["registered nurse"] }).title.length, label).toBeLessThanOrEqual(SERP_TITLE_MAX);
    }
  });

  it("the bake never claims '0+': a field too small for its step prints no count", () => {
    expect(read("scripts/prerender-seo.mjs")).toMatch(/n: n && !plusClaim\(n, n >= 10000 \? 1000 : 100\)\.startsWith\("0\+"\)/);
  });
});

describe("the board's head: a title that displays, a description in the body's own figures", () => {
  const args = { t: enT, n: plus(801783, 50000), boards: plus(BOARDS, 1000), exact: fmt(801783), exactBoards: fmt(BOARDS), asOf: "as of 2026-12-29" };
  it("states the exact count and board count with their day, and the same board count as the field pages", () => {
    const h = jobsBoardHead(args);
    expect(h.title).toBe("700,000+ Live Jobs From 26,000+ Company Job Boards");
    expect(h.title.length).toBeLessThanOrEqual(SERP_TITLE_MAX);
    expect(h.description).toBe("Browse 801,783 live openings across 28,623 company job boards (as of 2026-12-29), each read from the hiring system that published it.");
    expect(h.description.length).toBeLessThanOrEqual(160);
    const field = bakedField("design", "Design", 3613, []);
    expect(field.description).toContain(`from ${fmt(BOARDS)} company job boards`);
    expect(h.description).toContain(`across ${fmt(BOARDS)} company job boards`);
  });
  it("gives the body the same phrase the description carries", () => {
    expect(jobsBoardPhrase({ ...args, asOf: null })).toBe("801,783 live openings across 28,623 company job boards");
    expect(jobsBoardHead(args).description).toContain(jobsBoardPhrase(args));
  });
  it("drops an undated reading's long day rather than run past the snippet", () => {
    const h = jobsBoardHead({ ...args, asOf: "as of the last build that could read the board" });
    expect(h.description.length).toBeLessThanOrEqual(160);
    expect(h.description).toBe("Browse 801,783 live openings across 28,623 company job boards, each read from the hiring system that published it.");
  });
  it("is count-free for React, and for a bake that read no count", () => {
    const r = jobsBoardHead({ t: enT });
    expect(r.title).toBe("Live Job Board — Openings Direct From Company Career Pages");
    expect(r.description.length).toBeLessThanOrEqual(160);
    expect(figuresIn(r.title)).toEqual([]);
    const noBoards = jobsBoardHead({ t: enT, n: plus(801783, 50000), exact: fmt(801783), asOf: "as of 2026-12-29" });
    expect(noBoards.title.length).toBeLessThanOrEqual(SERP_TITLE_MAX);
    expect(noBoards.description).toContain("801,783 live openings (as of 2026-12-29)");
  });
});

describe("the bake builds those heads with the same builders, and prints the same figures in the body", () => {
  const bake = read("scripts/prerender-seo.mjs");
  it("writes each field page's head from fieldBoardHead and its H1 from the key React prints", () => {
    expect(bake).toMatch(/const head = D\.fieldBoardHead\(\{[\s\S]{0,700}roles: D\.fieldHeadRoles\(slug, roleLinks\.map\(\(r\) => r\.role\)\)/);
    expect(bake).toMatch(/path: `\/jobs\/field\/\$\{slug\}`,\s*title: head\.title,[\s\S]{0,1500}?description: head\.description,\s*content: `\s*(?:\$\{breadcrumbNav\([^\n]*\)\}\s*)?<h1>\$\{esc\(enT\("jobsPage\.landerH1"/);
    // React's H1 for a field page is the same key (src/pages/Jobs.tsx).
    expect(read("src/pages/Jobs.tsx")).toMatch(/t\("jobsPage\.landerH1", "Live \{\{category\}\} jobs"/);
  });
  it("writes /jobs from jobsBoardHead and its first sentence from the description's phrase", () => {
    expect(bake).toMatch(/const jobsHead = D\.jobsBoardHead\(headArgs\);/);
    expect(bake).toMatch(/const jobsPhrase = D\.jobsBoardPhrase\(\{ \.\.\.headArgs, asOf: null \}\);/);
    expect(bake).toMatch(/<h1>Live job board<\/h1>\s*<p>\$\{jobsPhrase\[0\]\.toUpperCase\(\)\}\$\{jobsPhrase\.slice\(1\)\} \(\$\{esc\(BOARD_AS_OF\)\}\)/);
  });
  it("gives the data pages and the guides index the titles React gives them", () => {
    // The Entry-Level Index's title is entryLevelIndex.seoTitle since indexes
    // round 5 (translated): the same key in React and in the bake.
    const entryTitle = "The Entry-Level Index: Who's Hiring Entry-Level Right Now";
    expect((EN as unknown as { entryLevelIndex: Record<string, string> }).entryLevelIndex.seoTitle).toBe(entryTitle);
    expect(read("src/pages/EntryLevelIndex.tsx")).toContain('title={t("entryLevelIndex.seoTitle")}');
    expect(bake).toContain("title: D.EN_LOCALE.entryLevelIndex.seoTitle,");
    expect(entryTitle.length).toBeLessThanOrEqual(SERP_TITLE_MAX);
    // /hiring-trends the same way since indexes round 4 (hiringTrends.seoTitle).
    const trendsTitle = "Weekly Hiring Trends: Jobs Really Posted This Week";
    expect((EN as unknown as { hiringTrends: Record<string, string> }).hiringTrends.seoTitle).toBe(trendsTitle);
    expect(read("src/pages/HiringTrends.tsx")).toContain('title={t("hiringTrends.seoTitle")}');
    expect(bake).toContain("title: TRENDS_COPY.seoTitle,");
    for (const [page, title] of [
      ["src/pages/CvStandards.tsx", "CV & Resume Standards by Country: Photo, Length, Format"],
    ] as const) {
      expect(read(page), page).toContain(`title="${title}"`);
      expect(bake, page).toContain(`title: "${title}",`);
      expect(title.length).toBeLessThanOrEqual(SERP_TITLE_MAX);
    }
    expect(read("src/data/guides.ts")).toContain('GUIDES_INDEX_TITLE = "Resume & ATS Guides, and Applying With Your Own AI";');
  });
});

describe("the new head keys exist, translated, in all nine locales", () => {
  const LOCALES = ["en", "en-GB", "de", "es", "fr", "hi", "nl", "pt", "tl"];
  const KEYS = ["landerSeoTitleCountRoles", "landerSeoTitleRoles", "landerSeoTitleShort", "landerSeoDescriptionRoles", "seoTitleCountBoards", "seoPhraseAsOf", "seoDescriptionShort"];
  const vars = (s: string) => [...s.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((m) => m[1]).sort();
  const en = (EN as unknown as { jobsPage: Record<string, string> }).jobsPage;
  for (const lng of LOCALES) {
    it(lng, () => {
      const page = (JSON.parse(read(`src/i18n/locales/${lng}.json`)) as { jobsPage: Record<string, string> }).jobsPage;
      for (const k of KEYS) {
        expect(typeof page[k], `${lng} jobsPage.${k}`).toBe("string");
        expect(vars(page[k]), `${lng} jobsPage.${k} placeholders`).toEqual(vars(en[k]));
        // Only the punctuation-only key may read the same in every language.
        if (!lng.startsWith("en") && k !== "seoPhraseAsOf") expect(page[k], `${lng} jobsPage.${k} is English`).not.toBe(en[k]);
      }
    });
  }
});

describe("a posting's snippet: a place a searcher reads, and the day the employer states", () => {
  const row = (over: Partial<PostingRow> = {}): PostingRow => ({
    id: "workday:acme~wd3~Careers:JR1",
    title: "Customer Service Specialist",
    company: "Acme Health",
    location: "Leeds",
    country: "GB",
    workMode: null,
    postedAt: "2026-12-28T00:00:00+00:00",
    missingSince: null,
    applyUrl: "https://acme.example/jobs/JR1",
    token: "acme~wd3~Careers",
    ...over,
  });
  it("prints the posted day in the page's own words", () => {
    const d = postingPageDescription(row());
    expect(d).toBe("Customer Service Specialist at Acme Health, Leeds. Posted 2026-12-28, as stated by the employer. Straight from Acme Health's own job board.");
    expect(d).toContain("Posted 2026-12-28, as stated by the employer.");
    // The bake's body sentence (scripts/prerender-seo.mjs) is the same words.
    // (full debug D2: through postingPostedSentence, which says the same words.)
    expect(read("scripts/prerender-seo.mjs")).toContain("D.postingPostedSentence(job,");
    expect(postingPostedSentence(row(), new Date("2026-12-31T12:00:00Z"))).toBe("Posted 2026-12-28, as stated by the employer.");
  });
  it("prints no day when the employer states none", () => {
    expect(postingPageDescription(row({ postedAt: null }))).not.toMatch(/Posted/);
  });
  it("takes the town for a whole address, and keeps a short place whole", () => {
    const long = row({ location: "Katowice - Global Office Park, Building A2 Flrs 10 thru 13, Katowice, Poland", country: "PL" });
    const d = postingPageDescription(long);
    expect(d).not.toContain("Building A2");
    expect(d.length).toBeLessThanOrEqual(160);
    expect(postingPageDescription(row({ location: "Princeton - NJ - US", country: "US" }))).toContain("Princeton - NJ - US");
  });
  it("gives a second posting with the same words its reference, inside the budget", () => {
    const a = row({ id: "oracle:eppr~us2~CX_2:189149", token: "eppr~us2~CX_2" });
    const b = row({ id: "oracle:eppr~us2~CX_1:189150", token: "eppr~us2~CX_1" });
    const first = postingPageDescriptionAvoiding(a, new Set());
    expect(first).toBe(postingPageDescription(a));
    const second = postingPageDescriptionAvoiding(b, new Set([first]));
    expect(second).not.toBe(first);
    expect(second).toMatch(/ Ref #\S+\.$/);
    expect(second.length).toBeLessThanOrEqual(160);
    const long = row({ title: "Senior Principal Clinical Research Associate, Oncology Therapeutic Area", company: "The Church of Jesus Christ of Latter-day Saints", location: "Salt Lake City, Utah", salary: "$146,897 - $169,387" });
    const again = postingPageDescriptionAvoiding(long, new Set([postingPageDescription(long)]));
    expect(again.length).toBeLessThanOrEqual(160);
    expect(again).toMatch(/ Ref #\S+\.$/);
    expect(read("scripts/prerender-seo.mjs")).toMatch(/D\.postingPageDescriptionAvoiding\(job, postingDescriptionsTaken\)/);
  });
  it("still fits the snippet with pay, a day and a long name", () => {
    const d = postingPageDescription(row({ title: "Director, Program Management, Neuroscience", company: "Bristol Myers Squibb", location: "Princeton - NJ - US", salary: "$217,250 - $263,258" }));
    expect(d.length).toBeLessThanOrEqual(160);
    expect(d).toContain("$217,250 - $263,258");
  });
});

describe("the served-head guard fails each way a head has been wrong", () => {
  const page = (title: string, description: string, body: string) =>
    `<html><head><title>${title}</title><meta name="description" content="${description}"></head><body><div id="root">${body}</div></body></html>`;
  const goodBody = "<h1>Live Design jobs</h1><p>3,613 live Design openings — part of 801,783 live postings across 28,623 company job boards.</p>";
  it("reads figures, leaving dates, years and single digits out", () => {
    expect(figuresIn("3,300+ Live Openings, counted 2026-12-29, 33.3% in 2026, 5 a day, $45").map((f) => f.raw)).toEqual(["3,300+", "33.3", "45"]);
  });
  it("passes a head whose numbers the page prints", () => {
    expect(headProblems("/jobs/field/design", page("Design Jobs — 3,300+ Live Openings", "3,613 live Design openings, counted 2026-12-29, from 28,623 company job boards, each read from the hiring system that published it.", goodBody))).toEqual([]);
  });
  it("fails a figure the body does not print, and a '+' no figure backs", () => {
    expect(unbackedFigures("Browse 700,000+ live openings across 26,000+ boards", textOf(goodBody))).toEqual([]);
    expect(unbackedFigures("3,700 live Design openings", textOf(goodBody))).toEqual(["3,700"]);
    expect(unbackedFigures("Design Jobs — 4,000+ Live Openings", textOf(goodBody))).toEqual(["4,000+"]);
    // Far under every figure on the page: another, older number.
    expect(unbackedFigures("1,000+ Design jobs", "<p>3,613 live Design openings</p>")).toEqual(["1,000+"]);
  });
  it("fails a title a results page cannot show, a description past the snippet, and a cut one", () => {
    const longJobs = headProblems("/jobs", page("Live Job Board — 700,000+ Openings Direct From Company Career Pages", "x".repeat(80), "<h1>Live job board</h1><p>801,783</p>"));
    expect(longJobs.some((p) => /title is 67 characters/.test(p))).toBe(true);
    expect(headProblems("/about", page("About Resume Booster", "y".repeat(161), "<h1>About</h1>")).some((p) => /description is 161/.test(p))).toBe(true);
    expect(headProblems("/about", page("About Resume Booster", `${"y".repeat(70)}…`, "<h1>About</h1>")).some((p) => /description is cut/.test(p))).toBe(true);
  });
  it("reads no reference or requisition key as a figure", () => {
    expect(figuresIn("Nurse — Acme Health #670719").map((f) => f.raw)).toEqual([]);
    expect(unbackedFigures("Nurse — Acme Health 4567890", "<p>no number</p>", { keys: "/jobs/posting/greenhouse/acme/4567890" })).toEqual([]);
    expect(unbackedFigures("Nurse — Acme Health 4567890", "<p>no number</p>")).toEqual(["4567890"]);
  });
  it("fails a page with no H1 or two, counting no H1 inside a script", () => {
    expect(h1Count("<h1>a</h1><script>'<h1>x</h1>'</script>")).toBe(1);
    expect(h1Count("<h1>a</h1><h1 class='x'>b</h1>")).toBe(2);
    expect(headProblems("/x", page("A title long enough", "z".repeat(80), "<p>no heading</p>"))).toContain("0 <h1> elements");
    expect(headProblems("/x", page("A title long enough", "z".repeat(80), "<h1>a</h1><h1>b</h1>"))).toContain("2 <h1> elements");
  });
  it("finds two pages sharing a description, read as served (entities decoded)", () => {
    const a = page("One title here", "Same words &amp; more words, long enough to be a description.", "<h1>a</h1>");
    const b = page("Other title here", "Same words & more words, long enough to be a description.", "<h1>b</h1>");
    expect(headOf(a).description).toBe(headOf(b).description);
    expect(sharedHeads([["/a", a], ["/b", b]], "description").map(([, ps]) => ps)).toEqual([["/a", "/b"]]);
    expect(sharedHeads([["/a", a], ["/b", b]], "title")).toEqual([]);
  });
});
