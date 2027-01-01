/**
 * A FLAGGED SELF-POST MUST NOT DEAD-END SILENTLY (self-post R7; design §5
 * "Owner mail", §8 "Owner unavailable → posts stuck").
 *
 * self_post_queue_age fails when anything has waited in the owner's queue
 * (/admin/self-posts) for more than 48 hours. A post waits while its
 * pending_rev is set; it waits since that revision was written (the post row's
 * own updated_at moves on a draft save, so it would hide the age). A flagged
 * post never goes live by timeout: this check is how the owner hears of it.
 *
 * Pure: the caller reads the rows. A missing table (the self-post migrations
 * not applied yet) is the caller's skip, never a pass.
 */

export const SELF_POST_QUEUE_MAX_HOURS = 48;

export interface WaitingPost { id: string; pending_rev: number | null }
export interface PendingRevision { post_id: string; rev: number; created_at: string }

export interface QueueVerdict { name: "self_post_queue_age"; passed: boolean; error?: string; waiting: number; oldestHours: number | null }

export function selfPostQueueCheck(waiting: WaitingPost[], revisions: PendingRevision[], nowMs: number): QueueVerdict {
  const since: number[] = [];
  for (const p of waiting) {
    if (p.pending_rev === null || p.pending_rev === undefined) continue;
    const r = revisions.find((x) => x.post_id === p.id && Number(x.rev) === Number(p.pending_rev));
    // A pending revision we cannot date is treated as old: fail loud, never quiet.
    const t = r ? Date.parse(String(r.created_at)) : NaN;
    since.push(Number.isFinite(t) ? t : 0);
  }
  if (!since.length) return { name: "self_post_queue_age", passed: true, waiting: 0, oldestHours: null };
  const oldestHours = Math.floor((nowMs - Math.min(...since)) / 3_600_000);
  const over = since.filter((t) => nowMs - t > SELF_POST_QUEUE_MAX_HOURS * 3_600_000).length;
  return over === 0
    ? { name: "self_post_queue_age", passed: true, waiting: since.length, oldestHours }
    : {
      name: "self_post_queue_age",
      passed: false,
      waiting: since.length,
      oldestHours,
      error: `${over} self-posted item(s) have waited more than ${SELF_POST_QUEUE_MAX_HOURS} h for your review (oldest ${oldestHours} h; ${since.length} waiting in all): decide them at /admin/self-posts`,
    };
}
