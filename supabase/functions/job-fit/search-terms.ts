/**
 * WHAT THE SITE SEARCHES FOR A RÉSUMÉ (fit-terms' `terms`), match1224.
 *
 * Measured 2026-12-24 (fit-accuracy report, held-out-2): 17 of 60 résumés got
 * `terms: []`, so the "jobs for my résumé" page was empty. Every non-English
 * résumé, plus English ones whose occupation the title vocabulary does not
 * carry ("CDL CLASS A DRIVER", "Assistant Controller", "Personal Care
 * Worker"). And career changers were searched as the job they are leaving:
 * a new-grad engineer as "teaching assistant", a cook as "line cook".
 *
 * Two additions on top of the shared reader (_shared/fit-score.ts
 * resumeRoleTerms, untouched: job-board bundles it):
 *   1. A STATED OBJECTIVE LEADS. "Objective: entry-level software engineer
 *      role", "seeking a security manager position", "looking for an
 *      electrician apprenticeship". The role it names goes first: the
 *      vocabulary term inside it when there is one, else the phrase itself
 *      when it ends in an occupation noun. A wish that names no role ("seeking
 *      to bring compassionate care", "looking for a remote position") moves
 *      nothing.
 *   2. NO TERMS, THEN THE HEADLINE. When the reader finds nothing, the
 *      résumé's own title line: a short line under the name ("Verpleegkundige",
 *      "CDL CLASS A DRIVER"), or the head of the summary sentence before its
 *      years ("Softwareentwickler mit 5 Jahren ..."). The board's text search
 *      needs no dictionary, so this works in any language. A word of it must
 *      recur in the résumé, and a line that is a place, a heading or contact
 *      details is never one. No title line, no terms: an empty page is
 *      honest, a wrong query is not.
 *
 * Pure, no network. Corpus: src/test/match-1224/search-terms-corpus.json.
 */
import { resumeRoleTerms } from "../_shared/fit-score.ts";
import { headerLines, readResumePlace } from "./resume-place.ts";

export type TermsSource = "roles" | "objective" | "headline" | "none";

/** Words that end an occupation phrase in English (the objective reader is English-only). */
const HEADS = new Set(("engineer developer designer analyst manager technician nurse teacher assistant associate specialist " +
  "coordinator officer driver operator mechanic electrician plumber welder carpenter apprentice intern advisor adviser " +
  "consultant representative agent clerk cook chef worker aide therapist investigator generalist dispatcher paralegal " +
  "accountant bookkeeper administrator supervisor lead leader director scientist architect planner recruiter attorney lawyer " +
  "pharmacist hygienist technologist librarian counselor counsellor inspector auditor controller buyer cashier server " +
  "bartender barista guard firefighter paramedic caregiver carer tutor instructor trainer writer editor producer " +
  "programmer tester builder labourer laborer machinist installer estimator surveyor adjuster underwriter teller " +
  "receptionist secretary nanny housekeeper janitor custodian porter steward stewardess pilot captain medic").split(" "));

/** A wish that names a role. Each is followed by the phrase. */
const OBJECTIVE = /\b(?:career objective|objective|career goal|target role|target position|desired role|desired position)\s*[:\-–]\s*|\b(?:seeking|looking for|pursuing a career as|aspiring to become|aspiring|hoping to become|transition(?:ing)? (?:in)?to|moving into|move into|pivot(?:ing)? (?:in)?to|career change (?:in)?to)\s+/gi;
/** Where the role phrase stops. */
const PHRASE_END = /[.,;:!?()]|\s(?:role|roles|position|positions|job|jobs|work|opportunit\w*|career|where|that|which|who|with|at|in|on|for|from|after|within|to|into|off|and|or|while|using|so)\b/i;
const PHRASE_FILLER = /^(?:(?:a|an|the|my|our|first|new|an?\s+exciting|challenging|rewarding|full[- ]time|part[- ]time|permanent|temporary|remote|hybrid|contract|entry[- ]level|entry level)\s+)+/i;
/** Single-word roles that are acronyms. */
const ACRONYM_ROLES = new Set(["lpn", "lvn", "rn", "cna", "emt", "paralegal", "dispatcher"]);
const NOT_A_ROLE_WORD = /^(?:i|me|my|to|bring|make|help|use|grow|learn|contribute|apply|join|new|challenges|growth|opportunities)$/i;

