/**
 * One locale's phrase lists. Every pattern is written against FOLDED text
 * (normalize.ts: lower case, Latin accents stripped, ß→ss, homoglyphs folded),
 * so write `inscripcion`, not `inscripción`, and `gebuhr`, not `Gebühr`.
 */
export type PhraseRule =
  | "M1" | "M2" | "M3" | "M4" | "M5" | "M6" | "P5" | "M7x" | "M7a" | "M8wfh" | "M8easy" | "E1"
  | "PJ1" | "PJ1x" | "PJ2" | "PJ3" | "PJ4" | "PJ4x" | "PJ6" | "PJ7" | "PJ8" | "PJ9" | "PJ10x" | "PJ10a" | "PB3";

export interface Phrase {
  /** Stable id, stored as evidence (`M1.en.reg-fee`). */
  id: string;
  re: RegExp;
  /** Match across the whole text, not one clause (a scam that spreads one step over two sentences). No negation applies. */
  whole?: boolean;
  /** The rule's "someone else's money/data" clause skip does not apply (the phrase is the applicant's act on its own). */
  noSkip?: boolean;
}

export interface LocalePhrases {
  locale: string;
  rules: Partial<Record<PhraseRule, Phrase[]>>;
  /** A clause carrying one of these is a statement AGAINST the thing (fees, data asks, chat interviews): its matches do not count. */
  negation: RegExp[];
  /** M4: the data is collected after an offer (onboarding, payroll), not with the application. */
  afterHire: RegExp[];
  /** Q3/PJ6: words that describe duties or deliverables. */
  duty: RegExp[];
  /** PJ1: the test or trial is paid. */
  paidTest: RegExp[];
  /** E1: an equal-opportunity statement ("regardless of age, sex …"), never a requirement. */
  eeo: RegExp[];
  /** PJ10a: the ambiguous AI work is done with consent / on public or own data. */
  permitted: RegExp[];
  /** PB3/P5: money is on top of the equity/commission ("in addition to", "plus base"). */
  onTop: RegExp[];
}

/** Shorthand: one id per regex. */
export function ps(prefix: string, list: Array<[string, RegExp] | [string, RegExp, { whole?: boolean; noSkip?: boolean }]>): Phrase[] {
  return list.map(([id, re, o]) => ({ id: `${prefix}.${id}`, re, ...(o ?? {}) }));
}
