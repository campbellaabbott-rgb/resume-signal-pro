// A JOB ID, OR THE LINK A PERSON PASTES FOR ONE (connect W1, CJ-04 and BR-03).
//
// One reader for every tool that takes a job: get_job, get_jobs, fetch,
// apply_myself and check_jobs_open. Before it, get_job read only the ?job=
// parameter of a pasted link, so the board's own posting page
// (resumebooster.work/jobs/posting/<source>/<token>/<key>, the page Google and
// AI search show) was refused as "not a job id from this board" while the
// posting was open; and check_jobs_open read no link at all, so a pasted
// ?job= link came back "closed".
//
// Accepted, each turned into the board's own id (<source>:<token>:<key>):
//   - the id itself;
//   - resumebooster.work/jobs?job=<id> (any path on the site with ?job=);
//   - resumebooster.work/jobs/posting/<source>/<token>/<key>[/], each segment
//     URL-decoded, and the older single-segment /jobs/posting/<id>;
//   - an employer's own Greenhouse, Lever or Ashby posting link, whose path
//     names the board token and the posting key the board stores;
//   - a Workable account link, apply.workable.com/<token>/j/<code>, the
//     form search cards carry (lane fix/1122-connector-r2, c1).
//
// Pure: no I/O.

import { scopedTokenFor } from "../_shared/vendor-boards.ts";

/** The shape of a board id: three or more colon-separated parts, the first two non-empty. */
export function isJobIdShape(id: string): boolean {
  const parts = id.split(":");
  return parts.length >= 3 && !!parts[0] && !!parts[1] && !!parts.slice(2).join(":") && id.length <= 400;
}

const decode = (s: string): string => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

/**
 * The catalogue token for a vendor board a link names: a board the catalogue scoped (board .128, Apollo.io's Ashby
 * "apollo" is ashby:apollo-ashby) is held under its scoped key, every other board under its own name.
 */
const tokenFor = (source: string, board: string): string => scopedTokenFor(source, board) ?? board;

/** The board's id for an employer link the board can name, or null. */
function employerLink(u: URL): string | null {
  const host = u.hostname.toLowerCase();
  const seg = u.pathname.split("/").filter(Boolean).map(decode);
  // A tenant in Greenhouse's or Lever's EU region is held under its token with
  // the "eu~" prefix (job-board/normalize.ts greenhouseApi and leverApi), so a
  // link on an EU host names greenhouse:eu~<token>:<id>, never the US id
  // greenhouse:<token>:<id>, which the board does not hold.
  const eu = /(?:^|\.)eu\.(?:greenhouse\.io|lever\.co)$/.test(host) ? "eu~" : "";
  // job-boards(.eu).greenhouse.io/<token>/jobs/<id>, boards(.eu).greenhouse.io/<token>/jobs/<id>
  if (/(?:^|\.)greenhouse\.io$/.test(host)) {
    if (seg.length >= 3 && seg[1] === "jobs" && /^\d+$/.test(seg[2])) return `greenhouse:${tokenFor("greenhouse", `${eu}${seg[0]}`)}:${seg[2]}`;
    // boards(.eu).greenhouse.io/embed/job_app?for=<token>&token=<id>
    const forToken = u.searchParams.get("for");
    const jobId = u.searchParams.get("token");
    if (forToken && jobId && /^\d+$/.test(jobId)) return `greenhouse:${tokenFor("greenhouse", `${eu}${forToken}`)}:${jobId}`;
    return null;
  }
  // jobs.lever.co/<token>/<uuid>[/apply], jobs.eu.lever.co/<token>/<uuid>
  if (/(?:^|\.)lever\.co$/.test(host) && seg.length >= 2 && /^[0-9a-f-]{36}$/i.test(seg[1])) return `lever:${tokenFor("lever", `${eu}${seg[0]}`)}:${seg[1]}`;
  // jobs.ashbyhq.com/<token>/<uuid>[/application]
  if (/(?:^|\.)ashbyhq\.com$/.test(host) && seg.length >= 2 && /^[0-9a-f-]{36}$/i.test(seg[1])) return `ashby:${tokenFor("ashby", seg[0])}:${seg[1]}`;
  // apply.workable.com/<token>/j/<code>[/], the account link a card carries
  if (host === "apply.workable.com" && seg.length >= 3 && seg[1] === "j" && WORKABLE_TOKEN.test(seg[0]) && WORKABLE_CODE.test(seg[2])) {
    return `workable:${seg[0]}:${seg[2]}`;
  }
  return null;
}

