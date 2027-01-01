/**
 * SEO + GEO ROUND 54: MACHINE-READABLE FACTS SAY WHAT THE PAGE SAYS
 * (scripts/machine-facts.mjs).
 *
 * The rule is the programme's GEO rule: no cloaking. Every number and date a
 * page's JSON-LD states must be text a person sees on that page. Round 54's
 * audit of the served pages (2027-01-01) found the index Datasets' coverage
 * typed as spans their pages never print (hiring trends: 35 days back from
 * the stamp; pay transparency: 30), and the guides' and the research page's
 * Article datePublished printed nowhere. The guard below fails on each of
 * those shapes, and each index page now has a facts.json read from its own
 * baked figures, so the file cannot say a number the page does not.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import * as M from "../../scripts/machine-facts.mjs";
import * as F from "../../scripts/llms-facts.mjs";
import { FACTS_PAGES, IndexFactsLink, factsPathOf as reactFactsPath } from "@/components/data/IndexFactsLink";
import { RESEARCH_PUBLISHED } from "@/lib/studies/research-published";
import { resetBakedHeadForTests } from "@/components/seo/baked-head";
import { GUIDES } from "@/data/guides";
import { skipWithoutDist } from "./helpers/built-output";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    functions: { invoke: async () => ({ data: null, error: null }) },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) }),
    rpc: async () => ({ data: null, error: null }),
  },
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: null, session: null }) }));

import GuideArticle from "@/pages/GuideArticle";

vi.setConfig({ testTimeout: 30_000 });
afterEach(() => { cleanup(); document.head.innerHTML = ""; window.history.replaceState({}, "", "/"); resetBakedHeadForTests(); });

const ROOT = resolve(__dirname, "../..");
const read = (p: string) => readFileSync(join(ROOT, p), "utf8");

const ld = (o: unknown) => `<script type="application/ld+json">${JSON.stringify(o)}</script>`;
const page = (body: string, blocks: unknown[] = []) => `<!doctype html><html><head>${blocks.map(ld).join("")}</head><body><div id="root">${body}</div></body></html>`;

/** A baked index page, in the shapes the bake writes (served /ghost-job-index, 2027-01-01, trimmed). */
const GHOST_DATASET = {
  "@context": "https://schema.org", "@type": "Dataset", "@id": "https://resumebooster.work/ghost-job-index#dataset",
  name: "Resume Booster Ghost Job Index",
  description: "A live measure of job-posting freshness: open roles, posting age by the employer's stated date, takedowns logged over 90 days.",
  url: "https://resumebooster.work/ghost-job-index", isAccessibleForFree: true,
  dateModified: "2026-12-31T23:15:00.098Z", temporalCoverage: "2026-10-02/2026-12-31",
  variableMeasured: ["open roles", "closure events logged in 90 days"],
};
const GHOST_BODY = `<nav>Home / Ghost Job Index</nav><h1>Resume Booster Ghost Job Index</h1>
<p class="text-lg mb-3" data-answer="">Measured 2026-12-31 23:15 UTC, this board holds 771,681 open roles.</p>
<p>Every figure is computed from the full lifecycle of postings on companies' official job boards (Workday, Greenhouse), each read from employers' own hiring systems.</p>
<section class="mb-8"><h2 class="text-xl font-bold mb-3">What the board holds right now</h2><ul class="space-y-1.5 text-sm"><li><b class="text-foreground">771,681</b> — open roles — postings the employer's own feed still serves</li><li><b class="text-foreground">16 days</b> — median age of an open posting</li></ul><p class="text-xs text-muted-foreground mt-3">Counted over the postings the board serves. Measured 2026-12-31 23:15 UTC, recomputed once an hour.</p></section>
<section class="mb-8"><h2 class="text-xl font-bold mb-3">What the closure record says</h2><ul class="space-y-1.5 text-sm"><li><b class="text-foreground">1,462,394</b> — closure events logged in the last 90 days</li></ul><p class="text-xs text-muted-foreground mt-3">Measured 2026-12-31 23:15 UTC, recomputed once an hour.</p></section>
<section class="mb-8"><h2 class="text-xl font-bold mb-3">Where the openings are</h2><table class="w-full text-sm"><thead><tr><th>Field</th><th>Openings</th></tr></thead><tbody><tr><td><a href="/jobs/field/healthcare">Healthcare &amp; Clinical</a></td><td>19,931</td></tr></tbody></table><p class="text-xs text-muted-foreground mt-3">Measured 2026-12-31 23:15 UTC.</p></section>
<p class="text-xs text-muted-foreground"><strong>How to cite:</strong> Resume Booster, “Ghost Job Index”, https://resumebooster.work/ghost-job-index, figures measured 2026-12-31. Figures on this page: <a href="https://creativecommons.org/licenses/by/4.0/" rel="license">CC BY 4.0</a>.</p>
<section id="study-2026-12"><h2>Listing-age study</h2><ul><li><b>39.4%</b> — a study figure with its own CSV</li></ul></section>`;
const GHOST = page(GHOST_BODY, [GHOST_DATASET, { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [{ "@type": "ListItem", position: 1, name: "Home", item: "https://resumebooster.work/" }, { "@type": "ListItem", position: 2, name: "Ghost Job Index", item: "https://resumebooster.work/ghost-job-index" }] }]);

