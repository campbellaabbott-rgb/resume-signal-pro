// Rationale: docs/job-board-index-notes.md#n1896-import-industry_keywords-from-industry-d

import { INDUSTRY_KEYWORDS } from "./industry-detection.ts";

const DICTIONARY: string[] = (() => {
  const set = new Set<string>();
  for (const data of Object.values(INDUSTRY_KEYWORDS)) {
    for (const list of [data.primary, data.secondary, data.certifications, data.titles]) {
      for (const term of list) {
        const t = term.toLowerCase().trim();
        if (t.length >= 3) set.add(t);
      }
    }
  }
  // Longest first so "project management" wins before "project".
  return [...set].sort((a, b) => b.length - a.length);
})();

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Rationale: docs/job-board-index-notes.md#n1897-const-term_re-new-map-string-regexp
const TERM_RE = new Map<string, RegExp>();
// Rationale: docs/job-board-deploy-notes.md#fit-score-moved (word edges)
const FIRST_WORD = new Map(DICTIONARY.map((t) => [t, /^[a-z0-9]+/.exec(t)?.[0]]));
const wordsOf = (lower: string) => new Set(lower.match(/[a-z0-9]+/g));
const containsTerm = (haystack: string, term: string, words?: Set<string>) => {
  const first = words && FIRST_WORD.get(term);
  if (first && !words.has(first)) return false;
  let re = TERM_RE.get(term);
  if (!re) {
    re = new RegExp(`(^|[^a-z0-9])${escapeRegex(term)}([^a-z0-9]|$)`, "i");
    TERM_RE.set(term, re);
  }
  return re.test(haystack);
};

export interface FitResult {
  pct: number | null; // null = the posting contains no recognized terms
  matched: string[];
  missing: string[];
  totalRecognized: number;
  /** Share of the JOB's terms the résumé answers. This is what `pct` used to
   *  be, kept because it is the honest input to the "you're missing X" copy. */
  coverage: number;
  /** Share of the RÉSUMÉ's terms this job is about. Low for a broad CV against
   *  a narrow role — that is correct, and it is what stops padding paying. */
  precision: number;
  // Rationale: docs/job-board-index-notes.md#n1898-reach-number
  reach: number;
}

// Rationale: docs/job-board-index-notes.md#n1899-export-interface-resumescan
/** A résumé scanned once, reusable across a whole batch of postings. */
export interface ResumeScan {
  lower: string;
  terms: string[];
  /** Years of experience the document itself evidences, or null if unreadable. */
  years: number | null;
}

// Rationale: docs/job-board-index-notes.md#n1900-export-const-reach_margin_years
/** Years short of a stated minimum that still counts as within reach. */
export const REACH_MARGIN_YEARS = 3;

/**
 * How far a posting's score falls when the reader misses its stated minimum.
 * Roughly one tier at the boundary, and never below 0.4 however large the gap:
 * a job that says fifteen years is not zero to a reader with two, it is a long
 * shot, and zero is a claim about the match that we cannot make.
 *
 * THE FLOOR WAS CHOSEN BY SWEEPING IT (docs/job-board-deploy-notes.md#fit-score-reach-floor):
 *   no demotion              76.3   94.4
 *   floor 0.30 base 0.50    100.0   86.1
 *   floor 0.40 base 0.60    100.0   88.9   <- the knee, and what ships
 *   floor 0.50 base 0.70     92.1   88.9
 *   floor 0.70 base 0.85     84.2   91.7
 */
export function reachFactor(postingMinYears: number | null, resumeYears: number | null): number {
  if (postingMinYears == null || resumeYears == null) return 1;
  const short = postingMinYears - resumeYears - REACH_MARGIN_YEARS;
  if (short <= 0) return 1;
  return Math.max(0.4, 0.6 - 0.02 * short);
}

