// Rationale: docs/job-board-index-notes.md#n1489-export-const-ranked_window

// Rationale: docs/job-board-index-notes.md#n2044-export-const-ranked_window
export const RANKED_WINDOW = 200;

// Rationale: docs/job-board-index-notes.md#n1490-export-const-ring_window
export const RING_WINDOW = 400;

export type RankedPagePlan = {
  /** Serving from SQL rank rather than from the re-ranked window. */
  deepPage: boolean;
  /** p_limit for the search_jobs call. */
  pLimit: number;
  /** p_offset for the search_jobs call. */
  pOffset: number;
  /** Whether rerankWindow runs over the fetched rows. */
  rerank: boolean;
  /** Start of the slice taken from the fetched rows. */
  sliceStart: number;
  /** End of that slice, or undefined for "to the end". */
  sliceEnd: number | undefined;
};

// Rationale: docs/job-board-index-notes.md#n1491-export-function-planrankedpage-opts
export function planRankedPage(opts: {
  offset: number;
  fetchLimit: number;
  scoreRanked: boolean;
  newestFirst: boolean;
  deepPageable: boolean;
  // Rationale: docs/job-board-index-notes.md#n2045-ringmerged-boolean
  ringMerged?: boolean;
  rankedWindow?: number;
}): RankedPagePlan {
  const w = opts.rankedWindow ?? RANKED_WINDOW;
  const seam = opts.ringMerged ? RING_WINDOW : w;
  // Rationale: docs/job-board-index-notes.md#n2046-const-windowed-opts-newestfirst-opts-sco
  const windowed = opts.newestFirst || opts.scoreRanked;
  const deepPage = opts.deepPageable && opts.offset >= seam;
  return {
    deepPage,
    pLimit: windowed && !deepPage ? w : opts.fetchLimit,
    // Rationale: docs/job-board-index-notes.md#n2047-poffset-windowed-deeppage-deeppage-opts
    pOffset: windowed && !deepPage ? 0 : deepPage && opts.ringMerged ? opts.offset - (RING_WINDOW - w) : opts.offset,
    rerank: opts.scoreRanked && !deepPage,
    sliceStart: deepPage ? 0 : windowed ? opts.offset : 0,
    // Rationale: docs/job-board-index-notes.md#n2048-sliceend-deeppage-undefined-windowed-opt
    sliceEnd: deepPage ? undefined : windowed && opts.deepPageable ? seam : undefined,
  };
}

/**
 * How many distinct rows this walk has provably reached: the only floor to set
 * against the count (L8-16). Below the seam every pool position is a distinct
 * row, so it is the positions served, never past the pool's end. On a deep page
 * the offset is NOT rows: a pool that ran out jumps to the 400 seam, and q=nurse
 * GB published totalAtLeast 460 after 207 rows. There it is the SQL rank
 * reached, and only when SQL answered at that rank (an OFFSET returns rows only
 * when that many exist). Rationale: docs/job-board-index-notes.md#n431-a-floor-counts-rows-not-positions
 */
export function rowsReached(o: {
  deepPage: boolean;
  pOffset: number;
  offset: number;
  rawConsumed: number;
  poolLength: number;
  sqlRowsOnPage: number;
}): number {
  if (o.deepPage) return o.sqlRowsOnPage > 0 ? o.pOffset + o.rawConsumed : 0;
  return Math.min(o.poolLength, o.offset + o.rawConsumed);
}

/** Rows whose title carries every symbol token of the query ("c#", "c++"): a symbol query's only countable rows (L8-17). */
export function symbolLiteralRows(rows: ReadonlyArray<{ title?: unknown }>, q: string): number {
  const toks = q.toLowerCase().split(/\s+/).filter((t) => /[+#]/.test(t));
  if (toks.length === 0) return 0;
  return rows.filter((r) => {
    const t = String(r.title ?? "").toLowerCase();
    return toks.every((k) => t.includes(k));
  }).length;
}
