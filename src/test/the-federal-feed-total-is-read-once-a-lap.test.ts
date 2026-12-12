// @vitest-environment node
/**
 * THE FEDERAL FEED TOTAL IS READ ONCE A LAP (board .104, USAJOBS count; n1607).
 *
 * USAJOBS states SearchResultCountAll on every page, and the walk keeps the count its lap opened on (the deep
 * lap record's t0). The federal board's state row took each visit's own total instead, and a visit whose
 * pages sit past the API's 10,000-result cap reads no page, so its row had no total at all. The row now
 * carries the lap's count, stated once a lap, and status.usajobs prints it beside how far this lap's walk
 * reached and the cap, with a `label` saying it is the count USAJOBS stated. That sentence first sat under
 * `labelled`, the name the .104 verifier reads as a count of federal rows (WMA1); `labelled` is that count now
 * (the-hot-lane-serves-the-status-the-104-verifier-reads.test.ts).
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { federalFeedTotal, usajobsStatus } from "../../supabase/functions/job-board/aged-in-feed";
import { JOB_SOURCES } from "../../supabase/functions/job-board/sources";
import { bootBoardHandler, SVC, type BoardHandler } from "./helpers/board-handler";
import { eqs, type Answer } from "./helpers/proxy-db";
import { codeOf } from "./helpers/strip-comments";

vi.setConfig({ testTimeout: 30_000, hookTimeout: 180_000 });

const CODE = codeOf(readFileSync(resolve(__dirname, "../../supabase/functions/job-board/index.ts"), "utf8"));
const LAP = { e: 79_000_000, s: 4_200, t: "2026-11-19T02:00:00.000Z", f: 0, t0: 18_505 };

describe("one count a lap", () => {
  it("the lap's count wins over the visit's, a visit past the cap keeps it, and before a lap the visit's own count stands", () => {
    expect(federalFeedTotal(18_505, 18_490)).toBe(18_505);
    expect(federalFeedTotal(18_505, undefined), "a visit that read no page").toBe(18_505);
    expect(federalFeedTotal(undefined, 18_490)).toBe(18_490);
    expect(federalFeedTotal(0, 0)).toBeNull();
  });

  it("the federal board's state row takes it, and the lap's count is set only when the lap opens", () => {
    expect(JOB_SOURCES.filter((s) => s.source === "usajobs").map((s) => s.token)).toEqual(["usajobs"]);
    expect(CODE).toMatch(/: s\.source === "usajobs" \? federalFeedTotal\(deepLaps\[lapKey\]\?\.t0, r\.feedTotal\)/);
    const open = CODE.indexOf("if (lapOpens) {");
    expect(open).toBeGreaterThan(0);
    expect(CODE.slice(open, open + 400)).toMatch(/t0: Math\.max\(0, Math\.trunc\(r\.feedTotal \?\? 0\)\)/);
    expect((CODE.match(/\bt0: Math\.max\(0, Math\.trunc\(r\.feedTotal/g) ?? []).length, "t0 is written in one place").toBe(1);
  });

  it("status.usajobs reads the walk's lap record: the stated count, how far this lap reached, the cap", () => {
    expect(usajobsStatus({ __laps: { "usajobs:usajobs": LAP } }, "usajobs:usajobs", 10_000)).toMatchObject({ feedTotal: 18_505, readThisLap: 4_200, cap: 10_000, lapStartedAt: LAP.t });
    expect(usajobsStatus({}, "usajobs:usajobs", 10_000)).toMatchObject({ feedTotal: null, readThisLap: null, cap: 10_000 });
    const none = usajobsStatus(null, "usajobs:usajobs", 10_000);
    expect(none.label).toMatch(/SearchResultCountAll/);
    expect([none.labelled, none.readSinceDeploy], "counts, 0 before this build has read a federal row").toEqual([0, 0]);
  });
});

describe("status prints it", () => {
  let board: BoardHandler;
  beforeAll(async () => { board = await bootBoardHandler(); });
  beforeEach(() => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "log").mockImplementation(() => {});
    board.reset();
    globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;
  });
  afterEach(() => { vi.restoreAllMocks(); });

  it("from the deep cursor's lap record, with the 10,000 cap and its label", async () => {
    board.answer((q): Answer | undefined =>
      q.table === "job_board_meta" && eqs(q, "k", "deep_cursor") ? { data: { v: { usajobs: 4_200, __laps: { "usajobs:usajobs": LAP } }, updated_at: LAP.t }, error: null } : undefined);
    const r = await board.post({ action: "status" }, { authorization: `Bearer ${SVC}` });
    expect(r.usajobs).toMatchObject({ feedTotal: 18_505, readThisLap: 4_200, cap: 10_000, lapStartedAt: LAP.t });
    expect(String((r.usajobs as { label: string }).label)).toMatch(/at most 10000 a lap/);
    expect((r.usajobs as { labelled: unknown }).labelled, "labelled is a count, never the sentence").toBe(0);
  });
});