describe("the guard: a JSON-LD number or date the page does not print is a problem", () => {
  it("passes the served Ghost Job Index as it is", () => {
    expect(M.jsonLdProblems(GHOST, { path: "/ghost-job-index" })).toEqual([]);
  });

  it("fails a dateModified minute the page does not print", () => {
    const bad = page(GHOST_BODY, [{ ...GHOST_DATASET, dateModified: "2026-12-31T22:15:00Z" }]);
    expect(M.jsonLdProblems(bad).join("\n")).toMatch(/dateModified says 2026-12-31 22:15 UTC; the page prints 2026-12-31 23:15 UTC/);
  });

  it("fails a dateModified day the page does not print", () => {
    const bad = page(GHOST_BODY, [{ ...GHOST_DATASET, dateModified: "2026-12-30T23:15:00Z" }]);
    expect(M.jsonLdProblems(bad).join("\n")).toMatch(/dateModified says 2026-12-30; the page prints no such day/);
  });

  it("fails the 35-day coverage the hiring-trends Dataset stated (round 54's audit), and passes a span the page prints", () => {
    const trends = (cov: string) => page(`<h1>Weekly Hiring Trends</h1><p>The last complete week (beginning 2026-12-21).</p><p>Measured 2026-12-31 23:27 UTC.</p><p>Dec 14 – Dec 20 against Dec 21 – Dec 27</p>`,
      [{ "@type": "Dataset", dateModified: "2026-12-31T23:27:00.021Z", temporalCoverage: cov }]);
    expect(M.jsonLdProblems(trends("2026-11-26/2026-12-31")).join("\n")).toMatch(/temporalCoverage starts 2026-11-26 \(35 days before its end\); the page prints neither that day nor a 35-day span/);
    expect(M.jsonLdProblems(trends("2026-12-14/2026-12-31"))).toEqual([]);
    // A single reading is its own day.
    expect(M.jsonLdProblems(trends("2026-12-31"))).toEqual([]);
  });

  it("passes a window start the page states as a span of days, and only that span", () => {
    expect(M.jsonLdProblems(GHOST)).toEqual([]); // 2026-10-02 is 90 days before 2026-12-31: "the last 90 days"
    const thirty = page(GHOST_BODY.replace(/90 days/g, "30 days"), [GHOST_DATASET]);
    expect(M.jsonLdProblems(thirty).join("\n")).toMatch(/starts 2026-10-02 \(90 days before its end\)/);
    expect(M.jsonLdProblems(thirty).join("\n")).toMatch(/Dataset\.description says "90"/);
  });

  it("fails a number in a description the page does not print", () => {
    const bad = page(GHOST_BODY, [{ ...GHOST_DATASET, description: "771,682 open roles" }]);
    expect(M.jsonLdProblems(bad)).toEqual([expect.stringMatching(/Dataset\.description says "771,682"; the page prints no such number/)]);
  });

  it("fails an Article datePublished the page never prints (the guides and the research page before round 54)", () => {
    const art = (line: string) => page(`<h1>Why your resume gets rejected</h1><p>${line}</p>`, [{ "@type": "Article", datePublished: "2026-07-06", dateModified: "2026-11-28" }]);
    expect(M.jsonLdProblems(art("7 min read · Updated 2026-11-28"))).toEqual([expect.stringMatching(/Article\.datePublished says 2026-07-06; the page prints no such day/)]);
    expect(M.jsonLdProblems(art("7 min read · Published 2026-07-06 · Updated 2026-11-28"))).toEqual([]);
  });

  it("holds a FAQ's question and answer, and a breadcrumb's name, to the page's own words", () => {
    const faq = { "@type": "FAQPage", mainEntity: [{ "@type": "Question", name: "Is it free?", acceptedAnswer: { "@type": "Answer", text: "Yes, searching is free." } }] };
    expect(M.jsonLdProblems(page("<h2>Is it free?</h2><p>Yes, searching is free.</p>", [faq]))).toEqual([]);
    expect(M.jsonLdProblems(page("<h2>Is it free?</h2><p>Yes, searching costs nothing.</p>", [faq]))).toEqual([expect.stringMatching(/Answer\.text "Yes, searching is free\." is not printed on the page/)]);
    const crumbs = { "@type": "BreadcrumbList", itemListElement: [{ "@type": "ListItem", position: 1, name: "Domino's jobs", item: "https://resumebooster.work/x" }] };
    expect(M.jsonLdProblems(page("<nav>Jobs / Companies / Domino&#39;s</nav>", [crumbs]))).toEqual([expect.stringMatching(/ListItem\.name "Domino's jobs" is not printed/)]);
  });

  it("reads a price of 0 as the page's Free, and holds other prices to the page", () => {
    const app = { "@type": "SoftwareApplication", offers: [{ "@type": "Offer", price: "0" }, { "@type": "Offer", price: "45" }] };
    expect(M.jsonLdProblems(page("<p>Free. Pro is $45 a month.</p>", [app]))).toEqual([]);
    expect(M.jsonLdProblems(page("<p>Free. Pro is $49 a month.</p>", [app]))).toEqual([expect.stringMatching(/Offer\.price is 45/)]);
  });

  it("passes a JobPosting's validThrough only as a printed day or its datePosted plus the window the page prints", () => {
    const job = { "@type": "JobPosting", datePosted: "2026-12-17", validThrough: "2027-01-16T23:59:59+00:00" };
    expect(M.jsonLdProblems(page("<p>Posted 2026-12-17, as stated by the employer. A dated posting is served for at most 30 days from the date the employer states.</p>", [job]))).toEqual([]);
    expect(M.jsonLdProblems(page("<p>Posted 2026-12-17, as stated by the employer. A dated posting is served for at most 45 days from the date the employer states.</p>", [job]))).toEqual([expect.stringMatching(/validThrough says 2027-01-16/)]);
  });

  it("reports a block that is not JSON", () => {
    expect(M.jsonLdProblems('<html><head><script type="application/ld+json">{nope</script></head><body></body></html>')).toEqual([expect.stringMatching(/not valid JSON/)]);
  });
});

