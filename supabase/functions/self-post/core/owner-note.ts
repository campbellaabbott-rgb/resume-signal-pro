/**
 * THE OWNER HEARS OF A FLAGGED POST (self-post R7; design §2.4, §5 "Owner
 * mail"): one note through notify-owner, the counted door, whenever a
 * submission, edit or renewal goes to the owner's queue.
 *
 * The note names the kind, what is waiting and the rules that flagged it,
 * never the poster, the address or the post's own text (the queue shows
 * those). Best effort: a note that could not be sent never fails the
 * poster's answer; the scan-heartbeat's self_post_queue_age check mails the
 * owner if anything waits longer than 48 hours, so a missed note cannot
 * leave a post stuck unseen.
 */
import type { Deps } from "./ctx.ts";
import type { CheckOutput } from "../checks/types.ts";

/** The rule codes that sent a submission to the owner: flags, and refusals the poster asked a person to review. */
export function flaggedRules(out: Pick<CheckOutput, "results">): string[] {
  const rules = out.results.filter((r) => r.outcome === "flag" || (r.outcome === "refuse" && r.reviewRequested)).map((r) => r.rule);
  return [...new Set(rules)].filter((r) => /^[A-Za-z][A-Za-z0-9]{0,9}$/.test(r)).slice(0, 40);
}

export async function noteOwner(deps: Deps, n: { kind: "role" | "project"; pending: "submit" | "edit" | "renewal"; rules: string[] }): Promise<boolean> {
  const url = (deps.env("SUPABASE_URL") ?? "").replace(/\/+$/, "");
  const key = deps.env("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!url || !key) return false;
  try {
    const r = await deps.fetch(`${url}/functions/v1/notify-owner`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${key}`, apikey: key },
      body: JSON.stringify({ type: "self_post_waiting", kind: n.kind, pending: n.pending, rules: n.rules }),
      signal: AbortSignal.timeout(5_000),
    });
    await r.body?.cancel().catch(() => {});
    return r.ok;
  } catch {
    return false;
  }
}
