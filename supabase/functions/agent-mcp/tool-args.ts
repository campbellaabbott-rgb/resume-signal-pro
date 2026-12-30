// A TOOL'S ARGUMENTS, READ AS THE CALLER MEANT THEM, OR SAID NOT APPLIED
// (lane fix/1121-connector-errors, items 2, 11 and 12; the live reads of
// 2026-11-21: search_jobs {keyword: "Recruiter", country: "IE"} answered every
// job in Ireland, total 3,525, with no error and no note, because a name the
// tool does not declare was dropped without a word).
//
// OWNER DECISION D3 (mcp-upgrade-3-2026-11-16/decisions.json): known
// misnamings are corrected and said; an unknown name is said and counted, and
// is NOT refused until a later lane has the 7-day count and a replay of 300 or
// more real argument shapes (before the Claude directory submission, C5);
// sponsorship and seniority names get fixed answers; string booleans are
// accepted and disclosed.
//
// PURE. The dispatcher hands this module the tool's accepted names, read off
// the registry (TOOLS and SEARCH_PROPERTIES in index.ts), so it holds no
// second list of them; it reads nothing and counts nothing. Every refusal it
// makes is answered in band BEFORE anything is counted; every answer it lets
// through carries the outcome it is counted under.
//
// 'SENT', DEFINED ONCE, for every reader of this lane: a value is sent unless
// it is undefined, null, a string that is empty after trimming, or an empty
// array. A key whose value is not sent is dropped before anything else is
// read: never aliased, never refused, never listed, never in conflict. So the
// shape a client sends when it fills unused optional fields with null or ""
// is the search it would have been without them.

import { BOARD_VENDORS, EMPLOYMENT_TYPES, EXPERIENCE_BANDS, JOB_CATEGORIES, WORK_MODES } from "../_shared/board-domains.ts";
import { jobRefText, parseJobId } from "./job-link.ts";
import { COUNTRY_CODES, countryArg, foldCountryName, readCountry } from "./country-names.ts";

/** A value the caller actually gave: not undefined, null, a blank string or an empty array. */
export function isSent(v: unknown): boolean {
  if (v === undefined || v === null) return false;
  if (typeof v === "string") return v.trim() !== "";
  if (Array.isArray(v)) return v.length > 0;
  return true;
}

/** The arguments with every key whose value was not sent dropped. */
export function dropUnsent(args: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(args).filter(([, v]) => isSent(v)));
}

/** A name as compared after the exact match: lower case, no underscores or hyphens. */
const loose = (name: string): string => name.toLowerCase().replace(/[_-]/g, "");

/**
 * THE ONE FIXED ALIAS TABLE, keyed by the loose form of the name sent. An
 * alias maps only to a name the tool accepts; on the two employer tools the
 * employer names map to companyTokens instead (EMPLOYER_ALIASES).
 */
const ALIASES: Readonly<Record<string, string>> = {
  keyword: "query", keywords: "query", q: "query", search: "query", term: "query", title: "query", role: "query",
  city: "location", place: "location", where: "location",
  countries: "country", countrycode: "country",
  company: "companies", employer: "companies", employers: "companies", companyname: "companies",
  companytoken: "companies", companytokens: "companies",
  experienceband: "experience",
  source: "vendor",
  pagesize: "limit", perpage: "limit", size: "limit", maxresults: "limit", count: "limit",
  jobid: "id", url: "id", link: "id",
  jobids: "ids",
  // Lane mcp/1219-every-call: the names a card's own fields and an AI's habits give a job.
  applyurl: "id", applylink: "id", applicationurl: "id", joburl: "id", joblink: "id", postingid: "id", postingurl: "id",
  posting: "id", job: "id", jobkey: "id", jobref: "id", reference: "id", ref: "id", uri: "id", href: "id", siteurl: "id",
  permalink: "id", identifier: "id", requisitionid: "id", reqid: "id",
  jobs: "ids", postings: "ids", postingids: "ids", applyurls: "ids", joburls: "ids", siteurls: "ids", jobidlist: "ids",
  searchquery: "query", searchterm: "query", searchterms: "query", text: "query", input: "query", prompt: "query",
  question: "query", jobtitle: "query", position: "query", occupation: "query",
};
/** On employer_hiring_record and employer_growth: every employer name the caller may send. */
const EMPLOYER_ALIASES: ReadonlySet<string> = new Set([
  "company", "companies", "companytoken", "companytokens", "companyname", "employer", "employers", "name", "names",
  // Lane mcp/1219-every-call: what else an AI calls the employer, and a job of
  // theirs (an id or link names its employer; employerEntryOf).
  "companynames", "employername", "employernames", "token", "tokens", "org", "orgs", "organization", "organizations",
  "organisation", "organisations", "businessname", "brand", "firm", "companyid", "companyurl", "domain", "website",
  "query", "q", "search", "keyword", "keywords", "url", "link", "id", "jobid", "ids", "jobids",
]);

/**
 * ONE JOB ID SENT UNDER THE OTHER TOOL'S NAME (lane fix/1122-connector-r2,
 * N2), keyed by the argument it is read as, each entry the loose form of a
 * name sent. Read in a second pass, after every other name is placed, and only
 * on a tool that takes that argument and not the other one (get_jobs and
 * check_jobs_open take ids; get_job, apply_myself and fetch take id), and
 * only while that argument holds no value yet. Never in ALIASES: rule (3)
 * would refuse a call that sends both names, and such calls answer today.
 */
export const CROSS_ID_ALIASES: Readonly<Record<"ids" | "id", readonly string[]>> = {
  ids: [
    "id", "jobid", "url", "link", "urls", "links",
    "job", "posting", "postingid", "applyurl", "joburl", "siteurl", "uri", "href", "reference",
  ],
  id: ["ids", "jobids", "urls", "links", "jobs", "postings", "postingids", "applyurls", "joburls", "siteurls"],
};
/** The argument a cross-tool id name is read as on this tool, or undefined. */
function crossIdTargetOf(accepted: Readonly<Record<string, DeclaredArg>>, name: string): "ids" | "id" | undefined {
  const l = loose(name);
  const takes = (n: string) => Object.prototype.hasOwnProperty.call(accepted, n);
  if (takes("ids") && !takes("id") && CROSS_ID_ALIASES.ids.includes(l)) return "ids";
  if (takes("id") && !takes("ids") && CROSS_ID_ALIASES.id.includes(l)) return "id";
  return undefined;
}

/** A declared argument as the registry declares it: its type, and its enum where it has one. */
export type DeclaredArg = { type?: unknown; enum?: readonly unknown[] };

