// DOES THIS VISITOR'S LAW ASK FOR A YES BEFORE WE COUNT? (owner 2026-12-27:
// the line is the law itself, not stricter.)
//
// Opt-in consent for non-essential analytics is the law in the EU/EEA (the
// ePrivacy Directive, art. 5(3), with the GDPR), the UK (PECR reg. 6) and
// Switzerland (revFADP practice) before an identifier is stored in the
// browser. Elsewhere the site records with a stored visitor id from the first
// page view and asks nothing (owner 2026-12-27: "log everything
// automatically, globally"); the data is never sold or shared. Where a yes is
// required the site still records, cookieless, until the reader chooses.
//
// THE PLATFORM NAMES NO COUNTRY (cf-ipcountry never reaches a function on this
// host), so the answer is read from two things, and EITHER one pointing at
// Europe, or either one unknown, means "a yes is required":
//   1. the address, by the regional registry that administers its block:
//      the IANA IPv4 /8 table and IPv6 /12 table. Only blocks administered by
//      ARIN (North America), APNIC (Asia-Pacific), LACNIC (Latin America) or
//      AFRINIC (Africa) count as "not Europe"; RIPE NCC's blocks (Europe, the
//      Middle East, Central Asia), the legacy and multi-registry /8s, and
//      anything unparsed are treated as Europe;
//   2. the browser's time zone (the page sends it): a European zone, or none,
//      requires a yes. This catches the European reader on a block that was
//      transferred out of RIPE's space, or on a non-European cloud or VPN.
// The error this design allows is the one the law tolerates least badly:
// asking a reader outside Europe for a yes they did not need to give.

/** IPv4 /8s administered by ARIN, APNIC, LACNIC or AFRINIC (IANA ipv4-address-space). */
const NON_EUROPE_V4_8 = new Set<number>([
  // APNIC
  1, 14, 27, 36, 39, 42, 43, 49, 58, 59, 60, 61, 101, 103, 106, 110, 111, 112, 113, 114, 115, 116, 117, 118, 119, 120,
  121, 122, 123, 124, 125, 126, 175, 180, 182, 183, 202, 203, 210, 211, 218, 219, 220, 221, 222, 223,
  // LACNIC
  177, 179, 181, 186, 187, 189, 190, 191, 200, 201,
  // AFRINIC
  41, 102, 105, 154, 196, 197,
  // ARIN (allocated by ARIN itself, not legacy multi-registry space)
  23, 24, 50, 63, 64, 65, 66, 67, 68, 69, 70, 71, 72, 73, 74, 75, 76, 96, 97, 98, 99, 100, 104, 107, 108, 173, 174,
  184, 198, 199, 204, 205, 206, 207, 208, 209, 216,
]);

/** IPv6 /12s: 2400 APNIC, 2600 ARIN, 2800 LACNIC, 2c00 AFRINIC. 2a00 (RIPE) and 2001: (shared) are not here. */
const NON_EUROPE_V6_12 = new Set<number>([0x240, 0x260, 0x280, 0x2c0]);

/** Time zones on the European side of the line: every Europe/*, and the Atlantic islands that are EU, EEA or UK. */
export function europeanZone(tz: string | null | undefined): boolean {
  if (!tz) return true;
  if (tz.startsWith("Europe/")) return true;
  return ["Atlantic/Reykjavik", "Atlantic/Canary", "Atlantic/Madeira", "Atlantic/Azores", "Atlantic/Faroe", "Atlantic/Faeroe",
    "Arctic/Longyearbyen", "Asia/Nicosia", "Asia/Famagusta", "WET", "CET", "MET", "EET", "GB", "Eire", "Iceland", "Portugal",
    "Poland", "UTC", "Etc/UTC", "GMT", "Etc/GMT", "Universal", "Zulu"].includes(tz);
}

export type AddressRegion = "non_europe" | "europe_or_unknown";

export function addressRegion(address: string): AddressRegion {
  const a = (address ?? "").trim();
  const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(a);
  if (v4) {
    const first = Number(v4[1]);
    if ([1, 2, 3, 4].some((i) => Number(v4[i]) > 255)) return "europe_or_unknown";
    // 100.64.0.0/10 is carrier-grade NAT: an address we cannot place.
    if (first === 100 && Number(v4[2]) >= 64 && Number(v4[2]) < 128) return "europe_or_unknown";
    return NON_EUROPE_V4_8.has(first) ? "non_europe" : "europe_or_unknown";
  }
  const mapped = /^::ffff:(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/i.exec(a);
  if (mapped) return addressRegion(mapped[1]);
  if (/^[0-9a-f:]+$/i.test(a) && a.includes(":")) {
    const head = a.split(":")[0];
    if (!head || head.length > 4) return "europe_or_unknown";
    const n = parseInt(head.padStart(4, "0"), 16);
    return NON_EUROPE_V6_12.has(n >> 4) ? "non_europe" : "europe_or_unknown";
  }
  return "europe_or_unknown";
}

export interface RegionAnswer { consentRequired: boolean; why: "address" | "timezone" | "neither" }

export function regionAnswer(address: string, timezone: string | null): RegionAnswer {
  if (addressRegion(address) !== "non_europe") return { consentRequired: true, why: "address" };
  if (europeanZone(timezone)) return { consentRequired: true, why: "timezone" };
  return { consentRequired: false, why: "neither" };
}
