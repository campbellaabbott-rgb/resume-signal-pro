// @vitest-environment node
/**
 * THE HOT LANE SERVES THE STATUS THE .104 VERIFIER READS (board .104 review, 2026-11-19).
 *
 * WHAT HAPPENED. Verify section 99zzzzzzzz-board-104 judges three things job-board .104 adds to status: the
 * listed roles past the window in five age bands (AGE1), the federal rows that carry who may apply against
 * the federal rows read (WMA1), and what each oversize board's read got (WB1). The verify lane wrote the shape
 * down once, in src/test/fixtures/verify-104-age-bands-and-federal.json, for both lanes to pin. The hot lane
 * never pinned it and served another: the last band keyed over180 with the undated count beside the bands,
 * each vendor's row nested under visited, boards, aged and bands, usajobs.labelled a sentence with no
 * readSinceDeploy and nothing counting either, and got and inWindow null on every oversize board but a
 * Workable one read bare. AGE1 would have FAILed on the first run after the deploy, WMA1 after a lap and WB1
 * a day in, on a build doing what it was built to do.
 *
 * THE PROPERTY. What the lane's own functions print, and what the shipped status handler answers from the
 * meta rows the refresh writes, is judged here by the section's three rules, written from the fixture's own
 * lists and bars (band keys, undated vendors, 90% of boards, 95% of federal rows from 200 read). Each rule is
 * also run on the shape the lane served before, which it refuses, and on the fixture's example, which it
 * takes: the judge is neither blind nor stricter than the contract.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  AGE_UNDATED_VENDORS, BAND_KEYS, addFederal, ageBands, agedStatus, carriesWho, foldAged, foldFederal, usajobsStatus,
  type AgeBands, type AgedVisit,
} from "../../supabase/functions/job-board/aged-in-feed";
import { bootBoardHandler, SVC, type BoardHandler } from "./helpers/board-handler";
import { eqs, type Answer, type Query } from "./helpers/proxy-db";
import { constOf } from "./helpers/slice-worker";
import { codeOf } from "./helpers/strip-comments";

vi.setConfig({ testTimeout: 30_000, hookTimeout: 180_000 });

const ROOT = resolve(__dirname, "../..");
const RAW = readFileSync(resolve(ROOT, "supabase/functions/job-board/index.ts"), "utf8");
const CODE = codeOf(RAW);
const BUILD = /^const BUILD_VERSION = "([^"]+)";/m.exec(RAW)?.[1] ?? "";
const CONTRACT = JSON.parse(readFileSync(resolve(ROOT, "src/test/fixtures/verify-104-age-bands-and-federal.json"), "utf8")) as {
  agedInFeed: { bandKeys: string[]; undatedBand: string; undatedVendors: string[]; coverageBar: number; fields: Record<string, string>; example: Record<string, unknown> };
  usajobs: { readThisLapCap: number; labelledBar: number; labelledJudgedFrom: number; fields: Record<string, string>; example: Record<string, number> };
};
const A = CONTRACT.agedInFeed, U = CONTRACT.usajobs;

// ── the section's rules, from the fixture's lists and bars ───────────────────
type Obj = Record<string, unknown>;
const isObj = (x: unknown): x is Obj => !!x && typeof x === "object" && !Array.isArray(x);
/** The section's own reading of a number: a string or a null is not one. */
const num = (x: unknown): number | null => (typeof x === "number" && Number.isFinite(x) ? x : null);
const kind = (x: unknown) => (Array.isArray(x) ? "array" : x === null ? "null" : typeof x);

