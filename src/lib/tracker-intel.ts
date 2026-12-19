/**
 * WHAT THE BOARD KNOWS ABOUT EACH TRACKED APPLICATION (account, 2026-12-19).
 *
 * A tracker row already says what happened to its posting (the lifecycle
 * line in Account.tsx, from get_application_lifecycle). This module adds the
 * facts beside it, each from a read the page already makes or one batched
 * read for every row at once, and each said no more strongly than the data:
 *
 *  - WHEN WE CHECKED: posting_checked_at, stamped when this page's lifecycle
 *    read answered the row. No stamp, no line.
 *  - THE POSTING'S AGE, WHEN THE EMPLOYER GIVES NONE: days_standing is the
 *    employer's own posted date or nothing (20261206110000), and the
 *    lifecycle line prints it when there is one. A still-listed posting with
 *    no employer date says so here instead of showing nothing.
 *  - THE EMPLOYER'S HIRING SIGNAL: the board's own "Actively hiring" verdict,
 *    through the same gate and the same three-valued combination the board
 *    uses (gatedVerdict, growthVerdict, activelyHiringVerdict in Jobs.tsx),
 *    handed in by the page as a HiringVerdictFn: a library cannot import the
 *    board page, so it never re-derives the verdict, and with none handed in
 *    the answer is unknown.
 *    Only a positive verdict prints. Unknown is never "not hiring", and a
 *    negative is not "slowing": the verdict does not measure a slowdown.
 *  - STATED PAY: the board's own pay reader (extractSalary) over the posting
 *    text saved on the row. Nothing when the text states none; never "no pay".
 *
 * A token two hiring systems carry gets no employer fact at all, as on the
 * board. Layoff filings are read by LayoffFilingLine's batched hook and
 * printed by its chip, never here.
 */
import { extractSalary } from "../../supabase/functions/_shared/salary-extract";
import { isCollidedToken } from "@/lib/board-collisions";
import type { FillCurve } from "@/lib/board-job";

/** The tracker row fields this module reads. */
export interface IntelRow {
  status: string;
  job_id?: string | null;
  job_posting?: string | null;
  lifecycle_outcome?: string | null;
  days_standing?: number | null;
  posting_checked_at?: string | null;
}

/** How many employers one page load asks about: the fill-curve read's own cap. */
export const INTEL_TOKEN_CAP = 50;

/** The board token in a posting id (source:token:native), or null. */
export function boardToken(jobId: string | null | undefined): string | null {
  if (!jobId) return null;
  const tok = jobId.split(":")[1];
  return tok ? tok : null;
}

/** The token an employer fact may be read for: none for a shared board name. */
export function employerToken(jobId: string | null | undefined): string | null {
  const tok = boardToken(jobId);
  return tok && !isCollidedToken(tok) ? tok : null;
}

/** Every distinct employer token on the tracker, first rows first, capped. */
export function trackerTokens(rows: ReadonlyArray<Pick<IntelRow, "job_id">>, cap = INTEL_TOKEN_CAP): string[] {
  const out: string[] = [];
  for (const r of rows) {
    const tok = employerToken(r.job_id);
    if (tok && !out.includes(tok)) out.push(tok);
    if (out.length >= cap) break;
  }
  return out;
}

/** The pay the saved posting text states, or null. */
export function statedPay(posting: string | null | undefined): string | null {
  if (!posting || posting.trim().length < 40) return null;
  try { return extractSalary(posting); } catch { return null; }
}

/** The board page's three-valued verdict (Jobs.tsx); the contracts test pins it to the page's type. */
export type ActivelyHiringVerdict = "positive" | "negative" | "unknown";
/** The board page's verdict over one employer's two halves, handed in by a page. */
export type HiringVerdictFn = (
  curve: Partial<FillCurve> | null | undefined,
  growth: { verdict: string } | null | undefined,
) => ActivelyHiringVerdict;

/** The board's combined verdict for one employer; unknown with no rows or no verdict handed in. */
export function hiringSignal(
  curve: Partial<FillCurve> | null | undefined,
  growth: { verdict: string } | null | undefined,
  verdict: HiringVerdictFn | null | undefined,
): ActivelyHiringVerdict {
  return verdict ? verdict(curve ?? null, growth ?? null) : "unknown";
}

export interface RowIntel {
  /** When this page's lifecycle read answered the row (ISO), or null. */
  checkedAt: string | null;
  /** Still listed, and the employer states no posting date. */
  ageUnstated: boolean;
  /** The board's "Actively hiring" verdict is positive for this employer. */
  activelyHiring: boolean;
  /** Pay the saved posting states, or null. */
  pay: string | null;
  /** The employer token facts were read for, or null (none, or shared). */
  token: string | null;
}

export function rowIntel(
  row: IntelRow,
  curveOf: (tok: string) => Partial<FillCurve> | null | undefined,
  growthOf: (tok: string) => { verdict: string } | null | undefined,
  verdict: HiringVerdictFn | null | undefined,
): RowIntel {
  const token = employerToken(row.job_id);
  const answered = !!row.lifecycle_outcome;
  return {
    checkedAt: answered && row.posting_checked_at && Number.isFinite(Date.parse(row.posting_checked_at)) ? row.posting_checked_at : null,
    ageUnstated: row.lifecycle_outcome === "still_standing" && typeof row.days_standing !== "number",
    activelyHiring: token ? hiringSignal(curveOf(token), growthOf(token), verdict) === "positive" : false,
    pay: statedPay(row.job_posting),
    token,
  };
}

/** True when the row has anything for the intel line to print. */
export function hasIntel(i: RowIntel, layoffShown: boolean): boolean {
  return !!i.checkedAt || i.ageUnstated || i.activelyHiring || !!i.pay || layoffShown;
}
