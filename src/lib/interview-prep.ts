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
 *  - five likely questions, each built from one of the posting's own
 *    requirements by a fixed template (the component words them; this
 *    module only chooses the requirement and the template).
 *
 * Nothing here reads the network. The component may ask application-fit
 * once for the recognised terms, on the account's existing allowance.
 */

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
}

export const MAX_MUST = 10;
export const MAX_NICE = 6;
export const QUESTION_COUNT = 5;
const ITEM_MIN = 12;
const ITEM_MAX = 320;
const QUOTE_MAX = 200;

const APOS = "['’]";
const MUST_HEAD = new RegExp(
  `^(?:minimum|basic|required|essential|key|core)?\\s*(?:requirements?|qualifications?|skills(?: (?:and|&) (?:experience|qualifications))?|experience)\\b|^must[- ]haves?\\b|^what you${APOS}?ll (?:need|bring)\\b|^what we${APOS}?re looking for\\b|^what you bring\\b|^who you are\\b|^you (?:have|bring|are)\\b|^about you\\b|^your (?:profile|background|experience|skills)\\b|^the ideal candidate\\b`,
  "i",
);
const NICE_HEAD = new RegExp(
  `^(?:preferred|desired|desirable|bonus|nice[- ]to[- ]haves?|additional|optional)\\b|^(?:it${APOS}?s )?a plus\\b|^pluses\\b|^good to have\\b|^extra credit\\b|^even better\\b|^ideally\\b`,
  "i",
);
const OTHER_HEAD = new RegExp(
  `^(?:responsibilities|duties|key responsibilities|what you${APOS}?ll do|what you will do|the role|your role|about (?:us|the (?:role|team|company|job))|who we are|benefits|perks|compensation|salary|pay|how to apply|we offer|what we offer|why (?:join|work)|our (?:team|company|mission|benefits)|equal (?:opportunity|employment)|location|schedule|the team|day to day|a day in the life|overview|summary|job description)\\b`,
  "i",
);
const MUST_PHRASE = /\b(?:required|requirement|must(?: have| be)?|minimum|at least \d+|\d+\s*\+?\s*(?:or more )?years?|proficien|demonstrated|proven|essential|degree in|certification|licen[cs]e)\b/i;
const NICE_PHRASE = /\b(?:preferred|nice to have|a plus|is a plus|bonus|ideally|desirable|advantageous|beneficial|familiarity with)\b/i;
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
  const s = cleanItem(line).replace(/[:：]\s*$/, "").trim();
  if (!s || s.length > 70) return null;
  if (/[.!?]$/.test(s)) return null;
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
    if (item.length < ITEM_MIN || item.length > ITEM_MAX) return;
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
    if (section === "must") push(NICE_PHRASE.test(line) ? nice : must, line);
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
export function evidenceFor(item: string, lines: string[], terms: string[]): string | null {
  const itemWords = contentWords(item);
  const need = itemWords.length <= 3 ? 1 : 2;
  let best: { line: string; score: number } | null = null;
  for (const line of lines) {
    const termHits = terms.filter((t) => namesTerm(line, t)).length;
    const lw = new Set(contentWords(line));
    const shared = itemWords.filter((w) => lw.has(w)).length;
    if (termHits === 0 && shared < need) continue;
    const score = termHits * 3 + shared;
    if (!best || score > best.score) best = { line, score };
  }
  return best ? quote(best.line) : null;
}

/** "5+ years", "at least 3 years", "minimum of 7 years": the largest stated, or null. */
export function statedYearsOf(items: string[]): number | null {
  let max: number | null = null;
  for (const s of items) {
    for (const m of s.matchAll(/\b(\d{1,2})\s*(?:\+|plus)?\s*(?:or more\s+)?(?:years?|yrs?)\b/gi)) {
      const n = Number(m[1]);
      if (n >= 1 && n <= 30 && (max === null || n > max)) max = n;
    }
  }
  return max;
}

/** A requirement's short topic: its first recognised term, else a phrase cut at a word. */
export function topicOf(item: PrepItem): string {
  if (item.terms.length > 0) return item.terms[0];
  const s = item.text.replace(/[.;:]+$/, "");
  const cut = s.length <= 70 ? s : s.slice(0, 70).replace(/\s+\S*$/, "");
  return cut.charAt(0).toLowerCase() + cut.slice(1);
}

/** Five questions from the posting's own requirements, in a fixed order. */
export function likelyQuestions(must: PrepItem[], nice: PrepItem[], statedYears: number | null): PrepQuestion[] {
  const out: PrepQuestion[] = [];
  const used = new Set<string>();
  const add = (kind: QuestionKind, item: PrepItem | null, extra: Partial<PrepQuestion> = {}) => {
    if (out.length >= QUESTION_COUNT - 1) return;
    const topic = item ? topicOf(item) : "";
    if (item && used.has(topic.toLowerCase())) return;
    if (item) used.add(topic.toLowerCase());
    out.push({ kind, topic, ...extra });
  };
  const evidenced = must.filter((m) => m.evidence);
  const gaps = must.filter((m) => !m.evidence);
  if (evidenced[0]) add("evidence", evidenced[0]);
  if (gaps[0]) add("gap", gaps[0]);
  if (statedYears !== null) add("years", null, { years: statedYears });
  for (const m of must) add("depth", m);
  if (nice[0]) add("nice", nice[0]);
  for (const m of evidenced.slice(1)) add("evidence", m);
  for (const n of nice.slice(1)) add("nice", n);
  // The question every interview asks, always last.
  out.push({ kind: "why", topic: "" });
  return out.slice(0, QUESTION_COUNT);
}

/**
 * The whole model. `fit` is application-fit's answer when the component got
 * one (matched / missing recognised terms over the whole posting); without
 * it, evidence is found by content words alone.
 */
export function buildPrep(posting: string, resume: string, fit: { matched: string[]; missing: string[] } | null): PrepModel {
  const split = splitRequirements(posting);
  const lines = resumeLines(resume);
  const matched = (fit?.matched ?? []).map((t) => t.toLowerCase());
  const missing = (fit?.missing ?? []).map((t) => t.toLowerCase());
  const all = [...matched, ...missing];
  const itemOf = (kind: PrepKind) => (text: string): PrepItem => {
    const terms = all.filter((t) => namesTerm(text, t));
    const known = terms.filter((t) => matched.includes(t));
    // Every recognised term it names is absent from the résumé: whatever line
    // shares its other words, the résumé does not show the thing it asks for.
    const evidence = terms.length > 0 && known.length === 0 ? null : evidenceFor(text, lines, known);
    return { kind, text, terms, evidence, missingTerms: terms.filter((t) => missing.includes(t)) };
  };
  const must = split.must.map(itemOf("must"));
  const nice = split.nice.map(itemOf("nice"));
  const statedYears = statedYearsOf(split.must);
  return { must, nice, source: split.source, questions: likelyQuestions(must, nice, statedYears), statedYears };
}