/** AGE1: what is wrong with status.agedInFeed, or nothing. */
function age1(s: unknown): string[] {
  if (!isObj(s)) return ["status carries no agedInFeed"];
  const bands = isObj(s.bands) ? s.bands : null, byV = isObj(s.byVendor) ? s.byVendor : null;
  const why: string[] = [];
  const missing = A.bandKeys.filter((k) => !bands || num(bands[k]) === null);
  if (missing.length) why.push(`a missing band: ${JSON.stringify(missing)}`);
  if (!byV) why.push("no byVendor");
  else {
    // The section reads a vendor's missing key as 0, so a nested row passes it unseen; the contract's rows are flat.
    const unflat = Object.keys(byV).filter((v) => !isObj(byV[v]) || A.bandKeys.some((k) => num((byV[v] as Obj)[k]) === null));
    if (unflat.length) why.push(`a vendor's row is not the five bands: ${unflat.join(", ")}`);
    const off = Object.keys(byV).filter((v) => !A.undatedVendors.includes(v) && (num((isObj(byV[v]) ? byV[v] as Obj : {})[A.undatedBand]) ?? 0) > 0);
    if (off.length) why.push(`the undated band is non-zero on ${off.join(", ")}`);
  }
  const b = num(s.boards), den = num(s.visited);
  if (b === null) why.push("no boards count");
  else if (den !== null && den > 0 && b / den < A.coverageBar) why.push(`${b} of ${den} boards state all five bands`);
  return why;
}
/** WMA1, `laps` laps of the build in. */
function wma1(s: unknown, laps: number): string[] {
  if (!isObj(s)) return laps ? ["status carries no usajobs"] : [];
  const lb = num(s.labelled), rd = num(s.readSinceDeploy);
  if (lb === null || rd === null) return laps ? ["who may apply is not counted"] : [];
  if (lb > rd) return ["more labelled than read"];
  if (rd === 0) return laps ? ["no federal row read in a whole lap"] : [];
  if (rd < U.labelledJudgedFrom && !laps) return [];
  return lb / rd < U.labelledBar ? [`${lb} of ${rd} carry who may apply`] : [];
}
/** WB1, a day after the deploy: the entries that lack got or inWindow. */
const wb1 = (rows: unknown): string[] =>
  (Array.isArray(rows) ? rows : [null]).filter((e) => !isObj(e) || num(e.got) === null || num(e.inWindow) === null).map((e) => String(isObj(e) ? e.key : e));

// ── a lap as the refresh folds it ────────────────────────────────────────────
const bands = (b: Partial<AgeBands>): AgeBands => ({ aged_31_60: 0, aged_61_90: 0, aged_91_180: 0, aged_over_180: 0, aged_undated: 0, ...b });
const visit = (key: string, b: AgeBands | null): AgedVisit => ({ key, source: key.slice(0, key.indexOf(":")), hot: false, bands: b });
const LAP_VISITS: AgedVisit[] = [
  visit("greenhouse:palantir", bands({ aged_31_60: 40, aged_61_90: 20, aged_91_180: 30, aged_over_180: 110 })),
  visit("ashby:openai", bands({ aged_31_60: 13, aged_61_90: 6, aged_91_180: 7, aged_over_180: 3 })),
  visit("teamtailor:lyzr", bands({ aged_31_60: 3 })),
  visit("workday:acme~wd1~careers", bands({ aged_undated: 300 })),
  visit("paylocity:acme", bands({ aged_undated: 10 })),
  ...Array.from({ length: 14 }, (_, i) => visit(`greenhouse:b${i}`, bands({ aged_61_90: 1 }))),
  visit("lever:gone", null),
];
const lapMeta = () => foldAged(null, LAP_VISITS, "2026-11-19T06:00:00.000Z", true);
const USLAP = { e: 79_000_000, s: 4_200, t: "2026-11-19T02:00:00.000Z", f: 0, t0: 18_505 };
const DEEP = { usajobs: 4_200, __laps: { "usajobs:usajobs": USLAP } };

