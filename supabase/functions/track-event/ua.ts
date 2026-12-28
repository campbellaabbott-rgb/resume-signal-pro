// What the request itself says about the device: class, browser, system, and
// whether it is a robot. Read from the User-Agent header the browser sends
// with every request, plus two hints the page reports (navigator.webdriver and
// a headless user agent). Pure, so the tests drive it with literal strings.

export type DeviceClass = "mobile" | "tablet" | "desktop" | "bot" | "other";

/** Crawlers, previewers, monitors, scripted clients and automation frameworks. */
export const BOT_UA =
  /bot\b|bot\/|crawl|spider|slurp|scrap|headless|lighthouse|pagespeed|puppeteer|playwright|selenium|phantom|electron\/.*headless|curl\/|wget\/|python-requests|python-urllib|aiohttp|httpx|axios\/|node-fetch|undici|go-http-client|java\/|okhttp|libwww|preview|facebookexternalhit|embedly|bingpreview|ahrefs|semrush|mj12|dotbot|petalbot|bytespider|gptbot|chatgpt-user|oai-searchbot|claudebot|claude-web|anthropic-ai|perplexity|ccbot|applebot|yandex|baiduspider|duckduckbot|uptime|pingdom|statuscake|datadog|newrelic/i;

export interface BotVerdict { isBot: boolean; reason: string | null }

export function botVerdict(ua: string, hints: { webdriver?: unknown; headless?: unknown } = {}): BotVerdict {
  const u = (ua ?? "").trim();
  if (!u) return { isBot: true, reason: "no_user_agent" };
  const m = BOT_UA.exec(u);
  if (m) return { isBot: true, reason: `ua:${m[0].toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 30)}` };
  if (hints.webdriver === true) return { isBot: true, reason: "webdriver" };
  if (hints.headless === true) return { isBot: true, reason: "headless" };
  return { isBot: false, reason: null };
}

export function deviceOf(ua: string, isBot: boolean): DeviceClass {
  if (isBot) return "bot";
  const u = ua ?? "";
  if (/ipad|tablet|kindle|silk|playbook|(android(?!.*mobile))/i.test(u)) return "tablet";
  if (/mobi|iphone|ipod|android|blackberry|opera mini|iemobile|windows phone/i.test(u)) return "mobile";
  if (/windows|macintosh|mac os x|linux|cros|x11/i.test(u)) return "desktop";
  return "other";
}

export function browserOf(ua: string): string {
  const u = ua ?? "";
  if (/edg(e|a|ios)?\//i.test(u)) return "Edge";
  if (/opr\/|opera/i.test(u)) return "Opera";
  if (/samsungbrowser/i.test(u)) return "Samsung";
  if (/firefox|fxios/i.test(u)) return "Firefox";
  if (/chrome|crios|chromium/i.test(u)) return "Chrome";
  if (/safari/i.test(u)) return "Safari";
  return "Other";
}

export function osOf(ua: string): string {
  const u = ua ?? "";
  if (/iphone|ipad|ipod|ios/i.test(u)) return "iOS";
  if (/android/i.test(u)) return "Android";
  if (/windows/i.test(u)) return "Windows";
  if (/cros/i.test(u)) return "ChromeOS";
  if (/mac os x|macintosh/i.test(u)) return "macOS";
  if (/linux|x11/i.test(u)) return "Linux";
  return "Other";
}

/**
 * The country: a platform geo header when one arrives (on this host it
 * usually does not), else the country the browser's time zone names. A time
 * zone is a hint, not a location; the dashboard says so.
 */
const TZ_COUNTRY: Readonly<Record<string, string>> = {
  "America/New_York": "US", "America/Chicago": "US", "America/Denver": "US", "America/Los_Angeles": "US",
  "America/Phoenix": "US", "America/Anchorage": "US", "Pacific/Honolulu": "US", "America/Detroit": "US",
  "America/Indiana/Indianapolis": "US", "America/Boise": "US", "America/Toronto": "CA", "America/Vancouver": "CA",
  "America/Edmonton": "CA", "America/Winnipeg": "CA", "America/Halifax": "CA", "America/Mexico_City": "MX",
  "America/Sao_Paulo": "BR", "America/Argentina/Buenos_Aires": "AR", "America/Bogota": "CO", "America/Lima": "PE",
  "America/Santiago": "CL", "Europe/London": "GB", "Europe/Dublin": "IE", "Europe/Paris": "FR", "Europe/Berlin": "DE",
  "Europe/Madrid": "ES", "Europe/Lisbon": "PT", "Europe/Rome": "IT", "Europe/Amsterdam": "NL", "Europe/Brussels": "BE",
  "Europe/Zurich": "CH", "Europe/Vienna": "AT", "Europe/Stockholm": "SE", "Europe/Oslo": "NO", "Europe/Copenhagen": "DK",
  "Europe/Helsinki": "FI", "Europe/Warsaw": "PL", "Europe/Prague": "CZ", "Europe/Budapest": "HU", "Europe/Bucharest": "RO",
  "Europe/Athens": "GR", "Europe/Istanbul": "TR", "Europe/Kiev": "UA", "Europe/Kyiv": "UA", "Europe/Moscow": "RU",
  "Asia/Kolkata": "IN", "Asia/Calcutta": "IN", "Asia/Manila": "PH", "Asia/Singapore": "SG", "Asia/Tokyo": "JP",
  "Asia/Seoul": "KR", "Asia/Shanghai": "CN", "Asia/Hong_Kong": "HK", "Asia/Taipei": "TW", "Asia/Dubai": "AE",
  "Asia/Karachi": "PK", "Asia/Dhaka": "BD", "Asia/Jakarta": "ID", "Asia/Bangkok": "TH", "Asia/Ho_Chi_Minh": "VN",
  "Asia/Kuala_Lumpur": "MY", "Asia/Jerusalem": "IL", "Asia/Riyadh": "SA", "Australia/Sydney": "AU",
  "Australia/Melbourne": "AU", "Australia/Brisbane": "AU", "Australia/Perth": "AU", "Australia/Adelaide": "AU",
  "Pacific/Auckland": "NZ", "Africa/Lagos": "NG", "Africa/Johannesburg": "ZA", "Africa/Nairobi": "KE",
  "Africa/Cairo": "EG", "Africa/Casablanca": "MA", "Africa/Accra": "GH",
};

export function countryOf(h: Headers, timezone: string | null): string | null {
  for (const name of ["cf-ipcountry", "x-country-code", "x-vercel-ip-country", "x-geo-country"]) {
    const v = (h.get(name) ?? "").trim().toUpperCase();
    if (/^[A-Z]{2}$/.test(v) && v !== "XX" && v !== "T1") return v;
  }
  return timezone ? TZ_COUNTRY[timezone] ?? null : null;
}
