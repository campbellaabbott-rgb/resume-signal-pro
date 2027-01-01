/**
 * TRY A SIMILAR SEARCH (Check fit round 11, 2026-12-26).
 *
 * A thin board search ("staff accountant", Chicago: 2 results) ended with one
 * way out, "Remove 'staff accountant' — 7,957 openings", which throws the
 * job away. The job alert mail already knows the better step: the same search
 * with its level taken off ("accountant", 23 there). This is that rule.
 *
 * THE SAME RULE AS THE MAIL, NOT A SECOND ONE. Everything below the line is
 * copied verbatim from supabase/functions/send-search-digest/more-jobs.ts
 * (branch feat/1225-digest-more-jobs, PR #171), whose corpus of 548 real
 * titles (98.3% of widenings the same occupation) is the evidence for it.
 * src/test/fit-1226-r11 pins this copy to that file's answers on the corpus,
 * and to the file itself once it is on main. Never edit the copy: change the
 * digest's rule, re-label its corpus, then copy it here again.
 *
 * Pure and import-free.
 */

// ---- copied from send-search-digest/more-jobs.ts ----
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
