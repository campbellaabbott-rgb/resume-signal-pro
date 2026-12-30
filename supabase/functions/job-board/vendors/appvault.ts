// AppVault career sites: the employer's own host serves a keyless "Job Query API" (GET /api/mcp/jobs) that its
// robots.txt allows and its llms.txt documents. Parkland Health, free jobs round 3-4 (2026-12-30).

import type { JobSource } from "../sources.ts";
import { categorize } from "../categories.ts";
import { detectCountry, detectWorkMode, normalizeEmploymentType, type JobPosting } from "../normalize.ts";

export interface AppvaultJob {
  requisitionId?: string | number;
  title?: string;
  department?: string;
  location?: string;
  employmentType?: string;
  datePosted?: string;
  applyUrl?: string;
}

export const APPVAULT_PAGE = 100;
export const APPVAULT_MAX_PAGES = 20;
const DAY = 86_400_000;

/**
 * The list's datePosted is Workday's relative age made a day, and "30+ Days Ago" comes out as exactly the read day
 * minus 30: 108 of Parkland's 212 rows read 2026-11-30 on 2026-12-30, and get_job 985502 gives createdAt 2026-10-30.
 * So a day 30 or more before the read is read as 31 days old, as normalizeWorkday reads "30+ Days Ago", never as a
 * date that moves forward each day. A day after the read is no date.
 */
export function appvaultPostedAt(datePosted: unknown, fetchedAt: number): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(datePosted ?? ""));
  if (!m) return null;
  const t = Date.UTC(+m[1], +m[2] - 1, +m[3]);
  const today = Math.floor(fetchedAt / DAY) * DAY;
  if (!Number.isFinite(t) || t > today) return null;
  return new Date(today - t >= 30 * DAY ? fetchedAt - 31 * DAY : t).toISOString();
}

const safeUrl = (u: string): string => (/^https:\/\//i.test(u) ? u : "");

export function normalizeAppvault(items: AppvaultJob[], company: string, token: string, fetchedAt = Date.now()): JobPosting[] {
  return (Array.isArray(items) ? items : [])
    .map((j) => {
      const title = String(j.title ?? "").trim();
      const location = String(j.location ?? "").trim();
      const department = String(j.department ?? "").trim() || null;
      const workMode = detectWorkMode(location, title);
      return {
        id: `appvault:${token}:${String(j.requisitionId ?? "").trim()}`,
        source: "appvault" as const,
        token,
        company,
        title,
        location,
        workMode,
        remote: workMode === "remote",
        department,
        postedAt: appvaultPostedAt(j.datePosted, fetchedAt),
        category: categorize(title, department),
        salary: null,
        country: detectCountry(location),
        applyUrl: safeUrl(String(j.applyUrl ?? "")),
        employmentType: normalizeEmploymentType(j.employmentType),
      };
    })
    // A list that shifts between pages can show one requisition twice; it is one posting.
    .filter((j, i, all) => j.applyUrl !== "" && j.title !== "" && j.id !== `appvault:${token}:` && all.findIndex((k) => k.id === j.id) === i);
}

export type AppvaultFetch = (url: string, init?: RequestInit) => Promise<Response>;

/**
 * Every page of search_jobs, 100 a page, until a short page or the stated total; the token is the career site's
 * host. A read that stops at the page cap, or short of the stated total, is windowed, so nothing it missed is closed.
 */
export async function fetchAppvault(
  s: JobSource,
  get: AppvaultFetch = fetch,
): Promise<{ jobs: JobPosting[]; raw: { items: AppvaultJob[] }; windowed: boolean; feedTotal: number }> {
  const items: AppvaultJob[] = [];
  let total = -1;
  let ended = false;
  for (let page = 1; page <= APPVAULT_MAX_PAGES && !ended; page++) {
    const res = await get(`https://${s.token}/api/mcp/jobs?tool=search_jobs&pageSize=${APPVAULT_PAGE}&page=${page}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const body = await res.json() as { results?: AppvaultJob[]; totalCount?: number };
    if (!Array.isArray(body?.results)) throw new Error("appvault payload shape unrecognized");
    const stated = Number(body.totalCount);
    if (Number.isInteger(stated) && stated >= 0) total = stated;
    items.push(...body.results);
    ended = body.results.length < APPVAULT_PAGE || (total >= 0 && items.length >= total);
  }
  const jobs = normalizeAppvault(items, s.name, s.token);
  return { jobs, raw: { items }, windowed: !ended || items.length < total, feedTotal: total >= 0 ? total : items.length };
}
