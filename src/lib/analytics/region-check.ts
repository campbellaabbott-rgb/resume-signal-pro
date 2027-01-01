/**
 * ASK ONCE A TAB WHETHER THIS VISITOR'S LAW WANTS A YES (src/lib/consent.ts).
 * track-event answers from the address and the time zone sent here
 * (supabase/functions/track-event/region.ts). No answer inside TIMEOUT_MS, a
 * failed call or an unreadable answer is "required": cookieless, still recorded.
 */
import { consentRegion, setConsentRegion } from "@/lib/consent";

const SUPA_URL = import.meta.env.VITE_SUPABASE_URL as string;
const SUPA_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string;
export const REGION_TIMEOUT_MS = 3_000;

let pending: Promise<void> | null = null;

export function resolveRegion(fetchImpl: typeof fetch = (input, init) => fetch(input, init)): Promise<void> {
  if (consentRegion() !== "unknown") return Promise.resolve();
  if (pending) return pending;
  pending = (async () => {
    let tz = "";
    try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone ?? ""; } catch { tz = ""; }
    const ctl = typeof AbortController === "function" ? new AbortController() : null;
    const timer = setTimeout(() => ctl?.abort(), REGION_TIMEOUT_MS);
    try {
      const r = await fetchImpl(`${SUPA_URL}/functions/v1/track-event?region=1&tz=${encodeURIComponent(tz)}`, {
        method: "GET",
        headers: { apikey: SUPA_KEY, Authorization: `Bearer ${SUPA_KEY}` },
        signal: ctl?.signal,
      });
      const j = r.ok ? ((await r.json()) as { consentRequired?: unknown }) : null;
      setConsentRegion(j && j.consentRequired === false ? "automatic" : "required");
    } catch {
      setConsentRegion("required");
    } finally {
      clearTimeout(timer);
      pending = null;
    }
  })();
  return pending;
}

export function __resetRegionCheckForTests(): void {
  pending = null;
}
