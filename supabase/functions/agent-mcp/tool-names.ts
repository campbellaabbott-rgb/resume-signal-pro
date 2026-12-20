// A TOOL NAME AS AN AI SENDS IT, READ AS THE TOOL IT MEANS (lane
// mcp/1219-every-call; the owner's 30-day stats: 60 calls named a tool this
// server does not have, each answered "unknown tool").
//
// Read in three steps, each said back on the answer: a client's namespace
// prefix dropped (mcp__resumebooster__search_jobs, resumebooster.get_job), the
// spelling folded (searchJobs, Get-Job), then a short fixed table of the names
// AIs reach for (get_job_details, find_jobs, list_jobs). Only to a tool the
// caller could have named itself; a retired tool keeps its own answer. A name
// still unknown is answered with the tools there are and the nearest one.
//
// Pure: no I/O.

/** A name as compared: lower case, no underscores, hyphens, dots or spaces. */
const loose = (s: string): string => s.toLowerCase().replace(/[\s_.\-]+/g, "");

/** The names AIs reach for, by loose form, and the tool each means. */
const TOOL_ALIASES: Readonly<Record<string, string>> = {
  ...Object.fromEntries([
    "getjobdetails", "jobdetails", "getjobdetail", "jobdetail", "getposting", "getjobposting", "posting", "jobposting",
    "fetchjob", "readjob", "viewjob", "showjob", "getjobbyid", "job", "jobinfo", "getjobinfo", "getjobdescription",
    "jobdescription", "describejob", "lookupjob", "openjob", "getpostingdetails", "postingdetails",
  ].map((k) => [k, "get_job"])),
  ...Object.fromEntries([
    "getjobsdetails", "jobsdetails", "getpostings", "fetchjobs", "getmultiplejobs", "getjobsbyids", "batchgetjobs", "readjobs",
  ].map((k) => [k, "get_jobs"])),
  ...Object.fromEntries([
    "searchjob", "findjobs", "findjob", "listjobs", "jobssearch", "jobsearch", "searchpostings", "queryjobs", "jobs",
    "searchjoblistings", "searchlistings", "browsejobs", "lookupjobs", "getjoblistings", "joblistings", "searchopenings",
    "findopenings", "searchjobpostings", "searchforjobs", "getjobslist", "jobslist", "searchroles", "findroles",
  ].map((k) => [k, "search_jobs"])),
  ...Object.fromEntries([
    "checkjobopen", "isjobopen", "checkjobs", "jobstatus", "checkjobstatus", "checkjobsstatus", "arejobsopen",
    "checkopen", "jobsopen", "verifyjobs", "checkjobsavailable", "isjobstillopen", "checkjobsstillopen",
  ].map((k) => [k, "check_jobs_open"])),
  ...Object.fromEntries([
    "companygrowth", "getemployergrowth", "employergrowthtrend", "hiringgrowth", "companyhiringgrowth", "getcompanygrowth",
  ].map((k) => [k, "employer_growth"])),
  ...Object.fromEntries([
    "hiringrecord", "companyhiringrecord", "employerrecord", "gethiringrecord", "employerhistory", "companyhiringhistory",
    "employerhiringhistory", "getemployerhiringrecord", "getcompanyhiringrecord",
  ].map((k) => [k, "employer_hiring_record"])),
  ...Object.fromEntries(["stats", "getboardstats", "boardstatistics", "getstats", "boardinfo", "statistics"].map((k) => [k, "board_stats"])),
};

/** Prefixes a client or an AI puts before this server's tool names. */
const OWN_PREFIX = /^(?:resume[\s_.\-]*booster|rb)[\s_.\-]+/i;

export type ToolNameRead = { name: string; how: "namespace" | "spelling" | "alias" };

/**
 * The tool a sent name means, or null when it is already a tool's name or
 * means none. `tools` are the names the caller may call; `retired` are never
 * read as anything else.
 */
export function toolNameOf(sent: string, tools: readonly string[], retired: readonly string[] = []): ToolNameRead | null {
  const s = String(sent ?? "").trim();
  if (!s || tools.includes(s) || retired.includes(s)) return null;
  // The part after a client's namespace: "mcp__resumebooster__search_jobs", "resumebooster.get_job", "rb/get_job".
  const tail = s.split(/__|[./:]/).filter(Boolean).pop() ?? s;
  const bare = tail.replace(OWN_PREFIX, "");
  for (const cand of [tail, bare]) {
    if (cand !== s && tools.includes(cand)) return { name: cand, how: "namespace" };
  }
  const byLoose = new Map(tools.map((t) => [loose(t), t]));
  for (const cand of [s, tail, bare]) {
    if (retired.includes(cand)) return null;
    const hit = byLoose.get(loose(cand));
    if (hit) return { name: hit, how: "spelling" };
  }
  for (const cand of [s, tail, bare]) {
    const alias = TOOL_ALIASES[loose(cand)];
    if (alias && tools.includes(alias)) return { name: alias, how: "alias" };
  }
  return null;
}

/** The sentence an answer opens with when its tool name was read as another. */
export function toolNameLine(sent: string, read: ToolNameRead): string {
  return `${JSON.stringify(String(sent).slice(0, 60))} was read as ${read.name}, this server's name for it; call ${read.name} next time.`;
}

/** Levenshtein distance on the loose forms, capped. */
function distance(a: string, b: string, cap: number): number {
  if (Math.abs(a.length - b.length) > cap) return cap + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}

/** The answer to a name that means no tool: the tools there are, the nearest, and a call that works. */
export function unknownToolMessage(sent: string, tools: readonly string[]): string {
  const l = loose(String(sent ?? ""));
  let best: string | undefined;
  let bestD = 4;
  for (const t of tools) {
    const d = distance(l, loose(t), 3);
    if (d < bestD) { best = t; bestD = d; }
  }
  const name = JSON.stringify(String(sent ?? "").slice(0, 60));
  return `unknown tool: ${name}. This server's tools are: ${tools.join(", ")}.` +
    `${best ? ` Did you mean ${best}?` : ""}` +
    ` For example, tools/call {"name": "search_jobs", "arguments": {"query": "nurse"}}.`;
}
