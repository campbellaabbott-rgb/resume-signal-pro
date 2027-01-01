/**
 * TIME SERIES WITH EVERY BUCKET PRESENT. The readers return only the days,
 * hours and minutes that hold a row; a chart drawn from that skips the quiet
 * ones and a gap looks like a slope. Each filler lays the rows on the full list
 * of buckets and writes an explicit 0 where nothing was recorded, marking the
 * row `filled` so a table can say so. A row the server sent for a bucket
 * outside the list is kept (never silently dropped) and counted in `outside`.
 */
import { num, type Row } from "./api";

export interface Filled { rows: Row[]; outside: number }

export function fillDays(data: Row[], days: string[], keys: string[], dayKey = "day"): Filled {
  const by = new Map<string, Row>();
  for (const r of data) by.set(String(r[dayKey] ?? "").slice(0, 10), r);
  const set = new Set(days);
  const out: Row[] = days.map((d) => {
    const r = by.get(d);
    if (r) return { ...r, [dayKey]: d, ...Object.fromEntries(keys.map((k) => [k, num(r[k])])) };
    return { [dayKey]: d, ...Object.fromEntries(keys.map((k) => [k, 0])), filled: true };
  });
  const outside = [...by.keys()].filter((d) => !set.has(d)).length;
  return { rows: out, outside };
}

/** Buckets of `stepMs` from `fromMs` (floored to the step) up to `toMs` (exclusive). */
export function fillBuckets(data: Row[], key: string, fromMs: number, toMs: number, stepMs: number, keys: string[]): Filled {
  const by = new Map<number, Row>();
  for (const r of data) {
    const t = Date.parse(String(r[key] ?? ""));
    if (!Number.isNaN(t)) by.set(Math.floor(t / stepMs) * stepMs, r);
  }
  const start = Math.floor(fromMs / stepMs) * stepMs;
  const out: Row[] = [];
  const seen = new Set<number>();
  for (let t = start; t < toMs && out.length < 5000; t += stepMs) {
    seen.add(t);
    const r = by.get(t);
    const iso = new Date(t).toISOString();
    out.push(r ? { ...r, [key]: iso, ...Object.fromEntries(keys.map((k) => [k, num(r[k])])) } : { [key]: iso, ...Object.fromEntries(keys.map((k) => [k, 0])), filled: true });
  }
  return { rows: out, outside: [...by.keys()].filter((t) => !seen.has(t)).length };
}

export const sum = (data: Row[], key: string): number => data.reduce((a, r) => a + num(r[key]), 0);
