/**
 * WHO, ONCE THEY SAY. On sign-in the member's id joins every event, and an
 * identify event hands this visit's earlier signed-out events to them (the stitch in
 * analytics_ingest). A member created in the last ten minutes is a sign_up,
 * else a sign_in, with the provider they used; signing out is sign_out.
 * A yes in the banner sends consent_granted naming the tab's memory id, so
 * the cookieless events of this tab join the stored id.
 */
import { supabase } from "@/integrations/supabase/client";
import { CONSENT_EVENT } from "@/lib/consent";
import { getVisitorId } from "@/lib/track-transport";
import { adoptQueue, currentMember, forgetStoredQueue, setMember, track } from "./core";
import { analyticsBasis } from "@/lib/consent";

const NEW_ACCOUNT_MS = 10 * 60_000;
let off: Array<() => void> = [];

interface AuthUser { id: string; created_at?: string; app_metadata?: { provider?: string } }

export function noteAuth(event: string, user: AuthUser | null, token: string | null): void {
  try {
    const before = currentMember();
    setMember(user?.id ?? null, token);
    if (user && user.id !== before) {
      track("identify", { props: { via: event } });
      if (event === "SIGNED_IN") {
        const created = user.created_at ? Date.parse(user.created_at) : NaN;
        const isNew = Number.isFinite(created) && Date.now() - created < NEW_ACCOUNT_MS;
        track(isNew ? "sign_up" : "sign_in", { props: { method: user.app_metadata?.provider ?? null } });
      }
    } else if (!user && before && event === "SIGNED_OUT") {
      // Round 5: sign_out is recorded under the member who signed out (its
      // `mem`), with no token: by the time the auth client says SIGNED_OUT their
      // session is already ended on the server, so the token would not be
      // believed. It is sent unclaimed (no member stored, never stitched), and
      // it is the point the visit's stitch stops at. Their events still queued
      // are sent the same way, never under whoever signs in next.
      setMember(before, null);
      track("sign_out");
      setMember(null, null);
    } else if (user) {
      setMember(user.id, token);
    }
  } catch { /* never in the way */ }
}

export function installIdentity(): void {
  if (off.length) return;
  let tabId = getVisitorId();
  try {
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      noteAuth(event, (session?.user as AuthUser | undefined) ?? null, session?.access_token ?? null);
    });
    off.push(() => data.subscription.unsubscribe());
  } catch { /* no auth client */ }
  const onConsent = (e: Event) => {
    const choice = (e as CustomEvent<unknown>).detail;
    if (choice === "granted") {
      const stored = getVisitorId();
      adoptQueue(tabId, stored, analyticsBasis());
      track("consent_granted", { props: { from_visitor: tabId !== stored ? tabId : null, basis: analyticsBasis() } });
      tabId = stored;
    } else if (choice === "denied") {
      forgetStoredQueue();
      track("consent_denied");
      tabId = getVisitorId();
    }
  };
  window.addEventListener(CONSENT_EVENT, onConsent);
  off.push(() => window.removeEventListener(CONSENT_EVENT, onConsent));
}

export function uninstallIdentity(): void {
  for (const f of off) f();
  off = [];
}
