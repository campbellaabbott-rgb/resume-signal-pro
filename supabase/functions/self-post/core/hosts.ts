/**
 * WHICH URL THE SELF-POST FETCHER MAY ASK FOR (self-post R2).
 *
 * net-guard.ts is a byte-identical copy of fetch-job-posting's fence (a guard
 * test diffs the two); it imports `checkFetchUrl` from "./hosts.ts", and this
 * file is that module for self-post. fetch-job-posting's version allows only a
 * list of ATS vendors; an employer's apply link may be on any host, so this one
 * allows any public https name, and the fence still holds every hop to public
 * addresses (before and after the request), a byte cap and a deadline.
 *
 * Refused here, before any lookup: anything but https, a userinfo part, a port
 * other than 443, an IP literal (A1 refuses those anyway; the fetcher never
 * dials an address the poster typed), a name with no dot, and the names that
 * only ever mean "this machine or its network" (localhost, *.local,
 * *.internal, *.localhost, *.home.arpa, *.lan, *.intranet, *.corp).
 */

export type UrlRefusal = "bad_url" | "not_https" | "unsupported_host";

const LOCAL_NAMES = /(^|\.)(localhost|local|internal|home\.arpa|lan|intranet|corp|localdomain|invalid|test|example|onion)$/;

/** True when the host is written as an address (IPv4 dotted, IPv6 bracketed, or the integer/hex forms URL() normalises). */
export function isIpLiteral(host: string): boolean {
  const h = host.toLowerCase();
  if (h.startsWith("[") || h.includes(":")) return true;
  return /^\d{1,3}(\.\d{1,3}){3}$/.test(h);
}

export function checkFetchUrl(u: URL): { ok: true; vendor: string } | { ok: false; reason: UrlRefusal } {
  if (u.protocol !== "https:") return { ok: false, reason: "not_https" };
  if (u.username || u.password) return { ok: false, reason: "bad_url" };
  if (u.port && u.port !== "443") return { ok: false, reason: "bad_url" };
  const host = u.hostname.toLowerCase().replace(/\.$/, "");
  if (!host || !host.includes(".") || isIpLiteral(host)) return { ok: false, reason: "unsupported_host" };
  if (LOCAL_NAMES.test(host)) return { ok: false, reason: "unsupported_host" };
  if (!/^[a-z0-9.-]+$/.test(host) || host.split(".").some((l) => !l || l.length > 63)) return { ok: false, reason: "unsupported_host" };
  return { ok: true, vendor: "any" };
}
