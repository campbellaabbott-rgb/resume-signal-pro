/**
 * WHO MAY SEE THE POSTER PAGES, AND WHAT THEY SEE FIRST (round R5).
 *
 *   closed      the frontend switch is off (src/config/self-post.ts), the
 *               function is not deployed, or its own switch answers closed:
 *               "posting opens soon". With the switch off no call is made.
 *   loading     asking the function
 *   signedOut   open, but posting needs an account (design §2.2 step 1)
 *   error       the function answered something else; a retry can help
 *   ready       `me` arrived: the poster's identities and terms
 *
 * THE DEV DEMO. In a dev build only (import.meta.env.DEV, so the branch is
 * cut from production bundles) `localStorage["rb-self-post-demo"] = "1"`
 * swaps in an in-memory transport (demo-transport.ts) and a pretend session,
 * so every state of the pages can be seen and screenshotted before R2's
 * function exists. It never signs anyone in and never calls a server.
 */
import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { SELF_POST_OPEN, SELF_POST_PROJECTS_OPEN } from "@/config/self-post";
import { failureOf, selfPost, setSelfPostTransport, type MeAnswer, type SelfPostErrorCode, type StatusAnswer } from "@/lib/self-post/api";

export type AccessState =
  | { phase: "closed" }
  | { phase: "loading" }
  | { phase: "signedOut"; status: StatusAnswer }
  | { phase: "error"; code?: SelfPostErrorCode }
  | { phase: "ready"; status: StatusAnswer; me: MeAnswer };

const DEMO_KEY = "rb-self-post-demo";

/** True only in a dev build with the demo asked for. */
export function demoMode(): boolean {
  if (!import.meta.env.DEV) return false;
  try {
    return typeof localStorage !== "undefined" && localStorage.getItem(DEMO_KEY) === "1";
  } catch {
    return false;
  }
}

let demoReady: Promise<void> | null = null;
function ensureDemo(): Promise<void> {
  // The import sits inside the DEV test itself, so a production build drops
  // it and never emits the demo's chunk.
  if (import.meta.env.DEV && !demoReady) demoReady = import("@/lib/self-post/demo-transport").then((m) => setSelfPostTransport(m.demoTransport()));
  return demoReady ?? Promise.resolve();
}

/** The frontend switches, with the dev demo opening both. */
export function switches(): { open: boolean; projectsOpen: boolean } {
  if (demoMode()) return { open: true, projectsOpen: true };
  return { open: SELF_POST_OPEN, projectsOpen: SELF_POST_PROJECTS_OPEN };
}

export function useSelfPostAccess(): AccessState & { reload: () => void } {
  const { session, loading: authLoading } = useAuth();
  const demo = demoMode();
  const signedIn = demo || !!session;
  const [state, setState] = useState<AccessState>(() => (switches().open ? { phase: "loading" } : { phase: "closed" }));
  const [attempt, setAttempt] = useState(0);
  const reload = useCallback(() => setAttempt((n) => n + 1), []);

  useEffect(() => {
    if (!switches().open) { setState({ phase: "closed" }); return; }
    if (!demo && authLoading) { setState({ phase: "loading" }); return; }
    let cancelled = false;
    setState({ phase: "loading" });
    (async () => {
      if (demo) await ensureDemo();
      const st = await selfPost("status", {});
      if (cancelled) return;
      if (!st.ok) {
        const k = failureOf(st).kind;
        setState(k === "unavailable" || k === "closed" ? { phase: "closed" } : { phase: "error" });
        return;
      }
      if (!st.data.open) { setState({ phase: "closed" }); return; }
      if (!signedIn) { setState({ phase: "signedOut", status: st.data }); return; }
      const me = await selfPost("me", {});
      if (cancelled) return;
      if (me.ok) setState({ phase: "ready", status: st.data, me: me.data });
      else if (failureOf(me).kind === "signedOut") setState({ phase: "signedOut", status: st.data });
      else if (failureOf(me).kind === "unavailable" || failureOf(me).kind === "closed") setState({ phase: "closed" });
      else {
        // A refusal of the poster (paused account, blocked domain) is said as itself, never as "try again".
        const f = failureOf(me);
        setState(f.kind === "refused" ? { phase: "error", code: f.code } : { phase: "error" });
      }
    })();
    return () => { cancelled = true; };
  }, [attempt, authLoading, signedIn, demo]);

  return { ...state, reload };
}

/** Where a signed-out poster signs in and comes back to. */
export function signInHref(): string {
  const here = typeof window === "undefined" ? "/employer" : window.location.pathname + window.location.search;
  return `/auth?next=${encodeURIComponent(here)}`;
}