export type ToolArgSpec = {
  tool: string;
  /** The names the tool accepts, with their declared shapes. */
  accepted: Readonly<Record<string, DeclaredArg>>;
  /**
   * True on the search tools: a name still unknown is said on the answer's
   * first line and counted would_refuse (D3: refused in a later lane), and
   * the sponsorship and seniority names get their fixed answers.
   */
  strict: boolean;
  /** True on the search tools: `page` (which no tool declares) is read as the first page or refused. */
  pages: boolean;
  /** On `search` only: search_jobs' names, so a filter sent here is pointed there. */
  searchJobsNames?: readonly string[];
  /** On the employer tools: employer names map to this argument. */
  employerArg?: string;
  /** The most ids get_jobs reads in one call, named when a one-id tool is sent several (N2). */
  getJobsMax?: number;
  /**
   * The argument a tool's arguments are read as when they arrive as a bare
   * value, not an object: "nurse" to search as its query, an id to get_job as
   * its id, a list to get_jobs as its ids (lane mcp/1219-every-call).
   */
  primaryArg?: string;
};

export type ArgNotes = {
  /**
   * The lines the answer opens with: each sent name that was not applied, and
   * why. The dispatcher puts them in the answer's first text block, so an AI
   * that reads only the top sees them.
   */
  notApplied?: string[];
  /** Each name not sent as declared, and the name it was read as. */
  argumentsRead?: Record<string, string>;
  /** Each value read as another (a string boolean, a sort synonym), keyed by the value as sent. */
  valuesRead?: Record<string, string | boolean>;
  /** Names not applied to this answer: unknown, fixed-answer, or a filter sent to `search`. */
  ignoredArguments?: string[];
  /**
   * An unknown name within two edits of a name the tool takes, and that name.
   * Never `didYouMean`: that key is the board's own spelling suggestion for
   * the search words, a string in search_jobs' outputSchema, and a client
   * that checks structuredContent against it refused the answer.
   */
  argumentDidYouMean?: Record<string, string>;
  /** Said when `page` was read as the first page. */
  pageNote?: string;
  /** Each value read as the nearest one the board takes, as a sentence (readLenientSearchValues). */
  valuesNote?: string[];
  /** The tool name sent, the tool it was read as, and the first-line sentence (tool-names.ts; set by the dispatcher). */
  toolNameRead?: { sent: string; read: string; line: string };
};

/**
 * How an answered call is counted (D3, 20261206130000): would_refuse when a
 * search tool was sent a name it does not take (the count the later refusal
 * is switched on from), corrected when a name or a value was read as another
 * or a fixed answer was given, else ok.
 */
export type ArgOutcome = "ok" | "corrected" | "would_refuse";

export type ArgReading =
  | { ok: true; args: Record<string, unknown>; notes: ArgNotes; outcome: ArgOutcome }
  | { ok: false; message: string; fix: string };

const refuse = (message: string, fix: string): ArgReading => ({ ok: false, message, fix });

/** A call's arguments that work, for the tool's refusal of arguments that are not an object. */
function argumentsExample(spec: ToolArgSpec): string {
  if (spec.primaryArg === "id") return `{"id": "greenhouse:acme:12345"}`;
  if (spec.primaryArg === "ids") return `{"ids": ["greenhouse:acme:12345"]}`;
  if (spec.primaryArg === "companyTokens") return `{"companyTokens": ["Stripe"]}`;
  return `{"query": "nurse", "location": "Dublin"}`;
}

/** A string of JSON, read as the object it holds; anything else as sent. */
function asObject(raw: unknown): { ok: true; value: Record<string, unknown> } | { ok: false } {
  if (raw === undefined || raw === null) return { ok: true, value: {} };
  let v = raw;
  if (typeof v === "string") {
    if (!v.trim()) return { ok: true, value: {} };
    try {
      v = JSON.parse(v);
    } catch {
      return { ok: false };
    }
  }
  if (!v || typeof v !== "object" || Array.isArray(v)) return { ok: false };
  return { ok: true, value: v as Record<string, unknown> };
}

/**
 * Arguments sent as a bare value (lane mcp/1219-every-call): a string that is
 * not a JSON object ("nurse", an id, a link), a JSON string or number, or an
 * array. The value, or undefined when it is none of those.
 */
function bareArguments(raw: unknown, primaryArg?: string): unknown {
  // A list is arguments only for a tool whose one argument is a list (get_jobs, check_jobs_open);
  // to any other tool it stays an argument error.
  const listOk = primaryArg === "ids";
  if (Array.isArray(raw)) return raw.length && listOk ? raw : undefined;
  if (typeof raw === "number" && Number.isFinite(raw)) return String(raw);
  if (typeof raw !== "string") return undefined;
  const t = raw.trim();
  if (!t || t.startsWith("{")) return undefined;
  try {
    const v = JSON.parse(t);
    if (typeof v === "string" || typeof v === "number") return String(v).trim() || undefined;
    if (Array.isArray(v)) return v.length && listOk ? v : undefined;
    return undefined;
  } catch {
    return t;
  }
}

/** true, false, 1, 0, or the strings true, false, yes, no, 1 and 0 in any case: the boolean, else null (D3). */
function asBoolean(v: unknown): boolean | null {
  if (v === true || v === false) return v;
  if (v === 1) return true;
  if (v === 0) return false;
  if (typeof v === "string") {
    const t = v.trim().toLowerCase();
    if (t === "true" || t === "yes" || t === "1") return true;
    if (t === "false" || t === "no" || t === "0") return false;
  }
  return null;
}

/**
 * A declared enum's synonyms (spec-3, D3), keyed by the argument: read as the
 * enum's own value and said in valuesRead. Only what spec-3 lists; any other
 * value outside the enum is still refused listing it.
 */
const ENUM_SYNONYMS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  sort: { date: "newest", recent: "newest", latest: "newest", posted: "newest", newest_first: "newest" },
};

/** A value as the synonym tables compare it: trimmed, lower case, spaces and hyphens to underscores. */
const valueSpelling = (v: string): string => v.trim().toLowerCase().replace(/[\s-]+/g, "_");

/**
 * THE FIXED ANSWERS (spec-3 M6, F8), keyed by the loose form of the name: the
 * board cannot apply these, so they are never applied, and the note says what
 * to do instead. The value is never read, so nothing about a person's work
 * authorisation is read or stored. The spec's wording said includeDescription
 * "requirements"; get_jobs declares it a boolean (a string there is refused)
 * and puts each posting's requirements first, so the note says true.
 */
const SPONSORSHIP_ARG_NOTE =
  `The board cannot filter on this. Read each posting's own lines (get_jobs with includeDescription true, requirements first) and ask the person.`;
const SENIORITY_ARG_NOTE =
  `Put the level in query as a title word (for example "senior"). The experience filter covers about 39% of postings.`;
