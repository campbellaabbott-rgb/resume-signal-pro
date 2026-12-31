// @vitest-environment node
/**
 * RECRUITEE TRIPWIRE (board .103 rider): A KEYLESS RECRUITEE READ NEEDS A
 * RECORDED DECISION BEFORE THE KEY IS REQUIRED.
 *
 * Recruitee's keyless /api/offers access ends on 2027-02-10 (the legal ledger,
 * 2026-11-16), and about 2,016 catalogued boards read it with no key and no
 * recorded decision (OD18, the feed letter). Nothing in the code dates that.
 * This test turns red on 2027-01-15, four weeks before, while any function
 * still reads the keyless path and no decision is written below. To clear it,
 * either move every reader off the keyless path, or record the decision in
 * DECISION with its date and who made it.
 *
 * Comments are stripped before matching, so a reader named only in a comment
 * (sources.ts's header) does not count, and the matcher is checked to find
 * today's readers, so the wire cannot pass because it looks at nothing.
 *
 * Board .130 (free jobs search R9-A): the board's LIST read has a career-site
 * path (recruitee-page.ts) that takes over from 2027-02-03 or on the API's
 * first 401/410, so that one keyless read no longer needs a decision while the
 * path stands; the check below proves the path is wired, not merely present.
 * The detail reads (application questions, the shared form reader) still do.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { API_GONE_STATUS, RECRUITEE_API_ENDS_AT, RECRUITEE_PAGE_FROM } from "../../supabase/functions/job-board/recruitee-page";

const RED_FROM = Date.parse("2027-01-15T00:00:00Z");
/** The owner's dated decision on keyless Recruitee reads (OD18), once one exists. */
const DECISION: string | null = null;

const READERS = [
  "supabase/functions/job-board/index.ts",
  "supabase/functions/_shared/application-form.ts",
  "supabase/functions/job-board/sources.ts",
];
const KEYLESS = /recruitee\.com\/api\/offers\//g;
/** The list read: the offers URL with nothing after it (a detail read names an offer id). */
const KEYLESS_LIST = /recruitee\.com\/api\/offers\/`/g;
const codeOf = (src: string) => ts.transpileModule(src, { compilerOptions: { target: ts.ScriptTarget.ES2022, removeComments: true } }).outputText;
const keylessReads = (src: string) => (codeOf(src).match(KEYLESS) ?? []).length;
/** The job-board list read is covered while its career-site path is wired: the fetcher switches by date and on 401/410. */
const careerPathWired = (src: string) => {
  const code = codeOf(src);
  return RECRUITEE_PAGE_FROM < RECRUITEE_API_ENDS_AT && API_GONE_STATUS.has(401)
    && /s\.source === "recruitee"\)\s*return await fetchRecruitee\(/.test(code)
    && /Date\.now\(\) >= RECRUITEE_PAGE_FROM \|\| RECRUITEE_API_GONE\.has\(token\)/.test(code)
    && /readCareerPage\(s\.token,/.test(code);
};
const uncovered = (f: string, src: string) => keylessReads(src) - (f.endsWith("job-board/index.ts") && careerPathWired(src) ? (codeOf(src).match(KEYLESS_LIST) ?? []).length : 0);
const readersToday = () => READERS
  .map((f) => [f, keylessReads(readFileSync(resolve(__dirname, "../..", f), "utf8"))] as const)
  .filter(([, n]) => n > 0);
const uncoveredToday = () => READERS
  .map((f) => [f, uncovered(f, readFileSync(resolve(__dirname, "../..", f), "utf8"))] as const)
  .filter(([, n]) => n > 0);
const verdict = (now: number, readers: ReadonlyArray<unknown>, decision: string | null) =>
  now >= RED_FROM && readers.length > 0 && !decision ? "red" : "green";

describe("the matcher", () => {
  it("counts a keyless read in code and ignores one named only in a comment", () => {
    expect(keylessReads("const u = `https://${s.token}.recruitee.com/api/offers/`;")).toBe(1);
    expect(keylessReads("//   Recruitee:  https://{token}.recruitee.com/api/offers/\nconst x = 1;")).toBe(0);
    expect(keylessReads("/** https://acme.recruitee.com/api/offers/ */\nexport {};")).toBe(0);
  });

  it("finds today's keyless readers: the board's feed and detail reads, and the application form", () => {
    expect(Object.fromEntries(readersToday())).toEqual({
      "supabase/functions/job-board/index.ts": 2,
      "supabase/functions/_shared/application-form.ts": 1,
    });
  });

  it("the board's list read is covered by its wired career-site path; the detail reads are not", () => {
    expect(Object.fromEntries(uncoveredToday())).toEqual({
      "supabase/functions/job-board/index.ts": 1,
      "supabase/functions/_shared/application-form.ts": 1,
    });
    const src = readFileSync(resolve(__dirname, "../..", "supabase/functions/job-board/index.ts"), "utf8");
    // Unwired (the fetcher never switches), the list read counts again.
    expect(uncovered("supabase/functions/job-board/index.ts", src.replace("|| RECRUITEE_API_GONE.has(token)", ""))).toBe(2);
  });
});

describe("the date", () => {
  it("is red from 2027-01-15 while a keyless reader stands and no decision is recorded, and not a day before", () => {
    const readers = readersToday();
    expect(verdict(RED_FROM - 86_400_000, readers, null)).toBe("green");
    expect(verdict(RED_FROM, readers, null)).toBe("red");
    expect(verdict(RED_FROM, readers, "OD18 2027-01-10: example")).toBe("green");
    expect(verdict(RED_FROM, [], null)).toBe("green");
  });

  it("today: a keyless Recruitee read with no career-site path has a recorded decision, or it is not yet 2027-01-15", () => {
    const readers = uncoveredToday();
    expect(
      verdict(Date.now(), readers, DECISION),
      `Recruitee's keyless access ends 2027-02-10. Still reading it: ${readers.map(([f, n]) => `${f} (${n})`).join(", ")}. Move them to a key, or record the owner's decision (OD18) in DECISION.`,
    ).toBe("green");
  });
});
