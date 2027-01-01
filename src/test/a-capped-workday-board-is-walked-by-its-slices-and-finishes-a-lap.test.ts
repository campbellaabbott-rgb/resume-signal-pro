// @vitest-environment node
/**
 * A CAPPED WORKDAY BOARD IS WALKED BY ITS SLICES AND FINISHES A LAP (job-board .105).
 *
 * WHAT HAPPENED. Workday's CXS list answers no row past offset 2,000 and wraps to page 0, so 14 boards that
 * state exactly 2,000 never reached the end of their feed: their laps never proved, nothing they took down
 * closed, and the cap hid about 82,000 live postings (W5 census 2026-11-15; jobs audit 2026-12-08 fix 3).
 * The W5 module (workday-partition.ts) planned a facet-partitioned walk but nothing called it.
 *
 * THE PROPERTY. workday-walk.ts runs one visit of that walk and index.ts calls it for PARTITION_BOARDS:
 *   1. a board at cursor 0 is planned from one offset-0 read; a refused plan leaves today's walk;
 *   2. a board mid-way through a plain walk with no record finishes that walk first;
 *   3. each visit asks one page, or one walk that stops at the slice's own stated end;
 *   4. the cursor it hands back stays above 0 until the END visit, which returns 0;
 *   5. the lap proves only through proveLap, on the END visit, and every posting is read in the lap;
 *   6. a failed record ends the lap unproven and the next visit plans again;
 *   7. index.ts wires it: the refresh loop passes the slice's records, the proof reads r.part, and the
 *      records are written back to deep_cursor.__wdpart.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { resumeAt } from "../../supabase/functions/job-board/read-window";
import { WORKDAY_RESULT_CAP, sliceKey, type Applied, type PartitionRecord } from "../../supabase/functions/job-board/workday-partition";
import { clip, partitionVisit, partSeen, readParts, type PartIo, type Walk } from "../../supabase/functions/job-board/workday-walk";
import { codeOf } from "./helpers/strip-comments";

type Posting = { id: string; f: Record<string, string[]> };
interface Tenant { postings: Posting[]; requests: number; pagesPastEnd: number }

const tenant = (n: number, assign: (i: number) => Record<string, string[]>): Tenant =>
  ({ postings: Array.from({ length: n }, (_, i) => ({ id: `p${i}`, f: assign(i) })), requests: 0, pagesPastEnd: 0 });

/** One CXS POST in the measured shape: total only at offset 0, capped at 2,000, page 0 again past the end. */
function cxs(t: Tenant, applied: Applied, offset: number) {
  t.requests++;
  const set = t.postings.filter((p) => Object.entries(applied).every(([k, ids]) => (p.f[k] ?? []).some((v) => ids.includes(v))));
  const visible = Math.min(set.length, WORKDAY_RESULT_CAP);
  if (offset >= visible) t.pagesPastEnd++;
  const start = offset >= visible ? 0 : offset;
  const facet = (param: string) => {
    const counts = new Map<string, number>();
    for (const p of set) for (const v of p.f[param] ?? []) counts.set(v, (counts.get(v) ?? 0) + 1);
    return { facetParameter: param, values: [...counts].map(([id, count]) => ({ id, count })) };
  };
  return {
    total: offset === 0 ? visible : 0,
    jobPostings: set.slice(start, start + 20).map((p) => ({ title: p.id, externalPath: `/job/${p.id}` })),
    facets: ["jobFamilyGroup", "timeType"].map(facet),
  };
}

/** fetchWorkday's walk: 20-row pages, a short page or 250 rows ends it, no page asked at or past stopAt. */
function walk(t: Tenant, applied: Applied, offset: number, stopAt: number): Walk {
  const rows: unknown[] = [];
  let feedTotal = 0, ended = false;
  for (let page = 0; page < 25; page++) {
    if (offset + page * 20 >= stopAt) break;
    const b = cxs(t, applied, offset + page * 20);
    if (page === 0) feedTotal = b.total;
    rows.push(...b.jobPostings);
    if (b.jobPostings.length < 20) { ended = true; break; }
    if (rows.length >= 250) break;
  }
  if (offset + rows.length >= stopAt) ended = true;
  const r = resumeAt(offset, rows.length, feedTotal, ended);
  return { jobPostings: rows, feedTotal: r.feedTotal, nextOffset: r.nextOffset, feedEnded: r.feedEnded, endOffset: r.endOffset };
}

