/**
 * THE BOARD'S TWO WRITES, CALLABLE FROM THE ACCOUNT PAGE (2026-12-19).
 *
 * "Save to tracker" and "Email me new matches like these" on /account write
 * exactly what the board writes for the same clicks (src/pages/Jobs.tsx
 * saveJob and saveSearch with alert), so a row saved from either place is the
 * same row:
 *
 *  - a tracker save is a user_applications row, status "saved", with the
 *    posting's id, link and place and the matching résumé as the version sent; a
 *    23505 (the posting is already tracked) is "already saved", not a failure;
 *  - an alert is a user_job_searches row named by searchName, its digest on at
 *    the daily cadence, written with the page's language (writeWithDigestLocale);
 *    a database without the cadence column takes the opt-in alone, and a
 *    search saved earlier under the same name has its alert switched on;
 *  - A NAME IS NOT A SEARCH (the board's NB-4 / BOARD-05 rule, debug
 *    2026-12-19): a row holding that name for DIFFERENT filters is another
 *    search and is left alone. This search goes beside it under "name (2)"…
 *    "name (9)", or onto the numbered row that already holds it, as the
 *    board's own save does. It used to switch on the other search's mail.
 *
 * A successful alert says so to the page (SEARCHES_CHANGED_EVENT), so the
 * Saved searches card the toast points to shows the row without a reload.
 *
 * Nothing here sends anything: the digest is the person's own opt-in mail.
 */
import { track } from "@/lib/analytics/core";
import { supabase } from "@/integrations/supabase/client";
import { writeWithDigestLocale } from "@/lib/saved-search-locale";
import { searchName, searchToQuery, type JobSearchParams } from "@/lib/job-search-params";
import { invokeJobBoard } from "@/lib/invoke-job-board";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const table = (name: string) => (supabase as unknown as { from: (t: string) => any }).from(name);

export interface TrackerJob { id: string; company: string; title: string; applyUrl: string; location: string | null }
export type TrackerSaveResult = { ok: true; already: boolean; row: Record<string, unknown> | null } | { ok: false };

/** A scan as "version sent" stamps it on a row. */
export interface SentVersion { id: string; ats_score: number | null }

/**
 * THE VERSION SENT IS THE MATCHING RÉSUMÉ (acct 2026-12-24). A row is stamped
 * with the résumé the account matches with, in the page's own order: pasted
 * text (no scan, so no version), then the pinned scan, then the newest scan
 * holding its text, then the newest scan. It stamped the newest scan, which
 * for a pasted or pinned résumé is a document that was never sent, and
 * "Which résumé gets interviews" learnt from it.
 */
export function matchingVersion<S extends { id: string; resume_text?: string | null }>(
  matching: { scanId: string | null; text: string | null },
  scans: readonly S[],
  pinned?: S | null,
): S | null {
  if (matching.text) return null;
  if (matching.scanId) return scans.find((s) => s.id === matching.scanId) ?? (pinned?.id === matching.scanId ? pinned : null) ?? null;
  return scans.find((s) => s.resume_text) ?? scans[0] ?? null;
}

/** The account's matching version, read for a save made away from the page's own state. */
async function readMatchingVersion(userId: string): Promise<SentVersion | null> {
  let p: { matching_scan_id?: string | null; matching_resume_text?: string | null } | null = null;
  try {
    const { data: prof } = await table("user_profiles").select("matching_scan_id, matching_resume_text").eq("user_id", userId).maybeSingle();
    p = prof as typeof p;
  } catch { /* unread: the default order */ }
  if (p?.matching_resume_text) return null;
  if (p?.matching_scan_id) {
    const { data } = await table("user_scans").select("id, ats_score").eq("id", p.matching_scan_id).maybeSingle();
    return (data as SentVersion | null) ?? null;
  }
  try {
    const { data: withText } = await table("user_scans").select("id, ats_score")
      .not("resume_text", "is", null).order("created_at", { ascending: false }).limit(1);
    const first = (withText as SentVersion[] | null)?.[0];
    if (first) return first;
  } catch { /* the newest scan, below */ }
  const { data: scans } = await table("user_scans").select("id, ats_score").order("created_at", { ascending: false }).limit(1);
  return (scans as SentVersion[] | null)?.[0] ?? null;
}

/**
 * `applied` (acct round 7, U3): a job the person says they applied to from a
 * posting they opened here goes in as Applied on the day given (the reader's
 * own calendar day, as user_applications.applied_at holds it).
 */
export async function saveJobToTracker(userId: string, job: TrackerJob, applied?: { appliedAt: string }): Promise<TrackerSaveResult> {
  let latestScan: SentVersion | null = null;
  // Only what the row carries: the résumé text decides nothing but which version it is.
  try { latestScan = await readMatchingVersion(userId); } catch { /* fine without */ }
  const row = {
    user_id: userId,
    company: job.company,
    role: job.title,
    status: applied ? "applied" : "saved",
    ...(applied ? { applied_at: applied.appliedAt } : {}),
    job_id: job.id,
    apply_url: job.applyUrl,
    location: job.location,
    scan_id: latestScan?.id ?? null,
    scan_score: latestScan?.ats_score ?? null,
  };
  const { data, error } = await table("user_applications").insert(row).select().maybeSingle();
  if (error) return error.code === "23505" ? { ok: true, already: true, row: null } : { ok: false };
  track(applied ? "applied_marked" : "job_saved", { tk: "job", tid: job.id, props: { company: job.company.slice(0, 120), stage: row.status } });
  return { ok: true, already: false, row: (data as Record<string, unknown> | null) ?? null };
}

