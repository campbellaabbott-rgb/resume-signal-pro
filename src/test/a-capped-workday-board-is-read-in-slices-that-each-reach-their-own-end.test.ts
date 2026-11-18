// @vitest-environment node
/**
 * A CAPPED WORKDAY BOARD IS READ IN SLICES THAT EACH REACH THEIR OWN END.
 *
 * WHAT HAPPENED. Workday's CXS list answers no row past offset 2,000 and then
 * wraps to page 0, and on 16 of the 23 over-cap boards in the census of
 * 2026-11-15 the stated total is itself 2,000. Those boards never reach the end
 * of their feed, so their lap never proves and nothing they take down ever
 * closes (S14X-005 / OI-38), and the cap hides 82,353 live postings besides.
 * The register's fix, a proof from the date of the last readable row, was
 * refused (a-capped-workday-walk-cannot-prove-what-the-cap-hides.test.ts): the
 * rows that would validate it are the rows the cap hides. What replaced it is
 * facet partitioning. The facet counts on the offset-0 answer are not capped
 * (Accenture states 2,000 and its timeType facet sums to 40,427), and a faceted
 * slice walks to its own end and wraps exactly as a board does
 * (jobFamilyGroup=Consulting: stated 1,928, offset 1900 returns rows, offset
 * 1940 wraps).
 *
 * THE PROPERTY. supabase/functions/job-board/workday-partition.ts plans and
 * judges that read, pure and unwired (index.ts takes it after .104):
 *   1. THE ROOT CHECK. A board stating exactly 2,000 is partitioned only when
 *      two facets of different families agree on one total at or above the
 *      cap. Two location facets agreeing is one field counted twice, not a
 *      corroboration. Anything else stays walk-only and closes nothing.
 *   2. EXACT SUMS. A facet partitions a slice only when its value counts sum
 *      exactly to the slice: a posting with no value under-sums it, a posting
 *      with two over-sums it, and either would make coverage a lie.
 *   3. RECURSION. A slice still at the cap is split again by the answer read
 *      with its own appliedFacets, until every slice is under the cap.
 *   4. PER-SLICE COVERAGE. A slice is complete only when its own walk reached
 *      its own stated total, that total is under the cap, and it is not a
 *      broken read of the count the slice was discovered with.
 *   5. ONE GATE. The record is complete only when every slice is, and
 *      proveLap (complete, fresh within 3 rotations, root check still holding
 *      at the lap's end, end total at least half the opening one) is the only
 *      thing a closure may pass. No input carries a posting date: a capped
 *      total proves nothing, ever.
 *
 * TEETH. The stub tenant below is the CXS contract as measured (stated totals
 * only at offset 0, the wrap past a list's end, uncapped facet counts, the
 * location group), and every refusal is shown against a tenant where the
 * refused build would have closed live postings: the 600 rows a capped slice
 * hides, the one posting with no family, the double-counted location, the
 * broken read, a board proving on one slice. The source guards are each shown
 * failing on a fixture string.
 *
 * NOT HERE. The absence canary, id-scoped row loading, the server-side absence
 * stamp and the index.ts wiring are the .105 build's, after .104 merges.
 */