/** The top of a résumé: above its first experience or education heading, at most 1,500 characters. */
function topOf(text: string): string {
  const head = text.slice(0, 1500);
  const m = /^\s*(?:professional |work |relevant )?(?:experience|employment(?: history)?|work history|education|berufserfahrung|werkervaring|exp[ée]rience professionnelle|experiencia|esperienza|experi[êe]ncia(?: profissional)?|do[śs]wiadczenie)\s*:?\s*$/im.exec(head);
  return m ? head.slice(0, m.index) : head;
}

function cleanPhrase(raw: string): string {
  let p = raw.toLowerCase().replace(/\s+/g, " ").trim();
  const end = PHRASE_END.exec(" " + p);
  if (end) p = (" " + p).slice(0, end.index).trim();
  p = p.replace(PHRASE_FILLER, "").replace(/\bapprenticeship\b/g, "apprentice").replace(/\binternship\b/g, "intern").trim();
  return p;
}

function isRolePhrase(p: string): boolean {
  const words = p.split(" ").filter(Boolean);
  if (words.length === 0 || words.length > 5) return false;
  if (words.some((w) => NOT_A_ROLE_WORD.test(w))) return false;
  if (words.length === 1) return ACRONYM_ROLES.has(words[0]) || HEADS.has(words[0]) && words[0].length > 5 && !["manager", "assistant", "associate", "specialist", "worker", "officer", "lead", "leader"].includes(words[0]);
  return HEADS.has(words[words.length - 1].replace(/s$/, "")) || HEADS.has(words[words.length - 1]);
}

const within = (phrase: string, term: string): boolean => ` ${phrase.replace(/[^\p{L}\p{N}' -]/gu, " ")} `.includes(` ${term} `);

/** The role a résumé says it wants, in the order stated; null when no wish names one. */
export function objectiveRole(text: string): string[] {
  const top = topOf(text);
  const out: string[] = [];
  for (const m of top.matchAll(OBJECTIVE)) {
    const rest = top.slice(m.index! + m[0].length, m.index! + m[0].length + 90).split("\n")[0];
    if (/^\s*to\b/i.test(rest)) continue; // "seeking to bring compassionate care"
    const p = cleanPhrase(rest);
    if (p) out.push(p);
  }
  return out;
}

// --- the headline fallback -------------------------------------------------

