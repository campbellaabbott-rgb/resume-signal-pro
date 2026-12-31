/**
 * WHAT A DELETED ACCOUNT LEAVES IN SELF-POSTING (self-post R2; r1.md "Left to
 * later rounds": delete-account anonymises, never deletes).
 *
 * Revisions and events are the audit trail: R1's triggers refuse a DELETE of
 * either, and a post may not vanish while the board or a seeker's saved link
 * points at it. So the account's self-posting rows are ANONYMISED, in this order:
 *   1. its live and waiting posts are CLOSED (reason no_longer): they leave the
 *      board (R1 drops rb_projects rows itself; job-board is asked to drop
 *      the roles, and its pass-end reconcile does it anyway);
 *      every post's form copy (draft) is emptied;
 *   2. the poster row: anonymised_at, the individual name, profile link and
 *      locale cleared (the individual token stays: a closed post's link
 *      still resolves to "closed");
 *   3. every domain claim: work_email cleared, code cleared, status revoked;
 *   4. reports it made: reporter_email cleared;
 *   5. revisions it submitted or that belong to its posts: fields redacted
 *      once (apply.email, the review request), with anonymised_at in the same
 *      UPDATE (the one change R1 allows);
 *   6. one event, account_anonymised (events keep their user_id by design).
 * Employers stay: an organisation is not a person.
 *
 * Any failure → the caller stops before the user is deleted (503), so the
 * delete can be tried again and nothing is left half-done. Tables that do
 * not exist yet (the function deployed before the self-post migration) are
 * nothing to anonymise, never a refusal.
 */

// deno-lint-ignore no-explicit-any
type Admin = any;

const MISSING = new Set(["42P01", "PGRST205", "PGRST204"]);
const missing = (e: { code?: string; message?: string } | null | undefined) =>
  !!e && (MISSING.has(String(e.code ?? "")) || /does not exist|could not find the table/i.test(String(e.message ?? "")));

class Stop extends Error {}
function check(e: { code?: string; message?: string } | null | undefined, what: string): boolean {
  if (!e) return true;
  if (missing(e)) return false;
  throw new Stop(`${what}: ${String(e.message ?? e.code ?? "error").slice(0, 160)}`);
}

