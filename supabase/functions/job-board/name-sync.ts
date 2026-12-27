// Rationale: docs/job-board-index-notes.md#n1493-export-function-overridefor-token-string

/** The override the trigger would write for this token, or null. */
export function overrideFor(token: string, table: ReadonlyMap<string, string>): string | null {
  if (token.includes("~")) {
    const exact = table.get(token);
    if (exact !== undefined) return exact;
  }
  if (token.includes("~wd")) {
    const slug = table.get(token.split("~")[0]);
    if (slug !== undefined) return slug;
  }
  return null;
}

/** The name a board's stored rows must carry: its override, else its catalogue name. */
export function nameSyncTarget(board: { token: string; name: string }, table: ReadonlyMap<string, string>): string {
  return overrideFor(board.token, table) ?? board.name;
}

/** company_name_overrides rows as the lane reads them, into the lookup table. Rows without both fields are dropped. */
export function overrideTable(rows: ReadonlyArray<{ slug?: unknown; display_name?: unknown }> | null | undefined): Map<string, string> {
  const out = new Map<string, string>();
  for (const r of rows ?? []) {
    if (typeof r.slug === "string" && typeof r.display_name === "string" && r.slug && r.display_name) out.set(r.slug, r.display_name);
  }
  return out;
}

// Rationale: docs/job-board-index-notes.md#n2068-export-type-namesyncprogress-version-num
export type NameSyncProgress = { version: number; after: string; retry: string[]; at?: string };
export function nameSyncQueue(tokens: readonly string[], prior: NameSyncProgress | null | undefined, version: number): { tokens: string[]; retry: Set<string>; resumeAfter: string } {
  const sorted = [...new Set(tokens)].sort();
  if (!prior || prior.version !== version || typeof prior.after !== "string") return { tokens: sorted, retry: new Set(), resumeAfter: "" };
  const have = new Set(sorted);
  const retry = new Set((Array.isArray(prior.retry) ? prior.retry : []).filter((t) => typeof t === "string" && have.has(t) && t <= prior.after));
  return { tokens: [...[...retry].sort(), ...sorted.filter((t) => t > prior.after)], retry, resumeAfter: prior.after };
}