const FIXED_ANSWERS: Readonly<Record<string, string>> = {
  sponsorship: SPONSORSHIP_ARG_NOTE, visa: SPONSORSHIP_ARG_NOTE, visasponsorship: SPONSORSHIP_ARG_NOTE,
  requiressponsorship: SPONSORSHIP_ARG_NOTE, workauthorization: SPONSORSHIP_ARG_NOTE, workauthorisation: SPONSORSHIP_ARG_NOTE,
  clearance: SPONSORSHIP_ARG_NOTE,
  seniority: SENIORITY_ARG_NOTE, level: SENIORITY_ARG_NOTE, senioritylevel: SENIORITY_ARG_NOTE, experiencelevel: SENIORITY_ARG_NOTE,
};

/** Levenshtein distance, stopping early once past `cap`. */
function editDistance(a: string, b: string, cap: number): number {
  if (Math.abs(a.length - b.length) > cap) return cap + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (cur[j] < rowMin) rowMin = cur[j];
    }
    if (rowMin > cap) return cap + 1;
    prev = cur;
  }
  return prev[b.length];
}

/**
 * The accepted name an unknown one is within two edits of (compared in the
 * loose form), the nearest first and ties in the registry's order; else
 * undefined. Offered only toward names the tool takes, so never toward a
 * fixed-answer name.
 */
export function didYouMeanOf(name: string, acceptedNames: readonly string[]): string | undefined {
  const l = loose(name);
  let best: string | undefined;
  let bestD = 3;
  for (const n of acceptedNames) {
    const d = editDistance(l, loose(n), 2);
    if (d < bestD) { best = n; bestD = d; }
  }
  return bestD <= 2 ? best : undefined;
}

/** At most this many names are quoted in one not-applied line; the rest are counted. */
const NAMES_QUOTED = 8;
const quoted = (names: readonly string[]): string => {
  const shown = names.slice(0, NAMES_QUOTED).map((n) => JSON.stringify(n.slice(0, 40)));
  const rest = names.length - shown.length;
  if (rest > 0) return `${shown.join(", ")} and ${rest} more`;
  return shown.length < 2 ? shown.join("") : `${shown.slice(0, -1).join(", ")} or ${shown[shown.length - 1]}`;
};

/** The first-line sentence for unknown names (lane item 2, D3), with the did-you-means. */
function unknownLine(tool: string, unknown: readonly string[], acceptedNames: readonly string[], dym: Record<string, string>): string {
  const one = unknown.length === 1;
  const base = `${tool} does not take ${quoted(unknown)}, so ${one ? "it was" : "they were"} not applied. It takes: ${acceptedNames.join(", ")}.`;
  const hints = unknown.filter((n) => dym[n]).slice(0, NAMES_QUOTED);
  if (!hints.length) return base;
  if (one) return `${base} Did you mean ${dym[unknown[0]]}?`;
  return `${base} Did you mean ${hints.map((n) => `${dym[n]} for ${JSON.stringify(n.slice(0, 40))}`).join(", ")}?`;
}

/**
 * THE READER. (1) arguments sent as a JSON string are parsed; anything that is
 * then not a plain object is an argument error. Unsent keys are dropped. (2) A
 * sent name is matched exactly; then ignoring case, underscores and hyphens
 * (so /v1's spellings work); then through the fixed alias table. (3) Two sent
 * names that land on one accepted name with different values are refused
 * naming both. (4) On the search tools (D3) a name still unknown is never
 * applied and NOT refused: the call is answered without it, the name is in
 * ignoredArguments (with argumentDidYouMean when two edits or fewer from a name the
 * tool takes), the first line says so, and the call counts would_refuse.
 * `search` answers a filter on query alone and says search_jobs takes it.
 * The sponsorship and seniority names get their fixed answers. (4a) On the
 * search tools `page` 0 or 1 is the first page, said; any other page is
 * refused. (5) Elsewhere an unknown name is answered without, and listed.
 * (6) A declared boolean takes true, false, 1, 0 and the strings true, false,
 * yes, no, 1 and 0; a declared enum takes one of its values (in any case) or a
 * listed synonym (sort date as newest); a value read as another is said in
 * valuesRead; anything else is refused naming what it takes. (7)
 * argumentsRead names every name not sent as declared.
 */