async function sha256Hex(s: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Redact what a revision's fields hold about a person; everything else is the post's content. */
export function redactFields(f: unknown): Record<string, unknown> {
  const o = f && typeof f === "object" && !Array.isArray(f) ? { ...(f as Record<string, unknown>) } : {};
  const apply = o.apply && typeof o.apply === "object" ? { ...(o.apply as Record<string, unknown>) } : null;
  if (apply && "email" in apply) {
    delete apply.email;
    o.apply = apply;
  }
  delete o.reviewRequest;
  return o;
}

export interface AnonymiseResult { ok: boolean; postsClosed: number; error?: string }

export async function anonymiseSelfPosting(
  admin: Admin,
  userId: string,
  opts: { now?: () => Date; fetch?: typeof fetch; env?: (k: string) => string | undefined } = {},
): Promise<AnonymiseResult> {
  const now = (opts.now ?? (() => new Date()))().toISOString();
  let postsClosed = 0;
  try {
    // 1. Live and waiting posts close.
    const { data: open, error: openErr } = await admin.from("self_posts").select("id, kind, status, domain")
      .eq("author_user_id", userId).in("status", ["live", "waiting_review"]);
    if (!check(openErr, "posts")) return { ok: true, postsClosed: 0 };
    const roles: string[] = [];
    for (const p of open ?? []) {
      const { data: done, error } = await admin.from("self_posts")
        .update({ status: "closed", pending_rev: null, closed_at: now, close_reason: "no_longer" })
        .eq("id", p.id).eq("status", p.status).select("id");
      check(error, "close");
      if ((done ?? []).length) {
        postsClosed++;
        if (p.kind === "role" && p.status === "live") roles.push(p.id);
        await admin.from("self_post_events").insert({ post_id: p.id, domain: p.domain ?? null, user_id: userId, actor: "system", action: "close", from_status: p.status, to_status: "closed", reason_code: "account_deleted" });
      }
    }

    // 1b. Every post's form copy (it can hold an apply address and a review note): emptied.
    const { error: draftErr } = await admin.from("self_posts").update({ draft: {} }).eq("author_user_id", userId);
    check(draftErr, "drafts");

    // 2. The poster.
    const { error: posterErr } = await admin.from("self_post_posters")
      .update({ anonymised_at: now, individual_name: null, individual_profile_url: null, locale: null, updated_at: now })
      .eq("user_id", userId).is("anonymised_at", null);
    check(posterErr, "poster");

    // 3. Domain claims.
    const { error: claimErr } = await admin.from("self_post_domains")
      .update({ work_email: null, anonymised_at: now, status: "revoked", code_hash: null, code_expires_at: null, code_tries: 0, updated_at: now })
      .eq("user_id", userId).is("anonymised_at", null);
    check(claimErr, "claims");

    // 4. Reports.
    const { error: repErr } = await admin.from("self_post_reports")
      .update({ reporter_email: null, anonymised_at: now })
      .eq("reporter_user_id", userId).is("anonymised_at", null);
    check(repErr, "reports");

    // 5. Revisions: submitted by the account, or of its posts.
    const { data: mine, error: mineErr } = await admin.from("self_posts").select("id").eq("author_user_id", userId).limit(5000);
    check(mineErr, "own posts");
    const postIds = (mine ?? []).map((r: { id: string }) => r.id);
    const seen = new Set<string>();
    const batches: Array<Array<{ post_id: string; rev: number; fields: unknown }>> = [];
    const bySubmitter = await admin.from("self_post_revisions").select("post_id, rev, fields").eq("submitted_by", userId).is("anonymised_at", null).limit(5000);
    check(bySubmitter.error, "revisions");
    batches.push(bySubmitter.data ?? []);
    for (let i = 0; i < postIds.length; i += 200) {
      const r = await admin.from("self_post_revisions").select("post_id, rev, fields").in("post_id", postIds.slice(i, i + 200)).is("anonymised_at", null).limit(5000);
      check(r.error, "revisions");
      batches.push(r.data ?? []);
    }
    for (const rows of batches) {
      for (const r of rows) {
        const k = `${r.post_id}:${r.rev}`;
        if (seen.has(k)) continue;
        seen.add(k);
        const { error } = await admin.from("self_post_revisions")
          .update({ fields: redactFields(r.fields), anonymised_at: now })
          .eq("post_id", r.post_id).eq("rev", r.rev).is("anonymised_at", null);
        check(error, "redact");
      }
    }

    // 6. The record.
    const { error: evErr } = await admin.from("self_post_events").insert({ user_id: userId, actor: "system", action: "account_anonymised", note: `posts closed: ${postsClosed}; revisions redacted: ${seen.size}` });
    check(evErr, "event");

    // The board drops the closed roles now (best effort: its reconcile does it anyway).
    if (roles.length) {
      const env = opts.env ?? ((k: string) => Deno.env.get(k));
      const url = (env("SUPABASE_URL") ?? "").replace(/\/+$/, "");
      const key = env("SUPABASE_SERVICE_ROLE_KEY") ?? "";
      if (url && key) {
        try {
          const chainKey = (await sha256Hex(`${key}:board-chain`)).slice(0, 32);
          const r = await (opts.fetch ?? fetch)(`${url}/functions/v1/job-board`, {
            method: "POST",
            headers: { "content-type": "application/json", authorization: `Bearer ${key}`, apikey: key },
            body: JSON.stringify({ action: "self-post-sync", ids: roles.slice(0, 50), chainKey }),
            signal: AbortSignal.timeout(5_000),
          });
          await r.body?.cancel().catch(() => {});
        } catch { /* reconcile heals it */ }
      }
    }
    return { ok: true, postsClosed };
  } catch (e) {
    return { ok: false, postsClosed, error: e instanceof Error ? e.message : String(e) };
  }
}