/**
 * "YES, I APPLIED" FOR A JOB ALREADY TRACKED BUT NOT ON THE PAGE (acct round 7,
 * U3): the Saved row of this account (by its row id, else by the board id)
 * moves to Applied on the day given. A row already past Saved is left as it is.
 *
 * READ BACK (acct round 8): the update returns the rows it changed. None
 * changed is not "done": the row is read to tell "already past Saved" from
 * "gone" (deleted while away) from a write that was refused.
 */
export type MarkAppliedResult = "applied" | "already" | "gone" | "failed";
export async function markTrackedJobApplied(
  userId: string,
  match: { rowId?: string | null; jobId?: string | null },
  appliedAt: string,
): Promise<MarkAppliedResult> {
  const col = match.rowId ? "id" : "job_id";
  const val = match.rowId || match.jobId;
  if (!val) return "failed";
  try {
    const { data, error } = await table("user_applications")
      .update({ status: "applied", applied_at: appliedAt, status_changed_at: new Date().toISOString() })
      .eq("user_id", userId).eq(col, val).eq("status", "saved").select("id");
    if (error) return "failed";
    if (Array.isArray(data) && data.length > 0) {
      track("tracker_stage", { tk: "job", tid: match.jobId ?? null, props: { from: "saved", to: "applied", row: match.rowId ?? null } });
      return "applied";
    }
    const { data: now, error: readError } = await table("user_applications")
      .select("id,status").eq("user_id", userId).eq(col, val).limit(1);
    if (readError || !Array.isArray(now)) return "failed";
    if (now.length === 0) return "gone";
    // Still Saved after the update: the write was refused without an error.
    return (now[0] as { status?: string }).status === "saved" ? "failed" : "already";
  } catch { return "failed"; }
}

/**
 * UNDO A SAVE (acct round 5, X6): the row a save just made, deleted by its id
 * and only if it is still a Saved row of this account, so an Undo pressed
 * after the person moved it on never deletes an application. "deleted" when
 * the row is gone; "moved" when nothing was deleted (no longer Saved, or gone).
 */
export async function undoTrackerSave(userId: string, rowId: string): Promise<"deleted" | "moved" | "failed"> {
  try {
    const { data, error } = await table("user_applications").delete().eq("id", rowId).eq("user_id", userId).eq("status", "saved").select("id");
    if (error) return "failed";
    // Nothing deleted: the row moved on from Saved (or is already gone), so it stays as it is.
    const deleted = Array.isArray(data) && data.length > 0;
    if (deleted) track("job_unsaved", { props: { row: rowId } });
    return deleted ? "deleted" : "moved";
  } catch { return "failed"; }
}

/**
 * The board's best-effort follow-on to a save: the posting's description onto
 * the row, then the deterministic fit check against the résumé matching uses,
 * so the tracker's fit is one click less. Every failure is silent: the save
 * already landed. Returns what was written, for the page to show.
 */
export async function enrichTrackedJob(
  userId: string,
  jobId: string,
  resumeText: string | null,
): Promise<{ job_posting?: string; fit_pct?: number | null; fit_missing?: string[] }> {
  const out: { job_posting?: string; fit_pct?: number | null; fit_missing?: string[] } = {};
  try {
    const { data: res } = await invokeJobBoard({ body: { action: "detail", id: jobId } });
    const description = (res as { description?: string } | null)?.description;
    if (!description) return out;
    out.job_posting = description.slice(0, 20000);
    await table("user_applications").update({ job_posting: out.job_posting }).eq("user_id", userId).eq("job_id", jobId);
    if (!resumeText) return out;
    const fit = await scoreFit(description, resumeText, jobId);
    if (fit) {
      await table("user_applications").update({ fit_pct: fit.pct, fit_missing: fit.missing }).eq("user_id", userId).eq("job_id", jobId);
      out.fit_pct = fit.pct;
      out.fit_missing = fit.missing;
    }
  } catch { /* a bonus, never an error */ }
  return out;
}

/**
 * The deterministic fit check (application-fit), or null when it did not
 * answer. With the board posting's id the posting's stated minimum years
 * count, as on the board's own badge (T13).
 */
async function scoreFit(posting: string, resumeText: string, jobId?: string | null): Promise<{ pct: number | null; missing: string[] } | null> {
  const { data: fit } = await supabase.functions.invoke("application-fit", { body: { jobPosting: posting, resumeText, ...(jobId ? { jobId } : {}) } });
  if (!(fit as { success?: boolean } | null)?.success) return null;
  const { pct, missing } = (fit as { data: { pct: number | null; missing: string[] } }).data;
  return { pct, missing: Array.isArray(missing) ? missing : [] };
}

