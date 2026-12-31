// @vitest-environment node
/**
 * A SPACED ASHBY TOKEN STAYS SCOPED (board .104, TS-1; past-audits 2026-11-17, filters.ts:136).
 *
 * An Ashby board is named by its hosted page name, and some carry a space: "Hippocratic AI", "Flock Safety",
 * "Applied Compute" (api.ashbyhq.com answered each with a list on 2026-11-19, the space sent as %20). The
 * company-token shape refused every space, so such a board could be read but never scoped: a company page or
 * a company filter naming it was dropped as a malformed token. The shape now takes one space between two
 * runs, and still refuses what could leave the token's scope: a percent sign (decoded a second time), a
 * slash, two dots in a row, a space at either end or two together, and PostgREST's list syntax. The list
 * request sends the token URL-encoded, which leaves every unspaced token's request as it was.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { COMPANY_TOKEN_SHAPE, normalizeFilters } from "../../supabase/functions/job-board/filters";
import { JOB_SOURCES } from "../../supabase/functions/job-board/sources";
import { vendorBoard } from "../../supabase/functions/job-board/normalize";
import { CATALOG } from "./helpers/catalog";
import { codeOf } from "./helpers/strip-comments";

const CODE = codeOf(readFileSync(resolve(__dirname, "../../supabase/functions/job-board/index.ts"), "utf8"));

/** The Ashby arm of listUrl, as the function builds it, evaluated on a board. */
const ashbyListUrl = (() => {
  const m = /s\.source === "ashby"\s*\?\s*(`https:\/\/api\.ashbyhq\.com\/posting-api\/job-board\/[^`]*`)/.exec(CODE);
  if (!m) throw new Error("listUrl's Ashby arm moved; re-point this test");
  // Board .128: the arm asks for vendorBoard(s) (the token, or a source-scoped key's `board`; n2069).
  const f = new Function("s", "vendorBoard", `return ${m[1]};`) as (s: { token: string; board?: string }, v: typeof vendorBoard) => string;
  return (s: { token: string; board?: string }) => f(s, vendorBoard);
})();

describe("a spaced Ashby board is scoped by its own name", () => {
  it("a company filter naming it is applied as written, not dropped", () => {
    const n = normalizeFilters({ companies: ["Hippocratic AI", "Flock Safety"] }, 50_000);
    expect(n.applied.companies).toEqual(["Hippocratic AI", "Flock Safety"]);
    expect(n.ignored).not.toContain("companies");
  });

  it("the catalogue carries spaced Ashby boards, every spaced token is an Ashby board's, and each passes the shape", () => {
    const spaced = CATALOG.filter((e) => e.token.includes(" "));
    expect(spaced.map((e) => `${e.source}:${e.token}`)).toEqual(expect.arrayContaining(["ashby:Hippocratic AI", "ashby:Flock Safety", "ashby:Applied Compute"]));
    for (const e of spaced) {
      expect(e.source, e.token).toBe("ashby");
      expect(COMPANY_TOKEN_SHAPE.test(e.token), e.token).toBe(true);
    }
  });

  it("its list request sends the space encoded, and an unspaced token's request is unchanged", () => {
    expect(ashbyListUrl({ token: "Hippocratic AI" })).toBe("https://api.ashbyhq.com/posting-api/job-board/Hippocratic%20AI?includeCompensation=true");
    for (const s of JOB_SOURCES.filter((x) => x.source === "ashby" && !x.token.includes(" ") && x.board === undefined)) {
      expect(ashbyListUrl(s), s.token).toBe(`https://api.ashbyhq.com/posting-api/job-board/${s.token}?includeCompensation=true`);
    }
  });
});

describe("what could leave the token's scope is still refused", () => {
  it("a percent sign, a slash, two dots, list syntax, and a space at either end or doubled", () => {
    for (const bad of ["Hippocratic%20AI", "a/b", "../x", "a..b", "a,b", "a(b)", '"a"', " Hippocratic AI", "Hippocratic AI ", "Hippocratic  AI", "a\tb", "a\nb", ""]) {
      expect(COMPANY_TOKEN_SHAPE.test(bad), JSON.stringify(bad)).toBe(false);
      const n = normalizeFilters({ companies: [bad] }, 50_000);
      expect(n.applied.companies, JSON.stringify(bad)).toEqual([]);
    }
  });

  it("has teeth: the shape .103 shipped refuses the spaced name this one takes", () => {
    const shape103 = /^[A-Za-z0-9~_.:-]{1,128}$/;
    expect(shape103.test("Hippocratic AI")).toBe(false);
    expect(COMPANY_TOKEN_SHAPE.test("Hippocratic AI")).toBe(true);
  });
});