export function readToolArgs(spec: ToolArgSpec, raw: unknown): ArgReading {
  let parsed = asObject(raw);
  const bare = !parsed.ok && spec.primaryArg ? bareArguments(raw, spec.primaryArg) : undefined;
  if (bare !== undefined && spec.primaryArg) parsed = { ok: true, value: { [spec.primaryArg]: bare } };
  if (!parsed.ok) {
    return refuse(
      `${spec.tool} takes its arguments as one JSON object of names and values.`,
      `Send arguments like ${argumentsExample(spec)}${spec.tool === "search_jobs" ? "" : ` (the names ${spec.tool} takes are in tools/list)`}.`,
    );
  }
  const sent = dropUnsent(parsed.value);
  const acceptedNames = Object.keys(spec.accepted);
  const byLoose = new Map(acceptedNames.map((n) => [loose(n), n]));
  const args: Record<string, unknown> = {};
  const from: Record<string, string> = {};
  const argumentsRead: Record<string, string> = {};
  const ignored: string[] = [];
  const unknown: string[] = [];
  const pointed: string[] = [];
  const fixed: string[] = [];
  const crossSent: Array<{ name: string; value: unknown; target: "ids" | "id" }> = [];
  const idLines: string[] = [];
  let pageNote: string | undefined;

  for (const [name, value] of Object.entries(sent)) {
    let target: string | undefined = Object.prototype.hasOwnProperty.call(spec.accepted, name) ? name : byLoose.get(loose(name));
    if (!target && spec.employerArg && EMPLOYER_ALIASES.has(loose(name))) target = spec.employerArg;
    if (!target) {
      const alias = Object.prototype.hasOwnProperty.call(ALIASES, loose(name)) ? ALIASES[loose(name)] : undefined;
      if (alias && Object.prototype.hasOwnProperty.call(spec.accepted, alias)) target = alias;
    }
    if (!target) {
      const cross = crossIdTargetOf(spec.accepted, name);
      if (cross) { crossSent.push({ name, value, target: cross }); continue; }
    }
    if (!target) {
      if (loose(name) === "page" && spec.pages) {
        const n = Number(typeof value === "string" ? value.trim() : value);
        if (n === 0 || n === 1) {
          ignored.push(name);
          pageNote = "page is not read here: this is the first page, and the next page is offset = nextOffset.";
          continue;
        }
        return refuse(`${spec.tool} pages by offset: send offset = nextOffset from the previous answer.`, `Leave page out; send offset = nextOffset, e.g. {"query": "nurse", "offset": 10} (0 for the first page).`);
      }
      if (spec.searchJobsNames) {
        const alias = Object.prototype.hasOwnProperty.call(ALIASES, loose(name)) ? ALIASES[loose(name)] : undefined;
        const sj = spec.searchJobsNames.find((n) => n === name || loose(n) === loose(name)) ?? (alias && spec.searchJobsNames.includes(alias) ? alias : undefined);
        if (sj) { pointed.push(name); ignored.push(name); continue; }
      }
      if (spec.strict && Object.prototype.hasOwnProperty.call(FIXED_ANSWERS, loose(name))) {
        // Never applied, and its value never read (nothing about work authorisation is kept).
        fixed.push(FIXED_ANSWERS[loose(name)]);
        ignored.push(name);
        continue;
      }
      if (spec.strict) unknown.push(name);
      ignored.push(name);
      continue;
    }
    if (Object.prototype.hasOwnProperty.call(args, target)) {
      // A card's id and its link sent together (lane mcp/1219-every-call): the
      // one that reads as the board's id is kept, the other is said not applied.
      if (target === "id" && JSON.stringify(args[target]) !== JSON.stringify(value)) {
        const keepNew = !parseJobId(jobRefText(args[target])) && !!parseJobId(jobRefText(value));
        const dropped = keepNew ? from[target] : name;
        if (keepNew) {
          if (from[target] !== target) delete argumentsRead[from[target]];
          args[target] = value;
          from[target] = name;
          if (target !== name) argumentsRead[name] = target;
        }
        ignored.push(dropped);
        idLines.push(`${JSON.stringify(dropped.slice(0, 40))} was not applied: ${spec.tool} read ${JSON.stringify(from[target].slice(0, 40))} as the job.`);
        continue;
      }
      if (JSON.stringify(args[target]) !== JSON.stringify(value)) {
        return refuse(
          `${spec.tool} was sent both "${from[target]}" and "${name}", which are the same argument (${target}), with different values.`,
          `Send ${target} once, e.g. {"${target}": ${JSON.stringify(args[target]).slice(0, 80)}}.`,
        );
      }
      continue;
    }
    args[target] = value;
    from[target] = name;
    if (target !== name) argumentsRead[name] = target;
  }

  // (3a) THE SECOND PASS (N2): a job id sent under the other tool's name is
  // read only when the argument it lands on holds no value yet; otherwise it
  // is not applied, and the first line says so. On ids the values are
  // gathered in the order sent; on id exactly one entry is read, and several
  // are refused before anything is counted.
  const crossLines: string[] = [];
  if (crossSent.length) {
    const target = crossSent[0].target;
    if (Object.prototype.hasOwnProperty.call(args, target)) {
      for (const c of crossSent) {
        ignored.push(c.name);
        crossLines.push(`${JSON.stringify(c.name.slice(0, 40))} was not applied: ${spec.tool} was sent ${target}.`);
      }
    } else if (target === "ids") {
      const gathered: unknown[] = [];
      for (const c of crossSent) {
        if (Array.isArray(c.value)) gathered.push(...c.value);
        else gathered.push(c.value);
        argumentsRead[c.name] = "ids";
      }
      args.ids = gathered;
      from.ids = crossSent[0].name;
    } else {
      const entries = splitIds(crossSent.map((c) => c.value), (s) => parseJobId(s) !== null);
      if (entries.length > 1) {
        return refuse(
          `${spec.tool} takes one id; get_jobs takes up to ${spec.getJobsMax ?? 10}.`,
          `Send one id, e.g. {"id": "greenhouse:acme:12345"}, or send the list to get_jobs as ids: {"ids": ["greenhouse:acme:12345", "lever:acme:2f0c6c4e-9a8b-4c1d-8e2f-0a1b2c3d4e5f"]}.`,
        );
      }
      if (entries.length === 1) {
        args.id = entries[0];
        from.id = crossSent[0].name;
        for (const c of crossSent) argumentsRead[c.name] = "id";
      } else {
        for (const c of crossSent) ignored.push(c.name);
      }
    }
  }

  // (6) THE VALUES OF THE DECLARED BOOLEANS AND ENUMS.
  const valuesRead: Record<string, string | boolean> = {};
  for (const [target, value] of Object.entries(args)) {
    const decl = spec.accepted[target] ?? {};
    if (decl.type === "boolean") {
      const b = asBoolean(value);
      if (b === null) {
        return refuse(`${target} takes true or false (or yes, no, 1, 0), got ${JSON.stringify(value)}.`, `Send {"${target}": true}, or leave it out.`);
      }
      if (value !== b) valuesRead[String(value).trim()] = b;
      args[target] = b;
      continue;
    }
    if (Array.isArray(decl.enum) && decl.enum.length) {
      const choices = decl.enum.map((x) => String(x));
      const t = typeof value === "string" ? value.trim().toLowerCase() : "";
      let hit = choices.find((c) => c.toLowerCase() === t);
      if (!hit && typeof value === "string") {
        const syn = ENUM_SYNONYMS[target]?.[valueSpelling(value)];
        if (syn && choices.includes(syn)) {
          hit = syn;
          valuesRead[value.trim()] = syn;
        }
      }
      if (!hit) {
        return refuse(`${target} takes one of: ${choices.join(", ")}; got ${JSON.stringify(value)}.`, `Send ${target} as one of those, e.g. {"${target}": ${JSON.stringify(choices[0])}}, or leave it out.`);
      }
      args[target] = hit;
    }
  }

  // (4) WHAT WAS NOT APPLIED, said first (D3).
  const notApplied: string[] = [...idLines, ...crossLines];
  const didYouMean: Record<string, string> = {};
  for (const n of unknown) {
    const d = didYouMeanOf(n, acceptedNames);
    if (d) didYouMean[n] = d;
  }
  if (pointed.length) notApplied.push(`${spec.tool} takes only query; search_jobs takes location, country and the other filters.`);
  if (unknown.length) notApplied.push(unknownLine(spec.tool, unknown, acceptedNames, didYouMean));
  for (const line of fixed) if (!notApplied.includes(line)) notApplied.push(line);

  if (bare !== undefined && spec.primaryArg) argumentsRead["(arguments)"] = spec.primaryArg;
  const notes: ArgNotes = {};
  if (notApplied.length) notes.notApplied = notApplied;
  if (Object.keys(argumentsRead).length) notes.argumentsRead = argumentsRead;
  if (Object.keys(valuesRead).length) notes.valuesRead = valuesRead;
  if (ignored.length) notes.ignoredArguments = ignored;
  if (Object.keys(didYouMean).length) notes.argumentDidYouMean = didYouMean;
  if (pageNote) notes.pageNote = pageNote;
  const outcome: ArgOutcome = unknown.length || pointed.length
    ? "would_refuse"
    : fixed.length || notes.argumentsRead || notes.valuesRead
    ? "corrected"
    : "ok";
  return { ok: true, args, notes, outcome };
}

// ── item 11: the four closed-set filters and the vendor list ────────────────