// Rationale: docs/job-board-index-notes.md#n1901-const-experience_heading-professional-wo
const EXPERIENCE_HEADING = /^(?:professional |work |relevant |clinical |teaching |career |employment )?(?:experience|employment(?: history)?|work history|career history|professional background)\s*:?$/i;
const OTHER_HEADING = /^(?:education(?: (?:&|and) training)?|academic(?: background)?|skills|technical skills|core competencies|summary|professional summary|profile|objective|certifications?|licen[cs]es?(?: (?:&|and) certifications?)?|projects?|volunteer(?:ing)?(?: experience)?|publications|awards|qualifications|training|coursework|interests|references|languages)\s*:?$/i;
const DEGREE_LINE = /\b(?:bachelor|master'?s|b\.?\s?s\.?c?\.?|b\.?\s?a\.?|m\.?\s?s\.?c?\.?|m\.?\s?ed\.?|mba|ph\.?\s?d|bsn|msn|a\.?\s?s\.?|associate'?s degree|degree|diploma|gpa|graduated|university|college|polytechnic|high school diploma)\b/i;
const NOT_EMPLOYMENT_LINE = /\b(?:intern|internship|extern|externship|co-?op|student|practicum|clinical rotation)\b/i;

// Rationale: docs/job-board-deploy-notes.md#fit-score-years
const MONTHS = "janfebmaraprmayjunjulaugsepoctnovdec";
const DATE = String.raw`(?:\b(${MONTHS.match(/.../g)!.join("|")})[a-z]*\.?,?\s+|\b(0?[1-9]|1[0-2])\s*[/.]\s*)?\b(19[7-9]\d|20[0-5]\d)`;
const monthOf = (name: string | undefined, num: string | undefined, year: string, end: number) =>
  Number(year) * 12 + (name ? MONTHS.indexOf(name) / 3 + end : num ? Number(num) - 1 + end : 0);

