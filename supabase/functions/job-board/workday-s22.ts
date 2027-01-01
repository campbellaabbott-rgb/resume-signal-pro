// Workday CXS 403 S22 ("permission denied") on a posting read. Rationale: docs/job-board-index-notes.md#n1832-workday-s22
/** OFF until a 300-row corpus of S22 answers agrees with the employer's page; one read never closes. */
export const WORKDAY_S22_CLOSES = false;
export type CxsAnswer = { status: number; code: string | null };

export async function cxsAnswer(res: Response): Promise<CxsAnswer> {
  if (res.status !== 403) { await res.body?.cancel().catch(() => {}); return { status: res.status, code: null }; }
  const b = await res.json().catch(() => null) as { errorCode?: unknown } | null;
  return { status: 403, code: typeof b?.errorCode === "string" ? b.errorCode : null };
}

const isS22 = (a: CxsAnswer) => a.status === 403 && a.code === "S22";

/** false (closed) only when the flag is on and a second read also answers 403 S22; else null (unknown). */
export async function s22Verdict(first: CxsAnswer, again: () => Promise<CxsAnswer>, on = WORKDAY_S22_CLOSES): Promise<false | null> {
  if (!on || !isS22(first)) return null;
  return isS22(await again()) ? false : null;
}
