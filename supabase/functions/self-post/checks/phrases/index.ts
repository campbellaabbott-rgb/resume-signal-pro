/**
 * The nine locales' phrase lists (en covers en and en-GB). Every post is read
 * against ALL of them: posters mix languages, and a Spanish post can carry an
 * English scam line. Regex sources are NFC-normalised here so a Devanagari
 * nukta letter written precomposed in the source still meets the folded text.
 */
import { DE } from "./de.ts";
import { EN } from "./en.ts";
import { ES } from "./es.ts";
import { FR } from "./fr.ts";
import { HI } from "./hi.ts";
import { NL } from "./nl.ts";
import { PT } from "./pt.ts";
import { TL } from "./tl.ts";
import type { LocalePhrases, Phrase, PhraseRule } from "./types.ts";

export type { LocalePhrases, Phrase, PhraseRule } from "./types.ts";
export { APPS, CRYPTO } from "./en.ts";

const nfc = (re: RegExp) => new RegExp(re.source.normalize("NFC"), re.flags.replace("g", ""));

function prepared(l: LocalePhrases): LocalePhrases {
  const rules: Partial<Record<PhraseRule, Phrase[]>> = {};
  for (const [k, list] of Object.entries(l.rules) as Array<[PhraseRule, Phrase[]]>) rules[k] = list.map((p) => ({ ...p, re: nfc(p.re) }));
  return {
    locale: l.locale, rules,
    negation: l.negation.map(nfc), afterHire: l.afterHire.map(nfc), duty: l.duty.map(nfc), paidTest: l.paidTest.map(nfc),
    eeo: l.eeo.map(nfc), permitted: l.permitted.map(nfc), onTop: l.onTop.map(nfc),
  };
}

export const LOCALES: readonly LocalePhrases[] = [EN, ES, DE, FR, NL, PT, HI, TL].map(prepared);
/** The form's nine locales and which phrase file serves each. */
export const LOCALE_FILES: Readonly<Record<string, string>> = { en: "en", "en-GB": "en", es: "es", hi: "hi", tl: "tl", de: "de", fr: "fr", nl: "nl", pt: "pt" };

export function phrasesFor(rule: PhraseRule): Phrase[] {
  return LOCALES.flatMap((l) => l.rules[rule] ?? []);
}
type ContextKey = "negation" | "afterHire" | "duty" | "paidTest" | "eeo" | "permitted" | "onTop";
const CTX: Record<ContextKey, RegExp[]> = {
  negation: LOCALES.flatMap((l) => l.negation),
  afterHire: LOCALES.flatMap((l) => l.afterHire),
  duty: LOCALES.flatMap((l) => l.duty),
  paidTest: LOCALES.flatMap((l) => l.paidTest),
  eeo: LOCALES.flatMap((l) => l.eeo),
  permitted: LOCALES.flatMap((l) => l.permitted),
  onTop: LOCALES.flatMap((l) => l.onTop),
};
export function contextList(key: ContextKey): readonly RegExp[] {
  return CTX[key];
}
export function context(key: ContextKey, text: string): boolean {
  return CTX[key].some((re) => re.test(text));
}
