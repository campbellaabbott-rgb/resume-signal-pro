// Rationale: docs/job-board-index-notes.md#n1487-import-type-jobsource-from-sources-ts

import type { JobSource } from "../sources.ts";
import { categorize } from "../categories.ts";
import { detectWorkMode, normalizeEmploymentType, safeIso, type EmploymentType, type JobPosting } from "../normalize.ts";

// Rationale: docs/job-board-index-notes.md#n2022-export-const-jazzhr_max_rows
export const JAZZHR_MAX_ROWS = 250;

export interface JazzhrListItem {
  /** The 10-character posting key in the URL — stable across title edits. */
  id: string;
  url: string;
  title: string;
  location: string;
  department: string;
}

export interface JazzhrDetail {
  /** Raw HTML of the posting body; the caller runs htmlToText and caps it. */
  description: string | null;
  /** ISO timestamp from the JSON-LD datePosted, null when the board ships none. */
  postedAt: string | null;
  employmentType: EmploymentType | null;
  /** Only when the JSON-LD states TELECOMMUTE — never inferred from prose. */
  workMode: "remote" | null;
}

// Rationale: docs/job-board-index-notes.md#n2023-export-function-jazzhrhost-s-pick-jobsou
export function jazzhrHost(s: Pick<JobSource, "token" | "host">): string {
  return s.host ?? `${s.token}.applytojob.com`;
}
export const jazzhrListUrl = (s: Pick<JobSource, "token" | "host">): string => `https://${jazzhrHost(s)}/apply/`;
export const jazzhrPostingUrl = (s: Pick<JobSource, "token" | "host">, externalId: string): string =>
  `https://${jazzhrHost(s)}/apply/${externalId}`;

