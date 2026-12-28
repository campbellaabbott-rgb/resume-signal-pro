/**
 * WHICH SEARCH A JOB CAME FROM. The board answers every list call with a
 * search id (job-board logSearch) and its page of jobs; board.ts records the
 * search and hands the ids here with their 1-based absolute positions. Any
 * later event about one of those jobs (a click, a Check fit, a save, an apply)
 * is stamped with that search id and position by core.track, so a search can
 * be joined to everything that came of it. Memory only, last MAX_JOBS jobs.
 */
const MAX_JOBS = 2000;
const byJob = new Map<string, { sid: string; pos: number }>();
let last: { sid: string; q: string } | null = null;

export function rememberSearch(searchId: string, q: string, jobIds: string[], offset: number): void {
  last = { sid: searchId, q };
  jobIds.forEach((id, i) => {
    if (!id) return;
    byJob.delete(id);
    byJob.set(id, { sid: searchId, pos: offset + i + 1 });
  });
  while (byJob.size > MAX_JOBS) {
    const oldest = byJob.keys().next().value as string | undefined;
    if (oldest === undefined) break;
    byJob.delete(oldest);
  }
}

export function searchContextFor(jobId: string): { sid: string; pos: number } | null {
  return byJob.get(jobId) ?? null;
}

export function lastSearch(): { sid: string; q: string } | null {
  return last;
}

export function __resetSearchContextForTests(): void {
  byJob.clear();
  last = null;
}
