/**
 * MORE JOBS IN EACH ALERT (owner, 2026-12-25: "We need to have more jobs in
 * each email for the job alerts feature").
 *
 * A "staff accountant · Chicago, IL" digest listed one job: the board held two
 * open staff accountant roles there, and only one was new. The mail now
 * carries up to SHOWN_MAX postings in three plainly named sections, and is
 * still sent only when the first has at least one:
 *
 *   1. NEW since the last mail. The headline and subject count only these.
 *   2. STILL OPEN AND MATCHING the same saved search: not new, never mailed to
 *      this search before, newest first, inside the search's own freshness
 *      window and never more than EXTRA_WINDOW_DAYS (the sent record keeps 30
 *      days, so nothing older could be proven unsent).
 *   3. SIMILAR ROLES: the same search with its title query widened by
 *      widenTitleQuery, and only rows whose title carries the widened phrase.
 *
 * THE WIDENING IS A HEURISTIC, SO IT REFUSES WHEN UNSURE (corpus-first rule).
 * It reuses the one the codebase already has: src/lib/mandateProposal.ts
 * strips a LEVEL prefix ("Senior Product Manager" -> "Product Manager") only
 * when what remains still ends in a role noun. SENIORITY_PREFIX and
 * ROLE_NOUNS are copies of that file's SENIORITY_RE and ROLE_NOUNS, pinned to
 * them by src/test/digest-1225. Added here, each from the corpus
 * (src/test/digest-1225/widen-corpus.json, real titles from the live board):
 * a trailing grade ("Accountant II"), a one-word query is never widened, a
 * one-word result only when it names one occupation (GENERIC_ONE_WORD
 * refuses "engineer", "manager", "analyst"...), and a level word that is part
 * of the job's name ("lead generation", "staff augmentation") is not a level.
 * src/lib/role-adjacency.ts was not used: it names different occupations
 * (accountant -> financial analyst), which a "similar roles" section of the
 * same search must not.
 *
 * Pure and import-free, so the Node tests import it. job-alerts keeps a
 * byte-identical copy (digest-more-jobs.ts): never edit the copy, cp this.
 */

/** Postings one mail lists, across its sections. */
export const SHOWN_MAX = 10;
/** The farthest back sections 2 and 3 look: search_digest_sent and job_alert_sent keep 30 days. */
export const EXTRA_WINDOW_DAYS = 30;

/** The extra sections' freshness window: the search's own, never past the sent record. */
export function extraWindowDays(maxAgeDays: unknown): number {
  const n = Number(maxAgeDays);
  return Number.isFinite(n) && n >= 1 ? Math.min(Math.floor(n), EXTRA_WINDOW_DAYS) : EXTRA_WINDOW_DAYS;
}

/** src/lib/mandateProposal.ts SENIORITY_RE, verbatim. */
export const SENIORITY_PREFIX =
  /^(?:senior|sr\.?|snr\.?|junior|jr\.?|lead|principal|staff|interim|acting|trainee|graduate|entry[- ]level|global|regional|group|deputy)\s+/i;

/** src/lib/mandateProposal.ts ROLE_NOUNS, verbatim. */
export const ROLE_NOUNS = [
  "engineer", "developer", "programmer", "architect", "scientist", "analyst",
  "manager", "director", "lead", "head", "chief", "vp", "president", "partner",
  "designer", "researcher", "consultant", "specialist", "coordinator",
  "administrator", "assistant", "associate", "executive", "officer",
  "representative", "strategist", "writer", "editor", "accountant",
  "controller", "supervisor", "technician", "nurse", "physician", "doctor",
  "therapist", "pharmacist", "teacher", "lecturer", "professor", "tutor",
  "paralegal", "solicitor", "attorney", "lawyer", "counsel", "recruiter",
  "buyer", "planner", "auditor", "actuary", "chef", "driver", "electrician",
  "plumber", "carpenter", "technologist", "operator", "advisor", "adviser",
  "agent", "clerk", "receptionist", "cashier", "bartender", "barista",
  "salesperson", "surveyor", "translator", "librarian", "curator", "producer",
  "marketer", "copywriter", "steward", "paramedic", "midwife", "dentist",
  "veterinarian", "psychologist", "economist", "statistician", "mathematician",
];

/**
 * Role nouns that alone name many occupations ("engineer" is software, civil
 * and sales; "therapist" is physical, speech and massage; "auditor" is
 * internal audit and a hotel's night desk, corpus 2026-12-25). A widening that
 * would leave one of these alone, or only these ("chief engineer" is a car
 * programme's and a hotel's), is refused.
 */
export const GENERIC_ONE_WORD = new Set([
  "engineer", "developer", "programmer", "architect", "scientist", "analyst",
  "manager", "director", "lead", "head", "chief", "vp", "president", "partner",
  "designer", "researcher", "consultant", "specialist", "coordinator",
  "administrator", "assistant", "associate", "executive", "officer",
  "representative", "strategist", "writer", "editor", "controller", "supervisor",
  "technician", "nurse", "doctor", "therapist", "counsel", "buyer", "planner", "driver",
  "technologist", "operator", "advisor", "adviser", "agent", "clerk", "curator",
  "producer", "marketer", "steward", "professor", "lecturer", "tutor", "chef", "teacher",
  "auditor",
]);

