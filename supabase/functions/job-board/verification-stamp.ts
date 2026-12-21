// The verification stamp (job_board_verifications), keyed by board on a shared token.
// Rationale: docs/job-board-index-notes.md#n428-a-stamp-per-board-on-a-shared-token
import { boardKey } from "./dormancy.ts";

type Board = { source: string; token: string };
export interface StampRow { company_token: string; verified_at: string }

// Rationale: docs/job-board-index-notes.md#n2051-export-function-stamprows-s-board-shared
export function stampRows(s: Board, shared: ReadonlySet<string>, fields: Record<string, unknown>): Array<Record<string, unknown>> {
  const key = boardKey(s.source, s.token, shared);
  return key === s.token
    ? [{ company_token: s.token, ...fields }]
    : [{ company_token: key, ...fields }, { company_token: s.token, ...fields }];
}

/** The stamp a served job's recheckedAt reads. */
export function stampKeyOfJob(j: { source?: unknown; token?: unknown }, shared: ReadonlySet<string>): string {
  const token = String(j.token ?? "");
  return token ? boardKey(String(j.source ?? ""), token, shared) : "";
}

// Rationale: docs/job-board-index-notes.md#n2052-export-function-stampplan
export function stampPlan(
  have: readonly string[],
  bare: readonly unknown[],
  boards: readonly Board[],
  shared: ReadonlySet<string>,
): { seed: StampRow[]; remove: string[] } {
  const want = new Set(boards.filter((b) => shared.has(b.token)).map((b) => boardKey(b.source, b.token, shared)));
  const held = new Set(have);
  const at = new Map<string, string>();
  for (const r of bare) {
    const t = (r as { company_token?: unknown }).company_token;
    const v = (r as { verified_at?: unknown }).verified_at;
    if (typeof t === "string" && typeof v === "string" && shared.has(t)) at.set(t, v);
  }
  const seed: StampRow[] = [];
  for (const b of boards) {
    if (!shared.has(b.token)) continue;
    const key = boardKey(b.source, b.token, shared);
    const v = at.get(b.token);
    if (v && !held.has(key)) seed.push({ company_token: key, verified_at: v });
  }
  return { seed, remove: [...held].filter((k) => k.includes(":") && !want.has(k)) };
}

/** The stale RPC's rows the lane classifies: a shared token's bare row is dropped, its boards' own stamps stand for them. */
export function laneRows<R extends { stale_token: string }>(rows: readonly R[], shared: ReadonlySet<string>): R[] {
  return rows.filter((r) => !shared.has(r.stale_token));
}
