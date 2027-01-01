/**
 * A WRITE THAT SURVIVES THE TAB CLOSING (review of accounts round 3).
 *
 * The tracker's waiting delete and a row's unsaved notes were sent on
 * `pagehide` through supabase-js. supabase-js awaits the session before it
 * calls fetch, so the request was not even started when a desktop browser
 * tore the page down, and nothing asked for `keepalive`, so a request that
 * had started could be cancelled with the page. A write sent from a leave
 * event goes here instead: fetch with `keepalive: true` straight to the
 * PostgREST endpoint, called in the same task as the event (no await before
 * fetch), with the access token the page already held. Row-level security is
 * the same as any other write: the token is the member's own.
 *
 * `null` means "could not send it this way" (no token yet, no project URL, no
 * fetch): the caller sends it through supabase-js as before.
 *
 * WHEN A HIDDEN PAGE COUNTS AS LEAVING (`hiddenMeansLeaving`). A phone that
 * switches app or locks fires `visibilitychange` to hidden and may never fire
 * `pagehide` (the browser is frozen or killed later), so on a touch-first
 * device hidden is the last reliable moment. On a desktop, hidden is a brief
 * tab switch: sending a waiting delete then ended its Undo window for nothing,
 * and `pagehide` does fire when the tab closes. So: coarse primary pointer →
 * hidden counts; anything else → only `pagehide`. A notes save is safe to send
 * early, so RowNotes saves on hidden everywhere; only the Undo window waits.
 */

let heldToken: string | null = null;

/** The page keeps the member's current access token here (cleared on sign-out and unmount). */
export function setLeaveToken(token: string | null): void {
  heldToken = token && token.trim() ? token : null;
}
export function leaveToken(): string | null {
  return heldToken;
}

/** A touch-first device, where hidden is the last event a page can count on. */
export function hiddenMeansLeaving(): boolean {
  try {
    return typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches;
  } catch { return false; }
}

export type LeaveResult = { data: Array<{ id?: unknown }> | null; error: { code?: string; message?: string } | null };

/** Read at call time (the client's own two values), so a test can set them. */
const projectUrl = (): string => String(import.meta.env.VITE_SUPABASE_URL ?? "");
const publishableKey = (): string => String(import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? "");

/**
 * DELETE or PATCH one row of `table` by id, with keepalive. fetch is called
 * before this function first awaits, so a caller inside pagehide has the
 * request on the wire before the event returns. Bodies stay far under the
 * 64 KiB keepalive limit (notes are at most 2,000 characters).
 */
export function writeOnLeave(table: string, id: string, method: "DELETE" | "PATCH", body?: Record<string, unknown>): Promise<LeaveResult> | null {
  const token = heldToken;
  const base = projectUrl().replace(/\/+$/, "");
  const key = publishableKey();
  if (!token || !base || !key || typeof fetch !== "function") return null;
  let sent: Promise<Response>;
  try {
    sent = fetch(`${base}/rest/v1/${encodeURIComponent(table)}?id=eq.${encodeURIComponent(id)}&select=id`, {
      method,
      keepalive: true,
      headers: {
        apikey: key,
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        Prefer: "return=representation",
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    return null;
  }
  return sent.then(async (res) => {
    let json: unknown = null;
    try { json = await res.json(); } catch { /* empty or not JSON */ }
    if (!res.ok) {
      const e = (json && typeof json === "object" ? json : {}) as { code?: string; message?: string };
      return { data: null, error: { code: e.code ?? String(res.status), message: e.message ?? res.statusText } };
    }
    return { data: Array.isArray(json) ? json as Array<{ id?: unknown }> : [], error: null };
  }, (e: unknown) => ({ data: null, error: { message: e instanceof Error ? e.message : "network" } }));
}

/**
 * POST one edge function with keepalive, as the tab closes (accounts round 4:
 * an email alert's stop waiting out its Undo). Same rules as writeOnLeave:
 * fetch before the first await, the member's own token, `null` when it cannot
 * be sent this way. Answers whether the function said 2xx.
 */
export function invokeOnLeave(fn: string, body: Record<string, unknown>): Promise<boolean> | null {
  const token = heldToken;
  const base = projectUrl().replace(/\/+$/, "");
  const key = publishableKey();
  if (!token || !base || !key || typeof fetch !== "function") return null;
  let sent: Promise<Response>;
  try {
    sent = fetch(`${base}/functions/v1/${encodeURIComponent(fn)}`, {
      method: "POST",
      keepalive: true,
      headers: { apikey: key, Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    return null;
  }
  return sent.then((res) => res.ok, () => false);
}