const unescapeEntities = (s: string): string =>
  s.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&nbsp;/g, " ").replace(/&quot;/g, '"').replace(/&#039;|&apos;/g, "'")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const clean = (s: string): string => unescapeEntities(s).replace(/\s+/g, " ").trim();
// Rationale: docs/job-board-index-notes.md#n2024-const-safeurl-u-string-string
const safeUrl = (u: string): string =>
  /^https:\/\//i.test(u) ? u : /^http:\/\//i.test(u) ? "https://" + u.slice(7) : "";

// Rationale: docs/job-board-index-notes.md#n2025-const-heading-list-group-item-heading
const HEADING = /list-group-item-heading/g;
const ANCHOR = /<a\s[^>]*href=["']([^"']*\/apply\/([A-Za-z0-9]{6,})(?:\/[^"']*)?)["'][^>]*>([\s\S]*?)<\/a>/;
const LOCATION = /fa-map-marker['"]?\s*><\/i>\s*([^<]*)/;
const DEPARTMENT = /fa-sitemap['"]?\s*><\/i>\s*([^<]*)/;

// Rationale: docs/job-board-index-notes.md#n2026-export-function-parsejazzhrlist-html-str
export function parseJazzhrList(html: string): JazzhrListItem[] {
  const starts: number[] = [];
  for (const m of html.matchAll(HEADING)) starts.push(m.index ?? 0);
  const out: JazzhrListItem[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < starts.length; i++) {
    const block = html.slice(starts[i], i + 1 < starts.length ? starts[i + 1] : undefined);
    const a = ANCHOR.exec(block);
    if (!a) continue;
    const id = a[2];
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({
      id,
      url: a[1],
      title: clean(a[3]),
      location: clean(LOCATION.exec(block)?.[1] ?? ""),
      department: clean(DEPARTMENT.exec(block)?.[1] ?? ""),
    });
  }
  return out;
}

// Rationale: docs/job-board-index-notes.md#n2027-export-function-parsejazzhrorgname-html
export function parseJazzhrOrgName(html: string): string | null {
  for (const node of jsonLdNodes(html)) {
    if (node["@type"] === "Organization" && typeof node.name === "string" && node.name.trim()) return clean(node.name);
  }
  const t = /<title>([\s\S]*?)<\/title>/i.exec(html)?.[1];
  const name = t ? clean(t).replace(/\s*-\s*Career Page\s*$/i, "") : "";
  return name || null;
}

// Rationale: docs/job-board-index-notes.md#n2028-export-function-isjazzhrcareerpage-html
export function isJazzhrCareerPage(html: string): boolean {
  // Rationale: docs/job-board-index-notes.md#n2029-return-s-career-page-s-title
  return /-\s*Career Page\s*<\/title>/i.test(html) || /list-group-item-heading/.test(html);
}

export function normalizeJazzhr(items: JazzhrListItem[], company: string, token: string): JobPosting[] {
  return (Array.isArray(items) ? items : [])
    .map((it) => {
      const title = it.title ?? "";
      const location = it.location ?? "";
      const dept = it.department || null;
      const workMode = detectWorkMode(location, title);
      return {
        id: `jazzhr:${token}:${it.id}`,
        source: "jazzhr" as const,
        token,
        company,
        title,
        location,
        workMode,
        remote: workMode === "remote",
        department: dept,
        // Rationale: docs/job-board-index-notes.md#n2030-postedat-null
        postedAt: null,
        category: categorize(title, dept),
        salary: null,
        employmentType: null, // structured on the detail only — same sweep
        applyUrl: safeUrl(it.url ?? ""),
      };
    })
    .filter((j) => j.applyUrl !== "" && j.title !== "" && j.id !== `jazzhr:${token}:`);
}

export type JazzhrFetch = (url: string, init?: RequestInit) => Promise<Response>;

// Rationale: docs/job-board-index-notes.md#n2031-export-async-function-fetchjazzhr
export async function fetchJazzhr(
  s: JobSource,
  get: JazzhrFetch = fetch,
): Promise<{ jobs: JobPosting[]; raw: { items: JazzhrListItem[] }; windowed: boolean; feedTotal: number }> {
  const res = await get(jazzhrListUrl(s), { headers: { Accept: "text/html" } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const html = await res.text();
  // Rationale: docs/job-board-index-notes.md#n2032-let-finalhost
  let finalHost = "";
  try { finalHost = new URL(res.url).hostname; } catch { /* a fake Response may carry no url */ }
  if (/^app\.applytojob\.com$/i.test(finalHost) || /notfound\.html/i.test(res.url ?? "")) {
    throw new Error("HTTP 404 (board redirected to notfound.html)");
  }
  if (!isJazzhrCareerPage(html)) throw new Error("jazzhr payload shape unrecognized");
  const rows = parseJazzhrList(html);
  const items = rows.slice(0, JAZZHR_MAX_ROWS);
  return {
    jobs: normalizeJazzhr(items, s.name, s.token),
    raw: { items },
    windowed: rows.length > items.length,
    feedTotal: rows.length,
  };
}

// ── detail page ──────────────────────────────────────────────────────────────

function jsonLdNodes(html: string): Array<Record<string, unknown>> {
  const out: Array<Record<string, unknown>> = [];
  const re = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  for (const m of html.matchAll(re)) {
    let parsed: unknown;
    try { parsed = JSON.parse(m[1].trim()); } catch { continue; }
    const nodes = Array.isArray(parsed) ? parsed : [parsed];
    for (const n of nodes) {
      if (n && typeof n === "object") {
        out.push(n as Record<string, unknown>);
        const g = (n as { "@graph"?: unknown })["@graph"];
        if (Array.isArray(g)) for (const x of g) if (x && typeof x === "object") out.push(x as Record<string, unknown>);
      }
    }
  }
  return out;
}

// Rationale: docs/job-board-index-notes.md#n2033-const-desc_start-id-job-description-i
const DESC_START = /id=["']job-description["'][^>]*>/i;
const DESC_END = /<div[^>]*class=["'][^"']*col-xs-5|class=["']page-footer|id=["']job-application|id=["']resumator-mobile-apply-button/i;
const EMPLOYMENT = /resumator-job-employment[^>]*>\s*(?:<i[^>]*><\/i>)?\s*([^<]+)/i;

/** Everything the posting page states that the list did not. */
export function parseJazzhrDetail(html: string): JazzhrDetail {
  const jp = jsonLdNodes(html).find((n) => n["@type"] === "JobPosting");
  let description: string | null = null;
  let postedAt: string | null = null;
  let employmentType: EmploymentType | null = null;
  let workMode: "remote" | null = null;
  if (jp) {
    if (typeof jp.description === "string" && jp.description.trim().length > 0) description = jp.description;
    postedAt = safeIso(jp.datePosted);
    employmentType = normalizeEmploymentType(Array.isArray(jp.employmentType) ? jp.employmentType[0] : jp.employmentType);
    if (String(jp.jobLocationType ?? "").toUpperCase() === "TELECOMMUTE") workMode = "remote";
  }
  if (!description) {
    const start = DESC_START.exec(html);
    if (start) {
      const rest = html.slice((start.index ?? 0) + start[0].length);
      const end = DESC_END.exec(rest);
      const body = (end ? rest.slice(0, end.index) : rest).trim();
      if (body) description = body;
    }
  }
  if (!employmentType) employmentType = normalizeEmploymentType(clean(EMPLOYMENT.exec(html)?.[1] ?? ""));
  return { description, postedAt, employmentType, workMode };
}
