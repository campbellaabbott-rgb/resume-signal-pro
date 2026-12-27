import { clientAddressOr } from "./client-address.ts";

/**
 * THE OWNER'S KEY, COMPARED IN CONSTANT TIME.
 *
 * One comparison for every function an operator key opens (admin-ops,
 * check-alerts): an EMPTY secret never matches anything, an empty header
 * included, so an unset ADMIN_API_KEY locks the door instead of opening it,
 * and the comparison takes the same time however many leading characters of
 * a guess are right.
 */
export function keyMatches(presented: string, secret: string): boolean {
  if (!secret || !presented) return false;
  const a = new TextEncoder().encode(presented);
  const b = new TextEncoder().encode(secret);
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  return diff === 0;
}

/**
 * DOES THIS VALUE OPEN THE OWNER'S DOORS, reading the secrets through `env`?
 *
 * Two secrets do: ADMIN_API_KEY, the key the dashboards have always asked for,
 * and ADMIN_DASHBOARD_PASSWORD, the owner's own password. Either one opens the
 * door and the other keeps working, so nothing that already holds the first
 * key is locked out. An empty value never matches, so a secret that was never
 * set locks its own door instead of opening it.
 *
 * The `env` getter is there for the callers that already take their
 * environment as an argument (create-checkout's owner rehearsal) instead of
 * reaching for Deno.env themselves.
 */
export function adminKeyAcceptedWith(presented: string, env: (k: string) => string | undefined): boolean {
  return (
    keyMatches(presented, env("ADMIN_API_KEY") ?? "") ||
    keyMatches(presented, env("ADMIN_DASHBOARD_PASSWORD") ?? "")
  );
}

/**
 * DOES THIS VALUE OPEN THE OWNER'S DOORS?
 *
 * The same check, reading the two secrets straight from the function's own
 * environment. This is the one every served handler calls.
 */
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
