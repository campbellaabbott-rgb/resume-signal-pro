// @vitest-environment node
/**
 * A BOARD STATES ITS LISTED ROLES PAST THE WINDOW BY AGE BAND (board .104, AGED-INST as bands; n1606).
 *
 * Every visit drops the roles a feed still lists but dates before the 30-day window, and nothing recorded how
 * many. One number would oversize every older-roles step (roles over 180 days were 28% of the older roles on
 * the AI boards), so each visit counts them in four bands, 31-60, 61-90, 91-180 and over 180 days, and writes
 * them to its job_board_board_state row (20261119100000). Workday, UKG and Paylocity get one undated count
 * instead, never used to size them: their list dates cannot say how old a role is. A counted visit states
 * all five numbers (0 where the vendor has none), so an unset column only ever means the visit did not count.
 * status.agedInFeed prints the last whole lap from one meta row, each board counted once a lap, in the five
 * band keys the .104 verifier reads (the-hot-lane-serves-the-status-the-104-verifier-reads.test.ts pins them
 * to the contract fixture).
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { ageBands, agedStatus, foldAged, AGE_UNDATED_VENDORS, type AgeBands } from "../../supabase/functions/job-board/aged-in-feed";
import { bootBoardHandler, SVC, type BoardHandler } from "./helpers/board-handler";
import { eqs, type Answer } from "./helpers/proxy-db";
import { codeOf } from "./helpers/strip-comments";

vi.setConfig({ testTimeout: 30_000, hookTimeout: 180_000 });

const NOW = Date.parse("2026-11-19T12:00:00Z");
const DAY = 86_400_000;
const CUTOFF = NOW - 30 * DAY;
const ago = (days: number) => new Date(NOW - days * DAY).toISOString();
const bands = (b: Partial<AgeBands>): AgeBands => ({ aged_31_60: 0, aged_61_90: 0, aged_91_180: 0, aged_over_180: 0, aged_undated: 0, ...b });

describe("one visit, four dated bands and one undated", () => {
  it("counts each listed role dated before the window in its band, by age on the visit, and nothing inside the window", () => {
    const posted = [ago(1), ago(29.9), ago(31), ago(60), ago(60.5), ago(90), ago(91), ago(180), ago(181), ago(900), null, "not a date"];
    expect(ageBands("greenhouse", posted, CUTOFF, NOW)).toEqual(bands({ aged_31_60: 2, aged_61_90: 2, aged_91_180: 2, aged_over_180: 2 }));
  });

  it("Workday, UKG and Paylocity get one undated count past the window, and their four dated bands state 0", () => {
    expect([...AGE_UNDATED_VENDORS].sort()).toEqual(["paylocity", "ukg", "workday"]);
    for (const v of AGE_UNDATED_VENDORS) {
      expect(ageBands(v, [ago(2), ago(31), ago(400)], CUTOFF, NOW), v).toEqual({ aged_31_60: 0, aged_61_90: 0, aged_91_180: 0, aged_over_180: 0, aged_undated: 2 });
    }
    expect(ageBands("ashby", [ago(31)], CUTOFF, NOW).aged_undated, "every other vendor's undated count is 0").toBe(0);
  });

  it("a counted visit states all five bands as numbers: nothing past the window is five zeros, never an unset column", () => {
    expect(ageBands("lever", [ago(3)], CUTOFF, NOW)).toEqual({ aged_31_60: 0, aged_61_90: 0, aged_91_180: 0, aged_over_180: 0, aged_undated: 0 });
    for (const v of ["greenhouse", "workday", "ukg", "paylocity", "teamtailor"]) {
      const b = ageBands(v, [ago(45), null], CUTOFF, NOW);
      expect(Object.keys(b), v).toEqual(["aged_31_60", "aged_61_90", "aged_91_180", "aged_over_180", "aged_undated"]);
      for (const n of Object.values(b)) expect(typeof n, v).toBe("number");
    }
  });
});

describe("the lap's tally", () => {
  const v = (key: string, b: AgeBands | null, hot = false) => ({ key, source: key.slice(0, key.indexOf(":")), hot, bands: b });

  it("folds each board once a lap: a hot board on its first hot visit only, a failed visit counted as visited and not read", () => {
    let m = foldAged(null, [v("greenhouse:a", bands({ aged_31_60: 3, aged_61_90: 0, aged_91_180: 1, aged_over_180: 5 })), v("workday:w", bands({ aged_undated: 40 }))], "2026-11-19T00:00:00Z", false);
    m = foldAged(m, [v("ashby:h", bands({ aged_31_60: 1, aged_61_90: 1, aged_91_180: 0, aged_over_180: 0 }), true), v("lever:x", null)], "2026-11-19T01:00:00Z", false);
    m = foldAged(m, [v("ashby:h", bands({ aged_31_60: 9, aged_61_90: 9, aged_91_180: 9, aged_over_180: 9 }), true)], "2026-11-19T02:00:00Z", false);
    expect(m.cur).toMatchObject({ visited: 4, boards: 3, bands: [4, 1, 1, 5], undated: 40 });
    expect(m.cur.byVendor.lever, "a failed read is a visit with no count").toEqual([1, 0, 0, 0, 0, 0, 0]);
    expect(m.last).toBeNull();
  });

  it("the wrap closes the lap, and status prints the last whole lap in five bands, the undated one never in the total", () => {
    let m = foldAged(null, [v("greenhouse:a", bands({ aged_31_60: 3, aged_61_90: 0, aged_91_180: 1, aged_over_180: 5 })), v("workday:w", bands({ aged_undated: 40 }))], "2026-11-19T00:00:00Z", true);
    m = foldAged(m, [v("greenhouse:b", bands({ aged_31_60: 100, aged_61_90: 0, aged_91_180: 0, aged_over_180: 0 }))], "2026-11-19T03:00:00Z", false);
    const s = agedStatus(m)!;
    expect(s.lap).toBe("last");
    expect(s).toMatchObject({ visited: 2, boards: 2, total: 9, bands: { "31-60": 3, "61-90": 0, "91-180": 1, ">180": 5, undated: 40 } });
    expect(s, "the undated count is a band, not a field beside them").not.toHaveProperty("undated");
    expect(s.byVendor).toEqual({
      greenhouse: { "31-60": 3, "61-90": 0, "91-180": 1, ">180": 5, undated: 0 },
      workday: { "31-60": 0, "61-90": 0, "91-180": 0, ">180": 0, undated: 40 },
    });
    expect(s.visitsByVendor, "each vendor's visits and counted boards, beside the bands").toEqual({ greenhouse: { visited: 1, boards: 1 }, workday: { visited: 1, boards: 1 } });
    expect(s.top10).toEqual([{ key: "greenhouse:a", source: "greenhouse", aged: 9, bands: { "31-60": 3, "61-90": 0, "91-180": 1, ">180": 5, undated: 0 } }]);
    expect(agedStatus(null), "no lap yet: nothing printed").toBeNull();
  });

  it("the ten boards with most are kept, most first", () => {
    const visits = Array.from({ length: 14 }, (_, i) => v(`greenhouse:b${i}`, bands({ aged_31_60: i, aged_61_90: 0, aged_91_180: 0, aged_over_180: 0 })));
    const top = agedStatus(foldAged(null, visits, "2026-11-19T00:00:00Z", false))!.top10;
    expect(top.map((t) => t.aged)).toEqual([13, 12, 11, 10, 9, 8, 7, 6, 5, 4]);
  });
});

describe("the refresh writes the bands, and status reads them back", () => {
  const CODE = codeOf(readFileSync(resolve(__dirname, "../../supabase/functions/job-board/index.ts"), "utf8"));

  it("each read board's state row carries its bands, and a database without the columns still gets its row", () => {
    expect(CODE).toMatch(/const bands = ageBands\(s\.source, r\.jobs\.map\(\(j\) => sanePostedAt\(j\.postedAt\)\), freshCutoffMs, Date\.now\(\)\);/);
    expect(CODE).toMatch(/from\("job_board_board_state"\)\.upsert\(\{ \.\.\.stateRow, \.\.\.bands \}/);
    expect(CODE, "the retry without the band columns").toMatch(/\/aged_\/\.test\(String\(error\.message\)\)[^\n]*upsert\(stateRow,/);
    expect(CODE, "the slice folds its visits into the lap's meta row").toMatch(/foldAged\(data\?\.v, agedVisits, new Date\(\)\.toISOString\(\), wrapped\)/);
  });

  let board: BoardHandler;
  beforeAll(async () => { board = await bootBoardHandler(); });
  beforeEach(() => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "log").mockImplementation(() => {});
    board.reset();
    globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;
  });
  afterEach(() => { vi.restoreAllMocks(); });

  it("status.agedInFeed is the lap row as agedStatus prints it", async () => {
    const lap = foldAged(null, [{ key: "greenhouse:a", source: "greenhouse", hot: false, bands: bands({ aged_31_60: 3, aged_61_90: 2, aged_91_180: 1, aged_over_180: 7 }) }], "2026-11-19T00:00:00Z", true);
    board.answer((q): Answer | undefined =>
      q.table === "job_board_meta" && eqs(q, "k", "aged_in_feed") ? { data: { v: lap }, error: null } : undefined);
    const r = await board.post({ action: "status" }, { authorization: `Bearer ${SVC}` });
    expect(r.agedInFeed).toEqual(JSON.parse(JSON.stringify(agedStatus(lap))));
    expect((r.agedInFeed as { total: number }).total).toBe(13);
  });
});
