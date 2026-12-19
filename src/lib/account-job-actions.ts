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
 *    search saved earlier under the same name has its alert switched on.
 *
 * Nothing here sends anything: the digest is the person's own opt-in mail.
 */
import { supabase } from "@/integrations/supabase/client";
import { writeWithDigestLocale } from "@/lib/saved-search-locale";
import { searchName, type JobSearchParams } from "@/lib/job-search-params";
import { invokeJobBoard } from "@/lib/invoke-job-board";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const table = (name: string) => (supabase as unknown as { from: (t: string) => any }).from(name);

export interface TrackerJob { id: string; company: string; title: string; applyUrl: string; location: string | null }
export type TrackerSaveResult = { ok: true; already: boolean; row: Record<string, unknown> | null } | { ok: false };

export async function saveJobToTracker(userId: string, job: TrackerJob): Promise<TrackerSaveResult> {
  let latestScan: { id: string; ats_score: number | null } | null = null;
  try {
    const { data: scans } = await table("user_scans")
      .select("id, ats_score, resume_text")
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

export type AlertSaveResult = "created" | "alertOn" | "failed";

export async function saveSearchWithAlert(
  userId: string,
  params: JobSearchParams,
  language: string | null | undefined,
  categoryLabel?: string,
): Promise<AlertSaveResult> {
  const name = searchName(params, categoryLabel);
  const searches = () => table("user_job_searches");
  let { error } = await writeWithDigestLocale(language, (lang) => searches().insert({
    user_id: userId, name, params, ...lang, digest_opt_in: true, digest_cadence: "daily",
  }));
  if (error && /digest_cadence/.test(error.message ?? "")) {
    ({ error } = await writeWithDigestLocale(language, (lang) => searches().insert({
      user_id: userId, name, params, ...lang, digest_opt_in: true,
    })));
  }
  if (!error) return "created";
  if (error.code !== "23505") return "failed";
  // Saved before under this name: the person just asked to be emailed, so the
  // alert goes on there, at the cadence an alert promises.
  let { error: upErr } = await writeWithDigestLocale(language, (lang) => searches()
    .update({ digest_opt_in: true, digest_cadence: "daily", ...lang })
    .eq("user_id", userId).eq("name", name));
  if (upErr && /digest_cadence/.test(upErr.message ?? "")) {
    ({ error: upErr } = await writeWithDigestLocale(language, (lang) => searches()
      .update({ digest_opt_in: true, ...lang })
      .eq("user_id", userId).eq("name", name)));
  }
  return upErr ? "failed" : "alertOn";
}
