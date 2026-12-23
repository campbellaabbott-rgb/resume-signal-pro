// Rationale: docs/job-board-index-notes.md#n2034-export-const-pass_end_steps-serve-kicks

/** In order. "sweep" may run again (PASS_END_SWEEP_HOPS) when its clock stopped it first. */
export const PASS_END_STEPS = ["serve", "kicks", "hygiene", "sweep", "capacity", "names"] as const;
export type PassEndStep = typeof PASS_END_STEPS[number];

/** Freshness-sweep hops a pass may take, each on its own clock and cap. */
export const PASS_END_SWEEP_HOPS = 3;
// Rationale: docs/job-board-index-notes.md#n2035-export-const-pass_end_name_hops
export const PASS_END_NAME_HOPS = 4;
/** A step neither started nor finished this long after its kick is re-kicked. */
export const PASS_END_STALL_MS = 10 * 60_000;
/** Re-kicks per step per pass. */
export const PASS_END_RETRIES = 2;

export type StepReceipt = {
  startedAt?: string; doneAt?: string; ms?: number; ok?: boolean; detail?: string;
  tries?: number; hops?: number; dropped?: number;
  /** W4-3: closed on its own clock; the next tail resumes from its cursor. A late hop of this step neither writes nor kicks. */
  resumable?: boolean;
};
export type PassEndRow = {
  startedAt?: string; doneAt?: string; next?: string | null; nextKickedAt?: string;
  steps?: Record<string, StepReceipt>; [k: string]: unknown;
};

export const isPassEndStep = (s: unknown): s is PassEndStep => (PASS_END_STEPS as readonly unknown[]).includes(s);

/** The step after `s`, or "sweep" / "names" again while its clock keeps stopping it and hops remain; null after the last. */
export function nextPassEndStep(s: PassEndStep, sweep?: { stop: string; hops: number }): PassEndStep | null {
  if (s === "sweep" && sweep && sweep.stop === "clock" && sweep.hops < PASS_END_SWEEP_HOPS) return "sweep";
  if (s === "names" && sweep && sweep.stop === "clock" && sweep.hops < PASS_END_NAME_HOPS) return "names";
  return PASS_END_STEPS[PASS_END_STEPS.indexOf(s) + 1] ?? null;
}

const ms = (iso: unknown) => (typeof iso === "string" ? Date.parse(iso) : NaN);

/** The tail is finished: a doneAt at or after its own start. */
export function passEndDone(v: PassEndRow | null | undefined): boolean {
  const d = ms(v?.doneAt);
  return Number.isFinite(d) && d >= ms(v?.startedAt);
}

// Rationale: docs/job-board-index-notes.md#n2036-export-function-stalledpassendstep-v-pas
export function stalledPassEndStep(v: PassEndRow | null | undefined, now: number): PassEndStep | null {
  if (!v || passEndDone(v) || !isPassEndStep(v.next)) return null;
  const r = v.steps?.[v.next] ?? {};
  if ((r.tries ?? 0) >= PASS_END_RETRIES) return null;
  const started = ms(r.startedAt);
  const kicked = ms(v.nextKickedAt);
  // A start after the kick that also finished is a step whose own next kick is the one to watch.
  if (Number.isFinite(started) && Number.isFinite(ms(r.doneAt)) && ms(r.doneAt) >= started && !(kicked > started)) return null;
  const last = Math.max(Number.isFinite(started) ? started : -Infinity, Number.isFinite(kicked) ? kicked : -Infinity);
  if (!Number.isFinite(last) || now - last < PASS_END_STALL_MS) return null;
  return v.next;
}

/** The row with one step's receipt merged in (and any top-level fields). */
export function withStepReceipt(v: PassEndRow, step: PassEndStep, patch: StepReceipt, top: Record<string, unknown> = {}): PassEndRow {
  return { ...v, ...top, steps: { ...(v.steps ?? {}), [step]: { ...(v.steps?.[step] ?? {}), ...patch } } };
}

/** W4-3: true once PASS_END_NAME_HOPS x the hop clock has passed since names was kicked (capacity's finish, else its own start) with the tail still on it. */
export function namesOutOfTime(v: PassEndRow | null | undefined, now: number, hopMs: number): boolean {
  if (!v || passEndDone(v) || v.next !== "names") return false;
  const cap = ms(v.steps?.capacity?.doneAt);
  const since = Number.isFinite(cap) ? cap : ms(v.steps?.names?.startedAt);
  return Number.isFinite(since) && now - since >= PASS_END_NAME_HOPS * hopMs;
}
