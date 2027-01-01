/**
 * FOLLOW A COMPANY FROM /companies (round 11): the board's own two ways to
 * hear about an employer's new roles, reused, never a third.
 *
 *  - SIGNED IN: an employer watch, the row the company page's Watch button
 *    writes (Jobs.tsx watchCompany): a saved search {company, companies?} in
 *    user_job_searches, opted into the daily digest, named "New roles at
 *    <company>" in the reader's language.
 *  - SIGNED OUT: the no-account email alert (job-alerts subscribe, one
 *    confirmation link, then mail only on a day new roles appear), set to the
 *    employer's boards; the function keys it by address and sorted boards, so
 *    the same employer followed twice from this page is one alert. The
 *    company page's own box sends only its page's board, so for an employer
 *    with several boards the two keys differ until that page sends its whole
 *    scope (Jobs.tsx is held; companies-1231/r11/jobs-follow-dedup.patch).
 *
 * A HELD WATCH THAT MAILS NOTHING IS SWITCHED ON, not claimed. A watch saved
 * before the digest flag existed covers the boards but sends no email; the
 * click is the ask, so it is opted into the daily mail and reads "saved".
 *
 * NO SECOND WATCH FOR THE SAME BOARDS. The saved-search table is unique on
 * (user_id, name), and the name carries the company's display name, which can
 * differ between this page ("NVIDIA") and the company page ("NVIDIA
 * Corporation"). So before writing, the reader's own watches are read, and a
 * plain employer watch that already covers every one of these boards answers
 * "already following" with nothing written. A name clash over other boards
 * widens that watch to cover these too (the S10-157 rule the company page
 * follows), and writes nothing new; if that watch mails nothing, the same write
 * switches it on and the answer is "saved" (round 15).
 */
import { writeWithDigestLocale } from "@/lib/saved-search-locale";

export interface WatchParams { company: string; companies?: string[] }

/** The watch the company page writes for the same scope: its board, plus the group when there is one. */
export function followParams(row: { token: string; scope: string[] }): WatchParams {
  const scope = row.scope.filter((x) => typeof x === "string" && x !== "");
  return scope.length > 1 ? { company: row.token, companies: scope } : { company: row.token };
}

/** The boards a held plain employer watch covers, or null for any other saved search. */
export function watchBoards(held: unknown): Set<string> | null {
  if (!held || typeof held !== "object" || Array.isArray(held)) return null;
  const h = held as { company?: unknown; companies?: unknown };
  if (Object.keys(h).some((k) => k !== "company" && k !== "companies")) return null;
  const out = new Set<string>();
  if (typeof h.company === "string" && h.company) out.add(h.company);
  if (Array.isArray(h.companies)) for (const c of h.companies) if (typeof c === "string" && c) out.add(c);
  return out.size ? out : null;
}

/** True when some held watch already covers every one of `scope`'s boards. */
export function alreadyFollowing(held: ReadonlyArray<{ params?: unknown }>, scope: string[]): boolean {
  const want = scope.filter(Boolean);
  if (want.length === 0) return false;
  return held.some((r) => {
    const b = watchBoards(r.params);
    return !!b && want.every((x) => b.has(x));
  });
}

export type FollowOutcome = "saved" | "exists" | "failed";

// The table is not in the generated types (as on the company page).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = { from: (t: string) => any };

/** Writes (or finds) the signed-in reader's watch for these boards. */
export async function followSignedIn(db: Db, opts: { userId: string; name: string; row: { token: string; scope: string[] }; language: string }): Promise<FollowOutcome> {
  const params = followParams(opts.row);
  const scope = params.companies ?? [params.company];
  const table = () => db.from("user_job_searches");
  try {
    const { data: held, error: readErr } = await table().select("name, params, digest_opt_in").eq("user_id", opts.userId).limit(500);
    if (readErr) return "failed";
    const rows = (Array.isArray(held) ? held : []) as Array<{ name?: unknown; params?: unknown; digest_opt_in?: unknown }>;
    if (alreadyFollowing(rows.filter((r) => r.digest_opt_in === true), scope)) return "exists";
    const silent = rows.find((r) => typeof r.name === "string" && alreadyFollowing([r], scope));
    if (silent) {
      const on = (cadence: boolean) => table().update({ digest_opt_in: true, ...(cadence ? { digest_cadence: "daily" } : {}) }).eq("user_id", opts.userId).eq("name", silent.name);
      let { error: onErr } = (await on(true)) as { error?: { message?: string } | null };
      if (onErr && /digest_cadence/.test(onErr.message ?? "")) ({ error: onErr } = (await on(false)) as { error?: { message?: string } | null });
      return onErr ? "failed" : "saved";
    }
    const insert = (cadence: boolean) => writeWithDigestLocale(opts.language, (lang) => table().insert({
      user_id: opts.userId,
      name: opts.name,
      params,
      digest_opt_in: true,
      ...(cadence ? { digest_cadence: "daily" } : {}),
      ...lang,
    }));
    let { error } = (await insert(true)) as { error?: { code?: string; message?: string } | null };
    // A database before the cadence column saves the watch without it (the company page's guard).
    if (error && /digest_cadence/.test(error.message ?? "")) ({ error } = (await insert(false)) as { error?: { code?: string; message?: string } | null });
    if (error && error.code === "23505") {
      // A watch of this name over other boards: widen it to these too, never a second row.
      const same = rows.find((r) => r.name === opts.name);
      const boards = same ? watchBoards(same.params) : null;
      // A saved search of this name that is not a plain employer watch is left as it is, and nothing is claimed.
      if (!boards) return "failed";
      const before = boards.size;
      for (const x of scope) boards.add(x);
      const own = (same!.params as { company?: unknown }).company;
      const widened = boards.size > before ? { params: { ...(typeof own === "string" && own ? { company: own } : {}), companies: [...boards] } } : null;
      // That watch mailing nothing is switched on in the same write (round 15):
      // widened but left silent, "already following" promised mail that never came.
      if (same!.digest_opt_in === false) {
        const on = (cadence: boolean) => table().update({ ...(widened ?? {}), digest_opt_in: true, ...(cadence ? { digest_cadence: "daily" } : {}) }).eq("user_id", opts.userId).eq("name", opts.name);
        let { error: onErr } = (await on(true)) as { error?: { message?: string } | null };
        if (onErr && /digest_cadence/.test(onErr.message ?? "")) ({ error: onErr } = (await on(false)) as { error?: { message?: string } | null });
        return onErr ? "failed" : "saved";
      }
      if (widened) {
        const { error: upErr } = await table().update(widened).eq("user_id", opts.userId).eq("name", opts.name);
        if (upErr) return "failed";
      }
      return "exists";
    }
    return error ? "failed" : "saved";
  } catch {
    return "failed";
  }
}
