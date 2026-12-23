/**
 * A JOB ADDED BY ITS LINK (account tracker, 2026-12-21). The person pastes a
 * posting's link and we fill in the company and role, using only what already
 * reads postings:
 *   1. the job board's own record of that link (action "resolve", then
 *      "detail"): the row then follows the posting like any board save;
 *   2. fetch-job-posting, for a posting the board does not hold, on the
 *      applicant-tracking hosts that function allows and no others.
 * A site neither reads (LinkedIn and Indeed among them) is never asked for:
 * the link is kept and the person types two words.
 */
import { invokeJobBoard } from "@/lib/invoke-job-board";
import { resilientCallers } from "@/lib/resilient-edge-function";
import { withTimeout } from "@/lib/account-reads";
import { looksLikeLink } from "@/lib/job-description-input";

const MAX_LINK = 2048;
/** Sites that do not let us read a posting: the link is kept as pasted and nothing is asked. */
const NEVER_READ = /(^|\.)(linkedin|indeed|glassdoor)\.[a-z.]+$/i;

export type LinkInput = { kind: "text" } | { kind: "bad" } | { kind: "link"; url: string };

/** What was typed: a company name, a link we can keep, or a link we will not (not http or https). */
export function readLinkInput(raw: string): LinkInput {
  const s = raw.trim();
  if (!s || /\s/.test(s)) return { kind: "text" };
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(s)?.[1].toLowerCase();
  if (scheme && scheme !== "http" && scheme !== "https") {
    return /^[a-z][a-z0-9+.-]*:\/\//i.test(s) || ["javascript", "data", "vbscript", "file", "blob"].includes(scheme) ? { kind: "bad" } : { kind: "text" };
  }
  if (!scheme && !looksLikeLink(s)) return { kind: "text" };
  try {
    const u = new URL(scheme ? s : `https://${s}`);
    if (!u.hostname.includes(".") || u.username || u.password || u.href.length > MAX_LINK) return { kind: "bad" };
    return { kind: "link", url: u.href };
  } catch { return { kind: "bad" }; }
}

export interface LinkedJob {
  company: string;
  role: string;
  /** The board's posting id, when the board holds it. */
  jobId: string | null;
  location: string | null;
  posting: string | null;
}

const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");

async function fromBoard(url: string): Promise<LinkedJob | null> {
  const { data } = await withTimeout(invokeJobBoard({ body: { action: "resolve", refs: [url] } }));
  const id = (data as { resolved?: Record<string, { id?: string | null } | undefined> } | null)?.resolved?.[url]?.id;
  if (!id) return null;
  const { data: d } = await withTimeout(invokeJobBoard({ body: { action: "detail", id } }));
  const r = d as { job?: { company?: unknown; title?: unknown; location?: unknown }; description?: unknown } | null;
  const company = text(r?.job?.company), role = text(r?.job?.title);
  if (!company && !role) return null;
  return { company, role, jobId: id, location: text(r?.job?.location) || null, posting: text(r?.description).slice(0, 20000) || null };
}

/** The posting behind a link, or null when nothing we use can read it. Never throws. */
export async function readJobLink(url: string): Promise<LinkedJob | null> {
  if (NEVER_READ.test(new URL(url).hostname)) return null;
  const board = await fromBoard(url).catch(() => null);
  if (board) return board;
  const res = await resilientCallers.fetchJobPosting({ url }).catch(() => null);
  const d = (res?.data ?? null) as { ok?: boolean; company?: unknown; title?: unknown; text?: unknown } | null;
  if (!d?.ok) return null;
  const company = text(d.company), role = text(d.title);
  if (!company && !role) return null;
  return { company, role, jobId: null, location: null, posting: text(d.text).slice(0, 20000) || null };
}