const WORKABLE_TOKEN = /^[a-z0-9][a-z0-9-]*$/;
const WORKABLE_CODE = /^[A-Za-z0-9]+$/;

/**
 * A WORKABLE CARD'S LINK, ONE REDIRECT FEWER (lane fix/1122-connector-r2, c1).
 * The board stores https://apply.workable.com/j/<code>, which Workable
 * answers with a 301 to https://apply.workable.com/<token>/j/<code>, the
 * address under the employer's Workable account (15 of 15 rows measured on
 * 2026-11-21). That address is built here from the id, so a click skips that
 * one redirect. An account served on the employer's own domain redirects once
 * more from there (2 of the 15), so this is one redirect fewer and nothing
 * more. Only when the id is workable:<token>:<code>, the stored link is
 * exactly the short form for that code, and the token is lower-case letters,
 * digits and hyphens; any other link is answered unchanged.
 */
export function workableAccountLink(id: unknown, url: unknown): string {
  const link = typeof url === "string" ? url : String(url ?? "");
  const m = /^workable:([^:]+):([^:]+)$/.exec(String(id ?? ""));
  if (!m) return link;
  const [, token, code] = m;
  if (!WORKABLE_TOKEN.test(token) || !WORKABLE_CODE.test(code)) return link;
  if (link !== `https://apply.workable.com/j/${code}`) return link;
  return `https://apply.workable.com/${token}/j/${code}`;
}

/** The board id a pasted id or link names, or null when it names none. */
export function parseJobId(raw: unknown): string | null {
  let s = String(raw ?? "").trim();
  if (!s) return null;
  if (!/^https?:\/\//i.test(s) && /^(?:www\.)?resumebooster\.work\//i.test(s)) s = `https://${s}`;
  if (/^https?:\/\//i.test(s)) {
    let u: URL;
    try {
      u = new URL(s);
    } catch {
      return null;
    }
    const fromParam = u.searchParams.get("job");
    if (fromParam && isJobIdShape(fromParam.trim())) return fromParam.trim();
    const seg = u.pathname.split("/").filter(Boolean).map(decode);
    if (seg[0] === "jobs" && seg[1] === "posting") {
      if (seg.length === 5) {
        const id = `${seg[2]}:${seg[3]}:${seg[4]}`;
        return isJobIdShape(id) ? id : null;
      }
      if (seg.length === 3 && isJobIdShape(seg[2])) return seg[2];
      return null;
    }
    return employerLink(u);
  }
  return isJobIdShape(s) ? s : null;
}

/**
 * WHAT AN AI SENDS AS "THE JOB", READ AS ONE STRING (lane mcp/1219-every-call).
 * A whole search card or {id: ...} object (its id, else its link), a list of
 * one, a number (a requisition number sent as 4691542), or a string. Empty when
 * nothing in it names a job.
 */
const REF_FIELDS = [
  "id", "jobId", "job_id", "postingId", "posting_id", "siteUrl", "site_url", "url", "applyUrl", "apply_url",
  "jobUrl", "job_url", "link", "href", "uri",
] as const;
export function jobRefText(v: unknown, depth = 0): string {
  if (v === undefined || v === null || depth > 3) return "";
  if (typeof v === "string") return v.trim();
  if (typeof v === "number" || typeof v === "bigint") return Number.isFinite(Number(v)) ? String(v) : "";
  if (Array.isArray(v)) return v.length === 1 ? jobRefText(v[0], depth + 1) : "";
  if (typeof v === "object") {
    const o = v as Record<string, unknown>;
    for (const k of REF_FIELDS) {
      const t = jobRefText(o[k], depth + 1);
      if (t) return t;
    }
  }
  return "";
}

/**
 * One job as sent: the board id (read here), a ref the board can look up (any
 * other link, a "<token>:<key>" or "<vendor>:<key>" piece, a bare requisition
 * number; job-board's `resolve`), words (a search, not an id), or nothing.
 */
export type JobRef =
  | { kind: "id"; id: string; sent: string }
  | { kind: "lookup"; sent: string }
  | { kind: "words"; sent: string }
  | { kind: "empty" };
export function readJobRef(v: unknown): JobRef {
  const sent = jobRefText(v);
  if (!sent) return { kind: "empty" };
  const id = parseJobId(sent);
  if (id) return { kind: "id", id, sent };
  if (/^https?:\/\//i.test(sent) || /^(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)+\//i.test(sent)) return sent.length <= 2_000 ? { kind: "lookup", sent } : { kind: "words", sent };
  if (!/\s/.test(sent) && sent.length <= 300 && /[0-9]/.test(sent)) return { kind: "lookup", sent };
  return { kind: "words", sent };
}
