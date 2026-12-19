/**
 * INTERVIEW PREP FROM THE POSTING ITSELF (account, 2026-12-19).
 *
 * For a tracker row at "interviewing", from the posting text saved on the row
 * and the résumé matching uses, deterministically and with no AI:
 *
 *  - the posting's STATED must-haves and nice-to-haves: the lines under its
 *    own requirement and preferred headings ("Requirements", "Minimum
 *    qualifications", "Nice to have", "Preferred"…), or, when it has no
 *    headings, the lines that say "required" / "must" / "N+ years" and the
 *    lines that say "preferred" / "a plus";
 *  - for each, the résumé line that evidences it, quoted as written: the
 *    line sharing the most of the requirement's recognised terms (the
 *    application-fit scorer's own terms, when it answered) and its content
 *    words. No line clears the bar, no quote: the item is marked "not on
 *    your résumé yet", never given a near-miss;
 *  - up to five likely questions, each about a SKILL or credential the
 *    posting names (a recognised term, never a generic one like "education"
 *    or a sentence cut in half), the gap first, the years only when the
 *    résumé's dates fall short of them, "why us" last. A requirement the
 *    scorer recognises no term in gives no question: on 5 real postings
 *    (audit 2026-12-19) those topics read "the following qualifications are
 *    mandatory for this position" and "lICENSES & CERTIFICATIONS".
 *
 * Nothing here reads the network. The component may ask application-fit
 * once for the recognised terms, on the account's existing allowance.
 */

import { isNoiseTerm } from "@/lib/term-noise";

export type PrepKind = "must" | "nice";

export interface PrepItem {
  kind: PrepKind;
  /** The requirement as the posting states it, bullet removed. */
  text: string;
  /** Recognised terms the item names (from the fit scorer), lower-cased. */
  terms: string[];
  /** The résumé line that evidences it, as written; null when none does. */
  evidence: string | null;
  /** The recognised terms of this item the résumé does not name. */
  missingTerms: string[];
}

export type QuestionKind = "evidence" | "gap" | "depth" | "nice" | "years" | "why";

export interface PrepQuestion {
  kind: QuestionKind;
  /** The requirement's short topic: a recognised term, else a trimmed phrase. */
  topic: string;
  /** For "years": the stated number. */
  years?: number;
}

export interface PrepModel {
  must: PrepItem[];
  nice: PrepItem[];
  /** "headings" when the posting labelled its sections; "phrases" when read from wording alone. */
  source: "headings" | "phrases" | "none";
  questions: PrepQuestion[];
  /** The largest "N+ years" the must-haves state, or null. */
  statedYears: number | null;
  /** The years the résumé's own employment dates span, or null when it dates none. */
  resumeYears?: number | null;
}

export const MAX_MUST = 10;
export const MAX_NICE = 6;
export const QUESTION_COUNT = 5;
const ITEM_MIN = 12;
const ITEM_MAX = 320;
const QUOTE_MAX = 200;
/** A line longer than this is read as a paragraph, sentence by sentence. */
const PARAGRAPH = 160;