const io = (t: Tenant): PartIo => ({ page: async (a) => cxs(t, a, 0), walk: async (a, o, s) => walk(t, a, o, s) });
const ids = (rows: unknown[]) => rows.map((r) => (r as { title: string }).title);

/** Drive visits the way the refresh loop does: the cursor each visit hands back is the next one's start. */
async function lap(t: Tenant, rotation = 0, max = 2000) {
  let rec: PartitionRecord | null = null, cursor = 0, proven = false;
  const seen = new Set<string>();
  let visits = 0, maxRequests = 0;
  for (; visits < max; visits++) {
    const before = t.requests;
    const v = await partitionVisit(rec, cursor, rotation, io(t));
    if (!v) throw new Error("walk-only");
    maxRequests = Math.max(maxRequests, t.requests - before);
    ids(v.jobPostings).forEach((id) => seen.add(id));
    if (v.nextOffset > 0 && v.nextOffset <= cursor && v.why === "walk") throw new Error("the cursor did not move");
    rec = v.rec; cursor = v.nextOffset;
    if (cursor === 0) { proven = v.proven; break; }
  }
  return { proven, seen, visits, maxRequests };
}

/** 5,000 postings in three families, one of 2,600 (over the cap, so it is split again by timeType). */
const capped = () => tenant(5000, (i) => ({ jobFamilyGroup: [i < 2600 ? "se" : i < 4528 ? "consulting" : "ops"], timeType: [i % 2 ? "pt" : "ft"] }));

describe("one visit of a partitioned board", () => {
  it("plans from one offset-0 read and opens the lap with a cursor above 0", async () => {
    const t = capped();
    const v = await partitionVisit(null, 0, 0, io(t));
    expect(t.requests).toBe(1);
    expect(v?.why).toBe("plan");
    expect(v!.nextOffset).toBeGreaterThan(0);
    expect(v!.feedTotal).toBe(5000);
    expect(v!.rec!.sl.map((s) => sliceKey(s.a)).sort()).toEqual(["jobFamilyGroup=consulting", "jobFamilyGroup=ops", "jobFamilyGroup=se"]);
  });

  it("walks every slice to its own end, proves the lap on the END visit and reads all 5,000 postings", async () => {
    const t = capped();
    const r = await lap(t);
    expect(r.proven).toBe(true);
    expect(r.seen.size).toBe(5000);
    expect(r.maxRequests).toBeLessThanOrEqual(13); // one walk of at most 250 rows, or one page
    expect(t.pagesPastEnd).toBe(0); // no slice asks the wrap past its own stated end once it knows it
  });

  it("a board that is not capped, or whose facets do not agree, stays on today's walk", async () => {
    expect(await partitionVisit(null, 0, 0, io(tenant(1500, () => ({ jobFamilyGroup: ["a"], timeType: ["ft"] }))))).toBeNull();
    const t = tenant(3000, (i) => ({ jobFamilyGroup: [i % 2 ? "a" : "b"], timeType: i < 2900 ? ["ft"] : [] }));
    expect(await partitionVisit(null, 0, 0, io(t))).toBeNull();
  });

  it("a board mid-way through a plain walk with no record finishes that walk first, asking nothing", async () => {
    const t = capped();
    expect(await partitionVisit(null, 750, 0, io(t))).toBeNull();
    expect(t.requests).toBe(0);
  });

  it("a lap judged more than three rotations after it opened does not prove", async () => {
    const t = capped();
    let v = await partitionVisit(null, 0, 0, io(t));
    let rotation = 0;
    while (v && v.nextOffset > 0) { rotation += 0.25; v = await partitionVisit(v.rec, v.nextOffset, Math.floor(rotation), io(t)); }
    expect(v?.proven).toBe(false);
    expect(v?.why).toBe("stale");
  });

  it("a slice whose walk comes back short fails the record, the lap ends unproven, and the next visit plans again", async () => {
    const t = capped();
    let v = await partitionVisit(null, 0, 0, io(t));
    const broken: PartIo = { ...io(t), walk: async (a, o, s) => { const w = walk(t, a, o, s); return { ...w, feedTotal: o === 0 ? w.feedTotal : 0, endOffset: o === 0 ? 40 : w.endOffset, jobPostings: w.jobPostings.slice(0, 40), feedEnded: true, nextOffset: 0 }; } };
    let guard = 0;
    while (v && v.nextOffset > 0 && guard++ < 50) v = await partitionVisit(v.rec, v.nextOffset, 0, broken);
    expect(v?.proven).toBe(false);
    expect(v?.rec).toBeNull();
    expect(v?.nextOffset).toBe(0);
    expect((await partitionVisit(null, 0, 0, io(t)))?.why).toBe("plan");
  });

  it("clips a first visit that ran past the slice's stated end, because those rows are page 0 again", () => {
    const w: Walk = { jobPostings: Array.from({ length: 80 }, (_, i) => i), feedTotal: 60, nextOffset: 0, feedEnded: false, endOffset: 80 };
    expect(clip(w, 0)).toMatchObject({ endOffset: 60, feedEnded: true, nextOffset: 0 });
    expect(clip(w, 0).jobPostings).toHaveLength(60);
    const inside = { ...w, endOffset: 60 };
    expect(clip(inside, 0)).toBe(inside);
    expect(clip(w, 40)).toBe(w); // only a first read states the slice's end
  });

  it("reads back only well-formed records keyed workday:<token>", () => {
    const good = { t0: 5000, r: 0, f: 0, sl: [{ a: { jobFamilyGroup: ["x"] }, n: 10, t: -1, c: 0, o: 0, d: 0 }] };
    const m = readParts({ "workday:a~wd1~b": good, "oracle:x": good, "workday:bad": { t0: 1, r: 0, sl: [{ a: {}, n: "x" }] }, __x: 3 });
    expect([...m.keys()]).toEqual(["workday:a~wd1~b"]);
    expect(partSeen(good as PartitionRecord)).toBe(0);
    expect(readParts(null).size).toBe(0);
  });
});