/** The board's own sets (the EXISTING, unchanged _shared/board-domains.ts). */
export const FILTER_SETS: Readonly<Record<"workMode" | "employmentType" | "experience" | "category", readonly string[]>> = {
  workMode: WORK_MODES,
  employmentType: EMPLOYMENT_TYPES,
  experience: EXPERIENCE_BANDS,
  category: JOB_CATEGORIES,
};
/** The board's caps (job-board/filters.ts CATEGORY_LIMIT and the vendor cap). */
export const CATEGORIES_PER_SEARCH = 3;
export const VENDORS_PER_SEARCH = 8;

/** What a model types, read as the board's word: one short fixed table, applied after the spelling rule. */
const VALUE_SYNONYMS: Readonly<Record<string, string>> = {
  junior: "entry", entry_level: "entry", mid_level: "mid", intern: "internship", temp: "temporary",
  contractor: "contract", wfh: "remote", work_from_home: "remote",
};
/** spec-3's value synonyms (D3) that belong to one filter only, so they never read another filter's word. */
const SCOPED_VALUE_SYNONYMS: Readonly<Partial<Record<"workMode" | "employmentType" | "experience" | "category", Readonly<Record<string, string>>>>> = {
  workMode: { remote_only: "remote", in_office: "onsite", office: "onsite" },
  experience: { graduate: "entry", grad: "entry" },
};

/**
 * THE NEAREST REAL VALUE (lane feat/1229-mcp-lenient-args; findings
 * demand-led-1229 section 4: 69 of 505 connector calls in a week were refused
 * for their arguments, and agents speak in titles and plain words, not in the
 * board's slugs). Each entry maps to a value of the board's own set (a test
 * holds every target to FILTER_SETS), and each mapping is said back, in
 * valuesRead and in valuesNote's sentence. Experience follows the board's own
 * title rule (job-board/experience.ts bandFromTitle): lead, staff and
 * principal titles are filed senior; director, VP, head-of and chief titles
 * are filed expert, the board's executive band. A word with no honest nearest
 * value (manager, per diem, PRN, permanent) is not here and is still refused,
 * listing the set.
 */
export const NEAREST_VALUE_SYNONYMS: Readonly<Record<"employmentType" | "experience" | "category", Readonly<Record<string, string>>>> = {
  experience: {
    lead: "senior", principal: "senior", sr: "senior", "sr.": "senior", senior_level: "senior",
    director: "expert", vp: "expert", vice_president: "expert", head: "expert", head_of: "expert",
    executive: "expert", exec: "expert", chief: "expert", c_level: "expert", c_suite: "expert",
    beginner: "entry", no_experience: "entry", new_grad: "entry", early_career: "entry", intermediate: "mid",
  },
  employmentType: { seasonal: "temporary", freelance: "contract", freelancer: "contract", ft: "full_time", pt: "part_time" },
  category: {
    tech: "engineering", technology: "engineering", software: "engineering", software_engineering: "engineering",
    software_development: "engineering", developer: "engineering", programming: "engineering", engineer: "engineering",
    ai: "data_ai", data_science: "data_ai", analytics: "data_ai", machine_learning: "data_ai", ml: "data_ai", artificial_intelligence: "data_ai",
    ux: "design", ui: "design", ux_design: "design", ui_ux: "design", ux_ui: "design", graphic_design: "design", creative: "design",
    product_management: "product",
    advertising: "marketing", digital_marketing: "marketing",
    business_development: "sales",
    support: "customer", customer_service: "customer", customer_support: "customer", customer_success: "customer", call_center: "customer", customer_care: "customer",
    accounting: "finance", accountant: "finance", bookkeeping: "finance", banking: "finance",
    law: "legal", lawyer: "legal", attorney: "legal", paralegal: "legal",
    hr: "people_hr", human_resources: "people_hr", people: "people_hr", recruiting: "people_hr", recruitment: "people_hr", talent: "people_hr", talent_acquisition: "people_hr",
    logistics: "operations", warehouse: "operations", warehousing: "operations", supply_chain: "operations", transportation: "operations", manufacturing: "operations", fulfillment: "operations", ops: "operations",
    nursing: "healthcare", nurse: "healthcare", medical: "healthcare", health: "healthcare", health_care: "healthcare", clinical: "healthcare", hospital: "healthcare",
    research: "science", lab: "science", laboratory: "science",
    teaching: "education", teacher: "education", academic: "education", tutoring: "education",
    hospitality: "hospitality_retail", retail: "hospitality_retail", restaurant: "hospitality_retail", food_service: "hospitality_retail", hotel: "hospitality_retail",
    cybersecurity: "security", cyber_security: "security", cyber: "security", infosec: "security", information_security: "security",
    administrative: "admin", administration: "admin", clerical: "admin", office_admin: "admin", administrative_support: "admin",
  },
};

/** The nearest real value a lenient entry maps to, or undefined (only the NEAREST_VALUE_SYNONYMS table). */
function nearestValueOf(entry: string, name: "workMode" | "employmentType" | "experience" | "category"): string | undefined {
  if (name === "workMode") return undefined;
  const s = entry.trim().toLowerCase().replace(/[\s-]+/g, "_");
  const t = NEAREST_VALUE_SYNONYMS[name];
  return Object.prototype.hasOwnProperty.call(t, s) ? t[s] : undefined;
}

/** One entry's spelling: lower case, spaces and hyphens to underscores, fulltime and parttime and on_site to the board's forms. */
function filterSpelling(entry: string, name: "workMode" | "employmentType" | "experience" | "category"): string {
  const s = entry.trim().toLowerCase().replace(/[\s-]+/g, "_");
  const spelled = s === "fulltime" ? "full_time" : s === "parttime" ? "part_time" : s === "on_site" ? "onsite" : s;
  const scoped = SCOPED_VALUE_SYNONYMS[name];
  if (scoped && Object.prototype.hasOwnProperty.call(scoped, spelled)) return scoped[spelled];
  if (Object.prototype.hasOwnProperty.call(VALUE_SYNONYMS, spelled)) return VALUE_SYNONYMS[spelled];
  return nearestValueOf(entry, name) ?? spelled;
}

export type FilterValues =
  | { ok: true; values: Partial<Record<"workMode" | "employmentType" | "experience" | "category" | "vendor", string>>; valuesRead: Record<string, string> }
  | { ok: false; message: string; fix: string };

/** A sent filter value as its comma entries (an array's entries, or a string split on commas), blanks dropped. */
function entriesOf(v: unknown): string[] {
  return (Array.isArray(v) ? v : String(v).split(",")).map((x) => String(x ?? "").trim()).filter(Boolean);
}

/**
 * workMode, employmentType, experience, category and vendor, each SENT entry
 * read under its obvious spelling or refused with the set (never dropped, so
 * a page never answers a wider question than was asked). Unsent is no filter.
 */
