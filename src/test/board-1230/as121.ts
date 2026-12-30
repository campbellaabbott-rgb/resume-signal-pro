/**
 * THE CATALOGUE AS .121 LEFT IT: board .122's one append (Parkland Health on its own AppVault career site,
 * src/test/board-1230/parkland-joins-through-its-own-career-site.test.ts) cut from the end. Older catalogue tests
 * judge the catalogue through this before their own chain (helpers/board-1229-free.ts and older), so each stays a
 * statement about the build it describes. Throws when the append is not the last board, as the helpers do.
 * (Kept beside the round's test, not in src/test/helpers/, which this round does not edit.)
 */
export const APPENDED_122 = ["appvault:jobs.parklandcareers.com"] as const;

export function as121<T extends { source: string; token: string }>(boards: readonly T[]): T[] {
  const n = boards.length - APPENDED_122.length;
  const tail = boards.slice(n).map((s) => `${s.source}:${s.token}`);
  if (JSON.stringify(tail) !== JSON.stringify(APPENDED_122)) {
    throw new Error(`the catalogue does not end with .122's append: it ends ${JSON.stringify(tail.slice(-3))}`);
  }
  return boards.slice(0, n);
}
