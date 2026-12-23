// The language a Workday request names. index.ts's fetchWithTimeout sends every
// vendor request through withWorkdayLanguage.
// Rationale: docs/job-board-index-notes.md#n437-workday-accept-language

/** The language a Workday CXS request names when the runtime's own is refused (S8-003). */
export const WORKDAY_ACCEPT_LANGUAGE = "en-US,en;q=0.9";
const ENGLISH = { "Accept-Language": WORKDAY_ACCEPT_LANGUAGE };

// Rationale: docs/job-board-index-notes.md#n2049-const-siteneedsenglish-new-map-string-bo
const siteNeedsEnglish = new Map<string, boolean>();
const MEMO_CAP = 4096;

/** The Workday site a request reads (host + CXS site), or null: another vendor, or a caller naming its own language. */
export function workdaySite(url: string, headers?: HeadersInit): string | null {
  if (headers && new Headers(headers).has("accept-language")) return null;
  let u: URL;
  try { u = new URL(url); } catch { return null; }
  const host = u.hostname.toLowerCase();
  if (!host.endsWith(".myworkdayjobs.com")) return null;
  const m = /^\/wday\/cxs\/[^/]+\/([^/]+)/.exec(u.pathname);
  return m ? `${host}/${m[1].toLowerCase()}` : host;
}

function remember(site: string, english: boolean): void {
  if (siteNeedsEnglish.size >= MEMO_CAP && !siteNeedsEnglish.has(site)) siteNeedsEnglish.clear();
  siteNeedsEnglish.set(site, english);
}

// Rationale: docs/job-board-index-notes.md#n2050-export-async-function-withworkdaylanguag
export async function withWorkdayLanguage(
  url: string,
  headers: HeadersInit | undefined,
  send: (lang: Record<string, string>) => Promise<Response>,
  discard: (res: Response) => void,
  body?: unknown,
): Promise<Response> {
  const site = workdaySite(url, headers);
  if (!site) return send({});
  if (siteNeedsEnglish.get(site)) return send(ENGLISH);
  // The list's first page carries the facets, the one page these tenants refuse in `*` (n1433).
  const facets = typeof body === "string" && /"offset":0[,}]/.test(body);
  let res = await send({});
  for (let tries = 1; ; tries++) {
    if (res.ok) { remember(site, false); return res; }
    const known = siteNeedsEnglish.get(site);
    if (res.status !== 500 || (known === false && !facets)) return res;
    if (known || tries >= 2) break;
    discard(res);
    res = await send({});
  }
  const en = await send(ENGLISH);
  const seen = siteNeedsEnglish.get(site) === false;
  if (!en.ok || (seen && !facets)) { discard(en); return res; }
  discard(res);
  if (!seen) remember(site, true);
  return en;
}
