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
