// Rationale: docs/job-board-index-notes.md#n2058-export-interface-headrow
export interface HeadRow {
  v: Record<string, unknown>;
  updated_at: string;
}

export const HEAD_HOLD_MS = 15_000;

let held: { row: HeadRow; at: number } | null = null;

/** The held row (a fresh copy), or null when none is held or it is older than HEAD_HOLD_MS. */
export function heldHead(now = Date.now()): HeadRow | null {
  if (!held || now - held.at >= HEAD_HOLD_MS || now < held.at) return null;
  return structuredClone(held.row);
}

/** Hold a row just read from the database. */
export function holdHead(row: HeadRow, now = Date.now()): void {
  held = { row: structuredClone(row), at: now };
}

/** Forget the held row: this isolate has written a new one. */
export function dropHead(): void {
  held = null;
}