describe("facts.json: each index page's figures, read from the page itself", () => {
  const facts = M.indexFacts(GHOST, { name: "Ghost Job Index", path: "/ghost-job-index" })!;

  it("carries every figure block above the citation line, with its method and measured time, and not the dated study", () => {
    expect(facts.sections.map((s: { heading: string }) => s.heading)).toEqual(["What the board holds right now", "What the closure record says", "Where the openings are"]);
    expect(facts.sections[0].figures).toEqual([
      { figure: "771,681", says: "open roles — postings the employer's own feed still serves" },
      { figure: "16 days", says: "median age of an open posting" },
    ]);
    expect(facts.sections[0].measured).toBe("2026-12-31T23:15:00Z");
    expect(facts.sections[2].tables[0]).toEqual({ columns: ["Field", "Openings"], rows: [["Healthcare & Clinical", "19,931"]] });
    expect(facts.measured).toBe("2026-12-31T23:15:00.098Z");
    expect(facts.temporalCoverage).toBe("2026-10-02/2026-12-31");
    expect(facts.answer).toBe("Measured 2026-12-31 23:15 UTC, this board holds 771,681 open roles.");
    expect(facts.source).toMatch(/^Every figure is computed from the full lifecycle of postings on companies' official job boards/);
    expect(facts.citation).toBe("Resume Booster, “Ghost Job Index”, https://resumebooster.work/ghost-job-index, figures measured 2026-12-31. Figures on this page: CC BY 4.0.");
    expect(facts.license).toBe("https://creativecommons.org/licenses/by/4.0/");
    expect(JSON.stringify(facts)).not.toContain("39.4%");
  });

  it("is linked from the page after its citation line, and named as a free DataDownload by its Dataset, once", () => {
    const linked = M.withFactsLink(GHOST, "/ghost-job-index");
    expect(M.withFactsLink(linked, "/ghost-job-index")).toBe(linked);
    expect(linked.indexOf('href="/data/ghost-job-index/facts.json"')).toBeGreaterThan(linked.indexOf("How to cite:"));
    const ds = M.jsonLdBlocks(linked).map((b: { data?: Record<string, unknown> }) => b.data).find((d) => d?.["@type"] === "Dataset")!;
    expect(ds.distribution).toEqual([{ "@type": "DataDownload", encodingFormat: "application/json", contentUrl: "https://resumebooster.work/data/ghost-job-index/facts.json" }]);
    expect(M.factsProblems(JSON.stringify(facts), linked, "/ghost-job-index")).toEqual([]);
    expect(M.jsonLdProblems(linked)).toEqual([]);
  });

  it("fails a facts file whose figure the page does not print, or a page that does not link it", () => {
    const linked = M.withFactsLink(GHOST, "/ghost-job-index");
    const tampered = JSON.stringify(facts).replace('"figure":"771,681"', '"figure":"771,682"');
    expect(M.factsProblems(tampered, linked, "/ghost-job-index")).toEqual([expect.stringMatching(/the figure "771,682" is not on \/ghost-job-index/)]);
    expect(M.factsProblems(JSON.stringify(facts), GHOST, "/ghost-job-index")).toEqual([expect.stringMatching(/does not link \/data\/ghost-job-index\/facts\.json/)]);
  });

  it("is not written for a page whose bake printed no figure", () => {
    const unread = page(`<h1>Resume Booster Ghost Job Index</h1><p class="text-sm">This build could not read the board's own measurements, so this page states no figure.</p><p class="text-xs"><strong>How to cite:</strong> Resume Booster.</p>`);
    expect(M.indexFacts(unread, { name: "Ghost Job Index", path: "/ghost-job-index" })).toBeNull();
  });

  it("reads tiles that stand outside any section, and tables whose rows open with a heading cell (the trends page's shapes)", () => {
    const trends = page(`<h1>Weekly Hiring Trends</h1><p data-trends-answer="" class="text-lg">In the week of Dec 21 – Dec 27, employers dated 150,566 new roles.</p>
<ul data-trends-tiles="" class="space-y-1.5 text-sm mb-8"><li><b data-v="" class="text-foreground">150,566</b> — <span data-l="">new roles, Dec 21 – Dec 27</span></li></ul>
<p data-bake-only="" class="text-xs text-muted-foreground mb-8">Measured 2026-12-31 23:27 UTC, recomputed once an hour.</p>
<section class="mb-8"><h2 class="text-xl">Week by week</h2><div data-trends-weeks=""><table><thead><tr><th scope="col">Week</th><th scope="col">New roles</th></tr></thead><tbody><tr data-week="2026-12-21"><th scope="row"><span>Dec 21 – Dec 27</span> <span>settled</span></th><td>150,566</td></tr></tbody></table></div></section>
<p class="text-xs"><strong>How to cite:</strong> Resume Booster, “Weekly Hiring Trends”.</p>`);
    const f = M.indexFacts(trends, { name: "Weekly Hiring Trends", path: "/hiring-trends" })!;
    expect(f.answer).toBe("In the week of Dec 21 – Dec 27, employers dated 150,566 new roles.");
    expect(f.sections[0]).toMatchObject({ heading: "Weekly Hiring Trends", figures: [{ figure: "150,566", says: "new roles, Dec 21 – Dec 27" }], measured: "2026-12-31T23:27:00Z" });
    expect(f.sections[1].tables[0].rows).toEqual([["Dec 21 – Dec 27 settled", "150,566"]]);
  });
});

describe("one list of pages, one address for each file", () => {
  it("the step, the React link and llms.txt name the same three index pages and addresses", () => {
    expect(M.FACT_INDEXES.map((x: { path: string }) => x.path)).toEqual([...FACTS_PAGES]);
    expect(F.FACTS_FILES.map(([, p]: [string, string]) => p)).toEqual([...FACTS_PAGES]);
    for (const p of FACTS_PAGES) expect(M.factsPathOf(p)).toBe(reactFactsPath(p));
  });

  it("llms.txt's Read at bake block links each facts file the build wrote, and none it did not", () => {
    const sitemapXml = ["/ghost-job-index", "/hiring-trends", "/entry-level-index"].map((p) => `<url><loc>https://resumebooster.work${p}</loc></url>`).join("");
    const block = F.bakeReadBlock({ sitemapXml, factsFiles: [["Ghost Job Index", "/ghost-job-index", "/data/ghost-job-index/facts.json"], ["Weekly Hiring Trends", "/hiring-trends", null]], builtOn: "2027-01-01" });
    expect(block).toContain("- Machine-readable figures (JSON: each figure its page prints above its citation, with its method, the time it was measured and its source): Ghost Job Index https://resumebooster.work/data/ghost-job-index/facts.json.");
    expect(block).not.toContain("hiring-trends/facts.json");
    expect(F.bakeReadBlock({ sitemapXml, builtOn: "2027-01-01" })).not.toContain("Machine-readable figures");
  });

  it("the step runs after the critical-CSS pass and before llms-facts, and a failure never fails a publish", () => {
    const vite = read("vite.config.ts");
    const css = vite.indexOf('execSync("node scripts/inline-critical-css.mjs"');
    const step = vite.indexOf('execSync("node scripts/machine-facts.mjs"');
    const llms = vite.indexOf('execSync("node scripts/llms-facts.mjs"');
    expect(css).toBeGreaterThan(-1);
    expect(step).toBeGreaterThan(css);
    expect(llms).toBeGreaterThan(step);
    expect(vite.slice(css, step)).toMatch(/try \{\s*$/);
  });

  it("types no window: no number of days is written into the step", () => {
    const code = read("scripts/machine-facts.mjs").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    expect(code).not.toMatch(/\b\d+\s*\*\s*(?:86_?400_?000|DAY_MS)\b/);
    expect(code).not.toMatch(/["'`][^"'`\n]*\b\d+[ -]days?\b/);
  });
});

describe("the days the Article markup states are printed", () => {
  it("the research page's first-publish day is one number in both runtimes, and the React page prints it", () => {
    expect(read("scripts/prerender-seo.mjs")).toMatch(new RegExp(`const RESEARCH_PUBLISHED = "${RESEARCH_PUBLISHED}";`));
    expect(read("src/pages/ScoreStudy.tsx")).toMatch(/First published \{RESEARCH_PUBLISHED\}/);
  });

  it("a guide first published before its last change prints both days", async () => {
    const g = Object.values(GUIDES).find((x) => x.published && x.published !== x.updated)!;
    expect(g).toBeTruthy();
    window.history.replaceState({}, "", `/guides/${g.slug}`);
    resetBakedHeadForTests();
    render(
      <HelmetProvider>
        <MemoryRouter initialEntries={[`/guides/${g.slug}`]}>
          <Routes><Route path="/guides/:slug" element={<GuideArticle />} /></Routes>
        </MemoryRouter>
      </HelmetProvider>,
    );
    await waitFor(() => expect(document.body.textContent).toContain(`Published ${g.published} · Updated ${g.updated}`));
  });
});

const DIST = resolve(ROOT, "dist");
describe.skipIf(skipWithoutDist(existsSync(join(DIST, "index.html"))))("the built pages", () => {
  it("state no JSON-LD number or date their text does not, and each facts file says only what its page says", () => {
    // Until seo-geo-0101/r54/prerender-seo-r54.patch lands (it follows
    // indexes round 5), the bake still types the trends and pay coverage and
    // prints no first-publish day, and an unread ghost page's Dataset still
    // names 90 days; those shapes are named, nothing else.
    const patched = /coverage: DATA_FIGURES\.trends\.coverage/.test(read("scripts/prerender-seo.mjs"));
    // OPEN, named for round 55+: the docs pages' TechArticle dateModified is
    // the sitemap's lastmod (src/data/mcp-docs/bake.ts, held to it by
    // mcp-docs-1227), a day the pages never print. Printing it would put the
    // date into the text its own fingerprint is taken from.
    const open = [/^\/docs(?:\/mcp)?: TechArticle\.dateModified/];
    const waived = patched ? open : [...open, /^\/hiring-trends: Dataset\.temporalCoverage/, /^\/pay-transparency: Dataset\.temporalCoverage/, /^\/guides\/[^:]+: Article\.datePublished/, /^\/research\/ats-score-benchmarks: Article\.datePublished/, /^\/ghost-job-index: Dataset\.(?:description|variableMeasured) says "90"/];
    const r = M.runOnDist(DIST, { write: false });
    expect(r.problems.filter((p: string) => !waived.some((w) => w.test(p)))).toEqual([]);
  });
});

describe("the review's cases (round 54)", () => {
  afterEach(() => { vi.unstubAllGlobals(); cleanup(); });

  it("the React page draws the baked line, word for word, only once the file answers", async () => {
    const baked = M.visibleText(`<body>${M.factsLinkHtml("/ghost-job-index")}</body>`);
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 200, headers: { "content-type": "application/json" } })));
    const ok = render(<IndexFactsLink page="/ghost-job-index" />);
    await waitFor(() => expect(ok.container.querySelector("[data-facts-link]")).not.toBeNull());
    expect(M.visibleText(`<body>${ok.container.innerHTML}</body>`)).toBe(baked);
    cleanup();
    // The SPA's fallback page for a file that was never written is HTML, not JSON.
    vi.stubGlobal("fetch", vi.fn(async () => new Response("<!doctype html>", { status: 200, headers: { "content-type": "text/html" } })));
    const none = render(<IndexFactsLink page="/ghost-job-index" />);
    await new Promise((r) => setTimeout(r, 50));
    expect(none.container.innerHTML).toBe("");
  });

  it("a FAQ answer with inline markup on the page is still the page's words", () => {
    const html = page(`<h1>Q</h1><p>Is it <a href="/x">searching</a>'s fault (<b>always</b>)?</p>`, [{ "@type": "FAQPage", mainEntity: [{ "@type": "Question", name: "Is it searching's fault (always)?", acceptedAnswer: { "@type": "Answer", text: "Is it searching's fault (always)?" } }] }]);
    expect(M.jsonLdProblems(html)).toEqual([]);
  });

  it("a time with no offset is UTC on any build machine", () => {
    const html = page(`<p>Published 2026-07-06</p>`, [{ "@type": "Article", datePublished: "2026-07-06T00:30:00" }]);
    expect(M.jsonLdProblems(html)).toEqual([]);
  });

  it("noscript figures stay out of the facts file, and each method note is kept as printed", () => {
    const html = GHOST.replace("</section>", `<noscript><p><b>9,999</b> hidden</p></noscript></section>`);
    const f = M.indexFacts(M.withFactsLink(html, "/ghost-job-index"), { name: "Ghost Job Index", path: "/ghost-job-index" })!;
    expect(JSON.stringify(f)).not.toContain("9,999");
    for (const s of f.sections) expect(s.method === null || Array.isArray(s.method)).toBe(true);
    expect(M.factsProblems(JSON.stringify(f), M.withFactsLink(html, "/ghost-job-index"), "/ghost-job-index")).toEqual([]);
  });
});
