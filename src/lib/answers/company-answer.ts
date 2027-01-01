/**
 * A COMPANY PAGE'S OPENING ANSWER (SEO + GEO round 52, 2027-01-01).
 *
 * Round 51's audit (seo-geo-0101/r51.md section 3) found that a crawler or an
 * AI reader fetching /jobs/company/<token> got the count, the names of the
 * top fields and countries and the pay line, while the page a person sees
 * after JS also printed how many roles sit in each field and country, how the
 * newest roles split by work mode, and how many of them state pay. This is
 * that paragraph, built once for both runtimes: the bake prints it in English
 * from ANSWER_EN, the React page prints it in the reader's language from the
 * board-ui shard (boardUi.answer.*), and src/test/seo-geo-r52-answer-strings
 * holds the English shard to ANSWER_EN letter for letter.
 *
 * Rules it keeps:
 *   - every part names its own read and the day of that read; a part whose
 *     day is unknown is not printed (a statistic names its date basis);
 *   - counts only, never a grade, a score or a word like "good"; no direction
 *     at all (the growth direction is the hiring line's, printed above it, on
 *     get_company_growth's own gate);
 *   - the work-mode, pay and early-career counts are of the board's NEWEST
 *     DATED OPEN ROLES (get_company_directory_facts, at most 400), and the
 *     sentence says so; a role with no stated mode is "no work mode stated",
 *     never on-site;
 *   - a read of fewer than ANSWER_MIN_READ roles, a count larger than the
 *     roles read, or three modes that sum past it print nothing (dropped,
 *     never clamped);
 *   - the field and country counts say whose they are: this board's own, or
 *     the whole hiring system the board sits on (S13-116).
 */

/** The fewest roles a directory read must hold before its split is printed. */
export const ANSWER_MIN_READ = 10;

/** The English templates. The bake prints these; the board-ui shard's English holds the same text. */
export const ANSWER_EN = {
  companyFieldsBoard: "On this board, open roles by field (read {{date}}): {{list}}.",
  companyFieldsSystem: "Across the hiring system this board is on, open roles by field (read {{date}}): {{list}}.",
  companyCountries: "By country, in the same read: {{list}}.",
  companyModes: "Of the {{read}} newest dated open roles we read on {{date}}, the board reads {{remote}} as remote, {{hybrid}} as hybrid and {{onsite}} as on-site; {{unstated}} state no work mode.",
  companyPay: "{{pay}} of those {{read}} state pay.",
  companyEntry: "{{entry}} of them are early-career by the board's own experience classification: the years the posting states, else its title, else the level its hiring system gives.",
  postingClosed: "No longer listed: the employer's feed stopped serving this posting on {{date}}.",
  postingOpen: "Open on the employer's own hiring system when this page was built, {{date}}.",
  postingRead: "The board last read this posting in the employer's feed on {{date}}.",
  postingChecked: "Checked against the board when this page was built, {{date}}.",
  postingMode: "Work mode, as the board read it from the posting: {{mode}}.",
  postingSystem: "Listed on {{system}}, the employer's own hiring system; the application happens there.",
  postingMore: "The board lists {{n}} open roles at this employer, counted {{date}}.",
  readingsNote: "The board's own count, printed on the homepage and the job board, was {{boardOpen}} open roles as of {{boardAt}}; this page's {{ownOpen}} was measured {{ownAt}}. They are separate readings of the board, each counted at its own time by its own query, and this page's open-role figures and shares are computed over this page's reading.",
  modeRemote: "remote",
  modeHybrid: "hybrid",
  modeOnsite: "on-site",
} as const;

export type AnswerKey = keyof typeof ANSWER_EN;

/** One sentence: its template key, its plain values, and (for a list sentence) its rows. */
export interface AnswerPart {
  key: AnswerKey;
  vars: Record<string, string | number>;
  list?: Array<{ label: string; n: number }>;
}

const isDay = (d: unknown): d is string => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d);
const isCount = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 0;

/** The board's newest dated open roles, as get_company_directory_facts counted them. */
export interface CompanyMixInput {
  read: number | null | undefined;
  remote: number | null | undefined;
  hybrid: number | null | undefined;
  onsite: number | null | undefined;
  pay: number | null | undefined;
  entry?: number | null | undefined;
  /** The day of the read (YYYY-MM-DD). */
  readOn: string | null | undefined;
}

