/**
 * The board's headline row (job_board_meta k='refresh_head'), held in this
 * isolate for a few seconds so a burst of searches does not each pay a
 * database round trip for it.
 *
 * Measured 2026-12-08 on live list calls: the head read alone cost 135–343 ms
 * of a 710–1,145 ms answer, ahead of the search itself. The row changes once
 * per refresh pass (minutes apart), so a 15-second hold serves the same
 * figures a fresh read would, except in the seconds after a pass ends.
 *
 * Every caller gets its own copy: the list path sorts and slices arrays read
 * from this row, and a shared object would carry one request's changes into
 * the next. A write of the row by this isolate drops the hold.
 */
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
