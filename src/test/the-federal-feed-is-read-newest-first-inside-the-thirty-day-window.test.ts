// @vitest-environment node
/**
 * THE FEDERAL FEED IS READ NEWEST FIRST INSIDE THE THIRTY-DAY WINDOW (job-board .105; jobs audit 2026-12-08 fix 4).
 *
 * WHAT HAPPENED. fetchUsajobs asked the search API with no date filter and in its default order. The API pages
 * to 10,000 rows, so each lap read an undated 10,000 of the open announcements, a lap past the cap restarted
 * without proving, and closed announcements lingered (2 of 12 sampled were closed).
 *
 * THE PROPERTY. Every page the walk asks carries DatePosted=30 (opened in the board's own 30 days) and
 * SortField=opendate, SortDirection=desc (newest first), so the walk reads what the board can serve and a lap
 * reaches the feed's end. An announcement whose stated close date has passed closes on that date (XR-1,
 * statedClosed at ingest and closeStatedClosed in the sweep), which this file pins too.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import ts from "typescript";
import { emptyFirstPage } from "../../supabase/functions/job-board/read-window";
import { codeOf } from "./helpers/strip-comments";

const FN = readFileSync(resolve(__dirname, "../../supabase/functions/job-board/index.ts"), "utf8");
const CODE = codeOf(FN);
const CAP = Number(/const USAJOBS_RESULT_CAP = ([\d_]+);/.exec(CODE)![1].replace(/_/g, ""));

/** The SHIPPED fetchUsajobs, lifted from index.ts and transpiled, against a stub search API. */
function fetchUsajobs(count: number) {
  const at = FN.indexOf("async function fetchUsajobs(");
  const src = ts.transpileModule(FN.slice(at, FN.indexOf("\n}\n", at) + 2), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None } }).outputText;
  const asked: URL[] = [];
  const deps: Record<string, unknown> = {
    fetchWithTimeout: async (url: string) => {
      const u = new URL(url);
      asked.push(u);
      const per = Number(u.searchParams.get("ResultsPerPage")), start = (Number(u.searchParams.get("Page")) - 1) * per;
      const n = Math.max(0, Math.min(per, Math.min(count, CAP) - start));
      return new Response(JSON.stringify({ SearchResult: { SearchResultCountAll: count, SearchResultItems: Array.from({ length: n }, (_, k) => ({ MatchedObjectId: String(start + k) })) } }));
    },
    discardBody: () => {},
    chunkPageRefusal: (e: unknown, first: boolean) => { if (first) throw e; return null; },
    readChunkPage: async (res: Response) => ({ body: await res.json(), over: false }),
    OVERSIZE_MARKER: "OVERSIZE_BODY",
    MAX_RESPONSE_BYTES: 4_000_000,
    MAX_POSTINGS_PER_VISIT: 250,
    USAJOBS_RESULT_CAP: CAP,
    emptyFirstPage,
  };
  const fn = new Function(...Object.keys(deps), `${src}\nreturn fetchUsajobs;`)(...Object.values(deps)) as
    (s: { token: string }, o: number, key: string, ua: string) => Promise<{ nextOffset: number; feedEnded: boolean; endOffset: number }>;
  return { fn, asked };
}

describe("every page the federal walk asks is inside the thirty-day window, newest first", () => {
  it("asks DatePosted=30, sorted by opendate descending, on every page of every visit", async () => {
    const { fn, asked } = fetchUsajobs(4_321);
    let cursor = 0, visits = 0;
    do { cursor = (await fn({ token: "usajobs" }, cursor, "k", "ua")).nextOffset; visits++; } while (cursor !== 0 && visits < 40);
    expect(asked.length).toBeGreaterThan(1);
    for (const u of asked) {
      expect(u.origin + u.pathname).toBe("https://data.usajobs.gov/api/search");
      expect(u.searchParams.get("DatePosted")).toBe("30");
      expect(u.searchParams.get("SortField")).toBe("opendate");
      expect(u.searchParams.get("SortDirection")).toBe("desc");
    }
  });

  it("a window under the API's 10,000 cap is walked to its end, so the lap can prove", async () => {
    const { fn } = fetchUsajobs(4_321);
    let cursor = 0, visits = 0, last = { nextOffset: 0, feedEnded: false, endOffset: 0 };
    do { last = await fn({ token: "usajobs" }, cursor, "k", "ua"); cursor = last.nextOffset; visits++; } while (cursor !== 0 && visits < 40);
    expect(last.feedEnded).toBe(true);
    expect(last.endOffset).toBe(4_321);
  });

  it("the window is the board's own thirty days, the same as the fence", () => {
    expect(CODE).toMatch(/data\.usajobs\.gov\/api\/search\?ResultsPerPage=\$\{PAGE\}&Page=\$\{page\}&DatePosted=30&SortField=opendate&SortDirection=desc`/);
    expect(CODE.match(/data\.usajobs\.gov\/api\/search\?/g), "one search URL").toHaveLength(1);
  });
});

describe("an announcement whose stated close date has passed is closed (XR-1)", () => {
  it("at ingest it is not stored, and the sweep closes stored ones past the date a board read saw", () => {
    expect(CODE).toMatch(/const statedClosed = \(j: \{ source: string; closesAt\?: string \| null \}, now: number\): boolean =>\s*j\.source === "usajobs" && !!j\.closesAt && Date\.parse\(j\.closesAt\) <= now;/);
    expect(CODE).toMatch(/if \(statedClosed\(j, Date\.now\(\)\)\) continue;/);
    expect(CODE).toMatch(/\.eq\("source", "usajobs"\)\.lt\("closes_at", v\.verified_at\)/);
    expect(CODE).toMatch(/const onDate = await closeStatedClosed\(client\);/);
  });
});