describe("index.ts wires the partition into the Workday walk", () => {
  const idx = codeOf(readFileSync(resolve(__dirname, "../../supabase/functions/job-board/index.ts"), "utf8"));

  it("the refresh loop passes the slice's records to fetchBoard, and only that call does", () => {
    expect(idx).toMatch(/const wdParts: WdParts = \{ recs: readParts\(deepCursorRow\.__wdpart\), touched: new Set\(\) \}/);
    expect(idx).toMatch(/fetchBoard\(s, \(m\) => \{ failReason = m; \}, deepCursors\.get\(s\.token\) \?\? 0, wdParts\)/);
    expect(idx.match(/, wdParts\)/g)).toHaveLength(1);
    expect(idx).toMatch(/wd && PARTITION_BOARDS\.has\(s\.token\) \? await workdayPartVisit\(s, startOffset, wd\)/);
  });

  it("a slice is read with its own appliedFacets and stops at its own end", () => {
    expect(idx).toMatch(/appliedFacets: applied \}/);
    expect(idx).toMatch(/if \(startOffset \+ p \* 20 < stopAt\) pages\.push\(p\)/);
    expect(idx).toMatch(/walk: \(a, o, stop\) => fetchWorkday\(s, o, a, stop\)/);
  });

  it("a partitioned lap proves only on proveLap's word, with the lap's epoch held and the cursor past 0", () => {
    expect(idx).toMatch(/if \(r\.part\) lapProven = r\.part\.proven && r\.nextOffset === 0 && cursorBefore > 0 && rec\.f === 0;/);
  });

  it("the records go back to deep_cursor.__wdpart, keeping the ones this slice did not visit", () => {
    expect(idx).toMatch(/for \(const k of wdParts\.touched\) \{ const m = wdParts\.recs\.get\(k\); if \(m\) partsOut\[k\] = m; else delete partsOut\[k\]; \}/);
    expect(idx).toMatch(/__wdpart: partsOut/);
  });

  it("job-board says it is build .105 or later", () => {
    // .105 or any later build (the ship of 2026-12-12 serves .107).
    expect(Number(/const BUILD_VERSION = "2026-09-09\.(\d+)";/.exec(idx)?.[1])).toBeGreaterThanOrEqual(105);
  });
});
