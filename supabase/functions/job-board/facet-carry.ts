// Rationale: docs/job-board-index-notes.md#n2053-export-function-carriedcountsat-prev-rec
export function carriedCountsAt(prev: Record<string, unknown> | null | undefined): string | null {
  if (!prev) return null;
  const at = (v: unknown) => (typeof v === "string" && v !== "" ? v : null);
  return prev.facetsCarried ? at(prev.facetsCarriedAt) ?? at(prev.refreshedAt) : at(prev.refreshedAt);
}
