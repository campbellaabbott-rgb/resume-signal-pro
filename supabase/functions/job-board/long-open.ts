// Rationale: docs/job-board-index-notes.md#n1925-older-roles-still-open
import type { MetaDb } from "./abuse-guards.ts";
import type { JobPosting } from "./normalize.ts";

/** The off switch: false here, or LONG_OPEN=off in the function's env; then truncate job_board_long_open. */
export const LONG_OPEN_SWITCH = true;
export const longOpenOn = (): boolean =>
  LONG_OPEN_SWITCH && (globalThis as { Deno?: { env: { get(k: string): string | undefined } } }).Deno?.env.get("LONG_OPEN") !== "off";
/** The vendors whose terms the legal ledger reads CLEAR; the table's CHECK holds the same five. */
export const LONG_OPEN_VENDORS: ReadonlySet<string> = new Set(["greenhouse", "workable", "ashby", "teamtailor", "personio"]);
export const LONG_OPEN_MAX_DAYS = 90;
/** A board not read for this long shows none: its rows are not known to be listed. */
export const LONG_OPEN_READ_MS = 3 * 86_400_000;
export const LONG_OPEN_TABLE = "job_board_long_open";
const DESC_CAP = 1500;

/** posting_kind: a talent pool, pipeline, evergreen or open application is no role (src/test/fixtures/long-open-kind.json). */
const POOL = /\btalent[ -]?(network|pool|community|pipeline|bank)|\b(general|open|future|spontaneous|unsolicited|speculative) (application|applicant|opportunit|interest|consideration)|\bresume (drop|pool|bank)|\bcv (drop|pool)|\bexpression of interest|[(\[-]\s*evergreen\s*[)\]]?\s*$|\bevergreen (req|role|position|posting|requisition|opening|job)|[(\[-]\s*pipeline\s*[)\]]?\s*$|\bpipeline (req|role|requisition|position|opening)|\bdon'?t see (a|the|your)|\bjoin our talent|\binitiativbewerbung|\bcandidature spontan|\bopen(e)? sollicitatie|\bspontan(ansökan|ansøgning|bewerbung|søknad)|\bintresseanmälan|\binteresseanmeldung|\bnot listed|\bfuture (opening|vacanc)/i;
export const isPoolPosting = (title: string): boolean => POOL.test(title.replace(/[’‘]/g, "'"));

export type LongRow = Record<string, unknown> & { id: string; posted_at: string };

/** A listed role dated 31-90 days ago by the employer, on a CLEAR vendor, that is a role; else null. */
export function longOpenRow(j: JobPosting, posted: string | null, cutoffMs: number, now: number, desc: string | null, agency: boolean): LongRow | null {
  if (!LONG_OPEN_VENDORS.has(j.source) || !posted) return null;
  const t = Date.parse(posted);
  if (!(t < cutoffMs) || t < now - LONG_OPEN_MAX_DAYS * 86_400_000 || !j.title || isPoolPosting(j.title)) return null;
  return {
    id: j.id, source: j.source, company_token: j.token, company: j.company,
    title: j.title.trim().slice(0, 300), location: (j.location ?? "").trim().slice(0, 300), country: j.country ?? null,
    remote: j.remote === true, work_mode: j.workMode ?? null, employment_type: j.employmentType ?? null,
    department: j.department?.slice(0, 200) ?? null, posted_at: posted, apply_url: j.applyUrl,
    salary: j.salary?.slice(0, 200) ?? null, agency, description: desc ? desc.replace(/\u0000/g, "").slice(0, DESC_CAP).replace(/[\uD800-\uDBFF]$/, "") : null,
  };
}

/**
 * One board read's older roles: new ones inserted; on a whole read, the board's rows this read did not
 * list are deleted, and every row past 90 days. Never touches job_board_postings or any ledger.
 */
export async function syncLongOpen(client: MetaDb, source: string, token: string, rows: LongRow[], wholeRead: boolean, now: number): Promise<void> {
  if (!LONG_OPEN_VENDORS.has(source)) return;
  const { data, error } = await client.from(LONG_OPEN_TABLE).select("id").eq("company_token", token).eq("source", source).limit(5000);
  if (error) throw error;
  const had = new Set<string>(((data ?? []) as Array<{ id: unknown }>).map((r) => String(r.id)));
  const fresh = rows.filter((r) => !had.has(r.id));
  for (let i = 0; i < fresh.length; i += 500) {
    const { error: e } = await client.from(LONG_OPEN_TABLE).upsert(fresh.slice(i, i + 500), { onConflict: "id", ignoreDuplicates: true });
    if (e) throw e;
  }
  const listed = new Set(rows.map((r) => r.id));
  const gone = wholeRead ? [...had].filter((id) => !listed.has(id)) : [];
  for (let i = 0; i < gone.length; i += 200) {
    const { error: e } = await client.from(LONG_OPEN_TABLE).delete().in("id", gone.slice(i, i + 200));
    if (e) throw e;
  }
  const { error: e } = await client.from(LONG_OPEN_TABLE).delete().eq("company_token", token)
    .lt("posted_at", new Date(now - LONG_OPEN_MAX_DAYS * 86_400_000).toISOString());
  if (e) throw e;
}

/** The `long-open` action: one to five employers' older roles, each board read in the last 3 days. */
export async function readLongOpen(client: MetaDb, tokens: string[], carried: (t: string) => boolean, limit: number, now: number) {
  const basis = "Roles the employer dated 31 to 90 days ago that its own board still listed when we last read it. Not part of the job search, which shows only roles dated in the last 30 days.";
  const toks = [...new Set(tokens)].filter(carried).slice(0, 5);
  if (!longOpenOn() || !toks.length) return { rows: [], checkedAt: {}, basis, off: !longOpenOn() };
  const { data: v, error: ve } = await client.from("job_board_verifications").select("company_token, verified_at").in("company_token", toks);
  if (ve) throw ve;
  const checkedAt: Record<string, string> = {};
  for (const r of v ?? []) if (Date.parse(String(r.verified_at)) >= now - LONG_OPEN_READ_MS) checkedAt[String(r.company_token)] = String(r.verified_at);
  const read = Object.keys(checkedAt);
  if (!read.length) return { rows: [], checkedAt, basis };
  const { data, error } = await client.from(LONG_OPEN_TABLE)
    .select("id, source, company_token, company, title, location, country, remote, work_mode, employment_type, department, posted_at, apply_url, salary, agency, description")
    .in("company_token", read).in("source", [...LONG_OPEN_VENDORS])
    .gte("posted_at", new Date(now - LONG_OPEN_MAX_DAYS * 86_400_000).toISOString())
    .lt("posted_at", new Date(now - 30 * 86_400_000).toISOString())
    .order("posted_at", { ascending: false }).limit(Math.min(Math.max(limit, 1), 200));
  if (error) throw error;
  return {
    rows: (data ?? []).map((r) => ({
      id: r.id, source: r.source, token: r.company_token, company: r.company, title: r.title, location: r.location,
      country: r.country, remote: r.remote, workMode: r.work_mode, employmentType: r.employment_type, department: r.department,
      postedAt: r.posted_at, ageDays: Math.floor((now - Date.parse(String(r.posted_at))) / 86_400_000), applyUrl: r.apply_url,
      salary: r.salary, agency: r.agency === true, description: r.description, olderRole: true, checkedAt: checkedAt[String(r.company_token)],
    })),
    checkedAt, basis,
  };
}
