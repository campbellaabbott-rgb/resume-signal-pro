/**
 * THE MATCHING RÉSUMÉ AND ITS ROLE, READ BY A CARD ITSELF (account, 2026-12-24).
 *
 * Companies you follow counted "open jobs in your role" with the title Jobs for
 * you read from the résumé, handed up to the page and down again. The account
 * page mounts its views lazily, so a person who landed on Applications (or
 * #companies) saw every open job at the employer, and opening Today later
 * changed the title and re-ran two board reads per followed company. The
 * replacements for a closed application searched the whole world, unscored.
 *
 * Both cards now read the same two things themselves, once per tab:
 *
 *  - the matching résumé, in the page's own order: the pasted text, then the
 *    pinned scan's text, then the newest scan that holds its text (the order
 *    send-search-digest scores the daily email against);
 *  - what job-fit's fit-terms reads from it (the occupation, the place, the
 *    city, the years): the very call Jobs for you makes, so the role is the
 *    same string Jobs for you later reports and nothing is read twice.
 *
 * A read that fails is not cached, so the next card to ask tries again.
 */
import { supabase } from "@/integrations/supabase/client";
import { readResumeRole } from "@/lib/market-sample";
import { resumeFingerprint } from "@/lib/gap-report";
import type { CardPlace, Metro } from "@/lib/card-place";

export const RESUME_MIN_CHARS = 100;
const RESUME_TTL_MS = 10 * 60 * 1000;

type Db = { from: (t: string) => any }; // eslint-disable-line @typescript-eslint/no-explicit-any
const db = () => supabase as unknown as Db;

const resumeCache = new Map<string, { at: number; p: Promise<string | null> }>();

const textOf = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

async function readOnce(userId: string): Promise<string | null> {
  const { data: prof, error } = await db().from("user_profiles").select("matching_scan_id, matching_resume_text").eq("user_id", userId).maybeSingle();
  if (error) throw error;
  const pasted = textOf((prof as { matching_resume_text?: unknown } | null)?.matching_resume_text);
  if (pasted.length >= RESUME_MIN_CHARS) return pasted;
  const pin = (prof as { matching_scan_id?: unknown } | null)?.matching_scan_id;
  if (typeof pin === "string" && pin) {
    const { data: scan } = await db().from("user_scans").select("resume_text").eq("id", pin).eq("user_id", userId).maybeSingle();
    const pinned = textOf((scan as { resume_text?: unknown } | null)?.resume_text);
    if (pinned.length >= RESUME_MIN_CHARS) return pinned;
  }
  const { data: rows, error: scansErr } = await db().from("user_scans").select("resume_text").eq("user_id", userId)
    .not("resume_text", "is", null).order("created_at", { ascending: false }).limit(1);
  if (scansErr) throw scansErr;
  const latest = textOf((rows as Array<{ resume_text?: unknown }> | null)?.[0]?.resume_text);
  return latest.length >= RESUME_MIN_CHARS ? latest : null;
}

/** The account's matching résumé text (null when it has none); one read per account per ten minutes. */
export function readMatchingResume(userId: string): Promise<string | null> {
  const hit = resumeCache.get(userId);
  if (hit && Date.now() - hit.at < RESUME_TTL_MS) return hit.p;
  const p = readOnce(userId).catch((e) => { resumeCache.delete(userId); throw e; });
  resumeCache.set(userId, { at: Date.now(), p });
  return p;
}

/** The signed-in account's id, or null. */
export async function sessionUserId(): Promise<string | null> {
  try {
    const { data } = await supabase.auth.getSession();
    return data?.session?.user?.id ?? null;
  } catch { return null; }
}

export interface ResumeRoleRead { role: string; place: CardPlace | null; metro: Metro | null; years: number | null }
const roleCache = new Map<string, Promise<ResumeRoleRead>>();
const ROLE_KEY = (text: string) => `rb:resume-role:${resumeFingerprint(text)}`;

/** What fit-terms reads from this résumé: one call per résumé per tab, kept in sessionStorage. */
export function readRoleOf(text: string): Promise<ResumeRoleRead> {
  const t = text.trim();
  if (t.length < RESUME_MIN_CHARS) return Promise.resolve({ role: "", place: null, metro: null, years: null });
  const key = ROLE_KEY(t);
  const held = roleCache.get(key);
  if (held) return held;
  try {
    const raw = sessionStorage.getItem(key);
    if (raw) {
      const v = JSON.parse(raw) as ResumeRoleRead;
      if (v && typeof v.role === "string") { const p = Promise.resolve(v); roleCache.set(key, p); return p; }
    }
  } catch { /* blocked or bad JSON */ }
  const p = readResumeRole(t).then((r) => {
    const out: ResumeRoleRead = { role: r.role ?? "", place: r.place ?? null, metro: r.metro ?? null, years: r.years ?? null };
    // An empty read may be a failed call (readResumeRole swallows errors): not kept.
    if (out.role) { try { sessionStorage.setItem(key, JSON.stringify(out)); } catch { /* full */ } }
    else roleCache.delete(key);
    return out;
  });
  roleCache.set(key, p);
  return p;
}

/** For tests: forget every read. */
export function resetAccountResumeReads(): void {
  resumeCache.clear();
  roleCache.clear();
}