const APOS = "['’]";
const MUST_HEAD = new RegExp(
  `^(?:minimum|basic|required|essential|key|core)?\\s*(?:requirements?|qualifications?|skills(?: (?:and|&) (?:experience|qualifications|knowledge))?|experience)\\b|^(?:licen[cs](?:es?|ure)|certifications?)(?:\\s*(?:&|and|\\/)\\s*(?:certifications?|licen[cs]es?))?\\b|^education(?: (?:and|&) (?:experience|training))?$|^knowledge,? (?:and|&) skills?\\b|^years of experience\\b|^must[- ]haves?\\b|^what you${APOS}?ll (?:need|bring)\\b|^what we${APOS}?re looking for\\b|^what you bring\\b|^who you are\\b|^you (?:have|bring|are)\\b|^about you\\b|^your (?:profile|background|experience|skills)\\b|^the ideal candidate\\b`,
  "i",
);
const NICE_HEAD = new RegExp(
  `^(?:preferred|desired|desirable|bonus (?:points?|skills|qualifications)|nice[- ]to[- ]haves?|additional (?:qualifications|skills)|optional)\\b|^(?:it${APOS}?s )?a plus\\b|^pluses\\b|^good to have\\b|^extra credit\\b|^even better\\b|^ideally\\b`,
  "i",
);
const OTHER_HEAD = new RegExp(
  `^(?:responsibilities|duties|key responsibilities|physical (?:demands|requirements)|working conditions|work environment|what you${APOS}?ll do|what you will do|the role|your role|about (?:us|the (?:role|team|company|job))|who we are|benefits|perks|compensation|salary|pay|how to apply|we offer|what we offer|why (?:join|work)|our (?:team|company|mission|benefits)|equal (?:opportunity|employment)|location|schedule|the team|day to day|a day in the life|overview|summary|job description)\\b`,
  "i",
);
const MUST_PHRASE = /\b(?:required|requirement|must(?: have| be)?|minimum|at least \d+|\d+\s*\+?\s*(?:or more )?years?|proficien|demonstrated|proven|essential|degree in|certification|licen[cs]e)\b/i;
const NICE_PHRASE = /\b(?:preferred|nice to have|a plus|is a plus|bonus|ideally|desirable|advantageous|beneficial|familiarity with)\b/i;
/** Form text, a "none required" answer, or a lead-in: never a requirement. */
const NOT_AN_ITEM = /^(?:please\b|do not\b|list any\b|note:|none(?: required)?\.?$|n\/a\.?$|not required\.?$)|\bthe following (?:are|is|qualifications)\b[^.]*:\s*$/i;
const BULLET = /^\s*(?:[-*•·▪◦●‣–—]+|\(?\d{1,2}[.)]|[a-z][.)])\s*/;

const STOP = new Set((
  "the and for with you your our are will have has this that from into able ability work working team role job " +
  "including such other strong excellent good great well using use experience experienced years year skills skill " +
  "knowledge understanding etc who what when where how all any can must should would within across both more " +
  "than plus least minimum required preferred ideal ideally candidate candidates position company per like also " +
  "new high level based related relevant equivalent similar environment environments demonstrated proven"
).split(" "));

const stem = (w: string) => w.replace(/(?:ing|ed|es|s)$/, "");

