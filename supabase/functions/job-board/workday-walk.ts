// W5 wired (.105): one visit of a partitioned Workday board. Rationale: docs/job-board-index-notes.md#n1831-workday-walk
import { nextRead, noteSliceVisit, planPartition, proveLap, refineSlice, sliceKey, type Applied, type PartitionRecord } from "./workday-partition.ts";

export const PARTITION_ROTATION_MS = 7 * 86_400_000;
export type Page = { total?: unknown; jobPostings?: unknown; facets?: unknown } | null | undefined;
export type Walk = { jobPostings: unknown[]; feedTotal: number; nextOffset: number; feedEnded: boolean; endOffset: number };
export interface PartIo { page(a: Applied): Promise<Page>; walk(a: Applied, offset: number, stopAt: number): Promise<Walk> }
export type PartVisit = Walk & { rec: PartitionRecord | null; proven: boolean; why: string };

const rows = (p: Page): unknown[] => (Array.isArray(p?.jobPostings) ? p!.jobPostings as unknown[] : []);
export const partSeen = (r: PartitionRecord) => r.sl.reduce((a, s) => a + Math.min(s.o, Math.max(s.t, 0)), 0);
const at = (r: PartitionRecord) => 1 + partSeen(r) + r.sl.length;

/** null: walk-only this visit (no record mid-walk, or the plan refused). */
export async function partitionVisit(rec: PartitionRecord | null, startOffset: number, rotation: number, io: PartIo): Promise<PartVisit | null> {
  const t0 = rec?.t0 ?? 0;
  const out = (w: Walk | null, p: Page, next: PartitionRecord | null, why: string, proven = false): PartVisit => {
    const n = next ? at(next) : 0;
    return { jobPostings: w ? w.jobPostings : rows(p), feedTotal: next?.t0 ?? t0, nextOffset: n, endOffset: next ? n : 0, feedEnded: false, rec: next, proven, why };
  };
  if (startOffset === 0 || !rec) {
    if (startOffset > 0) return null;
    const body = await io.page({});
    const plan = planPartition(body, rotation);
    return "ok" in plan ? null : out(null, body, plan, "plan");
  }
  const step = nextRead(rec);
  if (!step) {
    const end = await io.page({});
    const proof = proveLap(rec, end, rotation);
    return { ...out(null, end, null, "why" in proof ? proof.why : "proved", proof.ok), feedEnded: proof.ok, endOffset: proof.ok ? proof.seen : partSeen(rec) };
  }
  if (step.split) {
    const body = await io.page(step.a);
    const r2 = refineSlice(rec, step.key, body);
    return "ok" in r2 ? out(null, body, { ...rec, f: 1 }, r2.why) : out(null, body, r2, "split");
  }
  const s = rec.sl.find((x) => sliceKey(x.a) === step.key)!;
  const w = clip(await io.walk(step.a, step.offset, s.t > 0 ? s.t : Infinity), step.offset);
  const next = noteSliceVisit(rec, step.key, { ...w, startOffset: step.offset });
  return out(w, null, next, next.f ? "slice-failed" : "walk");
}

/** Past its own stated end a slice answers page 0 again: those rows are not the slice's. */
export function clip(w: Walk, offset: number): Walk {
  const end = w.feedTotal > 0 && offset === 0 ? w.feedTotal : Infinity;
  if (!(w.endOffset > end)) return w;
  return { jobPostings: w.jobPostings.slice(0, end), feedTotal: w.feedTotal, nextOffset: 0, feedEnded: true, endOffset: end };
}

/** The records kept in deep_cursor.__wdpart, shape-checked; anything malformed is dropped (its board re-plans). */
export function readParts(raw: unknown): Map<string, PartitionRecord> {
  const m = new Map<string, PartitionRecord>();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return m;
  for (const [k, v] of Object.entries(raw as Record<string, PartitionRecord>)) {
    if (k.startsWith("workday:") && v && Number.isFinite(v.t0) && Number.isFinite(v.r) && Array.isArray(v.sl) &&
      v.sl.every((s) => s && typeof s.a === "object" && [s.n, s.t, s.c, s.o].every(Number.isFinite))) m.set(k, v);
  }
  return m;
}

/** Workday's closed share from its own proven laps: rows each board's latest lap found gone, over the rows it held. */
export function lapClosedShare(laps: unknown, vendor = "workday") {
  let boards = 0, closed = 0, held = 0;
  for (const [k, v] of Object.entries(laps && typeof laps === "object" ? laps as Record<string, { w?: unknown; c?: unknown; h?: unknown }> : {})) {
    if (!k.startsWith(`${vendor}:`) || typeof v?.w !== "string" || !Number.isFinite(v.c) || !(Number(v.h) > 0)) continue;
    boards++; closed += Number(v.c); held += Number(v.h);
  }
  return { boards, closed, held, share: held ? Math.round((closed / held) * 10_000) / 10_000 : null };
}
