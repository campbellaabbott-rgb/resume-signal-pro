/**
 * One canonical form for a reader's answer and the oracle's: timestamps as
 * epoch ms, dates as YYYY-MM-DD, floats to 6 places, and every list sorted
 * unless its order is part of the answer (ORDERED).
 */
const DATE_KEYS = new Set(["day", "cohort", "from_day", "to_day", "previous_from_day", "previous_to_day"]);
export const ORDERED = new Set(["daily", "days", "previous_days", "retention", "cohorts", "positions", "buckets", "pages_per_session", "last_steps", "journeys", "funnel", "rows_ordered"]);
const TS = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/;

export function canon(x: unknown, key = ""): unknown {
  if (x instanceof Date) return DATE_KEYS.has(key) ? x.toISOString().slice(0, 10) : x.getTime();
  if (typeof x === "string") {
    if (DATE_KEYS.has(key)) return x.slice(0, 10);
    if (TS.test(x)) return Date.parse(x.replace(" ", "T"));
    return x;
  }
  if (typeof x === "bigint") return Number(x);
  if (typeof x === "number") return Number.isInteger(x) ? x : Number(x.toFixed(6));
  if (Array.isArray(x)) {
    const xs = x.map((v) => canon(v, key));
    return ORDERED.has(key) ? xs : xs.sort((a, b) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : JSON.stringify(a) > JSON.stringify(b) ? 1 : 0));
  }
  if (x && typeof x === "object") {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(x as object).sort()) out[k] = canon((x as Record<string, unknown>)[k], k);
    return out;
  }
  return x;
}

/** The keys of `want` only, from `got` (a reader may answer more fields than the oracle checks). */
export function pick(got: unknown, want: unknown): unknown {
  if (Array.isArray(want) && Array.isArray(got)) return got.map((g, i) => pick(g, want[i] ?? want[0]));
  if (want && typeof want === "object" && !Array.isArray(want) && got && typeof got === "object" && !Array.isArray(got)) {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(want)) out[k] = pick((got as Record<string, unknown>)[k], (want as Record<string, unknown>)[k]);
    return out;
  }
  return got;
}
