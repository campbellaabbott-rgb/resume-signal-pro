// Which aged-out ids may walk back in. Pure: no I/O; index.ts reads and writes
// job_board_aged_out and hands the rows here.
// Rationale: docs/job-board-index-notes.md#n412-redated-past-tombstone, #n427-a-tombstone-a-readmission-wrote

// Rationale: docs/job-board-index-notes.md#n2017-export-const-redate_margin_ms-_400_000
export const REDATE_MARGIN_MS = 3 * 86_400_000;

// Rationale: docs/job-board-index-notes.md#n2018-export-const-date_moves_after_insert-rea
export const DATE_MOVES_AFTER_INSERT: ReadonlySet<string> = new Set(["workday"]);

export interface Tombstone { id: string; posted_at: string | null; aged_at?: string | null }

// Rationale: docs/job-board-index-notes.md#n2019-export-function-redatedpasttombstone-fee
export function redatedPastTombstone(feedPostedAt: unknown, tombPostedAt: unknown): boolean {
  if (typeof feedPostedAt !== "string" || typeof tombPostedAt !== "string") return false;
  const f = Date.parse(feedPostedAt);
  const t = Date.parse(tombPostedAt);
  return Number.isFinite(f) && Number.isFinite(t) && f > t + REDATE_MARGIN_MS;
}

const ms = (v: unknown): number => (typeof v === "string" ? Date.parse(v) : NaN);

// Rationale: docs/job-board-index-notes.md#n2020-function-undatedorreadmittedletsin
function undatedOrReadmittedLetsIn(
  row: { id?: unknown; source?: unknown; posted_at?: unknown },
  t: Tombstone,
  cutoffMs: number | undefined,
): boolean {
  const f = ms(row.posted_at);
  if (!Number.isFinite(f)) return false;
  if (cutoffMs !== undefined && f < cutoffMs) return false;
  const tp = ms(t.posted_at);
  if (!Number.isFinite(tp)) {
    const at = ms(t.aged_at);
    return Number.isFinite(at) && f > at + REDATE_MARGIN_MS;
  }
  if (cutoffMs === undefined || tp < cutoffMs || f < tp) return false;
  const source = typeof row.source === "string" ? row.source : String(row.id ?? "").split(":")[0];
  return !DATE_MOVES_AFTER_INSERT.has(source);
}

// Rationale: docs/job-board-index-notes.md#n2021-export-function-splittombstoned-r-extend
export function splitTombstoned<R extends { id?: unknown; source?: unknown; posted_at?: unknown }>(
  rows: readonly R[],
  tombs: readonly Tombstone[],
  opts: { cutoffMs?: number } = {},
): { refused: Set<string>; readmitted: R[] } {
  const byId = new Map<string, Tombstone>();
  for (const t of tombs) byId.set(String(t.id), t);
  const refused = new Set<string>();
  const readmitted: R[] = [];
  for (const r of rows) {
    const t = byId.get(String(r.id));
    if (!t) continue;
    if (redatedPastTombstone(r.posted_at, t.posted_at) || undatedOrReadmittedLetsIn(r, t, opts.cutoffMs)) readmitted.push(r);
    else refused.add(String(r.id));
  }
  return { refused, readmitted };
}
