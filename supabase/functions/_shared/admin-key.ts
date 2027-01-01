import { clientAddressOr } from "./client-address.ts";

/** THE OWNER'S KEY, COMPARED IN CONSTANT TIME: an empty secret or value never
 * matches (an unset key locks its door), and the time never depends on how much
 * of a guess is right. */
export function keyMatches(presented: string, secret: string): boolean {
  if (!secret || !presented) return false;
  const a = new TextEncoder().encode(presented);
  const b = new TextEncoder().encode(secret);
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  return diff === 0;
}

/** Does this value open the owner's doors? ADMIN_API_KEY or ADMIN_DASHBOARD_PASSWORD,
 * read through `env` (create-checkout's rehearsal passes its own). */
export function adminKeyAcceptedWith(presented: string, env: (k: string) => string | undefined): boolean {
  return (
    keyMatches(presented, env("ADMIN_API_KEY") ?? "") ||
    keyMatches(presented, env("ADMIN_DASHBOARD_PASSWORD") ?? "")
  );
}

/** The same check on the function's own environment; every served handler calls it. */
export function adminKeyAccepted(presented: string): boolean {
  return adminKeyAcceptedWith(presented, (k) => Deno.env.get(k));
}

// THE LOCKOUT (owner yes 2026-12-27): 5 wrong tries from one address refuse it
// for 15 minutes, the right password included. Only the short password is
// guessable, so ADMIN_API_KEY skips the counter (a cron never locks itself out)
// and with no password set nothing is counted. Counter unreachable: the
// password fails CLOSED (503), a wrong value is a 401 anyway. The address is
// kept as a sha-256 hash. Callers: refusal first, then adminKeyAccepted.
export const ADMIN_LOCKED = "Too many wrong tries. Try again in 15 minutes.";

export async function adminKeyRefusal(
  h: Headers,
  presented: string,
  env: (k: string) => string | undefined = (k) => Deno.env.get(k),
): Promise<{ status: number; error: string } | null> {
  const pw = env("ADMIN_DASHBOARD_PASSWORD") ?? "";
  if (!presented || !pw || keyMatches(presented, env("ADMIN_API_KEY") ?? "")) return null;
  const ok = keyMatches(presented, pw);
  if (!ok && /^(eyJ|sb_)/.test(presented)) return null; // a platform bearer token, not a guess
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("rb-admin-lockout:" + clientAddressOr(h)));
  const sk = env("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  try {
    const r = await fetch(`${env("SUPABASE_URL")}/rest/v1/rpc/admin_key_attempt`, {
      method: "POST",
      headers: { apikey: sk, authorization: `Bearer ${sk}`, "content-type": "application/json" },
      body: JSON.stringify({ p_address_hash: [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join(""), p_ok: ok }),
    });
    if (!r.ok) throw new Error(`${r.status}`);
    return (await r.json()) === true ? { status: 429, error: ADMIN_LOCKED } : null;
  } catch {
    return ok ? { status: 503, error: "The lockout counter is down. Try again shortly." } : null;
  }
}