export function readFilterValues(args: Record<string, unknown>): FilterValues {
  const values: Partial<Record<"workMode" | "employmentType" | "experience" | "category" | "vendor", string>> = {};
  const valuesRead: Record<string, string> = {};
  for (const name of ["workMode", "employmentType", "experience", "category"] as const) {
    if (!isSent(args[name])) continue;
    const set = FILTER_SETS[name];
    const out: string[] = [];
    for (const e of entriesOf(args[name])) {
      const v = filterSpelling(e, name);
      if (!set.includes(v)) {
        return {
          ok: false,
          message: `${name} ${JSON.stringify(e)} is not one this board files postings under. It takes: ${set.join(", ")}.`,
          fix: `Send ${name} as a comma list of those values, e.g. {"${name}": ${JSON.stringify(set.slice(0, 2).join(","))}}, or leave it out.`,
        };
      }
      if (v !== e) valuesRead[e] = v;
      if (!out.includes(v)) out.push(v);
    }
    if (name === "category" && out.length > CATEGORIES_PER_SEARCH) {
      return { ok: false, message: `category names ${out.length} categories; one search takes up to ${CATEGORIES_PER_SEARCH}.`, fix: `Send the three that matter most, e.g. {"category": ${JSON.stringify(out.slice(0, 3).join(","))}}.` };
    }
    if (out.length) values[name] = out.join(",");
  }
  if (isSent(args.vendor)) {
    const out: string[] = [];
    for (const e of entriesOf(args.vendor)) {
      const v = e.toLowerCase();
      if (!(BOARD_VENDORS as readonly string[]).includes(v)) {
        return {
          ok: false,
          message: `vendor ${JSON.stringify(e)} is not a hiring system this board reads. It reads: ${BOARD_VENDORS.join(", ")}.`,
          fix: `Send vendor as a comma list of those, e.g. {"vendor": "greenhouse,lever"}, or leave it out.`,
        };
      }
      if (v !== e) valuesRead[e] = v;
      if (!out.includes(v)) out.push(v);
    }
    if (out.length > VENDORS_PER_SEARCH) {
      return { ok: false, message: `vendor names ${out.length} hiring systems; one search takes up to ${VENDORS_PER_SEARCH}.`, fix: `Send up to eight, e.g. {"vendor": ${JSON.stringify(out.slice(0, 8).join(","))}}, or leave vendor out.` };
    }
    if (out.length) values.vendor = out.join(",");
  }
  return { ok: true, values, valuesRead };
}

/**
 * THE BACKSTOP (items 3 and 11): a board answer that names, in ignoredFilters,
 * a filter the caller sent answered a wider question than was asked. The
 * names it can hold for a value this reader passed.
 */
export const BACKSTOPPED_FILTERS: readonly string[] = ["country", "workMode", "employmentType", "experience", "category", "vendor"];

// ── item 12: job ids sent as one string ─────────────────────────────────────

/**
 * Ids as sent, each entry read: a string that starts with [ is a JSON array; a
 * string is split on commas, new lines and runs of spaces only when that gives
 * two or more pieces and EVERY piece reads as a job id or link (isId), so an
 * id that itself holds a comma or a space is never broken. An array's entries
 * are read the same way. An empty entry is dropped.
 */
export function splitIds(v: unknown, isId: (s: string) => boolean): string[] {
  const out: string[] = [];
  const one = (x: unknown): void => {
    if (x === undefined || x === null) return;
    if (Array.isArray(x)) { for (const y of x) one(y); return; }
    // A whole card or {id: ...} in the list is the job it names (lane mcp/1219-every-call).
    if (typeof x === "object") { const t = jobRefText(x); if (t) out.push(t); return; }
    const s = String(x).trim();
    if (!s) return;
    if (s.startsWith("[")) {
      try {
        const arr = JSON.parse(s);
        if (Array.isArray(arr)) { for (const y of arr) one(y); return; }
      } catch { /* not JSON: read as text below */ }
    }
    const pieces = s.split(/[,\n\r]+|\s{1,}/).map((p) => p.trim()).filter(Boolean);
    if (pieces.length >= 2 && pieces.every(isId)) out.push(...pieces);
    else out.push(s);
  };
  one(v);
  return out;
}

// ── round 2 (lane fix/1122-connector-r2): a page's size, and employer names ──

/**
 * THE PAGE A LIMIT ASKS FOR (a1, L4, N4): a value that is not a finite number
 * or is under 1 is read as the default page; a fraction is read down; above
 * the cap is cut. One reader for every clamp and for the note that says what
 * was applied, so the note can never disagree with the page.
 */
export function pageLimit(raw: unknown, cap: number, fallback: number): number {
  const n = Number(raw ?? fallback);
  if (!Number.isFinite(n) || n < 1) return fallback;
  return Math.min(cap, Math.floor(n));
}

/**
 * A LEGAL FORM, compared after lower-casing and removing dots, spaces, "/"
 * and "&" (N3): a closed list, so a piece of a comma list that is exactly one
 * of these, after another piece, is the tail of the name before it and never
 * an employer of its own.
 */
export const LEGAL_FORMS: ReadonlySet<string> = new Set([
  "inc", "incorporated", "llc", "ltd", "limited", "gmbh", "gmbhcokg", "co", "corp", "corporation", "plc",
  "sa", "sarl", "sas", "se", "bv", "ag", "kg", "nv", "lp", "llp", "pty", "ptyltd", "spa", "srl", "spzoo",
  "kk", "oy", "ab", "as", "asa",
]);
const legalFormSpelling = (s: string): string => s.toLowerCase().replace(/[.\s/&]+/g, "");
/** True when a piece is exactly a legal form. */
export function isLegalForm(piece: string): boolean {
  return LEGAL_FORMS.has(legalFormSpelling(piece));
}

/** A piece dropped from a comma string, and the piece it followed. */
export type DroppedLegalForm = { piece: string; base: string };

/**
 * The employer names a companies argument sends (N3). A comma string is split
 * as it always was; a piece that is exactly a legal form and follows another
 * piece is dropped (never sent, never merged back), and a lone legal form is
 * kept as sent. An array entry is sent whole.
 */
export function companyNamesOf(v: unknown, o: { split?: boolean } = {}): { names: string[]; dropped: DroppedLegalForm[] } {
  // An array is taken whole, unless it is a comma string's own pieces (o.split).
  if (Array.isArray(v) && !o.split) return { names: v.map((c) => String(c ?? "").trim()).filter(Boolean), dropped: [] };
  const pieces = (Array.isArray(v) ? v : String(v ?? "").split(",")).map((c) => String(c ?? "").trim()).filter(Boolean);
  const names: string[] = [];
  const dropped: DroppedLegalForm[] = [];
  for (let i = 0; i < pieces.length; i++) {
    if (i > 0 && isLegalForm(pieces[i])) {
      dropped.push({ piece: pieces[i], base: names[names.length - 1] });
      continue;
    }
    names.push(pieces[i]);
  }
  return { names, dropped };
}

