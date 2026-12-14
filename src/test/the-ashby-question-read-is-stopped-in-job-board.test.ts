// @vitest-environment node
/**
 * THE ASHBY QUESTION READ IS STOPPED IN JOB-BOARD (board .104, ASH-1 and ASH-3; owner OD14-ASHBY, 2026-11-18).
 *
 * Ashby's robots file disallows the path its application-form request uses. _shared/application-form.ts
 * stopped it on main (lane SH, FORM_STOPPED_VENDORS); job-board's application-questions action kept a copy of
 * the request, and status listed ashby among the vendors whose questions are read. Now an Ashby posting's
 * questions answer {supported: false, questions: [], notReadReason} before any request leaves, status leaves
 * ashby out, and the other vendors are read as before.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { bootBoardHandler, SVC, type BoardHandler } from "./helpers/board-handler";
import { ashbyQuestionsStillAsked, ASHBY_QUESTIONS_PATH } from "./helpers/ashby-gate";
import { JOB_SOURCES } from "../../supabase/functions/job-board/sources";

vi.setConfig({ testTimeout: 30_000, hookTimeout: 180_000 });

const ROOT = resolve(__dirname, "../..");
const INDEX = "supabase/functions/job-board/index.ts";
const service = { authorization: `Bearer ${SVC}` };
const boardOf = (source: string) => JOB_SOURCES.find((s) => s.source === source && /^[a-z0-9-]+$/.test(s.token))!;

let board: BoardHandler;
let fetched: string[];
beforeAll(async () => { board = await bootBoardHandler(); });
beforeEach(() => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
  board.reset();
  fetched = [];
  globalThis.fetch = (async (u: unknown) => {
    fetched.push(String(u));
    return new Response(JSON.stringify({ questions: [] }), { status: 200, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
});
afterEach(() => { vi.restoreAllMocks(); });

describe("an Ashby posting's questions are not read", () => {
  it("the action answers not read, with the reason, and sends nothing to Ashby", async () => {
    const s = boardOf("ashby");
    const r = await board.post({ action: "application-questions", id: `ashby:${s.token}:6f1c2a7e-0000-4000-8000-000000000001` }, service);
    expect(r).toMatchObject({ vendor: "ashby", supported: false, questions: [] });
    expect(String(r.notReadReason), "the caller is told why").toMatch(/robots/i);
    expect(fetched.filter((u) => u.includes("ashbyhq.com")), "a request reached Ashby").toEqual([]);
  });

  it("a Greenhouse posting is still read: the stub sees the request the Ashby case did not make", async () => {
    const s = boardOf("greenhouse");
    await board.post({ action: "application-questions", id: `greenhouse:${s.token}:4000001` }, service);
    expect(fetched.some((u) => u.includes("greenhouse.io")), `no Greenhouse request: ${JSON.stringify(fetched)}`).toBe(true);
  });

  it("status no longer names ashby among the vendors whose questions are read, and still names greenhouse", async () => {
    const r = await board.post({ action: "status" }, service);
    const vendors = r.questionVendors as string[];
    expect(Array.isArray(vendors), `status answered ${JSON.stringify(r).slice(0, 200)}`).toBe(true);
    expect(vendors).not.toContain("ashby");
    expect(vendors).toContain("greenhouse");
  });
});

describe("the request is gone from job-board's code", () => {
  it(`index.ts requests ${ASHBY_QUESTIONS_PATH} nowhere, judged on code with its comments gone`, () => {
    expect(ashbyQuestionsStillAsked({ [INDEX]: readFileSync(resolve(ROOT, INDEX), "utf8") })).toEqual([]);
  });

  it("has teeth: the request .103 made is caught, and the same text in a comment is not", () => {
    const made = 'const res = await fetchWithTimeout("https://jobs.ashbyhq.com/api/non-user-graphql?op=ApiJobPosting", {});';
    expect(ashbyQuestionsStillAsked({ [INDEX]: made })).toHaveLength(1);
    expect(ashbyQuestionsStillAsked({ [INDEX]: `// was: ${made}\nconst x = 1;` })).toEqual([]);
  });
});
