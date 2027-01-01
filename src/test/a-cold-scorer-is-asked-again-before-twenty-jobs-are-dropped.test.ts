/**
 * "20 jobs couldn't be scored just now" (live, signed in, 2026-12-21): job-fit
 * answered 546 to the first batch of twenty and scored the same twenty in 1.3 s
 * when asked again, but Jobs for you had shown one match of twenty-two. A cold
 * isolate built and ran a pattern for every dictionary term on every posting.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { computeFit, resumeRoleTerms, scanResume } from "../../supabase/functions/_shared/fit-score";

const h = vi.hoisted(() => ({ batches: 0, answer: (_n: number, _ids: string[]): unknown => null }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    functions: {
      invoke: async (_fn: string, { body }: { body: { action: string; ids?: string[] } }) =>
        body.action === "fit-terms" ? { data: { terms: ["accountant"] }, error: null } : h.answer(++h.batches, body.ids ?? []),
    },
  },
}));
vi.mock("@/lib/invoke-job-board", () => ({
  invokeJobBoard: async ({ body }: { body: { action: string } }) => body.action === "list"
    ? { data: { jobs: Array.from({ length: 8 }, (_, i) => ({ id: `j${i}`, title: "Accountant", company: `C${i}`, location: "Chicago, IL", applyUrl: "https://x.test" })), total: 8 }, error: null }
    : { data: { live: {} }, error: null },
}));

import { findResumeMatches } from "@/lib/resume-matches";

const RESUME = "Staff accountant in Chicago, IL. General ledger, accounts payable, month-end close, reconciliations and Excel for six years.";
const died = (status: number) => ({ data: null, error: { name: "FunctionsHttpError", context: { status, json: async () => ({}) } } });
const scored = (ids: string[]) => ({ data: { fits: Object.fromEntries(ids.map((id) => [id, 25])) }, error: null });

describe("a scorer that ran out of CPU", () => {
  beforeEach(() => { h.batches = 0; });

  it("is asked once more, and its answer is used", async () => {
    h.answer = (n, ids) => (n === 1 ? died(546) : scored(ids));
    const r = await findResumeMatches(RESUME, "finance");
    expect(r.fitFailed).toBe(0);
    expect(r.matches).toHaveLength(6);
  });

  it("is asked twice at most, and the jobs it never scored are counted", async () => {
    h.answer = () => died(546);
    const r = await findResumeMatches(RESUME, "finance");
    expect(h.batches).toBe(2);
    expect(r.fitFailed).toBe(8);
  });

  it("a spent allowance is not asked again", async () => {
    h.answer = () => died(429);
    const r = await findResumeMatches(RESUME, "finance");
    expect(h.batches).toBe(1);
    expect(r.fitLimit).not.toBeNull();
  });
});

describe("the word list only skips terms the text cannot state", () => {
  it.each([
    ["Must know QuickBooks, accounts payable/receivable and GAAP.", ["quickbooks", "accounts payable", "gaap"]],
    ["(QuickBooks)—GAAP", ["quickbooks", "gaap"]],
  ])("%s", (posting, terms) => {
    const f = computeFit(posting, "", 60);
    for (const t of terms) expect(f.missing, t).toContain(t);
  });

  it("a word inside another word is still no match", () => {
    expect(computeFit("Knowledge of quickbooksy things and gaaps.", "", 60).missing).not.toContain("quickbooks");
  });

  it("a cold batch builds a pattern for few of the dictionary's terms", () => {
    const test = vi.spyOn(RegExp.prototype, "test");
    scanResume(RESUME);
    computeFit("Accountant needed for general ledger work in QuickBooks. ".repeat(40), RESUME, 40);
    const calls = test.mock.calls.length;
    test.mockRestore();
    expect(calls).toBeLessThan(600);
    expect(resumeRoleTerms(RESUME)).toContain("accountant");
  });
});