/**
 * THE BOARD'S NAME FOLD, re-stated (agent-mcp imports nothing from
 * job-board): job-board/search-routing.ts foldTypeahead, which
 * resolveCompanyNames matches employer names by. A test holds the two equal.
 */
export const foldName = (s: string): string =>
  s.normalize("NFD").replace(/\p{M}+/gu, "").toLowerCase().replace(/ς/g, "σ").replace(/[^\p{L}\p{N}]+/gu, "");

/**
 * ONE EMPLOYER AS SENT, READ AS THE NAME OR TOKEN IT IS (lane
 * mcp/1219-every-call): an object's name or token; a job id or a job link, the
 * employer token it carries (greenhouse:stripe:123 is stripe); a careers link
 * or a domain, its employer label (careers.acme.co.uk and acme.com are acme;
 * boards.greenhouse.io/acme is acme). Anything else as sent.
 */
const EMPLOYER_FIELDS = ["name", "companyToken", "company_token", "token", "company", "companyName", "company_name", "employer"] as const;
const VENDOR_HOST = /(?:^|\.)(?:greenhouse\.io|lever\.co|ashbyhq\.com|workable\.com|smartrecruiters\.com|bamboohr\.com|recruitee\.com|teamtailor\.com|breezy\.hr|personio\.(?:de|com)|myworkdayjobs\.com|rippling\.com|pinpointhq\.com|applytojob\.com|icims\.com)$/i;
const SECOND_LEVEL = new Set(["co", "com", "org", "net", "ac", "gov", "edu"]);
export function employerEntryOf(v: unknown, depth = 0): string {
  if (v === undefined || v === null || depth > 3) return "";
  if (typeof v === "object" && !Array.isArray(v)) {
    for (const k of EMPLOYER_FIELDS) {
      const t = employerEntryOf((v as Record<string, unknown>)[k], depth + 1);
      if (t) return t;
    }
    return "";
  }
  const s = String(v).trim();
  if (!s) return "";
  const id = parseJobId(s);
  if (id) return id.split(":")[1] ?? s;
  const looksLink = /^https?:\/\//i.test(s) || /^(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)+(?:\/.*)?$/i.test(s);
  if (!looksLink || /\s/.test(s)) return s;
  let u: URL;
  try {
    u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
  } catch {
    return s;
  }
  const host = u.hostname.toLowerCase();
  if (VENDOR_HOST.test(host)) {
    const first = u.pathname.split("/").filter(Boolean)[0];
    const sub = host.split(".")[0];
    if (/(?:bamboohr|recruitee|teamtailor|breezy|personio|applytojob|icims)/.test(host) && !["www", "jobs", "boards", "job-boards", "apply", "careers"].includes(sub)) return sub;
    return first ?? s;
  }
  const labels = host.replace(/^www\./, "").split(".").filter(Boolean);
  if (labels.length < 2) return s;
  let i = labels.length - 2;
  if (i > 0 && SECOND_LEVEL.has(labels[i]) && labels[labels.length - 1].length === 2) i--;
  return labels[i] ?? s;
}

/** An employer argument as sent, each entry read by employerEntryOf; a comma string stays a comma string. */
export function employerArgOf(v: unknown): unknown {
  if (Array.isArray(v)) return v.map((x) => employerEntryOf(x)).filter(Boolean);
  if (v && typeof v === "object") return [employerEntryOf(v)].filter(Boolean);
  if (typeof v === "number") return String(v);
  if (typeof v !== "string") return v;
  const one = employerEntryOf(v);
  return one !== v.trim() ? one : v;
}

// ── lane feat/1229-mcp-lenient-args: the nearest real value, said ───────────

/** The 50 U.S. states and D.C., by their USPS codes (territories are their own ISO codes and read as those). */
const US_STATES: Readonly<Record<string, string>> = {
  AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado", CT: "Connecticut", DE: "Delaware",
  DC: "Washington, DC", FL: "Florida", GA: "Georgia", HI: "Hawaii", ID: "Idaho", IL: "Illinois", IN: "Indiana", IA: "Iowa",
  KS: "Kansas", KY: "Kentucky", LA: "Louisiana", ME: "Maine", MD: "Maryland", MA: "Massachusetts", MI: "Michigan", MN: "Minnesota",
  MS: "Mississippi", MO: "Missouri", MT: "Montana", NE: "Nebraska", NV: "Nevada", NH: "New Hampshire", NJ: "New Jersey", NM: "New Mexico",
  NY: "New York", NC: "North Carolina", ND: "North Dakota", OH: "Ohio", OK: "Oklahoma", OR: "Oregon", PA: "Pennsylvania", RI: "Rhode Island",
  SC: "South Carolina", SD: "South Dakota", TN: "Tennessee", TX: "Texas", UT: "Utah", VT: "Vermont", VA: "Virginia", WA: "Washington",
  WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming",
};
/**
 * A state sent as country, by its folded name, or by its code when that code
 * is no country's (TX, NY, FL; CA stays Canada, IN India, GA Gabon, as the
 * schema's "ISO-2 codes" says). Georgia never gets here: the country reader
 * refuses it naming both readings, and that refusal stands.
 */
const STATE_BY_FOLD: ReadonlyMap<string, string> = (() => {
  const m = new Map<string, string>();
  const iso = new Set(COUNTRY_CODES);
  for (const [code, name] of Object.entries(US_STATES)) {
    m.set(foldCountryName(name), name);
    if (!iso.has(code)) m.set(code.toLowerCase(), name);
  }
  m.set("district of columbia", "Washington, DC");
  m.set("washington dc", "Washington, DC");
  return m;
})();
/** A region that is a short list of countries, read as that list (each within the five-country cap). */
export const REGION_COUNTRIES: Readonly<Record<string, readonly string[]>> = {
  "north america": ["US", "CA", "MX"], dach: ["DE", "AT", "CH"], benelux: ["BE", "NL", "LU"],
  nordics: ["SE", "NO", "DK", "FI", "IS"], "nordic countries": ["SE", "NO", "DK", "FI", "IS"], scandinavia: ["SE", "NO", "DK"],
};
/** A region with more countries than one search takes: refused, with five of its countries to send. */
const REGION_EXAMPLES: Readonly<Record<string, string>> = {
  europe: "GB,DE,FR,NL,IE", eu: "DE,FR,NL,IE,ES", "european union": "DE,FR,NL,IE,ES", emea: "GB,DE,FR,AE,ZA",
  apac: "AU,SG,JP,IN,NZ", "asia pacific": "AU,SG,JP,IN,NZ", asia: "IN,SG,JP,PH,MY", latam: "BR,MX,AR,CO,CL",
  "latin america": "BR,MX,AR,CO,CL", "south america": "BR,AR,CO,CL,PE", "central america": "CR,PA,GT,HN,SV",
  africa: "ZA,NG,KE,EG,MA", "middle east": "AE,SA,IL,QA,TR", oceania: "AU,NZ,FJ,PG",
};
/** A country value that means "no country filter". */
const ANYWHERE: ReadonlySet<string> = new Set(["worldwide", "global", "anywhere", "international", "any", "all"]);
const REMOTE_WORDS: ReadonlySet<string> = new Set(["remote", "remote only", "fully remote", "wfh", "work from home"]);