const DOC_TITLE = /^(?:curriculum vitae|cv|r[ée]sum[ée]|resume|lebenslauf|curr[íi]culo|curriculum)$/i;
const CONTACT = /@|https?:|www\.|\d{3}/;
const PRONOUN = /^(?:i|je|ich|yo|ik|eu|io|ja|my|we)\b/i;
/** Praise and grade words before a title ("Examinierte Pflegefachkraft", "Experienced Welder"). */
const LEAD_ADJ = /^(?:(?:examinierte?r?|staatlich anerkannte?r?|gelernte?r?|erfahrene?r?|diplomierte?r?|qualifizierte?r?|gediplomeerde?|ervaren|experienced|certified|licensed|qualified|dedicated|reliable|compassionate|motivated|hard[- ]working|dependable|skilled)\s+)+/i;
const TRAIL_ADJ = /\s+(?:confirm[ée]e?|exp[ée]riment[ée]e?|dipl[ôo]m[ée]e?(?: d['’][ée]tat)?|qualifi[ée]e?|senior)$/i;
/** Before a summary's years: "Softwareentwickler mit 5 Jahren", "Comptable confirmée, 7 ans". */
const SUMMARY_HEAD = /^(.{3,60}?)\s*(?:,|\s(?:mit|with|avec|con|com|met|z|w|da|di|over)\s)\s*(?:[\p{L}-]+\s+){0,2}?\d{1,2}\s*\+?[\s-]*(?:jahren?|years?|yrs|ans|años|anos|jaar|lat|letni\p{L}*|anni)\b/iu;
const CONJ_SPLIT = /\s(?:y|und|and|et|e|en|i|oraz|&)\s/i;
const CREDENTIAL = /\b(?:cpa|rn|bsn|msn|mba|phd|msc|bsc|ba|ma|ccrn|lpn|pe|cphT|rdh)\b\.?$/i;

/** "Magazijnmedewerker met heftruckcertificaat": the title ends where its qualifications start. */
const PREP_SPLIT = /\s(?:mit|met|with|avec|con|com|z|w)\s/i;

/** The cleaned title pieces, in order: "Dependienta y encargada de tienda" is two. */
function tidyTitles(raw: string): string[] {
  let t = raw.replace(/\([^)]*\)/g, " ").replace(/\[[^\]]*\]/g, " ").replace(/\s+/g, " ").trim();
  t = t.split(/\s*(?:,|\s[-–—]\s|:)\s*/)[0].split(PREP_SPLIT)[0];
  const pieces = t.split(CONJ_SPLIT)
    .map((p) => p.replace(/[.!?;]+$/, "").replace(LEAD_ADJ, "").replace(TRAIL_ADJ, "").replace(CREDENTIAL, "").trim().toLowerCase())
    .filter(Boolean);
  // "Transportation and fleet supervisor": the occupation noun is shared, so the first piece is "transportation supervisor".
  const lastHead = pieces.length > 1 ? pieces[pieces.length - 1].split(" ").pop()! : "";
  if (HEADS.has(lastHead)) {
    return pieces.map((p) => (p.split(" ").length === 1 && !HEADS.has(p) ? `${p} ${lastHead}` : p));
  }
  return pieces;
}

/** Self-descriptions that are not an occupation to search ("Hard worker with 5 years ..."). */
const NOT_TITLE = /\b(?:professional|individual|person|people|graduate|student|player|learner|self-starter|achiever|candidate|team member|hard worker)\b/i;

const recurs = (title: string, text: string, line: string): boolean => {
  const rest = text.replace(line, " ").toLowerCase();
  return title.split(/[\s/-]+/).some((w) => w.length >= 5 && rest.includes(w));
};

const isPlace = (seg: string): boolean => readResumePlace(`${seg} | x@example.invalid`).source === "header";

/** The résumé's own title line, cleaned and lower-cased; null when there is none. */
export function headlineTitle(text: string): string | null {
  const lines = headerLines(String(text ?? "").slice(0, 4000)).filter((l) => !DOC_TITLE.test(l.trim()));
  if (lines.length < 2) return null;
  const [first, ...rest] = lines;
  // A name line may carry the title after a separator: "Jane Doe | Personal Care Worker".
  const firstSegs = first.split(/\s*(?:\||•|·)\s*/).slice(1);
  const candidates: Array<{ seg: string; line: string; contactLine: boolean }> = [
    ...firstSegs.map((seg) => ({ seg, line: first, contactLine: CONTACT.test(first) })),
  ];
  for (const line of rest) {
    for (const seg of line.split(/\s*(?:\||•|·)\s*/)) candidates.push({ seg, line, contactLine: CONTACT.test(line) });
  }
  for (const { seg, line, contactLine } of candidates) {
    const s = seg.trim();
    if (!s || CONTACT.test(s) || PRONOUN.test(s) || isPlace(s)) continue;
    const head = SUMMARY_HEAD.exec(s);
    const titles = head ? tidyTitles(head[1])
      : s.length <= 60 && s.split(/\s+/).length <= 6 && !/[.!?]\s+\S/.test(s) ? tidyTitles(s) : [];
    for (const title of titles) {
      const words = title.split(/\s+/);
      if (words.length === 0 || words.length > 5 || /\d{3}/.test(title)) continue;
      // On a line of contact details only an English occupation noun is a title ("Builder | tama@...").
      if (contactLine && !HEADS.has(words[words.length - 1])) continue;
      if (NOT_TITLE.test(title)) continue;
      // A title with its years ("Pflegefachkraft mit 6 Jahren") is stated as one; any other line must recur.
      if (!(head && words.length <= 3) && !recurs(title, text, line)) continue;
      return title;
    }
  }
  return null;
}

/**
 * fit-terms' `terms`. The shared reader's terms, the stated objective first;
 * the headline when the reader finds none.
 */
export function searchTerms(resumeText: string, limit = 4): { terms: string[]; source: TermsSource } {
  const text = String(resumeText ?? "");
  const base = resumeRoleTerms(text, limit);
  const wishes = objectiveRole(text);
  if (wishes.length > 0) {
    const wide = resumeRoleTerms(text, 12);
    for (const wish of wishes) {
      const inside = wide.filter((t) => within(wish, t)).sort((a, b) => b.length - a.length)[0];
      const role = inside ?? (isRolePhrase(wish) ? wish : null);
      if (!role) continue;
      if (role === base[0]) return { terms: base, source: "roles" };
      return { terms: [role, ...base.filter((t) => t !== role)].slice(0, limit), source: "objective" };
    }
  }
  if (base.length > 0) return { terms: base, source: "roles" };
  const h = headlineTitle(text);
  return h ? { terms: [h], source: "headline" } : { terms: [], source: "none" };
}