/** Content words of a line: lower-cased, 3+ letters, stopwords out, lightly stemmed. */
export function contentWords(s: string): string[] {
  const out = new Set<string>();
  for (const m of s.toLowerCase().matchAll(/[\p{L}\p{N}][\p{L}\p{N}+#.-]*/gu)) {
    const w = m[0].replace(/[.-]+$/, "");
    if (w.length < 3 || STOP.has(w)) continue;
    out.add(stem(w));
  }
  return [...out];
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** The fit scorer's own term match: the term between non-alphanumerics. */
export function namesTerm(haystack: string, term: string): boolean {
  return new RegExp(`(^|[^a-z0-9])${escapeRe(term.toLowerCase())}([^a-z0-9]|$)`, "i").test(haystack);
}

/** A line as a list item: bullet removed, whitespace collapsed. */
const cleanItem = (line: string) => line.replace(BULLET, "").replace(/\s+/g, " ").trim();

/** A heading line: short, no sentence end, maybe a trailing colon. */
function headingOf(line: string): "must" | "nice" | "other" | null {
  // A bulleted line is an item, never a heading.
  if (BULLET.test(line) && line.trim() !== line.replace(BULLET, "").trim()) return null;
  const colon = /[:：]\s*$/.test(line.trim());
  // "Why Join LG Group?" is a heading; its question mark is not a sentence end.
  const s = cleanItem(line).replace(/[:：]\s*$/, "").replace(/\s*\?$/, "").trim();
  if (!s) return null;
  // "The following qualifications are mandatory for this position:" — a lead-in, not an item.
  if (colon && s.length <= 120) {
    if (/\b(?:desired|preferred|favorabl[ey]|a plus|bonus|nice to have|encouraged)\b/i.test(s)) return "nice";
    if (/\b(?:qualifications?|requirements?|required|mandatory|must|you(?:'|’)?ll need|you have|looking for)\b/i.test(s)) return "must";
  }
  if (s.length > 70) return null;
  if (/[.!]$/.test(s)) return null;
  // "Experience building dashboards in Tableau" is an item; "Experience" or "Requirements:" a heading.
  if (!colon && s.split(/\s+/).length > 5) return null;
  if (NICE_HEAD.test(s)) return "nice";
  if (OTHER_HEAD.test(s)) return "other";
  if (MUST_HEAD.test(s)) return "must";
  return null;
}

/** Posting text as lines: real line breaks, plus inline "•" bullets split apart. */
function linesOf(text: string): string[] {
  return String(text ?? "")
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .flatMap((l) => l.split(/\s[•·▪●]\s/))
    .map((l) => l.trim())
    .filter(Boolean);
}

/** The posting's stated must-haves and nice-to-haves, in its own words. */
export function splitRequirements(posting: string): { must: string[]; nice: string[]; source: PrepModel["source"] } {
  const lines = linesOf(posting);
  const must: string[] = [];
  const nice: string[] = [];
  let section: "must" | "nice" | "other" | null = null;
  let sawHeading = false;
  const push = (arr: string[], s: string) => {
    const item = cleanItem(s);
    if (item.length > PARAGRAPH) {
      // A requirement paragraph: its sentences, each on its own.
      const parts = item.split(/(?<=[.;!?])\s+(?=[A-Z])/);
      if (parts.length > 1) {
        for (const part of parts) push(arr, part);
        return;
      }
    }
    if (item.length < ITEM_MIN || item.length > ITEM_MAX) return;
    if (NOT_AN_ITEM.test(item)) return;
    // "LICENSES & CERTIFICATIONS:" — a heading the lists above did not name.
    if (/[:：]\s*$/.test(item) && !/\p{Ll}/u.test(item)) return;
    if (!arr.some((x) => x.toLowerCase() === item.toLowerCase())) arr.push(item);
  };
  for (const line of lines) {
    // "Requirements: 5 years of SQL" — a heading with its first item on the same line.
    const inline = line.match(/^([^:]{3,60}):\s+(.{12,})$/);
    const head = headingOf(inline ? inline[1] : line);
    if (head) {
      if (head !== "other") sawHeading = true;
      section = head;
      if (inline && head !== "other") push(head === "must" ? must : nice, inline[2]);
      continue;
    }
    if (section === "must") {
      // A paragraph is read sentence by sentence: "Membership is desirable" does not make "BLS is required" a nice-to-have.
      const parts = line.length > PARAGRAPH ? line.split(/(?<=[.;!?])\s+(?=[A-Z])/) : [line];
      for (const part of parts) push(NICE_PHRASE.test(part) ? nice : must, part);
    }
    else if (section === "nice") push(nice, line);
  }
  if (sawHeading && must.length + nice.length > 0) {
    return { must: must.slice(0, MAX_MUST), nice: nice.slice(0, MAX_NICE), source: "headings" };
  }
  // No labelled sections: the lines whose own wording states the requirement.
  const pm: string[] = [];
  const pn: string[] = [];
  for (const line of lines) {
    if (headingOf(line)) continue;
    const sentences = line.split(/(?<=[.;!?])\s+/);
    for (const s of sentences) {
      if (NICE_PHRASE.test(s)) push(pn, s);
      else if (MUST_PHRASE.test(s)) push(pm, s);
    }
  }
  const source = pm.length + pn.length > 0 ? "phrases" : "none";
  return { must: pm.slice(0, MAX_MUST), nice: pn.slice(0, MAX_NICE), source };
}

/** The résumé as quotable lines: bullets off, headings and fragments out. */
export function resumeLines(resume: string): string[] {
  return linesOf(resume)
    .map(cleanItem)
    .filter((l) => l.length >= 15 && l.length <= 600 && contentWords(l).length >= 2);
}

const quote = (s: string) => (s.length <= QUOTE_MAX ? s : `${s.slice(0, QUOTE_MAX).replace(/\s+\S*$/, "")}…`);

/**
 * The résumé line that evidences one requirement, or null. A line counts when
 * it names one of the requirement's recognised terms, or shares at least two
 * of its content words (one, for a requirement of three or fewer).
 */
export function evidenceFor(item: string, lines: string[], terms: string[], need?: number): string | null {
  const itemWords = contentWords(item);
  const min = need ?? (itemWords.length <= 3 ? 1 : 2);
  // A credential or tool written in capitals ("BLS", "ACLS", "CPA", "SQL") is as good as a recognised term.
  const caps = [...new Set((item.match(/\b[A-Z][A-Z0-9+#]{1,6}\b/g) ?? []).filter((w) => !CAPS_NOT_TERMS.has(w)))];
  let best: { line: string; score: number } | null = null;
  for (const line of lines) {
    const termHits = terms.filter((t) => namesTerm(line, t)).length + caps.filter((c) => new RegExp(`(^|[^A-Za-z0-9])${c.replace(/[+#]/g, "\\$&")}([^A-Za-z0-9]|$)`).test(line)).length;
    const lw = new Set(contentWords(line));
    const shared = itemWords.filter((w) => lw.has(w)).length;
    if (termHits === 0 && shared < min) continue;
    const score = termHits * 3 + shared;
    if (!best || score > best.score) best = { line, score };
  }
  return best ? quote(best.line) : null;
}

/** "5+ years", "at least 3 years", "minimum of 7 years": the largest stated, or null. */
export function statedYearsOf(items: string[]): number | null {
  let max: number | null = null;
  for (const s of items) {
    // Years OF EXPERIENCE ("5+ years", "four (4) years of relevant … experience"),
    // never a deadline ("your BSN within 5 years of the date of hire").
    for (const m of s.matchAll(/\b(\d{1,2})\)?\s*(?:(\+|plus)\s*)?(?:or more\s+)?(?:years?|yrs?)\b(?=([^.;]{0,80}))/gi)) {
      const plus = !!m[2];
      const tail = m[3] ?? "";
      const before = s.slice(Math.max(0, (m.index ?? 0) - 25), m.index ?? 0);
      if (!plus && /\b(?:more than|over)\s*$/i.test(before)) continue;
      if (/^\s*(?:of (?:the )?(?:date|hire|start|employment)|after|from)\b/i.test(tail)) continue;
      if (!plus && !/\bexperience\b/i.test(tail) && !/\b(?:minimum|at least|min\.?)\s*(?:of\s*)?$/i.test(before)) continue;
      // "3–5 years": the range's lower end is what is required.
      const range = before.match(/\b(\d{1,2})\s*(?:-|–|—|to)\s*$/i);
      const n = range ? Number(range[1]) : Number(m[1]);
      if (n >= 1 && n <= 30 && (max === null || n > max)) max = n;
    }
  }
  return max;
}

/**
 * A requirement's short topic: for a gap, the first term the résumé lacks;
 * otherwise its first recognised term the résumé names, else its first term.
 * "" when it names no recognised term: such a requirement gets no question.
 */
export function topicOf(item: PrepItem): string {
  if (item.terms.length === 0) return "";
  if (!item.evidence && item.missingTerms.length > 0) return item.missingTerms[0];
  return item.terms.find((t) => !item.missingTerms.includes(t)) ?? item.terms[0];
}

/**
 * Up to five questions about the skills the posting names, in a fixed order:
 * the first gap, the first evidenced skill, the stated years when the
 * résumé's dates fall short of them (or cannot be read), then depth and
 * nice-to-haves; "why us" always last. Only requirements naming a
 * recognised term give a question.
 */
export function likelyQuestions(must: PrepItem[], nice: PrepItem[], statedYears: number | null, resumeYears: number | null = null): PrepQuestion[] {
  const out: PrepQuestion[] = [];
  const used = new Set<string>();
  const add = (kind: QuestionKind, item: PrepItem | null, extra: Partial<PrepQuestion> = {}) => {
    if (out.length >= QUESTION_COUNT - 1) return;
    // A gap question names the term the résumé lacks, even on a line it otherwise evidences.
    const topic = !item ? "" : kind === "gap" && item.missingTerms.length > 0 ? item.missingTerms[0] : topicOf(item);
    if (item && (!topic || used.has(topic.toLowerCase()))) return;
    if (item) used.add(topic.toLowerCase());
    out.push({ kind, topic, ...extra });
  };
  const evidenced = must.filter((m) => m.evidence && m.terms.length > 0);
  const gaps = [...must.filter((m) => !m.evidence && m.missingTerms.length > 0), ...must.filter((m) => m.evidence && m.missingTerms.length > 0)];
  if (gaps[0]) add("gap", gaps[0]);
  if (evidenced[0]) add("evidence", evidenced[0]);
  if (statedYears !== null && (resumeYears === null || resumeYears < statedYears)) add("years", null, { years: statedYears });
  for (const g of gaps.slice(1)) add("gap", g);
  for (const m of must) add("depth", m);
  if (nice[0]) add("nice", nice[0]);
  for (const m of evidenced.slice(1)) add("evidence", m);
  for (const n of nice.slice(1)) add("nice", n);
  // The question every interview asks, always last.
  out.push({ kind: "why", topic: "" });
  return out.slice(0, QUESTION_COUNT);
}

const CAPS_NOT_TERMS = new Set(["US", "USA", "OR", "AND", "THE", "OF", "IN", "TO", "A", "AN", "IT", "EEO", "EOE", "LLC", "INC", "TCH", "RN", "AD"]);

const DEGREE_ASK = /\b(?:bachelor|degree|diploma|bsn|msn|associate(?:'|’)?s|master(?:'|’)?s|mba|ged|high school)\b/i;
const DEGREE_LINE = /\b(?:bachelor|master|b\.?\s?s\.?c?\b|b\.?\s?a\b|b\.?b\.?a|m\.?s\b|mba|ph\.?d|bsn|msn|degree|diploma|university|college|high school)\b/i;
/** For a degree requirement, the résumé's education lines (all lines when it has none). */
function degreeLines(item: string, lines: string[]): string[] {
  if (!DEGREE_ASK.test(item)) return lines;
  const ed = lines.filter((l) => DEGREE_LINE.test(l));
  return ed.length > 0 ? ed : lines;
}

const RANGE = /\b(19[7-9]\d|20[0-5]\d)\s*(?:-|–|—|to)\s*(19[7-9]\d|20[0-5]\d|present|current|now|today)\b/gi;
const NOT_JOB = /\b(?:intern|internship|student|university|college|school|bachelor|degree|association)\b/i;
/** Whole years from the résumé's earliest dated job to its latest, or null when it dates none. */
export function datedSpan(resume: string, nowYear = new Date().getFullYear()): number | null {
  let lo = Infinity;
  let hi = -Infinity;
  for (const line of String(resume ?? "").split(/\r?\n/)) {
    if (NOT_JOB.test(line)) continue;
    for (const m of line.matchAll(RANGE)) {
      const a = Number(m[1]);
      const b = /^\d/.test(m[2]) ? Number(m[2]) : nowYear;
      if (b < a || b > nowYear + 1) continue;
      lo = Math.min(lo, a);
      hi = Math.max(hi, b);
    }
  }
  return hi >= lo ? hi - lo : null;
}

/** The résumé line carrying its earliest job date range, as evidence of years. */
function datedLine(lines: string[]): string | null {
  let best: { line: string; start: number } | null = null;
  for (const l of lines) {
    if (NOT_JOB.test(l)) continue;
    for (const m of l.matchAll(RANGE)) if (!best || Number(m[1]) < best.start) best = { line: l, start: Number(m[1]) };
  }
  return best ? quote(best.line) : null;
}

/**
 * The whole model. `fit` is application-fit's answer when the component got
 * one (matched / missing recognised terms over the whole posting); without
 * it, evidence is found by content words alone.
 */
export function buildPrep(posting: string, resume: string, fit: { matched: string[]; missing: string[] } | null, resumeYearsKnown?: number | null): PrepModel {
  const split = splitRequirements(posting);
  const lines = resumeLines(resume);
  // Generic terms ("education", "requirements") are neither evidence nor a topic.
  const matched = (fit?.matched ?? []).map((t) => t.toLowerCase()).filter((t) => !isNoiseTerm(t));
  const missing = (fit?.missing ?? []).map((t) => t.toLowerCase()).filter((t) => !isNoiseTerm(t));
  const all = [...matched, ...missing];
  const itemOf = (kind: PrepKind) => (text: string): PrepItem => {
    const terms = all.filter((t) => namesTerm(text, t));
    const known = terms.filter((t) => matched.includes(t));
    // Every recognised term it names is absent from the résumé: whatever line
    // shares its other words, the résumé does not show the thing it asks for.
    // A degree is evidenced by an education line naming the field: one shared word is enough there.
    const degree = DEGREE_ASK.test(text);
    let evidence = terms.length > 0 && known.length === 0 ? null : evidenceFor(text, degreeLines(text, lines), known, degree ? 1 : undefined);
    // "3+ years of accounting experience" against a résumé whose dates span 3+ years: the dated line is the evidence.
    const asked = statedYearsOf([text]);
    if (!evidence && asked !== null && years !== null && years >= asked && known.length === terms.length) evidence = datedLine(lines);
    return { kind, text, terms, evidence, missingTerms: terms.filter((t) => missing.includes(t)) };
  };
  const years = resumeYearsKnown ?? datedSpan(resume);
  const must = split.must.map(itemOf("must"));
  const nice = split.nice.map(itemOf("nice"));
  const statedYears = statedYearsOf(split.must);
  return { must, nice, source: split.source, questions: likelyQuestions(must, nice, statedYears, years), statedYears, resumeYears: years };
}