/** The code a country entry reads as, or undefined. */
const codeOf = (entry: string): string | undefined => {
  const r = readCountry(entry);
  return "code" in r ? r.code : undefined;
};

export type LenientReading =
  | { ok: true; args: Record<string, unknown>; lines: string[] }
  | { ok: false; message: string; fix: string };

/**
 * THE SEARCH TOOLS' VALUES, READ AS THE NEAREST REAL ONE AND SAID (lane
 * feat/1229-mcp-lenient-args). Run by the dispatcher after readToolArgs, on
 * search_jobs, debug_search and fit_resume, before anything is counted. PURE.
 * (1) A fraction of maxAgeDays is rounded up (1.5 days is 2), of maxYears and
 * offset down (at most 1.5 years is at most 1; never a skipped row); 0 and negatives are left for searchBody
 * to refuse as before. (2) A country value the country reader refuses is read
 * entry by entry: a U.S. state is country US with the state as location (when
 * no location was sent; two states and no location are refused, one place
 * per search); remote is remote true; worldwide is no country filter; North
 * America, DACH, Benelux, Nordics and Scandinavia are their countries. Europe
 * and the other wide regions are refused naming five countries to send. Any
 * entry still unread (Atlantis, Georgia) leaves the value as sent, so the
 * country reader's own refusal stands. (3) An experience, employmentType or
 * category word in NEAREST_VALUE_SYNONYMS is said; readFilterValues maps it.
 * Every reading is a line in `lines`, which the answer carries as valuesNote.
 */
export function readLenientSearchValues(sent: Record<string, unknown>): LenientReading {
  const args: Record<string, unknown> = { ...sent };
  const lines: string[] = [];
  // maxYears rounds DOWN: the board keeps a row when its whole minYears <= maxYears,
  // so "at most 1.5 years" is exactly "at most 1"; rounding up would admit 2-year roles.
  for (const [name, up, unit] of [["maxAgeDays", true, "days"], ["maxYears", false, "years"], ["offset", false, "rows"]] as const) {
    const v = args[name];
    if (!isSent(v) || (typeof v !== "number" && typeof v !== "string")) continue;
    const n = Number(typeof v === "string" ? v.trim() : v);
    if (!Number.isFinite(n) || n <= 0 || Number.isInteger(n)) continue;
    const r = up ? Math.ceil(n) : Math.floor(n);
    // maxYears 0.5 has no whole reading the board applies (it takes 1-20): left for searchBody's refusal.
    if (name === "maxYears" && r < 1) continue;
    args[name] = r;
    lines.push(`${name} ${JSON.stringify(v)} was read as ${r}: it takes whole ${unit}, so the fraction was rounded ${up ? "up" : "down"}.`);
  }

  if (isSent(args.country) && countryArg(args.country).errors.length) {
    const raw = args.country;
    const pieces = (Array.isArray(raw) ? raw : String(raw).split(",")).map((x) => String(x ?? "").trim()).filter(Boolean);
    const kept: string[] = [];
    const states: string[] = [];
    const said: string[] = [];
    let remote = false;
    let readable = true;
    for (const p of pieces) {
      const r = readCountry(p);
      if ("code" in r) { if (!kept.some((k) => codeOf(k) === r.code)) kept.push(p); continue; }
      if ("ambiguous" in r) { readable = false; break; }
      const f = foldCountryName(p);
      const state = STATE_BY_FOLD.get(f);
      if (state) { states.push(state); if (!kept.some((k) => codeOf(k) === "US")) kept.push("US"); said.push(`country ${JSON.stringify(p)} is a U.S. state: searched as country US`); continue; }
      if (REMOTE_WORDS.has(f) && args.remote !== false) { remote = true; said.push(`country ${JSON.stringify(p)} was read as remote true`); continue; }
      if (ANYWHERE.has(f)) { said.push(`country ${JSON.stringify(p)} was read as no country filter (every country)`); continue; }
      if (Object.prototype.hasOwnProperty.call(REGION_COUNTRIES, f)) {
        for (const c of REGION_COUNTRIES[f]) if (!kept.some((k) => codeOf(k) === c)) kept.push(c);
        said.push(`country ${JSON.stringify(p)} was read as ${REGION_COUNTRIES[f].join(",")}`);
        continue;
      }
      if (Object.prototype.hasOwnProperty.call(REGION_EXAMPLES, f)) {
        return {
          ok: false,
          message: `country ${JSON.stringify(p)} is a region, and the country filter takes up to 5 countries. The regions it reads as countries are North America, DACH, Benelux, Nordics and Scandinavia.`,
          fix: `Send the countries that matter, e.g. {"country": ${JSON.stringify(REGION_EXAMPLES[f])}}, or leave country out to search every country.`,
        };
      }
      readable = false;
      break;
    }
    if (readable) {
      const location = isSent(args.location) ? String(args.location).trim() : "";
      const distinct = [...new Set(states)];
      if (distinct.length > 1 && !location) {
        return {
          ok: false,
          message: `country names ${distinct.length} U.S. states (${distinct.join(", ")}); a search takes one place.`,
          fix: `Send country US with one state in location, e.g. {"country": "US", "location": ${JSON.stringify(distinct[0])}}, and search each state on its own.`,
        };
      }
      if (distinct.length === 1 && !location) {
        args.location = distinct[0];
        said[said.findIndex((l) => l.includes("U.S. state"))] += ` with location ${JSON.stringify(distinct[0])}`;
      } else if (distinct.length && location) {
        for (let i = 0; i < said.length; i++) if (said[i].includes("U.S. state")) said[i] += `, with location ${JSON.stringify(location)} as sent`;
      }
      if (remote) args.remote = true;
      const codes = [...new Set(kept)];
      if (codes.length) args.country = codes.join(",");
      else delete args.country;
      // One line per distinct reading: "TX,TX,TX…" is not a line per entry.
      for (const l of said) if (!lines.includes(`${l}.`)) lines.push(`${l}.`);
    }
  }

  for (const name of ["experience", "employmentType", "category"] as const) {
    if (!isSent(args[name])) continue;
    for (const e of entriesOf(args[name])) {
      const v = nearestValueOf(e, name);
      const line = `${name} ${JSON.stringify(e)} was read as ${JSON.stringify(v)}, the nearest value the board files postings under.`;
      if (v && filterSpelling(e, name) === v && !lines.includes(line)) lines.push(line);
    }
  }
  return { ok: true, args, lines };
}
