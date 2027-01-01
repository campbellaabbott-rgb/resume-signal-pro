/**
 * SAVED ON THIS DEVICE, NO ACCOUNT (growth round 4, 2026-12-28).
 *
 * A signed-out Save on the job board used to send the reader to /auth, and
 * most never came back (growth audit finding 2). The posting is kept in this
 * browser instead. Once the reader is signed in, they are ASKED whether to add
 * the kept postings to their application tracker (DeviceSavesPrompt): "Not
 * now" keeps them here. Only the postings whose tracker row was written (or
 * already existed) leave this list. A deliberate sign-out clears the list with
 * the other personal keys (AuthContext PERSONAL_LOCAL_KEYS).
 */
import { supabase } from "@/integrations/supabase/client";

export const DEVICE_SAVED_JOBS_KEY = "rb_saved_jobs_device";
export type DeviceSavedJob = { id: string; company: string; title: string; applyUrl: string; location: string };

/** Same-tab writers announce on this event; other tabs hear the storage event. */
const CHANGE_EVENT = "rb-device-saves-changed";

export function readDeviceSavedJobs(): DeviceSavedJob[] {
  try {
    const raw = JSON.parse(localStorage.getItem(DEVICE_SAVED_JOBS_KEY) ?? "[]");
    return Array.isArray(raw) ? raw.filter((j): j is DeviceSavedJob => !!j && typeof j.id === "string") : [];
  } catch { return []; }
}

export function writeDeviceSavedJobs(list: DeviceSavedJob[]): void {
  try {
    if (list.length) localStorage.setItem(DEVICE_SAVED_JOBS_KEY, JSON.stringify(list.slice(-200)));
    else localStorage.removeItem(DEVICE_SAVED_JOBS_KEY);
  } catch { /* blocked storage: saved for this visit only */ }
  try { window.dispatchEvent(new Event(CHANGE_EVENT)); } catch { /* no window */ }
}

export function addDeviceSavedJob(job: DeviceSavedJob): void {
  writeDeviceSavedJobs([...readDeviceSavedJobs().filter((j) => j.id !== job.id), job]);
}

export function removeDeviceSavedJob(id: string): void {
  writeDeviceSavedJobs(readDeviceSavedJobs().filter((j) => j.id !== id));
}

/** Calls `onChange` whenever the list changes, in this tab or another. Returns the unsubscribe. */
export function subscribeDeviceSavedJobs(onChange: () => void): () => void {
  const onStorage = (e: StorageEvent) => { if (e.key === null || e.key === DEVICE_SAVED_JOBS_KEY) onChange(); };
  window.addEventListener("storage", onStorage);
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(CHANGE_EVENT, onChange);
  };
}

type Inserter = (row: Record<string, unknown>) => PromiseLike<{ error: { code?: string } | null }>;
const insertApplication: Inserter = (row) =>
  (supabase as unknown as { from: (t: string) => { insert: Inserter } }).from("user_applications").insert(row);

/**
 * Writes each kept posting to the signed-in user's tracker, one awaited insert
 * at a time. A row that already exists (23505) counts as moved. Only the ids
 * that were written leave the device list; a failed one stays for next time.
 * Returns the ids now in the tracker.
 */
export async function moveDeviceSavesToTracker(userId: string, insert: Inserter = insertApplication): Promise<string[]> {
  const moved: string[] = [];
  for (const j of readDeviceSavedJobs()) {
    try {
      const { error } = await insert({
        user_id: userId, company: j.company, role: j.title, status: "saved",
        job_id: j.id, apply_url: j.applyUrl, location: j.location,
      });
      if (!error || error.code === "23505") moved.push(j.id);
    } catch { /* stays on the device */ }
  }
  if (moved.length) {
    const gone = new Set(moved);
    writeDeviceSavedJobs(readDeviceSavedJobs().filter((j) => !gone.has(j.id)));
  }
  return moved;
}
