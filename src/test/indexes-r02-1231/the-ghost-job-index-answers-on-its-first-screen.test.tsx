// THE GHOST JOB INDEX ANSWERS ON ITS FIRST SCREEN (indexes round 2, 2026-12-31).
//
// Before: a browser visit opened on a definition of ghost jobs and four tiles;
// the index's primary measure -- the median listing age by the employer's own
// date -- was a tile caption, and on a 375 px phone it sat below the fold. The
// crawler's copy already opened on one dated answer sentence (GEO-1107-05); the
// browser had none, and "How we measure" was a closed panel between the
// self-audit and the takedown record. The self-audit's per-system line printed
// raw source keys ("smartrecruiters 100%") including the federal site's.
//
// After: one dated sentence directly under the H1, the same English words the
// bake prints for the same row (cross-runtime), the window read from
// FRESH_FENCE_DAYS, in nine locales; the method one tap away; the audit line by
// each system's own name.
// The served English copy the caller hands the builder (indexes rounds 4-5).
import { withTrendsCopy } from "../indexes-r04-0101/trends-copy";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { ghostAnswer, utcMinute } from "@/lib/ghost-answer";
import { FRESH_FENCE_DAYS } from "@/lib/hiring-trends-trust";
import { FEDERAL_FEED_LABEL } from "@/lib/public-source-label";

const ROOT = resolve(__dirname, "../../..");
const LOCALES = ["en", "en-GB", "de", "es", "fr", "nl", "pt", "hi", "tl"] as const;
const KEYS = ["answerMedianCoverage", "answerMedian", "answerNoMedian", "answerUnavailable", "answerLabel", "methodLink"] as const;
const ghostKeys = (l: string) =>
  JSON.parse(readFileSync(resolve(ROOT, `src/i18n/locales/${l}.json`), "utf8")).ghostIndex as Record<string, string>;

const rpc = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: (...a: unknown[]) => rpc(...a),
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) }),
    functions: { invoke: async () => ({ data: {} }) },
    auth: { getSession: async () => ({ data: { session: null } }) },
  },
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: null, session: null }) }));

import GhostJobIndex from "@/pages/GhostJobIndex";

const at = "2026-12-31T23:00:00.07384+00:00";
const GHOST = {
  total_open: 771681, total_companies: 30100, total_company_names: 27872, closed_90d: 1462394,
  observed_days: 170, median_days_open: 16.0, posted_coverage_pct: 98.5, computed_at: at,
};
const AUDIT = {
  at: "2026-12-31T08:47:31.148Z", accuracyPct: 100, sampled: 111, decided: 99, decidedPct: 89.2, live: 99, gone: 0,
  unknown: 12, unreachable: 9, pageCapped: 3,
  coverage: { missingSources: [{ source: "icims", sharePct: 0 }], sourcesSampled: 19, sourcesWithRows: 20, coveredSharePct: 100 },
  byVendor: {
    usajobs: { sampled: 6, accuracyPct: 100 }, smartrecruiters: { sampled: 6, accuracyPct: 100 },
    ukg: { sampled: 6, accuracyPct: 83 }, workday: { sampled: 6, accuracyPct: 100 },
  },
  deepened: [{ source: "usajobs", firstPassPct: 50, added: 6 }],
};

function mockBoard(opts: { stats?: boolean; audit?: boolean } = {}) {
  rpc.mockImplementation((fn: string) => Promise.resolve({
    data: fn === "get_stats_cache"
      ? (opts.stats === false ? null : { computed_at: at, stale_parts: [], ghost_stats: GHOST })
      : fn === "get_audit_result" && opts.audit ? AUDIT
      : null,
  }));
}
const mount = () => render(<HelmetProvider><MemoryRouter><GhostJobIndex /></MemoryRouter></HelmetProvider>);

