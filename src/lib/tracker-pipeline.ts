/**
 * THE WHOLE PIPELINE, NOT THE FIRST PAGE (accounts-tools round 3, M2, M3, F2).
 *
 * The tracker reads its rows a page (100) at a time. The weekly goal already
 * read every sent row's stage and date apart from the pages (debug F), but the
 * other Today panels read the page only: Application insights printed a reply
 * rate from the newest 100 rows of 250, and an interview set on row 140 never
 * reached Do next or Upcoming interviews, nor its follow-up the queue.
 *
 * The same one read now carries the short columns those panels need, for
 * every row past Saved, up to the tracker's 2,000-row cap. No notes, no
 * posting text, no kit: a few dozen bytes a row. mergePipeline() lays the page's
 * rows (the newest word on a row: a stage just moved, a row just added) over
 * that read's rows, so each row appears once.
 *
 * A row from the read that is not on the page carries no notes key, so no
 * notes box is drawn for it (RowNotes' own rule) and the follow-up draft
 * greets the team, as it does for any row whose notes name nobody.
 */

/** The columns the Today panels read of a row past Saved. Every one is on user_applications today. */
export const PIPELINE_COLUMNS =
  "id, status, applied_at, status_changed_at, interview_at, followed_up_at, company, role, job_id, written_by, scan_id, fit_pct, created_at";

export interface PipelineRow {
  id: string;
  status: string;
  applied_at: string;
  status_changed_at?: string | null;
  interview_at?: string | null;
  followed_up_at?: string | null;
  company: string;
  role: string;
  job_id?: string | null;
  written_by?: string | null;
  scan_id: string | null;
  fit_pct?: number | null;
  created_at?: string | null;
}

/**
 * The day a timestamp falls on in the reader's calendar (review of round 3):
 * applied_at is a date column, and the fallback to created_at gave the panels
 * a timestamp ("2026-12-30T23:10:00+00:00") where every reader expects a day.
 * A value that is already a day is kept as it is.
 */
export function dayOf(ts: string | null): string | null {
  if (!ts) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(ts)) return ts;
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return null;
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** A row the read answered, made safe for the panels: a missing text is "", a missing id field null. */
export function pipelineRowOf(raw: unknown): PipelineRow | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== "string" || !r.id || typeof r.status !== "string") return null;
  const str = (v: unknown) => (typeof v === "string" ? v : null);
  return {
    id: r.id,
    status: r.status,
    applied_at: str(r.applied_at) ?? dayOf(str(r.created_at)) ?? "",
    status_changed_at: str(r.status_changed_at),
    interview_at: str(r.interview_at),
    followed_up_at: str(r.followed_up_at),
    company: str(r.company) ?? "",
    role: str(r.role) ?? "",
    job_id: str(r.job_id),
    written_by: str(r.written_by),
    scan_id: str(r.scan_id),
    fit_pct: typeof r.fit_pct === "number" ? r.fit_pct : null,
    created_at: str(r.created_at),
  };
}

/**
 * The page's rows, then every row of the read the page has not reached. With
 * no read (it failed, or has not landed), the page's rows alone.
 */
export function mergePipeline<P extends { id: string }, R extends { id: string }>(page: ReadonlyArray<P>, read: ReadonlyArray<R> | null): Array<P | R> {
  if (!read) return [...page];
  const onPage = new Set(page.map((a) => a.id));
  return [...page, ...read.filter((r) => !onPage.has(r.id))];
}

/** One stage's rows as the list holds them, and as the whole tracker counts them (L3). */
export function stageLoadedNote(loaded: number, total: number): { loaded: number; total: number } | null {
  return total > loaded ? { loaded, total } : null;
}
