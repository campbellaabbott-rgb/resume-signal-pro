// @vitest-environment node
/**
 * THE ASHBY GATE STAYS SHUT WHILE ANY PATH REMAINS (board .104; helpers/ashby-gate.ts).
 *
 * The gate opens a build to boards newly read on Ashby only when the owner's OD14-ASHBY answer is recorded
 * and no function still makes the robots-disallowed application-form request. Lane SH stopped the shared
 * reader on main by adding FORM_STOPPED_VENDORS = ["ashby"] beside FORM_READER_VENDORS, which keeps its
 * "ashby" entry so a caller is told "withheld" rather than "no reader". The gate read any FORM_READER_VENDORS
 * that lists ashby as a reader still running, so main's stop could never open it. It now accepts the
 * stopped list, and only that: a request left anywhere, or a reader list with no stop beside it, keeps the
 * gate shut.
 */
import { describe, expect, it } from "vitest";
import { ashbyGate, ashbyQuestionsStillAsked } from "./helpers/ashby-gate";

const SHARED = "supabase/functions/_shared/application-form.ts";
const BOARD = "supabase/functions/job-board/index.ts";
const yes = { reservations: { "bug-round": { ownerDecided: { "OD14-ASHBY-1": { choice: "stop" } } } } };
const none = { reservations: { "bug-round": { ownerDecided: { "S14X-012": { choice: "B" } } } } };

/** _shared/application-form.ts as lane SH left it on main: the reader list keeps ashby, the stop names it, no request. */
const MAIN_SHARED = [
  'export const FORM_READER_VENDORS: readonly string[] = ["ashby", "bamboohr", "breezy", "greenhouse", "lever"];',
  'export const FORM_STOPPED_VENDORS: readonly string[] = ["ashby"];',
  'if (FORM_STOPPED_VENDORS.includes(vendor)) return { kind: "withheld", vendor };',
].join("\n");
const REQUEST = 'const res = await get(o, "https://jobs.ashbyhq.com/api/non-user-graphql?op=ApiJobPosting", {});';
const BOARD_STOPPED = "const QUESTIONS_NOT_READ = { ashby: \"Not read\" };";

describe("main's stop opens the gate", () => {
  it("a reader list that keeps ashby beside a stopped list naming it, with no request anywhere, is open", () => {
    expect(ashbyGate({ ledger: yes, files: { [SHARED]: MAIN_SHARED, [BOARD]: BOARD_STOPPED } })).toEqual({ open: true, why: [] });
  });

  it("and stays shut without the owner's answer", () => {
    expect(ashbyGate({ ledger: none, files: { [SHARED]: MAIN_SHARED, [BOARD]: BOARD_STOPPED } }).open).toBe(false);
  });
});

describe("any path left keeps it shut", () => {
  it("the shared reader still making the request, stop list or not", () => {
    const g = ashbyGate({ ledger: yes, files: { [SHARED]: `${MAIN_SHARED}\n${REQUEST}`, [BOARD]: BOARD_STOPPED } });
    expect(g.open).toBe(false);
    expect(g.why).toEqual([`${SHARED} requests jobs.ashbyhq.com/api/`]);
  });

  it("job-board's own copy of the request, with the shared reader stopped", () => {
    const g = ashbyGate({ ledger: yes, files: { [SHARED]: MAIN_SHARED, [BOARD]: REQUEST } });
    expect(g.why).toEqual([`${BOARD} requests jobs.ashbyhq.com/api/`]);
  });

  it("a reader list naming ashby with no stop beside it", () => {
    const listed = 'export const FORM_READER_VENDORS: readonly string[] = ["ashby", "lever"];';
    expect(ashbyQuestionsStillAsked({ [SHARED]: listed })).toHaveLength(1);
  });

  it("a stop list that names another vendor, or a stop written only in a comment", () => {
    const reader = 'export const FORM_READER_VENDORS: readonly string[] = ["ashby", "lever"];';
    expect(ashbyQuestionsStillAsked({ [SHARED]: `${reader}\nexport const FORM_STOPPED_VENDORS: readonly string[] = ["lever"];` })).toHaveLength(1);
    expect(ashbyQuestionsStillAsked({ [SHARED]: `${reader}\n// export const FORM_STOPPED_VENDORS: readonly string[] = ["ashby"];` })).toHaveLength(1);
  });
});

describe("this checkout", () => {
  it("job-board's own request is gone (ASH-1), so job-board gives the gate no reason to stay shut", () => {
    expect(ashbyGate().why.filter((w) => w.startsWith(BOARD))).toEqual([]);
  });
});