/** A level word that, with the word after it, is the job's own name. */
const NOT_A_LEVEL = /^(?:lead\s+(?:generation|gen|qualification|nurtur\w*)|staff(?:ing)?\s+(?:augmentation|scheduling|scheduler|development)|global\s+(?:mobility|trade|payroll|benefits|tax|compliance|security|sourcing)|group\s+(?:fitness|exercise|home|sales|benefits|insurance)|graduate\s+(?:admissions?|school|program\w*|studies|education|research|teaching|student|medical|nursing|recruitment)|acting\s+(?:coach|teacher|instructor)|principal\s+(?:investigator|gifts?)|regional\s+(?:planner|planning))\b/i;

/** A grade after the title: "Accountant II", "Engineer 3", "Analyst, Level 2". */
const TRAILING_GRADE = /\s+(?:i{1,3}|iv|v|[1-5]|level\s+[1-5]|l[1-5])$/i;

const ROLE_SET = new Set(ROLE_NOUNS);
const isRoleWord = (w: string) => ROLE_SET.has(w) || (w.endsWith("s") && ROLE_SET.has(w.slice(0, -1)));

/** A query as one lower-case phrase of words, or null when it is more than a title (quotes, operators, lists). */
function titlePhrase(q: string): string | null {
  const s = String(q ?? "").trim();
  if (!s || s.length > 80) return null;
  if (/["()\[\]{}|,;:/\\*]|(?:^|\s)[-+]\S|\s(?:or|and|not)\s/i.test(s)) return null;
  return s.toLowerCase().replace(/\s+/g, " ");
}

/**
 * The saved search's title query with its level taken off, or null. Never a
 * one-word query, never a widening that leaves a generic role noun alone or
 * no role noun at the end, and nothing that is not plainly a job title.
 */
export function widenTitleQuery(q: unknown): string | null {
  const phrase = typeof q === "string" ? titlePhrase(q) : null;
  if (!phrase) return null;
  if (phrase.split(" ").length < 2) return null;
  let core = phrase;
  for (let i = 0; i < 3; i++) {
    if (NOT_A_LEVEL.test(core)) break;
    const next = core.replace(SENIORITY_PREFIX, "").replace(TRAILING_GRADE, "").trim();
    if (next === core) break;
    core = next;
  }
  if (core === phrase || core.length < 3) return null;
  const words = core.split(" ");
  // Only letters, digits and the joins a title uses are left.
  if (words.some((w) => !/^[\p{L}\p{N}](?:[\p{L}\p{N}&+#.'-]*[\p{L}\p{N}+#.])?$/u.test(w))) return null;
  const last = words[words.length - 1].replace(/\.$/, "");
  if (!isRoleWord(last)) return null;
  const generic = (w: string) => GENERIC_ONE_WORD.has(w) || GENERIC_ONE_WORD.has(w.replace(/s$/, ""));
  if (words.every(generic)) return null;
  return core;
}

/** A title as words, for phrase matching: lower case, punctuation as spaces. */
const titleWords = (t: string) => ` ${String(t ?? "").toLowerCase().replace(/[^\p{L}\p{N}&+#']+/gu, " ").trim()} `;

/** Whether a posting's title carries the phrase as whole words (a plural counts). */
export function titleCarries(title: string, phrase: string): boolean {
  const p = titleWords(phrase).trim();
  if (!p) return false;
  const t = titleWords(title);
  return t.includes(` ${p} `) || t.includes(` ${p}s `) || t.includes(` ${p}es `);
}

export interface ExtraRow { id?: string; title: string; postedAt?: string | null }

/**
 * An executive's title carries the words of the role it runs ("Chief
 * Information Security Officer" carries "security officer"; corpus
 * 2026-12-25), so a similar row naming an executive is kept only when the
 * widened words name one too.
 */
const EXECUTIVE = /\b(?:chief|head of|vice president|vp|svp|evp|ceo|cfo|coo|cto|cio|ciso|cso)\b/i;

/**
 * A section's rows: those with an id (so the mail can record them), not
 * already in this mail or mailed before, inside the window when dated, and,
 * for the similar section, titled with the widened phrase. At most `room`.
 */
export function pickExtras<T extends ExtraRow>(
  rows: readonly T[],
  opts: { exclude: ReadonlySet<string>; room: number; windowDays: number; now?: number; titlePhrase?: string },
): T[] {
  if (opts.room <= 0) return [];
  const floor = (opts.now ?? Date.now()) - opts.windowDays * 86_400_000;
  const out: T[] = [];
  const taken = new Set<string>();
  for (const r of rows) {
    if (out.length >= opts.room) break;
    if (!r || typeof r.id !== "string" || !r.id || opts.exclude.has(r.id) || taken.has(r.id)) continue;
    const at = r.postedAt ? Date.parse(r.postedAt) : NaN;
    if (Number.isFinite(at) && at < floor) continue;
    if (opts.titlePhrase && !titleCarries(r.title, opts.titlePhrase)) continue;
    if (opts.titlePhrase && EXECUTIVE.test(String(r.title ?? "")) && !EXECUTIVE.test(opts.titlePhrase)) continue;
    taken.add(r.id);
    out.push(r);
  }
  return out;
}

/** An HTML line from copy.ts as plain text: tags out, the five escapes back. */
export function plainText(html: string): string {
  return String(html ?? "").replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&amp;/g, "&");
}