/** What the lane served before this file: AGE1 read it as a missing band, WMA1 as nothing counted. */
const BEFORE = {
  agedInFeed: {
    visited: 2, boards: 2, total: 9, bands: { "31-60": 3, "61-90": 0, "91-180": 1, over180: 5 }, undated: 40,
    byVendor: {
      greenhouse: { visited: 1, boards: 1, aged: 9, bands: { "31-60": 3, "61-90": 0, "91-180": 1, over180: 5 }, undated: 0 },
      workday: { visited: 1, boards: 1, aged: 0, bands: { "31-60": 0, "61-90": 0, "91-180": 0, over180: 0 }, undated: 40 },
    },
    top10: [],
  },
  usajobs: { feedTotal: 18_505, readThisLap: 4_200, cap: 10_000, lapStartedAt: USLAP.t, labelled: "open announcements USAJOBS stated when this lap's walk opened (SearchResultCountAll); the walk reads at most 10000 a lap" },
  oversizeBoards: [{ token: "sportschuledefcon", key: "sportschuledefcon", source: "recruitee", mb: 13.2, at: "x", got: null, inWindow: null }],
};

describe("the judge is the contract's", () => {
  it("takes the fixture's own examples", () => {
    expect(age1(A.example)).toEqual([]);
    expect(wma1(U.example, 1)).toEqual([]);
  });

  it("refuses the three shapes the lane served before", () => {
    expect(age1(BEFORE.agedInFeed)[0]).toBe('a missing band: [">180","undated"]');
    expect(age1(BEFORE.agedInFeed).join("; "), "a nested vendor row read as zeros").toMatch(/a vendor's row is not the five bands: greenhouse, workday/);
    expect(wma1(BEFORE.usajobs, 1)).toEqual(["who may apply is not counted"]);
    expect(wb1(BEFORE.oversizeBoards)).toEqual(["sportschuledefcon"]);
  });

  it("fails each rule on its own breach", () => {
    const ok = agedStatus(lapMeta())!;
    expect(age1({ ...ok, boards: Math.floor(ok.visited * A.coverageBar) - 1 }).join()).toMatch(/boards state all five bands/);
    expect(age1({ ...ok, byVendor: { ...ok.byVendor, greenhouse: { ...ok.byVendor.greenhouse, undated: 2 } } }).join()).toMatch(/undated band is non-zero on greenhouse/);
    expect(wma1({ labelled: 9_000, readSinceDeploy: 10_000 }, 1)).toEqual(["9000 of 10000 carry who may apply"]);
    expect(wma1({ labelled: 0, readSinceDeploy: 0 }, 1)).toEqual(["no federal row read in a whole lap"]);
    expect(wma1({ labelled: 3, readSinceDeploy: 4 }, 0), "under 200 rows and no lap: not judged yet").toEqual([]);
  });
});

describe("AGE1: the listed roles past the window, in the contract's five bands", () => {
  it("the band keys and the undated vendors are the fixture's", () => {
    expect([...BAND_KEYS]).toEqual(A.bandKeys);
    expect(BAND_KEYS[BAND_KEYS.length - 1]).toBe(A.undatedBand);
    expect([...AGE_UNDATED_VENDORS].sort()).toEqual([...A.undatedVendors].sort());
  });

  it("a counted visit states all five bands as numbers, so its row is one the contract counts", () => {
    const now = Date.parse("2026-11-19T12:00:00Z"), day = 86_400_000, ago = (d: number) => new Date(now - d * day).toISOString();
    for (const v of ["greenhouse", "ashby", "teamtailor", ...A.undatedVendors]) {
      const b = ageBands(v, [ago(2), ago(45), ago(400), null], now - 30 * day, now);
      expect(Object.values(b).map((n) => typeof n), v).toEqual(["number", "number", "number", "number", "number"]);
      expect(b.aged_undated > 0, `${v}: the undated band is used only for a vendor whose dates cannot size a role`).toBe(A.undatedVendors.includes(v));
    }
  });

  it("status.agedInFeed states every field the fixture names, typed as its example", () => {
    const s = agedStatus(lapMeta())! as unknown as Obj;
    for (const f of Object.keys(A.fields)) expect(kind(s[f]), f).toBe(kind(A.example[f]));
    expect(Object.keys(s.bands as Obj)).toEqual(A.bandKeys);
    expect(s).not.toHaveProperty("undated");
    for (const k of Object.keys((A.example.top10 as Obj[])[0])) expect((s.top10 as Obj[])[0], `top10.${k}`).toHaveProperty(k);
  });

  it("each vendor's row is the five bands and nothing else, as the fixture's rows are", () => {
    const s = agedStatus(lapMeta())!;
    const example = A.example.byVendor as Record<string, Obj>;
    expect(Object.keys(s.byVendor).sort()).toEqual(["ashby", "greenhouse", "lever", "paylocity", "teamtailor", "workday"]);
    for (const [v, row] of Object.entries(s.byVendor)) expect(Object.keys(row), v).toEqual(Object.keys(example.greenhouse));
    expect(s.byVendor.workday).toEqual({ "31-60": 0, "61-90": 0, "91-180": 0, ">180": 0, undated: 300 });
    expect(s.byVendor.greenhouse).toEqual({ "31-60": 40, "61-90": 34, "91-180": 30, ">180": 110, undated: 0 });
    expect(s.bands).toEqual({ "31-60": 56, "61-90": 40, "91-180": 37, ">180": 113, undated: 310 });
    expect(s.total, "the undated band is never in the total").toBe(246);
    expect(s.visitsByVendor.lever, "a failed read is a visit that counted nothing").toEqual({ visited: 1, boards: 0 });
  });

  it("AGE1 takes the lap the lane prints: 19 of 20 boards state all five bands", () => {
    const s = agedStatus(lapMeta())!;
    expect([s.visited, s.boards]).toEqual([20, 19]);
    expect(age1(s)).toEqual([]);
  });
});

describe("WMA1: the federal rows that carry who may apply, counted", () => {
  it("a row carries it when the read or the stored row states who may apply, or a hiring path", () => {
    expect(carriesWho({ who_may_apply: "United States Citizens" })).toBe(true);
    expect(carriesWho({ hiring_paths: ["public"] })).toBe(true);
    expect(carriesWho({}, { who_may_apply: "Status candidates", hiring_paths: null }), "silence on a re-read keeps the stored statement").toBe(true);
    expect(carriesWho({}, { hiring_paths: ["vet"] })).toBe(true);
    for (const [row, stored] of [[{}, undefined], [{}, null], [{ who_may_apply: "" }, { hiring_paths: [] }], [{ who_may_apply: null, hiring_paths: null }, {}]] as const) {
      expect(carriesWho(row, stored), JSON.stringify([row, stored ?? null])).toBe(false);
    }
  });

  it("a visit counts every row it stored and, of those, the rows that carry it; none when the database lacks the columns", () => {
    const rows = [{ id: "usajobs:1", who_may_apply: "United States Citizens" }, { id: "usajobs:2" }, { id: "usajobs:3" }, { id: "usajobs:4", hiring_paths: ["public"] }];
    const stored = new Map([["usajobs:2", { who_may_apply: "Current federal employees" }]]);
    const one = addFederal(null, rows, stored, true);
    expect(one, "row 3 is silent in the read and in the store").toEqual({ read: 4, labelled: 3 });
    expect(addFederal(one, rows.slice(0, 2), stored, true), "a second federal visit in the slice adds").toEqual({ read: 6, labelled: 5 });
    expect(addFederal(null, rows, stored, false), "before 20261119110000 nothing is stored, so nothing is labelled").toEqual({ read: 4, labelled: 0 });
  });

  it("the tally adds each slice under one build and starts again under another", () => {
    let t = foldFederal(null, "2026-09-09.104", "2026-11-19T03:00:00Z", { read: 250, labelled: 248 });
    expect(t).toEqual({ build: "2026-09-09.104", since: "2026-11-19T03:00:00Z", read: 250, labelled: 248 });
    t = foldFederal(t, "2026-09-09.104", "2026-11-19T03:05:00Z", { read: 250, labelled: 250 });
    expect(t, "since stays the build's first federal read").toEqual({ build: "2026-09-09.104", since: "2026-11-19T03:00:00Z", read: 500, labelled: 498 });
    expect(foldFederal(t, "2026-09-09.104", "later", null), "a slice that read no federal row keeps the tally").toEqual(t);
    expect(foldFederal(t, "2026-09-09.105", "2026-11-25T00:00:00Z", { read: 10, labelled: 9 })).toEqual({ build: "2026-09-09.105", since: "2026-11-25T00:00:00Z", read: 10, labelled: 9 });
    expect(foldFederal(t, "2026-09-09.105", "later", null), "another build's tally is not this deploy's").toBeNull();
    expect(foldFederal({ build: "2026-09-09.104", read: "250", labelled: null }, "2026-09-09.104", "now", { read: 1, labelled: 1 }), "a row that is not a tally starts one").toEqual({ build: "2026-09-09.104", since: "now", read: 1, labelled: 1 });
  });

  it("status.usajobs states every field the fixture names as a number, with the fixture's cap", () => {
    const fed = foldFederal(null, BUILD, "2026-11-19T03:00:00Z", { read: 4_200, labelled: 4_151 });
    const s = usajobsStatus(DEEP, "usajobs:usajobs", constOf("USAJOBS_RESULT_CAP"), fed, BUILD) as unknown as Obj;
    for (const f of Object.keys(U.fields)) expect(kind(s[f]), f).toBe(kind(U.example[f]));
    expect(s).toMatchObject({ feedTotal: 18_505, readThisLap: 4_200, labelled: 4_151, readSinceDeploy: 4_200, readSince: "2026-11-19T03:00:00Z" });
    expect(constOf("USAJOBS_RESULT_CAP")).toBe(U.readThisLapCap);
    expect(wma1(s, 1)).toEqual([]);
  });

  it("before this build has read a federal row both counts are 0, and another build's tally is not printed", () => {
    expect(usajobsStatus(DEEP, "usajobs:usajobs", 10_000, null, BUILD)).toMatchObject({ labelled: 0, readSinceDeploy: 0, readSince: null });
    const other = foldFederal(null, "2026-09-09.103", "x", { read: 900, labelled: 900 });
    expect(usajobsStatus(DEEP, "usajobs:usajobs", 10_000, other, BUILD)).toMatchObject({ labelled: 0, readSinceDeploy: 0, readSince: null });
  });

  it("the refresh counts a federal visit after its rows are stored, and folds the slice into the lap's meta row", () => {
    expect(BUILD).toMatch(/^\d{4}-\d{2}-\d{2}\.\d+$/);
    const count = 'if (s.source === "usajobs") fedRead = addFederal(fedRead, rows, existingById, !!whoCol);';
    expect(CODE.split(count).length - 1, "counted in one place").toBe(1);
    const at = CODE.indexOf(count);
    const visit = CODE.lastIndexOf('let whoCol = s.source === "usajobs" ? ",who_may_apply,hiring_paths" : "";', at);
    expect(visit, "the count reads the visit's own whoCol").toBeGreaterThan(0);
    const ok = CODE.lastIndexOf("okKeys.push(boardKeyOf(s));", at);
    expect(CODE.slice(ok, at).trim(), "counted with the visit's success, and nowhere before it").toBe("okKeys.push(boardKeyOf(s));");
    const refused = CODE.slice(visit, ok).match(/\(db-write\)`\);\s*dbFailedKeys\.push\(boardKeyOf\(s\)\);\s*continue;\s*\}/);
    expect(refused, "a visit whose rows the database refused leaves before the count").not.toBeNull();
    // The stored-row read, the grouped patch and the insert each clear whoCol on their error, so such a visit labels none.
    expect(CODE.slice(visit, at).split('whoCol = "";').length - 1).toBe(3);
    expect(CODE).toMatch(/if \(agedVisits\.length \|\| wrapped \|\| fedRead\) \{/);
    expect(CODE).toMatch(/const federal = foldFederal\(\(data\?\.v as \{ federal\?: unknown \} \| null\)\?\.federal, BUILD_VERSION, new Date\(\)\.toISOString\(\), fedRead\);/);
    expect(CODE).toMatch(/v: \{ \.\.\.foldAged\(data\?\.v, agedVisits, new Date\(\)\.toISOString\(\), wrapped\), federal \}/);
  });
});

describe("the shipped status handler answers all three", () => {
  let board: BoardHandler;
  beforeAll(async () => { board = await bootBoardHandler(); });
  beforeEach(() => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "log").mockImplementation(() => {});
    board.reset();
    globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;
  });
  afterEach(() => { vi.restoreAllMocks(); });

  const OVERSIZE = {
    // Production's two streamed boards (status of 2026-11-19): registered, and no read has reached either.
    sportschuledefcon: { source: "recruitee", mb: 13.2, at: "2026-11-19T01:00:00.000Z" },
    sportakademiebaumann: { source: "recruitee", mb: 11.8, at: "2026-11-18T20:00:00.000Z", wait: true },
    cxg: { source: "workable", mb: 4.4, at: "2026-11-19T02:00:00.000Z", bare: true },
  };
  const world = (o: { federal?: unknown; boards?: Obj; reads?: Obj } = {}) => (q: Query): Answer | undefined => {
    if (q.table !== "job_board_meta") return undefined;
    if (eqs(q, "k", "aged_in_feed")) return { data: { v: { ...lapMeta(), federal: o.federal ?? foldFederal(null, BUILD, "2026-11-19T03:00:00.000Z", { read: 4_200, labelled: 4_151 }) } }, error: null };
    if (eqs(q, "k", "deep_cursor")) return { data: { v: DEEP, updated_at: USLAP.t }, error: null };
    if (eqs(q, "k", "oversize_boards")) return { data: { v: { boards: o.boards ?? OVERSIZE, reads: o.reads ?? { cxg: { got: 812, inWindow: 644, at: "2026-11-19T02:00:00.000Z" } } }, updated_at: USLAP.t }, error: null };
    return undefined;
  };

  it("AGE1, WMA1 and WB1 each read what the handler serves and find nothing wrong", async () => {
    board.answer(world());
    const r = await board.post({ action: "status" }, { authorization: `Bearer ${SVC}` });
    expect(r.agedInFeed).toEqual(JSON.parse(JSON.stringify(agedStatus(lapMeta()))));
    expect(age1(r.agedInFeed)).toEqual([]);
    expect(r.usajobs).toMatchObject({ feedTotal: 18_505, readThisLap: 4_200, cap: U.readThisLapCap, labelled: 4_151, readSinceDeploy: 4_200 });
    expect(wma1(r.usajobs, 1)).toEqual([]);
    expect((r.oversizeBoards as Obj[]).map((e) => [e.key, e.got, e.inWindow])).toEqual([["sportschuledefcon", 0, 0], ["sportakademiebaumann", 0, 0], ["cxg", 812, 644]]);
    expect(wb1(r.oversizeBoards)).toEqual([]);
  });

  it("the federal counts are this build's: a tally another build wrote reads 0 and 0, which WMA1 fails after a lap", async () => {
    board.answer(world({ federal: foldFederal(null, "2026-09-09.103", "x", { read: 900, labelled: 900 }) }));
    const r = await board.post({ action: "status" }, { authorization: `Bearer ${SVC}` });
    expect(r.usajobs).toMatchObject({ labelled: 0, readSinceDeploy: 0 });
    expect(wma1(r.usajobs, 0)).toEqual([]);
    expect(wma1(r.usajobs, 1)).toEqual(["no federal row read in a whole lap"]);
  });

  it("WB1 still fails the one entry that states nothing: a board marked bare whose read was never recorded", async () => {
    board.answer(world({ reads: {} }));
    const r = await board.post({ action: "status" }, { authorization: `Bearer ${SVC}` });
    expect(wb1(r.oversizeBoards)).toEqual(["cxg"]);
  });
});
