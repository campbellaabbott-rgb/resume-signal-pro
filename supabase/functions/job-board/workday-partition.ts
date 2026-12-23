// W5 (S14X-005): facet-partitioned reads of a capped Workday board. Pure. Rationale:
// src/test/a-capped-workday-board-is-read-in-slices-that-each-reach-their-own-end.test.ts
export const WORKDAY_RESULT_CAP = 2000;
export const SHRINK_FLOOR = 0.5;
export const COVERAGE_MIN = 0.9;
export const TAIL_SLACK = 100;
export const MAX_SLICES = 120;
export const MAX_LAP_ROTATIONS = 3;
/** Growth plan 3.4 scope. PACS and Airbus stay walk-only. */
export const PARTITION_BOARDS: ReadonlySet<string> = new Set([
  "accenture~wd103~AccentureCareers", "circlek~wd3~CircleKStoreJobs", "trinityhealth~wd1~Jobs", "jll~wd1~jllcareers",
  "advanceauto~wd5~AdvanceExternalCareers", "freseniusmedicalcare~wd3~fme", "uhaul~wd1~UhaulJobs",
  "abb~wd3~external_career_page", "massgeneralbrigham~wd1~MGBExternal", "nvidia~wd5~NVIDIAExternalCareerSite",
  "michaels~wd5~External", "knitwellgroup~wd1~US_Retail_Jobs", "sanford~wd5~SanfordHealth", "genpt~wd1~Careers",
]);

export type Applied = Record<string, string[]>;
export interface Facet { p: string; v: { id: string; n: number }[] }
/** a appliedFacets, n discovered count, t own stated total (-1 unread), c next offset, o reached, d ended. */
export interface Slice { a: Applied; n: number; t: number; c: number; o: number; d: 0 | 1 }
/** t0 total at open, r rotation at open, f 1 = failed, the lap restarts. */
export interface PartitionRecord { t0: number; r: number; f: 0 | 1; sl: Slice[] }
export interface No { ok: false; why: string }
export interface Visit { startOffset: number; endOffset: number; feedTotal: number; feedEnded: boolean; nextOffset: number }

const CAP = WORKDAY_RESULT_CAP, ORDER = ["jobFamilyGroup", "jobFamily", "timeType"];
const no = (why: string): No => ({ ok: false, why });
const int = (x: unknown) => Math.max(0, Math.trunc(Number(x) || 0));
const sum = (f: Facet) => f.v.reduce((a, v) => a + v.n, 0);
const slack = (t: number) => Math.min(TAIL_SLACK, Math.floor((1 - COVERAGE_MIN) * t));
const fam = (p: string) => /location/i.test(p) ? "location" : /^jobFamily/.test(p) ? "jobFamily" : p;
const rank = (p: string) => ORDER.concat(p).indexOf(p);
export const sliceKey = (a: Applied) => Object.keys(a).sort().map((k) => `${k}=${a[k].join(",")}`).join("&");

type Raw = { facetParameter?: unknown; values?: Raw[]; id?: unknown; count?: unknown };
/** Groups (locationMainGroup) are read through; a malformed facet is dropped whole. */
export function readFacets(body: unknown): Facet[] {
  const out: Facet[] = [];
  const walk = (list: unknown): void => {
    if (!Array.isArray(list)) return;
    for (const f of list as Raw[]) {
      const p = f?.facetParameter, vs = f?.values;
      if (typeof p !== "string" || !Array.isArray(vs)) continue;
      if (vs.some((x) => Array.isArray(x?.values))) { walk(vs); continue; }
      const v = vs.map((x) => ({ id: x?.id as string, n: x?.count as number }));
      if (out.some((o) => o.p === p) || new Set(v.map((x) => x.id)).size < v.length ||
        v.some((x) => typeof x.id !== "string" || !x.id || !Number.isInteger(x.n) || x.n < 0)) continue;
      out.push({ p, v: v.filter((x) => x.n > 0) });
    }
  };
  walk((body as { facets?: unknown } | null)?.facets);
  return out;
}

/** Under the cap, the stated total; at it, the one sum facets of two families agree on. */
export function rootCheck(body: unknown): { ok: true; total: number; capped: boolean } | No {
  const b = body as { total?: unknown; jobPostings?: unknown } | null, rows = b?.jobPostings, stated = Number(b?.total);
  if (!Number.isInteger(stated) || stated <= 0 || !Array.isArray(rows) || !rows.length) return no("no-total");
  if (stated !== CAP) return { ok: true, total: stated, capped: false };
  const fs = readFacets(body), agreed = new Set<number>();
  for (const x of fs) for (const y of fs) if (fam(x.p) !== fam(y.p) && sum(x) === sum(y) && sum(x) >= CAP) agreed.add(sum(x));
  return agreed.size === 1 ? { ok: true, total: [...agreed][0], capped: true } : no(agreed.size ? "root-ambiguous" : "root-disagrees");
}