export interface CompanyAnswerInput {
  /** Only an employer's own board gets an answer: never the federal listing site, an agency, or a name two systems share. */
  kind: "employer" | "agency" | "usajobs" | "collision";
  /** The largest named fields with their counts, and whose counts they are. */
  fields?: Array<{ label: string; n: number }> | null;
  fieldsScope?: "board" | "system" | null;
  /** The largest countries with their counts, from the same read as the fields (printed only beside them). */
  countries?: Array<{ label: string; n: number }> | null;
  /** The day the fields and countries were read. */
  fieldsReadOn?: string | null;
  mix?: CompanyMixInput | null;
}

const rowsOk = (rows: Array<{ label: string; n: number }> | null | undefined) =>
  (Array.isArray(rows) ? rows : []).filter((r) => r && typeof r.label === "string" && r.label.trim() && isCount(r.n) && r.n > 0).slice(0, 3);

/** The mix's figures when they make a reading, or null. */
export function mixReading(mix: CompanyMixInput | null | undefined): { read: number; remote: number; hybrid: number; onsite: number; unstated: number; pay: number | null; entry: number | null; readOn: string } | null {
  if (!mix || !isDay(mix.readOn) || !isCount(mix.read) || mix.read < ANSWER_MIN_READ) return null;
  const { read } = mix;
  if (![mix.remote, mix.hybrid, mix.onsite].every(isCount)) return null;
  const remote = mix.remote as number, hybrid = mix.hybrid as number, onsite = mix.onsite as number;
  if (remote + hybrid + onsite > read) return null;
  const within = (k: unknown) => (isCount(k) && k <= read ? k : null);
  return { read, remote, hybrid, onsite, unstated: read - remote - hybrid - onsite, pay: within(mix.pay), entry: within(mix.entry), readOn: mix.readOn };
}

/** The answer's sentences in order, or [] when the page holds nothing it can date. */
export function companyAnswer(input: CompanyAnswerInput | null | undefined): AnswerPart[] {
  if (!input || input.kind !== "employer") return [];
  const parts: AnswerPart[] = [];
  const fields = rowsOk(input.fields);
  if (fields.length && isDay(input.fieldsReadOn) && (input.fieldsScope === "board" || input.fieldsScope === "system")) {
    parts.push({ key: input.fieldsScope === "board" ? "companyFieldsBoard" : "companyFieldsSystem", vars: { date: input.fieldsReadOn }, list: fields });
    const countries = rowsOk(input.countries);
    if (countries.length) parts.push({ key: "companyCountries", vars: {}, list: countries });
  }
  const m = mixReading(input.mix);
  if (m) {
    parts.push({ key: "companyModes", vars: { read: m.read, date: m.readOn, remote: m.remote, hybrid: m.hybrid, onsite: m.onsite, unstated: m.unstated } });
    if (m.pay !== null) parts.push({ key: "companyPay", vars: { pay: m.pay, read: m.read } });
    if (m.entry !== null) parts.push({ key: "companyEntry", vars: { entry: m.entry } });
  }
  return parts;
}

/** How a runtime prints one part: a template lookup, a number format and a date format of its own. */
export interface AnswerRender {
  template: (key: AnswerKey) => string;
  num: (n: number) => string;
  day?: (d: string) => string;
}

const fill = (template: string, vars: Record<string, string>) =>
  template.replace(/\{\{\s*(\w+)\s*\}\}/g, (all, k) => (vars[k] !== undefined ? vars[k] : all));

/** The parts as one paragraph of plain text (the caller escapes it for HTML). */
export function renderAnswer(parts: readonly AnswerPart[], r: AnswerRender): string {
  return parts.map((p) => {
    const vars: Record<string, string> = {};
    for (const [k, v] of Object.entries(p.vars)) {
      // "@key" names another template: a word the reader's language prints (a work mode).
      vars[k] = typeof v === "number" ? r.num(v)
        : typeof v === "string" && v.startsWith("@") && v.slice(1) in ANSWER_EN ? r.template(v.slice(1) as AnswerKey)
        : k === "date" && r.day ? r.day(v) : String(v);
    }
    if (p.list) vars.list = p.list.map((x) => `${x.label}: ${r.num(x.n)}`).join("; ");
    return fill(r.template(p.key), vars);
  }).join(" ");
}

