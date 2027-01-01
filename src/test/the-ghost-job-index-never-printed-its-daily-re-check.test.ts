import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { codeOf } from "./helpers/strip-comments";
import { withTrendsCopy } from "./indexes-r04-0101/trends-copy";

/**
 * WHAT WAS WRONG, measured 2026-10-08 with a Googlebot UA (SEO report S2 and
 * the data-page items of its "fix later" list):
 *  - llms.txt sends answer engines to /ghost-job-index for the board's daily
 *    accuracy figure, and the page's crawlable body had zero hits for
 *    "accuracy": the number existed (get_audit_result: 99.1% of 114 sampled,
 *    2026-10-07) and the bake never read it;
 *  - the four data pages were generic WebPage markup with no date, and the
 *    Ghost Job Index's markup said the board measures which companies
 *    "actually fill roles", which the page itself says a feed cannot tell;
 *  - /hiring-trends, /entry-level-index and /pay-transparency printed raw
 *    field codes, so "other" read as the top field; employer rows printed the
 *    stored tenant code and linked company pages the bake never wrote.
 *
 * The builder is run here exactly as the existing data-page guard runs it:
 * sliced out of the shipped file between its markers and called.
 */

const SCRIPT = resolve(__dirname, "../../scripts/prerender-seo.mjs");
const START = "// >>> DATA-PAGE FIGURE BUILDER START";
const END = "// <<< DATA-PAGE FIGURE BUILDER END";
type Figures = { html: string; desc: string | null; read: boolean; modified?: string | null };
function build(p: unknown): Record<"ghost" | "entry" | "trends" | "pay", Figures> {
  const src = readFileSync(SCRIPT, "utf8");
  const slice = src.slice(src.indexOf(START), src.indexOf(END));
  // eslint-disable-next-line no-new-func
  // The served English copy the caller hands the builder (indexes rounds 4-5).
  return new Function(`${slice}; return dataPageFigures;`)()(withTrendsCopy(p));
}
const text = (html: string) => html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();

const STATS = {
  computed_at: "2026-10-09T06:00:00+00:00",
  ghost_stats: { total_open: 1028735, total_company_names: 31000, closed_90d: 816312, observed_days: 120, median_days_open: 9, posted_coverage_pct: 99.5, computed_at: "2026-10-09T05:30:00+00:00" },
  entry_stats: { total_entry: 50000, total_open: 1028735, companies_with_entry: 4000, remote_entry: 3000, by_category: { other: 9000, engineering: 4000 } },
  entry_companies: [{ company: "Ms", company_token: "ms~wd5~external", entry_roles: 40, open_roles: 605 }],
  hiring_trends: [{ week_start: "2026-09-21", new_postings: 280000, closed: 100, closed_flagged: 0, remote_new: 1, entry_new: 1 }, { week_start: "2026-09-28", new_postings: 288808, closed: 100, closed_flagged: 0, remote_new: 1, entry_new: 1 }, { week_start: "2026-10-05", new_postings: 1000, closed: 1, remote_new: 1, entry_new: 1 }],
  trending_categories: [{ category: "other", last7: 90000, prior7: 80000 }],
};
const AUDIT = { at: "2026-10-07T04:23:21.584Z", sampled: 114, decided: 113, live: 112, gone: 1, unknown: 1, accuracyPct: 99.1 };
const TRANSPARENCY = {
  computed_at: "2026-10-09T06:10:00+00:00",
  pay: { overall: { pay_pct: 31, total: 2000000 }, categories: [{ category: "other", pay_pct: 20, total: 5000 }], top_companies: [{ company: "Ms", company_token: "ms~wd5~external", pay_pct: 90, total: 600 }] },
  coverage: { overall: { mode_pct: 40 } },
};
const ADAPTERS = {
  companyName: (token: string, stored: string) => (token === "ms~wd5~external" ? "Morgan Stanley" : stored),
  companyHref: (token: string, query?: string) => `/jobs?company=${encodeURIComponent(token)}${query ? `&${query}` : ""}`,
  fieldLabel: (slug: string) => (slug === "other" ? "Roles we could not sort into a field" : slug === "engineering" ? "Engineering & IT" : slug),
};