/** The bake's own answer builder, run as the bake runs it. */
function bakeAnswer(payload: unknown): string | null {
  const BAKE = readFileSync(resolve(ROOT, "scripts/prerender-seo.mjs"), "utf8");
  const a = BAKE.indexOf("// >>> DATA-PAGE FIGURE BUILDER START");
  const b = BAKE.indexOf("// <<< DATA-PAGE FIGURE BUILDER END");
  // eslint-disable-next-line no-new-func
  const [fn] = new Function(`${BAKE.slice(a, b)}; return [dataPageFigures];`)();
  return fn(withTrendsCopy(payload)).ghost.answer ?? null;
}

beforeEach(() => rpc.mockReset());

describe("the first-screen answer", () => {
  it("is the first thing under the H1: one dated sentence with the median age, its basis and source", async () => {
    mockBoard();
    const { container } = mount();
    await waitFor(() => expect(container.querySelector("[data-ghost-answer]")).not.toBeNull(), { timeout: 4000 });
    const p = container.querySelector("[data-ghost-answer]")!;
    const text = p.textContent!;
    expect(text).toBe(
      `Measured 2026-12-31 23:00 UTC, this board holds 771,681 open roles, postings the employer's feed served at our last read of it, and no dated posting older than ${FRESH_FENCE_DAYS} days; their median age is 16 days by the date the employer itself put on them (98.5% state one).`,
    );
    // Before the tiles, the intro and the share control: nothing sits between the H1 and the answer.
    const main = container.querySelector("main")!;
    const h1 = main.querySelector("h1")!;
    const firstTile = [...main.querySelectorAll("div")].find((d) => d.textContent === "771,681")!;
    expect(h1.compareDocumentPosition(p) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(p.compareDocumentPosition(firstTile) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const intro = [...main.querySelectorAll("p")].find((x) => x.textContent?.startsWith("Ghost jobs"))!;
    expect(p.compareDocumentPosition(intro) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // Never a grade, never a direction it cannot source.
    expect(text).not.toMatch(/\b(good|bad|healthy|grade|score|rising|falling|up from|down from)\b/i);
  }, 10_000);

  it("says in English exactly what the bake says for the same row", () => {
    const bake = bakeAnswer({ fenceDays: FRESH_FENCE_DAYS, stats: { computed_at: at, stale_parts: [], ghost_stats: GHOST } });
    expect(bake).toBeTruthy();
    const en = ghostKeys("en");
    const a = ghostAnswer(GHOST, GHOST.computed_at)!;
    const mine = en[a.key.replace("ghostIndex.", "")].replace(/\{\{(\w+)\}\}/g, (_, k) => String((a.vars as Record<string, unknown>)[k]));
    expect(bake!.startsWith(mine)).toBe(true);
  });

  it("has no sentence without a stamp, and says so when the figures could not be read", async () => {
    expect(ghostAnswer(GHOST, null)).toBeNull();
    expect(ghostAnswer({ ...GHOST, total_open: 0 }, at)).toBeNull();
    expect(ghostAnswer({ ...GHOST, median_days_open: null }, at)!.key).toBe("ghostIndex.answerNoMedian");
    expect(ghostAnswer({ ...GHOST, posted_coverage_pct: null }, at)!.key).toBe("ghostIndex.answerMedian");
    expect(utcMinute("2026-12-31T23:00:59Z")).toBe("2026-12-31 23:00 UTC");
    // Review, round 2: a carried part is not dated by the row's fresh stamp.
    expect(ghostAnswer(GHOST, at, ["median_days_open"])!.key).toBe("ghostIndex.answerNoMedian");
    expect(ghostAnswer(GHOST, at, ["counts"])).toBeNull();
    expect(ghostAnswer(GHOST, at, ["closures"])!.key).toBe("ghostIndex.answerMedianCoverage");
    // Unrounded and en-US, as the tiles and the bake print it.
    expect(ghostAnswer({ ...GHOST, posted_coverage_pct: 98.4567 }, at)!.vars.coverage).toBe("98.4567");
    mockBoard({ stats: false });
    const { container } = mount();
    await waitFor(() => expect(container.querySelector("[data-ghost-answer-unavailable]")).not.toBeNull(), { timeout: 6000 });
    expect(container.querySelector("[data-ghost-answer]")).toBeNull();
  }, 10_000);

  it("puts the method one tap away: the link opens 'How we measure', which sits with the method box after the findings", async () => {
    mockBoard();
    const { container } = mount();
    await waitFor(() => expect(container.querySelector("[data-ghost-answer]")).not.toBeNull(), { timeout: 4000 });
    const link = container.querySelector<HTMLAnchorElement>("a[data-ghost-method-link]")!;
    expect(link.getAttribute("href")).toBe("#how-we-measure");
    const target = container.querySelector("#how-we-measure")!;
    const details = target.querySelector("details")!;
    expect(details).not.toBeNull();
    expect(details.open).toBe(false);
    link.click();
    expect(details.open).toBe(true);
    expect(target.textContent).toContain("How we measure it");
    // After the findings: the takedown record's heading comes before the method.
    const record = [...container.querySelectorAll("h2")].find((h) => h.textContent?.includes("Do these companies take their roles down?"))!;
    expect(record.compareDocumentPosition(target) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  }, 10_000);

  it("drops a carried median from the sentence on the page, and opens the method panel on a #how-we-measure landing", async () => {
    rpc.mockImplementation((fn: string) => Promise.resolve({
      data: fn === "get_stats_cache" ? { computed_at: at, stale_parts: [], ghost_stats: { ...GHOST, stale_parts: ["median_days_open"] } } : null,
    }));
    const { container } = render(<HelmetProvider><MemoryRouter initialEntries={["/ghost-job-index#how-we-measure"]}><GhostJobIndex /></MemoryRouter></HelmetProvider>);
    await waitFor(() => expect(container.querySelector("[data-ghost-answer]")).not.toBeNull(), { timeout: 4000 });
    expect(container.querySelector("[data-ghost-answer]")!.textContent).not.toContain("median age");
    expect(container.querySelector<HTMLDetailsElement>("#how-we-measure details")!.open).toBe(true);
    // The answer is a labelled region, not a heading that would swallow the tiles.
    const block = container.querySelector("[data-ghost-answer-block]")!;
    expect(block.getAttribute("aria-label")).toBe("The short answer");
    expect(block.querySelector("h2")).toBeNull();
  }, 10_000);

  it("has every key in all nine locales, each with the page's placeholders and no typed window", () => {
    const need: Record<string, string[]> = {
      answerMedianCoverage: ["when", "open", "fence", "median", "coverage"],
      answerMedian: ["when", "open", "fence", "median"],
      answerNoMedian: ["when", "open", "fence"],
    };
    for (const l of LOCALES) {
      const g = ghostKeys(l);
      for (const k of KEYS) expect(g[k], `${l} ${k}`).toBeTruthy();
      for (const [k, ph] of Object.entries(need)) {
        for (const p of ph) expect(g[k], `${l} ${k} {{${p}}}`).toContain(`{{${p}}}`);
        expect(g[k], `${l} ${k} types a window`).not.toMatch(/\b\d+\b/);
      }
      if (l !== "en" && l !== "en-GB") expect(g.answerMedianCoverage, `${l} is English`).not.toBe(ghostKeys("en").answerMedianCoverage);
    }
  });
});

describe("the self-audit names each hiring system as it names itself", () => {
  it("prints vendor names and the federal feed by description, never raw keys", async () => {
    mockBoard({ audit: true });
    const { container } = mount();
    await waitFor(() => expect(container.textContent).toContain("By hiring system:"), { timeout: 4000 });
    const text = container.textContent!;
    expect(text).toContain(`${FEDERAL_FEED_LABEL} 100%`);
    expect(text).toContain("SmartRecruiters 100%");
    expect(text).toContain("UKG Pro Recruiting 83%");
    expect(text).toContain("iCIMS");
    expect(text).toContain(`${FEDERAL_FEED_LABEL} looked low (50%)`);
    expect(text).not.toMatch(/usajobs/i);
    // Raw keys are lower case; the vendor's own spelling is not.
    expect(text).not.toMatch(/\b(smartrecruiters|ukg|workday|icims) \d/);
  }, 10_000);
});
