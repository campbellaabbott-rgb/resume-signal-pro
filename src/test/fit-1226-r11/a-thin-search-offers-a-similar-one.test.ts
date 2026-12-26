// @vitest-environment node
/**
 * A THIN SEARCH OFFERS A SIMILAR ONE (Check fit round 11, 2026-12-26).
 *
 * "staff accountant" in Chicago: 2 results, and the only way on was "Remove
 * 'staff accountant' — 7,957 openings", which throws the job away. The board
 * now also offers "Try a similar search: 'accountant' — 23 openings", using
 * the job alert mail's own rule (send-search-digest/more-jobs.ts
 * widenTitleQuery, PR #171) copied verbatim into src/lib/similar-search.ts.
 *
 * Pinned two ways: to the mail's answers on its own corpus of 548 real titles
 * (widen-corpus.json, copied from src/test/digest-1225), and, once the mail's
 * file is on this branch's main, to that file's text.
 */
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { widenTitleQuery } from "@/lib/similar-search";

const CORPUS = JSON.parse(readFileSync(resolve(__dirname, "widen-corpus.json"), "utf8")) as { cases: { q: string; widened: string | null; label: string }[] };
const DIGEST = resolve(__dirname, "../../../supabase/functions/send-search-digest/more-jobs.ts");
const LIB = readFileSync(resolve(__dirname, "../../lib/similar-search.ts"), "utf8");
const JOBS = readFileSync(resolve(__dirname, "../../pages/Jobs.tsx"), "utf8");

describe("the same rule as the job alert mail", () => {
  it(`answers every one of the mail's ${CORPUS.cases.length} corpus titles exactly as the mail does`, () => {
    expect(CORPUS.cases.length).toBeGreaterThanOrEqual(300);
    const differ = CORPUS.cases.filter((c) => widenTitleQuery(c.q) !== c.widened).map((c) => `${c.q}: ${widenTitleQuery(c.q)} ≠ ${c.widened}`);
    expect(differ).toEqual([]);
  });

  it("the owner's search and the refusals", () => {
    expect(widenTitleQuery("staff accountant")).toBe("accountant");
    expect(widenTitleQuery("Senior Software Engineer")).toBe("software engineer");
    expect(widenTitleQuery("accountant")).toBeNull();          // one word: nothing to take off
    expect(widenTitleQuery("senior engineer")).toBeNull();     // "engineer" alone names many jobs
    expect(widenTitleQuery("lead generation specialist")).toBeNull(); // "lead" is the job's own name
    expect(widenTitleQuery('"staff accountant"')).toBeNull();  // quotes: more than a title
  });

  it("is the mail's text, byte for byte, when the mail's file is here", () => {
    if (!existsSync(DIGEST)) return; // PR #171 not merged yet: the corpus above is the pin
    const src = readFileSync(DIGEST, "utf8");
    const block = (s: string, from: string, to: string) => s.slice(s.indexOf(from), s.indexOf(to) > 0 ? s.indexOf(to) : undefined).trim();
    const start = "/** src/lib/mandateProposal.ts SENIORITY_RE, verbatim. */";
    expect(block(LIB, start, "\u0000")).toBe(block(src, start, "/** A title as words, for phrase matching"));
  });

  it("imports nothing", () => {
    expect(LIB).not.toMatch(/^import /m);
  });
});

describe("the board offers it where it offers 'Remove …'", () => {
  it("one more probe, counted the same way, first in the list, only when it beats the page", () => {
    expect(JOBS).toContain('import { widenTitleQuery } from "@/lib/similar-search";');
    expect(JOBS).toContain("const similarQ = filterState.q ? widenTitleQuery(filterState.q) : null;");
    expect(JOBS).toContain("...boardFilterBody({ ...filterState, q: similarQ }),");
    expect(JOBS).toContain("count: (r.total ?? 0) + (r.relatedTotal ?? 0), capped: r.countCapped === true || r.relatedCapped === true,");
    expect(JOBS).toContain("...(similarResult && similarResult.count > floor ? [similarResult] : []),");
    // Not a filter: "we checked each of your filters" still counts only filters.
    expect(JOBS).toContain("setWidenComplete(results.length === candidates.length && candidates.length === activeFilters.length);");
  });
  it("on both the zero-result card and the narrow end card, in nine languages", () => {
    expect(JOBS.match(/t\("boardUi\.trySimilarSearch", "Try a similar search: “\{\{q\}\}” — \{\{n\}\} openings"/g)?.length).toBe(2);
    for (const l of ["en", "en-GB", "de", "es", "fr", "hi", "nl", "pt", "tl"]) {
      const s = JSON.parse(readFileSync(resolve(__dirname, `../../i18n/shards/board-ui/${l}.json`), "utf8")).boardUi.trySimilarSearch as string;
      expect(s, l).toContain("{{q}}");
      expect(s, l).toContain("{{n}}");
      if (l !== "en" && l !== "en-GB") expect(s, l).not.toMatch(/Try a similar/);
    }
  });
});