export function resumeYears(resumeText: string): number | null {
  const t = resumeText.toLowerCase().replace(/[\u2010-\u2015]/g, "-");
  const now = new Date();
  const nowMonth = now.getUTCFullYear() * 12 + now.getUTCMonth();
  const lines = t.split(/\r?\n/);
  const heading = (l: string) => l.trim().replace(/[#*_=:]+/g, " ").replace(/\s+/g, " ").trim();
  const hasExperienceHeading = lines.some((l) => heading(l).length <= 48 && EXPERIENCE_HEADING.test(heading(l)));
  const spans: [number, number][] = [];
  let inExperience = !hasExperienceHeading;
  const range = new RegExp(`${DATE}\\s*(?:-|to|until|through)\\s*(?:${DATE}|(present|current|now|today))\\b`, "g");
  let m: RegExpExecArray | null;
  for (const line of lines) {
    const h = heading(line);
    if (h.length <= 48 && EXPERIENCE_HEADING.test(h)) { inExperience = true; continue; }
    if (h.length <= 48 && OTHER_HEADING.test(h)) { inExperience = !hasExperienceHeading && !/^(?:education|academic|training|coursework)/.test(h); continue; }
    if (!inExperience) continue;
    if (!hasExperienceHeading && DEGREE_LINE.test(line)) continue;
    if (NOT_EMPLOYMENT_LINE.test(line)) continue;
    range.lastIndex = 0;
    while ((m = range.exec(line)) !== null) {
      const start = monthOf(m[1], m[2], m[3], 0);
      const end = m[7] ? nowMonth : monthOf(m[4], m[5], m[6], 1);
      if (end < start || end > nowMonth + 12) continue;
      spans.push([start, Math.min(end, nowMonth)]);
    }
  }
  spans.sort((a, b) => a[0] - b[0]);
  let months = 0, from = -1, to = -1;
  for (const [s, e] of spans) {
    if (from < 0 || s > to + 12) { if (from >= 0) months += to - from; from = s; to = e; } else to = Math.max(to, e);
  }
  if (from >= 0) months += to - from;
  const span = spans.length ? Math.floor(months / 12) : null;

  let claimed: number | null = null;
  const claim = /(\d{1,2})\s*\+?\s*years?\b[^.?!\n]{0,30}?(?:experience|exp\b|work|professional|industry|career)/g;
  while ((m = claim.exec(t)) !== null) {
    const n = Number(m[1]);
    if (n >= 0 && n <= 45) claimed = Math.max(claimed ?? 0, n);
  }

  const best = Math.max(span ?? -1, claimed ?? -1);
  return best < 0 ? null : Math.min(45, best);
}

// Rationale: docs/job-board-index-notes.md#n1902-export-function-scanresume-resumetext-st
export function scanResume(resumeText: string): ResumeScan {
  const lower = resumeText.toLowerCase();
  // Rationale: docs/job-board-index-notes.md#n1903-const-terms-string
  const terms: string[] = [];
  const words = wordsOf(lower);
  for (const term of DICTIONARY) {
    if (terms.some((p) => p.includes(term))) continue;
    if (containsTerm(lower, term, words)) terms.push(term);
  }
  // Read once here for the same reason the term list is: it is a property of
  // the résumé, not of the posting, and fit-batch asks about twenty postings.
  return { lower, terms, years: resumeYears(resumeText) };
}

// Rationale: docs/job-board-deploy-notes.md#fit-score-chips
const NOT_A_SKILL = new Set(("job description|requirements|title|benefits|compensation|education|high school|application|" +
  "candidates|hiring|interviews|background check|employees|employee|culture|completion|total rewards|health insurance|" +
  "life insurance|coverage|commission|holiday|sabbatical|seasonal|tenure|grade|locations|veteran|eeo|ada|diversity|" +
  "inclusion|equity|policy|policies|federal|state|department of|agency|law|fine motor|develop|safe|matter|nice|rest|don").split("|"));
const PLACE_LINE = /^[\s*•-]*(?:job title|title|(?:work |job )?location|address|city|site)\s*:.*$/gm;

// Rationale: docs/job-board-index-notes.md#n1904-export-function-computefit
export function computeFit(
  jobPosting: string,
  resume: string | ResumeScan,
  maxTerms = 60,
  postingMinYears: number | null = null,
): FitResult {
  const postingLower = jobPosting.toLowerCase();
  const scan = typeof resume === "string" ? scanResume(resume) : resume;

  const postingTerms: string[] = [];
  const words = wordsOf(postingLower);
  for (const term of DICTIONARY) {
    if (postingTerms.length >= maxTerms) break;
    if (postingTerms.some((p) => p.includes(term))) continue;
    if (containsTerm(postingLower, term, words)) postingTerms.push(term);
  }

  // Rationale: docs/job-board-index-notes.md#n1905-const-matched-postingterms-filter-t-cont
  const matched = postingTerms.filter((t) => containsTerm(scan.lower, t));
  const missing = postingTerms.filter((t) => !containsTerm(scan.lower, t));

  if (postingTerms.length === 0) {
    // Rationale: docs/job-board-index-notes.md#n1906-return-pct-null-matched-missing-totalrec
    return { pct: null, matched, missing, totalRecognized: 0, coverage: 0, precision: 0, reach: 1 };
  }

  const coverage = matched.length / postingTerms.length;
  // Rationale: docs/job-board-index-notes.md#n1907-const-precision-scan-terms-length-math
  const precision = scan.terms.length ? Math.min(1, matched.length / scan.terms.length) : 0;
  const reach = reachFactor(postingMinYears, scan.years);
  const raw = coverage === 0 || precision === 0
    ? 0
    : ((2 * coverage * precision) / (coverage + precision)) * 100;
  // A demoted match is still a match. Rounding a real overlap down to 0 would
  // print the one number this file refuses to print without meaning it.
  const pct = raw === 0 ? 0 : Math.min(100, Math.max(1, Math.round(raw * reach)));
  return { pct, matched, missing, totalRecognized: postingTerms.length, coverage, precision, reach };
}

/** The terms a reader is shown (chips): never the ad's template; the score counts all. */
export function skillsToName(jobPosting: string, terms: string[]): string[] {
  const text = jobPosting.toLowerCase().replace(PLACE_LINE, "");
  const rank = (t: string) => t.split(" ").length * 9 + Math.min(8, text.split(t).length);
  return terms.filter((t) => !NOT_A_SKILL.has(t) && containsTerm(text, t)).sort((a, b) => rank(b) - rank(a));
}

// Rationale: docs/job-board-index-notes.md#n1908-const-not_an_occupation-new-set-gtm-go
// Rationale: docs/job-board-index-notes.md#n1909-const-not_an_occupation-new-set-gtm-go
const NOT_AN_OCCUPATION = new Set(["gtm", "go-to-market"]);
/** Roles the industry lists never carried because no industry owns them. */
const GENERAL_TITLES = [
  "founder", "co-founder", "cofounder", "ceo", "chief executive officer",
  "coo", "chief operating officer", "cto", "chief technology officer",
  "cfo", "chief financial officer", "chief of staff", "managing director",
  "general manager", "vice president", "executive director",
];
// Rationale: docs/job-board-index-notes.md#n1910-const-common_titles
const COMMON_TITLES = [
  "store driver", "retail parts pro", "commercial parts pro", "parts pro",
  "relationship banker", "personal banker", "leasing professional", "leasing consultant",
  "deli clerk", "meat clerk", "bakery clerk", "produce clerk", "grocery clerk",
  "courtesy clerk", "pharmacy clerk", "delicatessen clerk", "market grille clerk",
  "coffee shop barista", "facilities coordinator", "mechanical technician",
  "application developer", "client services representative", "operating engineer",
  "mechatronics technician", "robotics technician", "order fulfillment associate",
  // Rationale: docs/job-board-index-notes.md#n1911-warehouse-lead-warehouse-supervisor-ware
  "warehouse lead", "warehouse supervisor", "warehouse manager", "shift lead",
  "shift supervisor", "shift manager", "inventory lead",
  "inventory supervisor", "shipping lead", "receiving lead", "shipping supervisor",
  "receiving supervisor", "distribution supervisor", "logistics supervisor",
  "production supervisor", "production lead", "line lead", "crew lead",
  "operations supervisor", "fulfillment lead", "dock supervisor",
];
const TITLE_VOCAB: string[] = (() => {
  const set = new Set<string>();
  for (const data of Object.values(INDUSTRY_KEYWORDS)) {
    for (const term of data.titles) {
      const t = term.toLowerCase().trim();
      if (NOT_AN_OCCUPATION.has(t)) continue;
      if (t.includes(" ") ? t.length >= 4 : t.length >= 6) set.add(t);
    }
  }
  // Rationale: docs/job-board-index-notes.md#n1912-for-const-t-of-general_titles-set
  for (const t of GENERAL_TITLES) set.add(t);
  for (const t of COMMON_TITLES) set.add(t);
  return [...set];
})();

// Rationale: docs/job-board-index-notes.md#n1913-const-generic_singles-new-set
const GENERIC_SINGLES = new Set([
  "manager", "analyst", "director", "associate", "specialist", "consultant",
  "partner", "principal", "fellow", "veteran", "captain", "server", "doctor",
  "counsel", "trading", "treasury", "litigation", "clerical", "postdoc",
  "postdoctoral",
]);

// Rationale: docs/job-board-index-notes.md#n1914-const-grade_prefixes
// Rationale: docs/job-board-index-notes.md#n1915-const-grade_prefixes
const GRADE_PREFIXES = [
  "journeyman", "apprentice", "trainee", "senior", "junior", "staff", "lead",
  "master", "entry level", "entry-level", "sr", "jr", "assistant", "associate",
];

// Rationale: docs/job-board-index-notes.md#n1916-const-title_line_chars
const TITLE_LINE_CHARS = 200;
function titleLines(lower: string): string[] {
  const out: string[] = [];
  // Rationale: docs/job-board-index-notes.md#n1917-let-budget-title_line_chars
  let budget = TITLE_LINE_CHARS;
  for (const raw of lower.split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    out.push(line.slice(0, budget));
    budget -= Math.min(line.length, budget);
    if (out.length === 2 || budget <= 0) break;
  }
  return out;
}

/**
 * HOW OFTEN THE VOCABULARY USES A WORD AS THE HEAD OF A JOB TITLE.
 *
 *   manager 175   engineer 140   analyst 54   technician 47   director 32
 *   specialist 32   officer 29   coordinator 26   consultant 19   teacher 11
 *   ...  worker 9   agent 8   associate 7   partner 5   captain 3   fellow 2
 *   veteran 0   server 0   doctor 0   trading 0   reporter 0   welder 0
 *
 * Why it is trusted: docs/job-board-deploy-notes.md#fit-score-head-counts
 */
const HEAD_COUNTS: Map<string, number> = (() => {
  const m = new Map<string, number>();
  for (const t of TITLE_VOCAB) {
    const i = t.lastIndexOf(" ");
    if (i < 0) continue;
    const head = t.slice(i + 1);
    m.set(head, (m.get(head) ?? 0) + 1);
  }
  return m;
})();
const TITLE_SET = new Set(TITLE_VOCAB);
/** Where the counts stop meaning "rank or state" and start meaning "job kind". */
const HEAD_NOUN_MIN = 10;
/** Words that join two title words without making one title out of them. */
const CONNECTORS = new Set([
  "and", "the", "of", "at", "for", "with", "in", "on", "to", "or", "a", "an",
  "as", "de", "del", "la", "el", "y", "und", "der", "die", "des",
]);

// Rationale: docs/job-board-index-notes.md#n1918-function-headlinecompounds-lower-string
function headlineCompounds(lower: string, lines: string[]): string[] {
  const out: string[] = [];
  for (const line of lines) {
    const words = line.match(/[a-z][a-z'’-]*/g) ?? [];
    for (let i = 1; i < words.length; i++) {
      const mod = words[i - 1];
      const head = words[i];
      if (mod.length < 3 || CONNECTORS.has(mod) || TITLE_SET.has(mod)) continue;
      if (GRADE_PREFIXES.includes(mod)) continue;
      const count = HEAD_COUNTS.get(head) ?? 0;
      const standalone = TITLE_SET.has(head) && !GENERIC_SINGLES.has(head);
      const worthCoining = standalone ? count === 0 : count >= HEAD_NOUN_MIN;
      if (!worthCoining) continue;
      const compound = `${mod} ${head}`;
      if (TITLE_SET.has(compound) || out.includes(compound)) continue;
      if (lower.split(compound).length - 1 < 2) continue; // stated once is an accident
      out.push(compound);
    }
  }
  return out;
}

// Rationale: docs/job-board-index-notes.md#n1919-export-function-resumeroleterms-resumete
export function resumeRoleTerms(resumeText: string, limit = 4): string[] {
  const lower = resumeText.toLowerCase();
  if (lower.trim().length < 100) return [];
  // Where a headline sits, with room for a contact block above it.
  const head = lower.slice(0, Math.max(400, Math.floor(lower.length * 0.2)));
  const lead = titleLines(lower);
  const found: { term: string; first: number; inHead: boolean; coined: boolean; score: number }[] = [];
  const candidates: { term: string; coined: boolean }[] = [
    ...TITLE_VOCAB.map((term) => ({ term, coined: false })),
    ...headlineCompounds(lower, lead).map((term) => ({ term, coined: true })),
  ];
  const words = wordsOf(lower);
  for (const { term, coined } of candidates) {
    if (!containsTerm(lower, term, words)) continue;
    const single = !term.includes(" ");
    if (single && GENERIC_SINGLES.has(term)) continue;
    const inHead = containsTerm(head, term);
    if (single && !inHead) continue; // a bare word counts only as a headline
    const first = lower.indexOf(term);
    // Rationale: docs/job-board-index-notes.md#n1920-const-freq-math-min-lower-split
    const freq = Math.min(2, lower.split(term).length - 1);
    found.push({
      term,
      first,
      inHead,
      coined,
      score: freq * 2 + term.split(" ").length * 3 + (inHead ? 12 : 0) +
        (first / Math.max(1, lower.length) < 0.35 ? 4 : 0),
    });
  }
  const ungraded = found.filter((f) => {
    const p = GRADE_PREFIXES.find((g) => f.term.startsWith(g + " "));
    return !(p && found.some((o) => o.term === f.term.slice(p.length + 1)));
  });
  // Rationale: docs/job-board-index-notes.md#n1921-const-kept-ungraded-filter-a
  const kept = ungraded.filter((a) =>
    !ungraded.some((b) => b.term !== a.term && !b.coined && b.term.includes(a.term))
  );
  // Rationale: docs/job-board-index-notes.md#n1922-kept-sort-a-b
  kept.sort((a, b) =>
    Number(b.inHead) - Number(a.inHead) ||
    b.score - a.score || a.first - b.first
  );
  return kept.slice(0, limit).map((c) => c.term);
}
