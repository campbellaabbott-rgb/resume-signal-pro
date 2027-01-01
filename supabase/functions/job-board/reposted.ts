// A Paylocity or UKG re-post keeps its id under a new feed date. Rationale: docs/job-board-index-notes.md#n1833-reposted
const DAY = 86_400_000, FLOOR = Date.UTC(2010, 0, 1);

/** The column patch when the posting page states a first date over a day before the stored one; posted_at is never touched. */
export function firstPostedPatch(source: string, first: unknown, postedAt: unknown): { first_posted_at: string } | null {
  if (source !== "paylocity" && source !== "ukg") return null;
  const f = Date.parse(String(first ?? "")), p = Date.parse(String(postedAt ?? ""));
  return Number.isFinite(f) && Number.isFinite(p) && f >= FLOOR && f < p - DAY ? { first_posted_at: new Date(f).toISOString() } : null;
}

/** UKG's OpportunityDetail object states the posting's own PostedDate. */
export const ukgFirstPosted = (d: unknown): string | null => {
  const v = (d as { PostedDate?: unknown } | null)?.PostedDate;
  return typeof v === "string" && v ? v : null;
};