/**
 * The same fit, for a row added by its link (acct 2026-12-24): keyed by the
 * row's id, since a pasted link need not be a board posting. Silent on any
 * failure; null when nothing was stored.
 */
export async function fitTrackedRow(
  rowId: string,
  posting: string,
  resumeText: string | null,
  jobId?: string | null,
): Promise<{ fit_pct: number | null; fit_missing: string[] } | null> {
  if (!resumeText || posting.trim().length < 100) return null;
  try {
    const fit = await scoreFit(posting, resumeText, jobId);
    if (!fit) return null;
    const res = await table("user_applications").update({ fit_pct: fit.pct, fit_missing: fit.missing }).eq("id", rowId).select("id");
    if (res?.error || (Array.isArray(res?.data) && res.data.length === 0)) return null;
    return { fit_pct: fit.pct, fit_missing: fit.missing };
  } catch { return null; }
}

/**
 * "full": the account holds its 100 saved searches (owner_row_cap refuses the
 * insert with Postgres 54000), said as that, never as "try again".
 */
export type AlertSaveResult = "created" | "alertOn" | "failed" | "full";
/** The most saved searches one account holds (owner_row_cap on user_job_searches). */
export const SAVED_SEARCH_LIMIT = 100;
/** The server's refusal past a row cap. */
export const isRowCapRefusal = (e: unknown) => (e as { code?: string } | null | undefined)?.code === "54000";

/** Said on window when a saved search was added or its alert switched on. */
export const SEARCHES_CHANGED_EVENT = "rb:saved-searches-changed";
const announce = () => {
  try { window.dispatchEvent(new CustomEvent(SEARCHES_CHANGED_EVENT)); } catch { /* no window */ }
};

export async function saveSearchWithAlert(
  userId: string,
  params: JobSearchParams,
  language: string | null | undefined,
  categoryLabel?: string,
): Promise<AlertSaveResult> {
  const out = await saveSearchWithAlertQuiet(userId, params, language, categoryLabel);
  if (out === "created" || out === "alertOn") announce();
  track(out === "created" ? "saved_search_created" : out === "alertOn" ? "alert_created" : "alert_not_created", {
    props: { result: out, params: params as unknown as Record<string, unknown> },
  });
  return out;
}

async function saveSearchWithAlertQuiet(
  userId: string,
  params: JobSearchParams,
  language: string | null | undefined,
  categoryLabel?: string,
): Promise<AlertSaveResult> {
  const base = searchName(params, categoryLabel);
  const searches = () => table("user_job_searches");
  const insertAs = async (name: string) => {
    let { error } = await writeWithDigestLocale(language, (lang) => searches().insert({
      user_id: userId, name, params, ...lang, digest_opt_in: true, digest_cadence: "daily",
    }));
    if (error && /digest_cadence/.test(error.message ?? "")) {
      ({ error } = await writeWithDigestLocale(language, (lang) => searches().insert({
        user_id: userId, name, params, ...lang, digest_opt_in: true,
      })));
    }
    return error as { code?: string; message?: string } | null | undefined;
  };
  // Saved before under this name: the person just asked to be emailed, so the
  // alert goes on there, at the cadence an alert promises.
  const alertOn = async (name: string): Promise<AlertSaveResult> => {
    let { error: upErr } = await writeWithDigestLocale(language, (lang) => searches()
      .update({ digest_opt_in: true, digest_cadence: "daily", ...lang })
      .eq("user_id", userId).eq("name", name));
    if (upErr && /digest_cadence/.test(upErr.message ?? "")) {
      ({ error: upErr } = await writeWithDigestLocale(language, (lang) => searches()
        .update({ digest_opt_in: true, ...lang })
        .eq("user_id", userId).eq("name", name)));
    }
    return upErr ? "failed" : "alertOn";
  };
  /** The filters saved under `name`; undefined when nothing is there or it cannot be read. */
  const heldAt = async (name: string): Promise<JobSearchParams | undefined> => {
    try {
      const { data } = await searches().select("params").eq("user_id", userId).eq("name", name).maybeSingle();
      const p = (data as { params?: unknown } | null)?.params;
      return p && typeof p === "object" ? (p as JobSearchParams) : undefined;
    } catch { return undefined; }
  };

  let error = await insertAs(base);
  if (!error) return "created";
  if (isRowCapRefusal(error)) return "full";
  if (error.code !== "23505") return "failed";
  const thisSearch = searchToQuery(params);
  const held = await heldAt(base);
  // Unreadable, or this very search: its row takes the alert.
  if (!held || searchToQuery(held) === thisSearch) return alertOn(base);
  // Another search holds the name: never its mail. A numbered name that holds
  // this search is this search's row; a free one takes the insert.
  for (let n = 2; n <= 9; n++) {
    const numbered = `${base} (${n})`;
    const row = await heldAt(numbered);
    if (row) {
      if (searchToQuery(row) === thisSearch) return alertOn(numbered);
      continue;
    }
    error = await insertAs(numbered);
    if (!error) return "created";
    if (isRowCapRefusal(error)) return "full";
    if (error.code !== "23505") return "failed";
  }
  return "failed";
}
