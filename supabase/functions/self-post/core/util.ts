/** Small pure helpers for self-post R2: hashes, codes, keys, masks. Plain Web APIs only. */

const enc = new TextEncoder();
const hex = (buf: ArrayBuffer) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");

export async function sha256Hex(s: string): Promise<string> {
  return hex(await crypto.subtle.digest("SHA-256", enc.encode(s)));
}

/** HMAC-SHA-256 hex. A 6-digit code is hashed under the server's secret, so a leaked hash cannot be walked offline. */
export async function hmacHex(secret: string, s: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret || "self-post-no-secret"), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", key, enc.encode(s)));
}

/** Constant-time comparison of two hex strings. */
export function sameHex(a: string, b: string): boolean {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

/** Uniform random integer in [0, n), by rejection sampling. */
function randomBelow(n: number): number {
  const lim = Math.floor(0x1_0000_0000 / n) * n;
  const buf = new Uint32Array(1);
  for (;;) {
    crypto.getRandomValues(buf);
    if (buf[0] < lim) return buf[0] % n;
  }
}

/** A 6-digit code, uniformly drawn (leading zeros kept). */
export function sixDigitCode(): string {
  return Array.from({ length: 6 }, () => String(randomBelow(10))).join("");
}

/** Crockford base32, lower case, as R1's CHECK spells it (no i, l, o, u). */
const CROCKFORD = "0123456789abcdefghjkmnpqrstvwxyz";
export function postKey(): string {
  return Array.from({ length: 10 }, () => CROCKFORD[randomBelow(32)]).join("");
}

/** An individual's token: rb~u- and 8 base36 characters, never the person's name (design §12.1). */
export function individualToken(): string {
  const a = "0123456789abcdefghijklmnopqrstuvwxyz";
  return `rb~u-${Array.from({ length: 8 }, () => a[randomBelow(36)]).join("")}`;
}

/** The injective employer slug (review L1): '-' → '--', then '.' → '-'. acme-co.uk → rb~acme--co-uk. */
export function employerToken(domain: string): string {
  return `rb~${domain.toLowerCase().replace(/-/g, "--").replace(/\./g, "-")}`;
}

/** "j***@acme.com": the first character of the local part, then the domain. */
export function maskEmail(email: string): string {
  const at = email.lastIndexOf("@");
  if (at < 1) return "***";
  return `${email[0]}***${email.slice(at)}`;
}

export const DAY_MS = 86_400_000;
export const addDays = (iso: string, d: number) => new Date(Date.parse(iso) + d * DAY_MS).toISOString();