function split(a: Applied, n: number, body: unknown): Slice[] | No {
  const f = readFacets(body).filter((x) => !Object.keys(a).includes(x.p) && x.v.length > 1 && sum(x) === n)
    .sort((x, y) => rank(x.p) - rank(y.p) || (x.p < y.p ? -1 : 1))[0];
  return f ? f.v.map((v) => ({ a: { ...a, [f.p]: [v.id] }, n: v.n, t: -1, c: 0, o: 0, d: 0 })) : no("no-exact-facet");
}

const withSlices = (rec: PartitionRecord, sl: Slice[]): PartitionRecord | No =>
  sl.length > MAX_SLICES ? no("too-many-slices") : { ...rec, sl };

/** A refusal leaves the board walk-only. */
export function planPartition(body: unknown, rotation: number): PartitionRecord | No {
  const root = rootCheck(body);
  if (root.ok === false) return root;
  if (!root.capped) return no("not-capped");
  const sl = split({}, root.total, body);
  return Array.isArray(sl) ? withSlices({ t0: root.total, r: rotation, f: 0, sl: [] }, sl) : sl;
}

/** body: the slice's own offset-0 answer, read with its appliedFacets. */
export function refineSlice(rec: PartitionRecord, key: string, body: unknown): PartitionRecord | No {
  const i = rec.sl.findIndex((s) => sliceKey(s.a) === key);
  if (i < 0 || rec.sl[i].n < CAP) return no("not-open");
  const kids = split(rec.sl[i].a, rec.sl[i].n, body);
  return Array.isArray(kids) ? withSlices(rec, [...rec.sl.slice(0, i), ...kids, ...rec.sl.slice(i + 1)]) : kids;
}

export function nextRead(rec: PartitionRecord): { key: string; a: Applied; split: boolean; offset: number } | null {
  const s = rec.f ? undefined : rec.sl.find((x) => x.n >= CAP) ?? rec.sl.find((x) => !x.d);
  return s ? { key: sliceKey(s.a), a: s.a, split: s.n >= CAP, offset: s.n >= CAP ? 0 : s.c } : null;
}

export function sliceDone(s: Slice): boolean {
  return s.d === 1 && s.n < CAP && s.t >= 0 && s.t < CAP && s.o >= s.t - slack(s.t) &&
    (s.t >= SHRINK_FLOOR * s.n || s.n - s.t <= TAIL_SLACK);
}

export function noteSliceVisit(rec: PartitionRecord, key: string, v: Visit): PartitionRecord {
  const s = rec.sl.find((x) => sliceKey(x.a) === key), failed: PartitionRecord = { ...rec, f: 1 };
  if (rec.f || !s || s.d || v.startOffset !== s.c) return failed;
  const t = v.startOffset === 0 ? int(v.feedTotal) : s.t, o = int(v.endOffset);
  if (t >= CAP || (t === 0 && o > 0)) return failed;
  const ended = v.feedEnded === true || o >= t;
  const next: Slice = { ...s, t, o, c: ended ? 0 : int(v.nextOffset), d: ended ? 1 : 0 };
  return ended && !sliceDone(next) ? failed : { ...rec, sl: rec.sl.map((x) => x === s ? next : x) };
}

export const partitionComplete = (rec: PartitionRecord) => rec.f === 0 && rec.sl.length > 0 && rec.sl.every(sliceDone);

/** The only gate a closure passes. Seen must reach the slices' and the root's totals, less one tail slack. */
export function proveLap(rec: PartitionRecord, endBody: unknown, rotationNow: number): { ok: true; seen: number; total: number } | No {
  if (rec.f) return no("failed");
  if (!(rotationNow - rec.r <= MAX_LAP_ROTATIONS)) return no("stale");
  if (!partitionComplete(rec)) return no("incomplete");
  const end = rootCheck(endBody);
  if (end.ok === false) return end;
  if (!(end.total >= SHRINK_FLOOR * rec.t0)) return no("shrink-floor");
  const seen = rec.sl.reduce((a, s) => a + Math.min(s.o, s.t), 0), top = Math.max(end.total, rec.sl.reduce((a, s) => a + s.t, 0));
  return seen < top - slack(top) ? no("short") : { ok: true, seen, total: end.total };
}