import { describe, expect, it } from "vitest";
import { readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { resumeAt } from "../../supabase/functions/job-board/read-window";
import {
  COVERAGE_MIN, MAX_LAP_ROTATIONS, MAX_SLICES, PARTITION_BOARDS, SHRINK_FLOOR, TAIL_SLACK, WORKDAY_RESULT_CAP,
  nextRead, noteSliceVisit, partitionComplete, planPartition, proveLap, readFacets, refineSlice, rootCheck, sliceDone,
  sliceKey, type Applied, type No, type PartitionRecord,
} from "../../supabase/functions/job-board/workday-partition";
import { codeOf } from "./helpers/strip-comments";

const MODULE = resolve(__dirname, "../../supabase/functions/job-board/workday-partition.ts");
const INDEX = resolve(__dirname, "../../supabase/functions/job-board/index.ts");
const FIX = resolve(__dirname, "fixtures/workday-cap-partition-2026-11-15.json");
const F = JSON.parse(readFileSync(FIX, "utf8")) as {
  cap: { resultCap: number };
  boards: { token: string; name: string; statedTotal: number | null }[];
  behaviouralFixtures: { id: string }[];
};

// ---- a CXS tenant in the measured shape ------------------------------------
type Posting = { id: string; f: Record<string, string[]> };
interface Tenant { postings: Posting[]; params: string[]; broken?: string; requests: number }

function tenant(n: number, assign: (i: number) => Record<string, string[]>, params: string[]): Tenant {
  return { postings: Array.from({ length: n }, (_, i) => ({ id: `p${i}`, f: assign(i) })), params, requests: 0 };
}

/** One CXS POST: { limit: 20, offset, searchText: "", appliedFacets }. */
function cxs(t: Tenant, applied: Applied, offset: number) {
  t.requests++;
  let set = t.postings.filter((p) => Object.entries(applied).every(([k, ids]) => (p.f[k] ?? []).some((v) => ids.includes(v))));
  if (t.broken && sliceKey(applied) === t.broken) set = set.slice(0, 10);
  const visible = Math.min(set.length, WORKDAY_RESULT_CAP);
  const start = offset >= visible ? 0 : offset; // past its end the list answers page 0 again
  const facet = (param: string) => {
    const counts = new Map<string, number>();
    for (const p of set) for (const v of p.f[param] ?? []) counts.set(v, (counts.get(v) ?? 0) + 1);
    return { facetParameter: param, descriptor: param, values: [...counts].map(([id, count]) => ({ descriptor: id, id, count })) };
  };
  const loc = t.params.filter((p) => /location/i.test(p)).map(facet);
  return {
    total: offset === 0 ? visible : 0, // stated only at offset 0 (n413)
    jobPostings: set.slice(start, start + 20).map((p) => ({ title: p.id, externalPath: `/job/${p.id}` })),
    facets: [
      ...t.params.filter((p) => !/location/i.test(p)).map(facet),
      ...(loc.length ? [{ facetParameter: "locationMainGroup", descriptor: "Locations", values: loc }] : []),
    ],
  };
}

/** One visit in fetchWorkday's shape: 20-row pages, stop on a short page or 250 rows, resumeAt's arithmetic. */
function visit(t: Tenant, applied: Applied, startOffset: number) {
  const ids: string[] = [];
  let feedTotal = 0, exhausted = false;
  for (let page = 0; page < 25; page++) {
    const body = cxs(t, applied, startOffset + page * 20);
    if (page === 0) feedTotal = body.total;
    ids.push(...body.jobPostings.map((j) => j.title));
    if (body.jobPostings.length < 20) { exhausted = true; break; }
    if (ids.length >= 250) break;
  }
  return { ids, startOffset, ...resumeAt(startOffset, ids.length, feedTotal, exhausted) };
}

const isNo = (x: unknown): x is No => (x as No)?.ok === false;
const rec = (x: PartitionRecord | No): PartitionRecord => {
  if (isNo(x)) throw new Error(`refused: ${x.why}`);
  return x;
};

/** Drive one partition lap the way the wiring will: splits, then walks, until nothing is left. */
function readLap(t: Tenant, rotation = 0, stopAfterVisits = Infinity) {
  let r: PartitionRecord | No = planPartition(cxs(t, {}, 0), rotation);
  const seen = new Set<string>();
  let visits = 0;
  while (visits < stopAfterVisits && !isNo(r)) {
    const next = nextRead(r);
    if (!next) break;
    if (next.split) { r = refineSlice(r, next.key, cxs(t, next.a, 0)); continue; }
    const v = visit(t, next.a, next.offset);
    v.ids.forEach((id) => seen.add(id));
    r = noteSliceVisit(r, next.key, v);
    visits++;
  }
  return { r, seen, visits };
}

/** What a closure pass would close: nothing unless the lap proved. */
const closures = (stored: string[], seen: Set<string>, proof: { ok: boolean }) =>
  proof.ok ? stored.filter((id) => !seen.has(id)) : [];

const LOCS = 4;
/** Accenture's shape at 1/8 scale: a 2,600 family over the cap, the measured 1,928 Consulting slice, and a small one. */
const accentureShaped = () => tenant(5000, (i) => ({
  jobFamilyGroup: [i < 2600 ? "se" : i < 4528 ? "consulting" : "ops"],
  timeType: [i % 100 === 0 ? "pt" : "ft"],
  locations: [`loc${i % LOCS}`],
}), ["jobFamilyGroup", "timeType", "locations"]);

// ---- the plan ---------------------------------------------------------------
describe("a board stating exactly the cap is partitioned only past the root check", () => {
  it("reads the board's total from the facets, not from the 2,000 it states", () => {
    const t = accentureShaped();
    const root = rootCheck(cxs(t, {}, 0));
    expect(root).toEqual({ ok: true, total: 5000, capped: true });
    expect(cxs(t, {}, 0).total).toBe(WORKDAY_RESULT_CAP);
  });

  it("W5-FX-root-disagrees: jobFamilyGroup and timeType sums differ, so the board stays walk-only", () => {
    const t = tenant(2509, (i) => ({ ...(i === 7 ? {} : { jobFamilyGroup: [`g${i % 5}`] }), timeType: ["ft"] }), ["jobFamilyGroup", "timeType"]);
    expect(planPartition(cxs(t, {}, 0), 0)).toEqual({ ok: false, why: "root-disagrees" });
  });

  it("does not let one field corroborate itself: two location facets agreeing is not a root", () => {
    const t = tenant(2509, (i) => ({
      jobFamilyGroup: i === 7 ? [] : [`g${i % 5}`], locationCountry: [`c${i % 2}`], locations: [`l${i % 9}`],
    }), ["jobFamilyGroup", "locationCountry", "locations"]);
    expect(planPartition(cxs(t, {}, 0), 0)).toEqual({ ok: false, why: "root-disagrees" });
    // TEETH: give the family facet back its posting and the same board is partitioned.
    t.postings[7].f.jobFamilyGroup = ["g2"];
    expect(isNo(planPartition(cxs(t, {}, 0), 0))).toBe(false);
  });

  it("refuses a root two families agree on twice over, because one pair is miscounting", () => {
    const t = tenant(2509, (i) => ({
      jobFamilyGroup: [`g${i % 5}`], timeType: ["ft"], locations: i < 10 ? ["a", "b"] : [`l${i % 9}`], workerSubType: i < 10 ? ["x", "y"] : ["z"],
    }), ["jobFamilyGroup", "timeType", "locations", "workerSubType"]);
    expect(planPartition(cxs(t, {}, 0), 0)).toEqual({ ok: false, why: "root-ambiguous" });
  });

  it("leaves a board that states a real total to today's walk (UPS stated 1,993)", () => {
    const t = tenant(1993, (i) => ({ jobFamilyGroup: [`g${i % 5}`], timeType: ["ft"] }), ["jobFamilyGroup", "timeType"]);
    expect(planPartition(cxs(t, {}, 0), 0)).toEqual({ ok: false, why: "not-capped" });
    expect(rootCheck(cxs(t, {}, 0))).toEqual({ ok: true, total: 1993, capped: false });
  });

  it("W5-FX-capped-wrap: a capped answer with no facets to partition by never opens a lap", () => {
    const body = { total: 2000, jobPostings: [{ title: "Posted 30+ Days Ago" }], facets: [] };
    expect(planPartition(body, 0)).toEqual({ ok: false, why: "root-disagrees" });
    expect(rootCheck({ total: 2000, jobPostings: [] })).toEqual({ ok: false, why: "no-total" });
  });

  it("refuses a partition too fine to keep in the lap record", () => {
    const t = tenant(3000, (i) => ({ jobFamilyGroup: [`g${i % (MAX_SLICES + 30)}`], timeType: ["ft"] }), ["jobFamilyGroup", "timeType"]);
    expect(planPartition(cxs(t, {}, 0), 0)).toEqual({ ok: false, why: "too-many-slices" });
  });
});

describe("every slice is under the cap, by exact sums and recursion", () => {
  it("splits the 2,600 family again by the answer read with its own appliedFacets", () => {
    const t = accentureShaped();
    const { r, seen } = readLap(t);
    const done = rec(r);
    expect(done.sl.every((s) => s.n < WORKDAY_RESULT_CAP)).toBe(true);
    expect(done.sl.map((s) => sliceKey(s.a))).toEqual(expect.arrayContaining([
      "jobFamilyGroup=consulting", "jobFamilyGroup=ops", "jobFamilyGroup=se&timeType=pt",
      ...Array.from({ length: LOCS }, (_, i) => `jobFamilyGroup=se&locations=loc${i}&timeType=ft`),
    ]));
    expect(done.sl.reduce((a, s) => a + s.n, 0)).toBe(5000);
    // Every live posting was read, including the 3,000 a 2,000-row walk cannot reach.
    expect(seen.size).toBe(5000);
    expect(proveLap(done, cxs(t, {}, 0), 0)).toEqual({ ok: true, seen: 5000, total: 5000 });
  });

  it("TEETH: without the recursion the 2,600 slice truncates at 2,000, and the record refuses it", () => {
    const t = accentureShaped();
    const opened = rec(planPartition(cxs(t, {}, 0), 0));
    const se = opened.sl.find((s) => sliceKey(s.a) === "jobFamilyGroup=se")!;
    expect(se.n).toBe(2600);
    // Walk that slice as if it were a leaf, to its own wrap.
    const got = new Set<string>();
    for (let off = 0, i = 0; i < 20; i++) {
      const v = visit(t, se.a, off);
      v.ids.forEach((id) => got.add(id));
      off = v.nextOffset;
      if (off === 0) break;
    }
    expect(got.size).toBe(WORKDAY_RESULT_CAP);
    const hidden = t.postings.filter((p) => p.f.jobFamilyGroup[0] === "se" && !got.has(p.id));
    expect(hidden).toHaveLength(600); // live, and a build that dropped the split would close them
    const after = noteSliceVisit(opened, "jobFamilyGroup=se", { ...visit(t, se.a, 0), startOffset: 0 });
    expect(after.f).toBe(1);
    expect(proveLap(after, cxs(t, {}, 0), 0)).toEqual({ ok: false, why: "failed" });
  });

  it("W5-FX-no-value-posting: one posting with no jobFamilyGroup is read, so it is never closed", () => {
    const t = tenant(2509, (i) => ({
      ...(i === 7 ? {} : { jobFamilyGroup: [`g${i % 5}`] }), timeType: [i % 50 === 0 ? "pt" : "ft"], locations: [`l${i % 3}`],
    }), ["jobFamilyGroup", "timeType", "locations"]);
    const { r, seen } = readLap(t);
    const done = rec(r);
    // The family facet under-sums every slice it would have cut, so it cuts none.
    expect(done.sl.some((s) => "jobFamilyGroup" in s.a)).toBe(false);
    expect(seen.has("p7")).toBe(true);
    const proof = proveLap(done, cxs(t, {}, 0), 0);
    expect(proof.ok).toBe(true);
    expect(closures(t.postings.map((p) => p.id), seen, proof)).toEqual([]);
  });

  it("W5-FX-multi-valued: a facet whose counts over-sum the slice is never used to cut it", () => {
    const t = tenant(2509, (i) => ({
      jobFamilyGroup: [i < 2400 ? "se" : "ops"], timeType: ["ft"], locations: i === 3 ? ["l0", "l1"] : [`l${i % 3}`],
    }), ["jobFamilyGroup", "timeType", "locations"]);
    const loc = readFacets(cxs(t, { jobFamilyGroup: ["se"] }, 0)).find((f) => f.p === "locations")!;
    expect(loc.v.reduce((a, v) => a + v.n, 0)).toBe(2401); // one posting counted twice: coverage would overstate
    const opened = rec(planPartition(cxs(t, {}, 0), 0));
    expect(nextRead(opened)).toMatchObject({ key: "jobFamilyGroup=se", split: true });
    expect(refineSlice(opened, "jobFamilyGroup=se", cxs(t, { jobFamilyGroup: ["se"] }, 0)))
      .toEqual({ ok: false, why: "no-exact-facet" });
    // TEETH: the same tenant with the posting in one place is cut by location.
    t.postings[3].f.locations = ["l0"];
    expect(isNo(refineSlice(opened, "jobFamilyGroup=se", cxs(t, { jobFamilyGroup: ["se"] }, 0)))).toBe(false);
  });

  it("reads facets through the location group and drops a malformed facet whole", () => {
    const body = {
      facets: [
        { facetParameter: "jobFamilyGroup", values: [{ id: "a", count: 3 }, { id: "b", count: 0 }] },
        { facetParameter: "timeType", values: [{ id: "ft", count: "3" }] },
        { facetParameter: "workerSubType", values: [{ id: "x", count: 1 }, { id: "x", count: 2 }] },
        { facetParameter: "locationMainGroup", values: [{ facetParameter: "locations", values: [{ id: "l", count: 3 }] }] },
      ],
    };
    expect(readFacets(body)).toEqual([
      { p: "jobFamilyGroup", v: [{ id: "a", n: 3 }] },
      { p: "locations", v: [{ id: "l", n: 3 }] },
    ]);
    expect(readFacets(null)).toEqual([]);
  });
});

// ---- the record and the one gate ------------------------------------------
describe("the record is complete only when every slice read to its own end", () => {
  it("the measured Consulting slice walks to 1,928 and wraps, which is its end", () => {
    const t = accentureShaped();
    const a = { jobFamilyGroup: ["consulting"] };
    expect(cxs(t, a, 0).total).toBe(1928);
    expect(cxs(t, a, 1900).jobPostings).toHaveLength(20);
    expect(cxs(t, a, 1940).jobPostings.map((j) => j.title)).toEqual(cxs(t, a, 0).jobPostings.map((j) => j.title));
  });

  it("TEETH: a board does not prove on one slice, or on all but the last visit", () => {
    const t = accentureShaped();
    const one = readLap(t, 0, 1);
    expect(partitionComplete(rec(one.r))).toBe(false);
    expect(proveLap(rec(one.r), cxs(t, {}, 0), 0)).toEqual({ ok: false, why: "incomplete" });
    const full = readLap(accentureShaped());
    expect(partitionComplete(rec(full.r))).toBe(true);
    const short = readLap(accentureShaped(), 0, full.visits - 1);
    expect(short.seen.size).toBeLessThan(5000);
    expect(partitionComplete(rec(short.r))).toBe(false);
    expect(proveLap(rec(short.r), cxs(t, {}, 0), 0)).toEqual({ ok: false, why: "incomplete" });
  });

  it("a slice whose own total reads the cap never completes, whatever its walk did", () => {
    const capped = { a: { jobFamilyGroup: ["x"] }, n: 1990, t: WORKDAY_RESULT_CAP, c: 0, o: 2000, d: 1 as const };
    expect(sliceDone(capped)).toBe(false);
    expect(sliceDone({ ...capped, t: 1990, o: 1990 })).toBe(true);
    const r: PartitionRecord = { t0: 2500, r: 0, f: 0, sl: [{ ...capped, t: -1, o: 0, d: 0 }] };
    const v = { startOffset: 0, endOffset: 2000, feedTotal: 2000, feedEnded: false, nextOffset: 0 };
    expect(noteSliceVisit(r, "jobFamilyGroup=x", v).f).toBe(1);
  });

  it("a visit at an offset the record did not ask for fails the lap rather than guessing", () => {
    const t = accentureShaped();
    const r = rec(planPartition(cxs(t, {}, 0), 0));
    expect(noteSliceVisit(r, "jobFamilyGroup=ops", visit(t, { jobFamilyGroup: ["ops"] }, 40)).f).toBe(1);
    expect(noteSliceVisit(r, "jobFamilyGroup=nope", visit(t, { jobFamilyGroup: ["ops"] }, 0)).f).toBe(1);
    expect(nextRead({ ...r, f: 1 })).toBeNull();
  });
});

describe("proveLap is the only gate a closure passes", () => {
  /** 2,509 rows in five families: the fixtures' hcmportal numbers, on a board stating the cap. */
  const ups = () => tenant(2509, (i) => ({ jobFamilyGroup: [`g${i % 5}`], timeType: [i % 40 === 0 ? "pt" : "ft"] }), ["jobFamilyGroup", "timeType"]);

  it("W5-FX-shrinking-tenant: opened at 2,509, the board shrinks to 1,993, the lap proves and closes exactly its absentees", () => {
    const t = ups();
    const stored = t.postings.map((p) => p.id);
    const opened = rec(planPartition(cxs(t, {}, 0), 0));
    expect(opened.t0).toBe(2509);
    const removed = new Set(t.postings.filter((_, i) => i % 4 === 1).slice(0, 516).map((p) => p.id));
    t.postings = t.postings.filter((p) => !removed.has(p.id));
    expect(t.postings).toHaveLength(1993);
    let r: PartitionRecord = opened;
    const seen = new Set<string>();
    for (let next = nextRead(r); next; next = nextRead(r)) {
      const v = visit(t, next.a, next.offset);
      v.ids.forEach((id) => seen.add(id));
      r = noteSliceVisit(r, next.key, v);
    }
    const proof = proveLap(r, cxs(t, {}, 0), 0);
    expect(proof).toEqual({ ok: true, seen: 1993, total: 1993 });
    expect(new Set(closures(stored, seen, proof))).toEqual(removed);
  });

  it("W5-FX-broken-read: the same lap judged against an end read stating 10 never proves and closes nothing", () => {
    const t = ups();
    const { r, seen } = readLap(t);
    const done = rec(r);
    const broken = { total: 10, jobPostings: Array.from({ length: 10 }, (_, i) => ({ title: `p${i}` })), facets: [] };
    // It passes everything else the shrink rule asks: a non-empty page, a stated total,
    // and 10 rows read of 10 stated. The floor is the whole discriminator.
    expect(rootCheck(broken)).toEqual({ ok: true, total: 10, capped: false });
    expect(10 >= 10 - Math.min(TAIL_SLACK, Math.floor((1 - COVERAGE_MIN) * 10))).toBe(true);
    const proof = proveLap(done, broken, 0);
    expect(proof).toEqual({ ok: false, why: "shrink-floor" });
    expect(10 < SHRINK_FLOOR * done.t0).toBe(true);
    expect(closures(t.postings.map((p) => p.id), new Set([...seen].slice(0, 10)), proof)).toEqual([]);
  });

  it("a slice whose own read is broken fails the lap instead of stamping its rows missing", () => {
    const t = ups();
    t.broken = "jobFamilyGroup=g3";
    const { r, seen } = readLap(t);
    expect(isNo(r) ? 0 : r.f).toBe(1);
    expect(seen.size).toBeLessThan(2509);
    expect(proveLap(r as PartitionRecord, cxs(t, {}, 0), 0)).toEqual({ ok: false, why: "failed" });
  });

  it("a lap that ran past three rotations, or whose end read fails the root check, proves nothing", () => {
    const t = ups();
    const done = rec(readLap(t, 10).r);
    expect(proveLap(done, cxs(t, {}, 0), 10 + MAX_LAP_ROTATIONS).ok).toBe(true);
    expect(proveLap(done, cxs(t, {}, 0), 11 + MAX_LAP_ROTATIONS)).toEqual({ ok: false, why: "stale" });
    expect(proveLap(done, cxs(t, {}, 0), Number.NaN)).toEqual({ ok: false, why: "stale" });
    const disagree = { ...cxs(t, {}, 0), facets: [{ facetParameter: "jobFamilyGroup", values: [{ id: "g0", count: 2509 }] }] };
    expect(proveLap(done, disagree, 10)).toEqual({ ok: false, why: "root-disagrees" });
  });
});

// ---- source guards ----------------------------------------------------------
describe("the module stays pure, small and free of the refused arm", () => {
  const src = readFileSync(MODULE, "utf8");

  const impure = (s: string) =>
    [/^\s*import\b/m, /\bimport\s*\(/, /\bfetch\s*\(/, /\bDeno\./, /\bawait\b/, /\bDate\b/, /\bMath\.random\b/]
      .filter((re) => re.test(codeOf(s))).map(String);
  it("imports nothing and reads no clock, network or index.ts", () => {
    expect(impure(src)).toEqual([]);
    expect(impure('import { x } from "./index.ts";\nexport const y = await fetch(x);')).not.toEqual([]);
  });

  const refusedArm = (s: string) => /capFloor|capLapCovers|belowCapFloor|ORACLE_RESULT_CAP|postedOn|Date\.parse/.test(codeOf(s));
  it("has no proof from a floor or a posting date", () => {
    expect(refusedArm(src)).toBe(false);
    expect(refusedArm("export const p = (f: string) => capLapCovers(2000, f, 0);")).toBe(true);
  });

  const pinned = (s: string, name: string) => Number(new RegExp(`const ${name} = ([\\d.]+);`).exec(codeOf(s))?.[1]);
  it("judges slices with the lap's own coverage and tail slack", () => {
    const idx = readFileSync(INDEX, "utf8");
    expect(pinned(idx, "LAP_COVERAGE_MIN")).toBe(COVERAGE_MIN);
    expect(pinned(idx, "LAP_TAIL_SLACK")).toBe(TAIL_SLACK);
    expect(pinned("const LAP_TAIL_SLACK = 50;", "LAP_TAIL_SLACK")).not.toBe(TAIL_SLACK);
    expect(pinned("", "LAP_TAIL_SLACK")).toBeNaN();
  });

  it("pins the cap and the scope to the census", () => {
    expect(WORKDAY_RESULT_CAP).toBe(F.cap.resultCap);
    const capped = F.boards.filter((b) => b.statedTotal === WORKDAY_RESULT_CAP);
    for (const tok of PARTITION_BOARDS) expect(capped.map((b) => b.token), tok).toContain(tok);
    const out = capped.filter((b) => !PARTITION_BOARDS.has(b.token)).map((b) => b.name).sort();
    expect(out).toEqual(["Airbus", "PACS"]);
    expect(PARTITION_BOARDS.size).toBe(14);
    expect(F.behaviouralFixtures.map((f) => f.id)).toEqual(["W5-FX-shrinking-tenant", "W5-FX-broken-read", "W5-FX-capped-wrap"]);
  });

  /** Every byte in job-board counts against its upload cap, wired or not. */
  const MODULE_BYTES_CEILING = 7_500;
  const fits = (bytes: number) => bytes <= MODULE_BYTES_CEILING;
  it(`stays under ${MODULE_BYTES_CEILING} bytes`, () => {
    expect(fits(statSync(MODULE).size)).toBe(true);
    expect(fits(MODULE_BYTES_CEILING + 1)).toBe(false);
  });
});