describe("the Ghost Job Index prints its dated daily re-check", () => {
  it("states the percentage, the decided count, the sample and the day", () => {
    const g = build({ stats: STATS, audit: AUDIT, freshness: null, transparency: null, ...ADAPTERS }).ghost;
    // SEO-009: the sample size, its 95% (Wilson) interval and the weighting
    // rule stand beside the share, dated.
    expect(text(g.html)).toContain("Daily re-check: 99.1% of 113 decided sample postings still live at the source (n = 113, 95% interval 95.1–99.9%, 2026-10-07), drawn evenly across hiring systems, so the largest boards, where most takedowns happen, are under-sampled");
    // The browser's audit lead since indexes round 5.
    expect(text(g.html)).toContain("On Oct 7, 2026, we sampled 114 listings from this board");
  });

  it("prints no re-check at all when the audit could not be read", () => {
    const g = build({ stats: STATS, audit: null, freshness: null, transparency: null }).ghost;
    expect(text(g.html)).not.toMatch(/re-check:/i);
    expect(g.read).toBe(true);
  });

  it("carries each page's own measurement stamp for the Dataset markup", () => {
    const f = build({ stats: STATS, audit: AUDIT, freshness: null, transparency: TRANSPARENCY, ...ADAPTERS });
    expect(f.ghost.modified).toBe("2026-10-09T05:30:00.000Z");
    expect(f.entry.modified).toBe("2026-10-09T06:00:00.000Z");
    expect(f.pay.modified).toBe("2026-10-09T06:10:00.000Z");
  });
});

/**
 * VERIFY SECTION 76's S2 LINE READS THE LINE THE BAKE PRINTS. SEO-009 put the
 * sample size and its interval inside the parenthesis ("(n = 117, 95%
 * interval 96.8–100%, 2026-10-25)"), and S2 still wanted the date right after
 * the opening parenthesis, so every verify run after the publish would have
 * printed FAIL for a page that carries its dated re-check (the SEO round's
 * merge review, 2026-10-25). S2's own pattern and 76's own text reader are
 * cut out of the section and run on what the builder writes, so a later
 * change to the wording fails here, not on the live page.
 */
describe("verify section 76's S2 line passes the re-check the bake prints", () => {
  const S76 = readFileSync(resolve(__dirname, "../../scripts/verify-deploy.d/76-wave3-seo-content.sh"), "utf8");
  const s2Line = S76.split("\n").find((l) => l.includes("prints its dated daily re-check (S2)")) ?? "";
  const s2Source = (/if \(\/(.+)\/\.test\(textOf\(g\.body\)\)\)/.exec(s2Line) ?? [])[1] ?? "";
  const textOfSource = (/^const textOf = (\(h\) => .+);$/m.exec(S76) ?? [])[1] ?? "";
  const s2 = (pageHtml: string): boolean => {
    // eslint-disable-next-line no-new-func
    const textOf = new Function(`return ${textOfSource}`)() as (h: string) => string;
    return new RegExp(s2Source).test(textOf(pageHtml));
  };
  const page = (body: string) => `<!doctype html><html><head><title>Ghost Job Index</title></head><body><main>${body}</main></body></html>`;

  it("the line and the text reader were found in the section", () => {
    expect(s2Source, "S2's pattern moved: this test no longer reads it").toContain("(?:Daily r|R)e-check");
    expect(textOfSource, "76's textOf moved: this test no longer reads it").toMatch(/replace/);
  });

  it("passes the bake's line, with the sample size and its interval inside the parenthesis", () => {
    const g = build({ stats: STATS, audit: AUDIT, freshness: null, transparency: null, ...ADAPTERS }).ghost;
    expect(s2(page(g.html)), text(g.html)).toBe(true);
    const all = build({ stats: STATS, audit: { at: "2026-10-25T04:00:00.000Z", sampled: 118, decided: 117, live: 117, gone: 0, unknown: 1, accuracyPct: 100 }, freshness: null, transparency: null, ...ADAPTERS }).ghost;
    expect(text(all.html)).toContain("(n = 117, 95% interval 96.8–100%, 2026-10-25)");
    expect(s2(page(all.html)), text(all.html)).toBe(true);
    const big = build({ stats: STATS, audit: { at: "2026-10-25T04:00:00.000Z", sampled: 1300, decided: 1234, live: 1200, gone: 34, unknown: 66, accuracyPct: 97.2 }, freshness: null, transparency: null, ...ADAPTERS }).ghost;
    expect(s2(page(big.html)), text(big.html)).toBe(true);
  });

  it("passes the line the live page serves until this round publishes (the date alone)", () => {
    expect(s2(page("<p>Daily re-check: 100% of 117 decided sample postings still live at the source (2026-10-18), drawn evenly across hiring systems.</p>"))).toBe(true);
  });

  it("passes the line a stale run prints (Re-check:, the run's own date), which the page keeps without the word daily", () => {
    expect(s2(page("<p>Re-check: 99.1% of 113 decided sample postings still live at the source (n = 113, 95% interval 95.1–99.9%, 2026-10-07), drawn evenly across hiring systems.</p>"))).toBe(true);
    expect(s2(page("<p>Re-check: 99.1% of 113 decided sample postings still live at the source (n = 113, 95% interval 95.1–99.9%).</p>"))).toBe(false);
  });

  it("fails a page with no re-check, an undated one, and one whose n is not the decided count", () => {
    const unread = build({ stats: STATS, audit: null, freshness: null, transparency: null }).ghost;
    expect(s2(page(unread.html))).toBe(false);
    expect(s2(page("<p>Daily re-check: 100% of 117 decided sample postings still live at the source (n = 117, 95% interval 96.8–100%).</p>"))).toBe(false);
    expect(s2(page("<p>Daily re-check: 100% of 117 decided sample postings still live at the source (n = 118, 95% interval 96.8–100%, 2026-10-25).</p>"))).toBe(false);
  });
});

