// Rationale: docs/job-board-index-notes.md#n1500-export-interface-refreshprogress

/** The complete refresh_progress meta value. Every write must carry every field. */
export interface RefreshProgress {
  /** index into HOT_LIST; >= HOT_LIST.length means the hot phase is done */
  hot: number;
  /** rotation cursor into COLD_LIST — persists across passes, wraps at the end */
  cold: number;
  /** cold hops completed in THIS pass; pass ends at COLD_SLICES_PER_PASS */
  coldDone: number;
  /** recent failed board names, for the status endpoint (bounded by the caller) */
  failedAcc: string[];
  // Rationale: docs/job-board-index-notes.md#t105-53
  failedTotal?: number;
  /** SUP-a: the chain hop whose admission or slice end wrote this stamp (runRefresh adds it; advanceProgress never carries it). */
  hop?: number;
}

// Rationale: docs/job-board-index-notes.md#t105-54

/**
 * Advance the cursors for one hop.
 *
 * `baseSliceLen` MUST be the number of COLD_LIST boards this hop consumed —
 * i.e. the length of the slice taken at the cursor, before demand/bootstrap
 * boards are prepended. It is deliberately not derived from the fetched slice:
 * every board fetched outside the cursor window is extra work, never progress.
 * At the tail this is shorter than a full COLD_SLICE, which is also why the
 * caller must not substitute the constant.
 *
 * `wrapped` is true exactly when this hop carried the cursor past the end of
 * COLD_LIST — the moment the entire cold tail has been re-verified, which is
 * what the cold_rotation freshness stamp records.
 */
export function advanceProgress(params: {
  prev: RefreshProgress;
  inHotPhase: boolean;
  hotSlice: number;
  baseSliceLen: number;
  coldListLen: number;
}): { next: RefreshProgress; wrapped: boolean } {
  const { prev, inHotPhase, hotSlice, baseSliceLen, coldListLen } = params;
  const len = Math.max(1, coldListLen);
  if (inHotPhase) {
    return {
      next: { hot: prev.hot + hotSlice, cold: prev.cold, coldDone: prev.coldDone, failedAcc: prev.failedAcc, failedTotal: prev.failedTotal },
      wrapped: false,
    };
  }
  const cold = (prev.cold + baseSliceLen) % len;
  return {
    next: { hot: prev.hot, cold, coldDone: prev.coldDone + 1, failedAcc: prev.failedAcc, failedTotal: prev.failedTotal },
    // Rationale: docs/job-board-index-notes.md#t105-56
    wrapped: baseSliceLen > 0 && cold < prev.cold,
  };
}

/** A pass is complete once the hot list is exhausted AND its cold-hop budget is spent. */
export function isPassDone(p: RefreshProgress, hotListLen: number, coldSlicesPerPass: number): boolean {
  return p.hot >= hotListLen && p.coldDone >= coldSlicesPerPass;
}

// Rationale: docs/job-board-index-notes.md#t105-57
export function baseConsumedPrefix(baseKeys: readonly string[], consumed: ReadonlySet<string>): number {
  const i = baseKeys.findIndex((k) => !consumed.has(k));
  return i === -1 ? baseKeys.length : i;
}
