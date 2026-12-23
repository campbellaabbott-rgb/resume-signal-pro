/**
 * THE BOARD'S TWO WRITES, CALLABLE FROM THE ACCOUNT PAGE (2026-12-19).
 *
 * "Save to tracker" and "Email me new matches like these" on /account write
 * exactly what the board writes for the same clicks (src/pages/Jobs.tsx
 * saveJob and saveSearch with alert), so a row saved from either place is the
 * same row:
 *
 *  - a tracker save is a user_applications row, status "saved", with the
 *    posting's id, link and place and the latest scan as the version sent; a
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
import { supabase } from "@/integrations/supabase/client";
import { writeWithDigestLocale } from "@/lib/saved-search-locale";
import { searchName, searchToQuery, type JobSearchParams } from "@/lib/job-search-params";
import { invokeJobBoard } from "@/lib/invoke-job-board";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const table = (name: string) => (supabase as unknown as { from: (t: string) => any }).from(name);

export interface TrackerJob { id: string; company: string; title: string; applyUrl: string; location: string | null }
export type TrackerSaveResult = { ok: true; already: boolean; row: Record<string, unknown> | null } | { ok: false };

export async function saveJobToTracker(userId: string, job: TrackerJob): Promise<TrackerSaveResult> {
  let latestScan: { id: string; ats_score: number | null } | null = null;
  try {
    // Only what the row carries: the résumé text is not read for a save.
    const { data: scans } = await table("user_scans")
      .select("id, ats_score")
      .order("created_at", { ascending: false })
      .limit(1);
    latestScan = (scans as Array<{ id: string; ats_score: number | null }> | null)?.[0] ?? null;
  } catch { /* fine without */ }
  const row = {
    user_id: userId,
    company: job.company,
    role: job.title,
    status: "saved",
    job_id: job.id,
    apply_url: job.applyUrl,
    location: job.location,
    scan_id: latestScan?.id ?? null,
    scan_score: latestScan?.ats_score ?? null,
  };
  const { data, error } = await table("user_applications").insert(row).select().maybeSingle();
  if (error) return error.code === "23505" ? { ok: true, already: true, row: null } : { ok: false };
  return { ok: true, already: false, row: (data as Record<string, unknown> | null) ?? null };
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
    const { data: fit } = await supabase.functions.invoke("application-fit", { body: { jobPosting: description, resumeText } });
    if ((fit as { success?: boolean } | null)?.success) {
      const { pct, missing } = (fit as { data: { pct: number | null; missing: string[] } }).data;
      await table("user_applications").update({ fit_pct: pct, fit_missing: missing }).eq("user_id", userId).eq("job_id", jobId);
      out.fit_pct = pct;
      out.fit_missing = missing;
    }
  } catch { /* a bonus, never an error */ }
  return out;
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