/**
 * An English calendar day as the React page prints it for an English reader
 * (src/lib/format.ts date(): en-GB, the day itself in UTC), so the bake and
 * the page print the same sentence letter for letter.
 */
export const englishDay = (d: string): string => {
  const t = Date.parse(`${d}T00:00:00Z`);
  return Number.isFinite(t) ? new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(t)) : d;
};

/** The bake's renderer: the English templates, en-US numbers (format.ts count for "en"), English days. */
export const ENGLISH_RENDER: AnswerRender = {
  template: (key) => ANSWER_EN[key],
  num: (n) => n.toLocaleString("en-US"),
  day: englishDay,
};

/** One get_company_directory_facts row (raw, as PostgREST answers it) as the answer's mix, or null. */
export function mixOfFactsRow(row: unknown): CompanyMixInput | null {
  if (!row || typeof row !== "object" || Array.isArray(row)) return null;
  const r = row as Record<string, unknown>;
  const int = (v: unknown): number | null => (typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : typeof v === "string" && /^\d+$/.test(v) ? Number(v) : null);
  const t = typeof r.read_at === "string" ? Date.parse(r.read_at) : NaN;
  return {
    read: int(r.read_n), remote: int(r.remote_n), hybrid: int(r.hybrid_n), onsite: int(r.onsite_n), pay: int(r.pay_n), entry: int(r.entry_n),
    readOn: Number.isFinite(t) ? new Date(t).toISOString().slice(0, 10) : null,
  };
}

/** Whether one get_company_intel answer carries the board's own keys (migration 20261231030000; the bake's hasBoardKeys). */
const hasBoardKeys = (intel: Record<string, unknown>): boolean =>
  Number.isInteger(intel.board_open) && (intel.board_open as number) >= 0 && Array.isArray(intel.board_categories) && Array.isArray(intel.board_countries);

/**
 * THE ANSWER'S INPUT FROM ONE PAGE'S OWN READS, the same for both runtimes:
 * get_company_intel's answer as PostgREST returns it (the board's own field
 * and country counts when it carries them, scope "board"; else the whole
 * hiring system's, scope "system"), the day it was read, and the directory
 * read's mix. The caller names the fields and countries in its own language.
 */
export function answerInputFromReads({ intel, intelOn, mix, kind, fieldLabel, countryName }: {
  intel: unknown;
  intelOn: string | null | undefined;
  mix: CompanyMixInput | null | undefined;
  kind: CompanyAnswerInput["kind"];
  fieldLabel: (slug: string) => string | null | undefined;
  countryName: (code: string) => string | null | undefined;
}): CompanyAnswerInput {
  const i = intel && typeof intel === "object" && !Array.isArray(intel) ? (intel as Record<string, unknown>) : null;
  const board = !!i && hasBoardKeys(i);
  const list = (v: unknown) => (Array.isArray(v) ? v : []) as Array<Record<string, unknown>>;
  const cats = i ? list(board ? i.board_categories : i.categories) : [];
  const ctry = i ? list(board ? i.board_countries : i.countries) : [];
  const ok = (r: Record<string, unknown>, key: string) => !!r && typeof r[key] === "string" && !!r[key] && isCount(r.n) && (r.n as number) > 0;
  const named = (rows: Array<Record<string, unknown>>, key: string, name: (v: string) => string | null | undefined) => rows
    .filter((r) => ok(r, key) && r[key] !== "other").slice(0, 3)
    .map((r) => ({ label: String(name(String(r[key])) ?? ""), n: r.n as number }))
    .filter((r) => r.label);
  const fields = named(cats, "category", fieldLabel);
  return {
    kind,
    fields,
    countries: named(ctry, "country", countryName),
    fieldsScope: fields.length ? (board ? "board" : "system") : null,
    fieldsReadOn: i ? intelOn ?? null : null,
    mix: mix ?? null,
  };
}
