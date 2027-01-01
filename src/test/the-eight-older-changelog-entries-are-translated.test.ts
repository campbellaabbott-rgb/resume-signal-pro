// @vitest-environment node
/**
 * THE EIGHT OLDER CHANGELOG ENTRIES ARE TRANSLATED (NEW-COPY-I18N-01, the
 * sweep's SH-04).
 *
 * Industry detection (three entries), the data and AI split, the market
 * cards, the gap and tenure card, the keyword ordering and the phrase-aware
 * matcher were copied into the German, Spanish, French, Hindi, Dutch,
 * Portuguese and Tagalog changelog files in English, so a German reader of
 * /changelog met eight English entries among German ones. The translation
 * commit was reverted and never re-applied; this lane re-applies it.
 *
 * Each of the eight, in each of the seven files, is held three ways:
 *   - its title is not the English title;
 *   - its title is not an English rewording either: the keyword-ordering
 *     entry carried a shorter English title than en.json's, which no equality
 *     check sees. A title that holds two or more English function words
 *     (outside a quoted label) reads as English. Over all 2,926 titles of the
 *     seven files the translated ones hold at most one (a quoted button name
 *     such as "Add to Claude"), and the English ones on main hold three or
 *     four;
 *   - its description does not read as an English sentence, by the rule
 *     src/i18n/index.test.ts applies to every string a non-English reader is
 *     served: three or more English glue words making up over 8% of the text.
 *     Over all 2,926 descriptions it is true of exactly these 56 on main and of
 *     none once they are translated.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const ROOT = resolve(__dirname, "../..");
type Text = { title: string; description: string };
const shard = (l: string) =>
  (JSON.parse(readFileSync(resolve(ROOT, `src/i18n/changelog/${l}.json`), "utf8")) as { changelogEntries: Record<string, Text> }).changelogEntries;

const TRANSLATED = ["de", "es", "fr", "hi", "nl", "pt", "tl"] as const;
const EIGHT = [
  "industryDetectionAccuracy",
  "dataAiIndustrySplit",
  "industryDetectionAccuracy8Fixes",
  "marketIntelligenceCards",
  "resumeTimelineAnalysis",
  "gatedKeywordGap",
  "phraseAwareKeywordMatching",
  "roleLockDetection",
] as const;
const EN = shard("en");

/** The same glue words and thresholds as src/i18n/index.test.ts. */
const ENGLISH_GLUE = new Set(["the", "and", "your", "you", "with", "for", "that", "this", "from", "are", "were", "which", "when", "now", "our", "into", "they", "their"]);
const wordsOf = (text: string) =>
  text
    .replace(/\{\{[^}]*\}\}/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.toLowerCase().replace(/^[^\p{L}]+|[^\p{L}]+$/gu, ""));
function readsAsEnglish(text: string): boolean {
  const words = wordsOf(text);
  const glue = words.filter((w) => ENGLISH_GLUE.has(w)).length;
  return glue >= 3 && glue / words.length > 0.08;
}

/** A title is short, so two English function words outside a quoted label make it English. */
const TITLE_GLUE = new Set([...ENGLISH_GLUE, "by", "how", "to", "more", "fewer", "new", "every", "its"]);
const QUOTED = /“[^”]*”|„[^“”]*[“”]|«[^»]*»|‘[^’]*’|"[^"]*"|'[^']*'/g;
const englishWordsInTitle = (title: string) => wordsOf(title.replace(QUOTED, " ")).filter((w) => TITLE_GLUE.has(w));

describe("the eight changelog entries first written in English", () => {
  it("are all still in the English file, with their English titles", () => {
    for (const id of EIGHT) expect(EN[id]?.title?.trim(), `en ${id}`).toBeTruthy();
  });

  it.each(TRANSLATED)("%s: none of the eight carries the English title", (l) => {
    const d = shard(l);
    const english = EIGHT.filter((id) => d[id]?.title === EN[id].title).map((id) => `${id}: ${d[id].title}`);
    expect(english).toEqual([]);
  });

  it.each(TRANSLATED)("%s: none of the eight carries an English rewording of its title", (l) => {
    const d = shard(l);
    const english = EIGHT.map((id) => [id, d[id]?.title ?? "", englishWordsInTitle(d[id]?.title ?? "")] as const)
      .filter(([, , w]) => w.length >= 2)
      .map(([id, t, w]) => `${id}: ${t} (${w.join(", ")})`);
    expect(english).toEqual([]);
  });

  it.each(TRANSLATED)("%s: none of the eight has a description that reads as English", (l) => {
    const d = shard(l);
    const english = EIGHT.filter((id) => readsAsEnglish(d[id]?.description ?? "")).map((id) => `${id}: ${(d[id]?.description ?? "").slice(0, 90)}`);
    expect(english).toEqual([]);
  });

  it("the two English checks see English: every English title and description of the eight reads as English to them, or is the English title", () => {
    for (const id of EIGHT) {
      expect(readsAsEnglish(EN[id].description), `en ${id} description`).toBe(true);
    }
    expect(englishWordsInTitle(EN.gatedKeywordGap.title).length).toBeGreaterThanOrEqual(2);
    expect(englishWordsInTitle(EN.dataAiIndustrySplit.title).length).toBeGreaterThanOrEqual(2);
    expect(englishWordsInTitle("Keywords now sorted by how often they appear in job postings").length).toBeGreaterThanOrEqual(2);
    expect(englishWordsInTitle("„Add to Claude“ öffnet den Connector-Dialog von Claude").length).toBe(0);
  });
});
