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
 * Every page of search_jobs, 100 a page, until a short page, the stated total, or a page that adds no requisition
 * it has not seen (a host that ignores page=). The token is the career site's host. Completeness is judged on
 * DISTINCT requisitions: a read that stops at the page cap, repeats a page, holds fewer distinct rows than the stated
 * total, or states no total and returns nothing is windowed, so nothing it may have missed is closed.
 */
export async function fetchAppvault(
  s: JobSource,
  get: AppvaultFetch = fetch,
): Promise<{ jobs: JobPosting[]; raw: { items: AppvaultJob[] }; windowed: boolean; feedTotal?: number }> {
  const items: AppvaultJob[] = [];
  const ids = new Set<string>();
  let total = -1;
  let ended = false;
  let repeated = false;
  for (let page = 1; page <= APPVAULT_MAX_PAGES && !ended; page++) {
    const res = await get(`https://${s.token}/api/mcp/jobs?tool=search_jobs&pageSize=${APPVAULT_PAGE}&page=${page}`);
    if (!res.ok) {
      await res.body?.cancel().catch(() => {});
      throw new Error(`HTTP ${res.status}`);
    }
    const body = await res.json() as { results?: AppvaultJob[]; totalCount?: number };
    if (!Array.isArray(body?.results)) throw new Error("appvault payload shape unrecognized");
    const stated = Number(body.totalCount);
    if (body.totalCount != null && Number.isInteger(stated) && stated >= 0) total = stated;
    const before = ids.size;
    for (const r of body.results) ids.add(String(r?.requisitionId ?? ""));
    items.push(...body.results);
    if (page > 1 && body.results.length && ids.size === before) repeated = true;
    ended = repeated || body.results.length < APPVAULT_PAGE || (total >= 0 && ids.size >= total);
  }
  const jobs = normalizeAppvault(items, s.name, s.token);
  const windowed = !ended || repeated || (total >= 0 ? ids.size < total : items.length === 0);
  return { jobs, raw: { items }, windowed, ...(total >= 0 ? { feedTotal: total } : {}) };
}
