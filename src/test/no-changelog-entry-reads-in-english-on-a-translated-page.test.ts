// @vitest-environment node
/**
 * NO CHANGELOG ENTRY READS IN ENGLISH ON A TRANSLATED PAGE (NEW-COPY-I18N-01,
 * the sweep's SH-04).
 *
 * /changelog in German, Spanish, French, Hindi, Dutch, Portuguese or Tagalog
 * reads its own language's file. An entry copied there from en.json without a
 * translation shows the English to that reader, and nothing failed when eight
 * of them were. Over every entry of the seven files:
 *   - no title is the English title, unless it is a product name the file
 *     keeps in English (listed below, per file);
 *   - no description is the English description;
 *   - no description reads as an English sentence, by the rule
 *     src/i18n/index.test.ts applies to every string a non-English reader is
 *     served (three or more English glue words making up over 8% of the text).
 * The list of names cannot outlive a translation: each id on it must still
 * carry the English title, or it comes off the list.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const ROOT = resolve(__dirname, "../..");
type Text = { title: string; description: string };
const shard = (l: string) =>
  (JSON.parse(readFileSync(resolve(ROOT, `src/i18n/changelog/${l}.json`), "utf8")) as { changelogEntries: Record<string, Text> }).changelogEntries;

const TRANSLATED = ["de", "es", "fr", "hi", "nl", "pt", "tl"] as const;
type Lng = (typeof TRANSLATED)[number];
const EN = shard("en");

/** Titles a file keeps in English because they are product names. */
const TITLE_IS_A_NAME: Record<Lng, string[]> = {
  de: ["applyAssistant"],
  es: ["applyAssistant"],
  fr: ["applyAssistant"],
  hi: [],
  nl: ["applyAssistant"],
  pt: ["applyAssistant"],
  tl: ["applyAssistant", "atsParseSimulation", "resumeBuilder"],
};

const ENGLISH_GLUE = new Set(["the", "and", "your", "you", "with", "for", "that", "this", "from", "are", "were", "which", "when", "now", "our", "into", "they", "their"]);
function readsAsEnglish(text: string): boolean {
  const words = text
    .replace(/\{\{[^}]*\}\}/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.toLowerCase().replace(/^[^\p{L}]+|[^\p{L}]+$/gu, ""));
  const glue = words.filter((w) => ENGLISH_GLUE.has(w)).length;
  return glue >= 3 && glue / words.length > 0.08;
}

describe("a translated changelog page", () => {
  it("has entries to judge in every one of the seven files, the same ids as English", () => {
    for (const l of TRANSLATED) {
      const ids = Object.keys(shard(l));
      expect(ids.length, l).toBeGreaterThan(100);
      expect(ids.filter((id) => !EN[id]), `${l}: ids English does not have`).toEqual([]);
    }
  });

  it.each(TRANSLATED)("%s: no title is the English one, outside the product names the file keeps", (l) => {
    const names = TITLE_IS_A_NAME[l];
    const copied = Object.entries(shard(l))
      .filter(([id, e]) => EN[id] && e.title === EN[id].title && !names.includes(id))
      .map(([id, e]) => `${id}: ${e.title}`);
    expect(copied).toEqual([]);
  });

  it.each(TRANSLATED)("%s: no description is the English one", (l) => {
    const copied = Object.entries(shard(l))
      .filter(([id, e]) => EN[id] && e.description === EN[id].description)
      .map(([id, e]) => `${id}: ${e.description.slice(0, 90)}`);
    expect(copied).toEqual([]);
  });

  it.each(TRANSLATED)("%s: no description reads as an English sentence", (l) => {
    const english = Object.entries(shard(l))
      .filter(([, e]) => readsAsEnglish(e.description))
      .map(([id, e]) => `${id}: ${e.description.slice(0, 90)}`);
    expect(english).toEqual([]);
  });

  it("every title kept as a product name is still the English title, so the list cannot outlive a translation", () => {
    for (const l of TRANSLATED) {
      const d = shard(l);
      for (const id of TITLE_IS_A_NAME[l]) expect(`${l} ${id}: ${d[id]?.title}`).toBe(`${l} ${id}: ${EN[id]?.title}`);
    }
  });

  it("the English check sees English and passes a translation", () => {
    expect(readsAsEnglish(EN.gatedKeywordGap.description)).toBe(true);
    expect(readsAsEnglish(shard("de").gatedKeywordGap.description)).toBe(false);
  });
});