describe("the data-page tables print labels, names and links a reader can use", () => {
  const f = build({ stats: STATS, audit: AUDIT, freshness: null, transparency: TRANSPARENCY, ...ADAPTERS });
  it("prints the catch-all bucket as what it is, never as a field called other", () => {
    for (const k of ["entry", "trends", "pay"] as const) {
      expect(f[k].html, k).toContain("Roles we could not sort into a field");
      expect(f[k].html, k).not.toMatch(/<td class="py-1 pr-3">(?:<a [^>]*>)?other(?:<\/a>)?<\/td>/);
    }
  });

  it("names the employer by its own name and links the address the bake chose", () => {
    expect(f.entry.html).toContain(`<a href="/jobs?company=ms~wd5~external&amp;experience=entry">Morgan Stanley</a>`);
    expect(f.pay.html).toContain(`<a href="/jobs?company=ms~wd5~external">Morgan Stanley</a>`);
    expect(f.pay.html).not.toContain(">Ms<");
  });
});

describe("the data pages are Datasets, and none claims the board sees a hire", () => {
  const bake = codeOf(readFileSync(SCRIPT, "utf8"));
  it("each of the four pages is marked up through datasetLd with its own stamp", () => {
    for (const [path, key] of [["/ghost-job-index", "ghost"], ["/entry-level-index", "entry"], ["/hiring-trends", "trends"], ["/pay-transparency", "pay"]]) {
      expect(bake, path).toMatch(new RegExp(`path: "${path.replace(/[/-]/g, (c) => `\\${c}`)}",\\s*modified: DATA_FIGURES\\.${key}\\.modified,`));
    }
    expect(bake).toMatch(/"@type": "Dataset"/);
    expect(bake).toMatch(/\.\.\.\(DATA_LICENSE \? \{ license: DATA_LICENSE \} : \{\}\)/);
  });

  it("no data page's markup or copy says companies fill roles", () => {
    const blocks = ["/ghost-job-index", "/entry-level-index", "/hiring-trends", "/pay-transparency"].map((p) => {
      const at = bake.indexOf(`path: "${p}",`);
      return bake.slice(at, bake.indexOf("});", bake.indexOf("jsonLd:", at)));
    });
    for (const b of blocks) expect(b).not.toMatch(/\b(?:actually|truly) fill|roles actually filled|how fast they fill/i);
  });
});
