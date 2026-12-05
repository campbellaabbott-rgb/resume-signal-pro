/**
 * THE FOR-YOU NOTE CALLS THE SCORE A FIT SCORE, NOT COVERAGE (S14X-291).
 *
 * When the board is ordered for a scanned résumé, a line above the list says
 * what the order is. It said "Deterministic keyword coverage", in nine
 * languages. The number is the keyword fit score: an overlap lowered when a
 * posting asks for more years than the résumé shows, and each card's tooltip
 * (boardUi.fitScoreTip) says in so many words that it is not the share of the
 * posting's keywords the reader has, which is what coverage means. The note
 * now names the score by the tooltip's own term in each language, so a reader
 * meets one name for one number.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { LOCALE_FILES, readLocale } from "./helpers/locale-strings";

/** Each language's word for coverage, and for "deterministic". */
const COVERAGE: Record<string, RegExp> = {
  "en.json": /coverage|deterministic/i,
  "en-GB.json": /coverage|deterministic/i,
  "de.json": /Abdeckung|deterministisch/i,
  "es.json": /cobertura|determinista/i,
  "fr.json": /couverture|déterministe/i,
  "hi.json": /कवरेज|नियतात्मक/,
  "nl.json": /dekking|deterministisch/i,
  "pt.json": /cobertura|determinístic/i,
  "tl.json": /coverage|deterministiko/i,
};

/** The name each language's card tooltip gives the score. */
const FIT_TERM: Record<string, string> = {
  "en.json": "keyword fit score",
  "en-GB.json": "keyword fit score",
  "de.json": "Keyword-Passungswert",
  "es.json": "afinidad por palabras clave",
  "fr.json": "adéquation par mots-clés",
  "hi.json": "कीवर्ड मेल अंक",
  "nl.json": "trefwoord-matchscore",
  "pt.json": "afinidade por palavras-chave",
  "tl.json": "keyword fit score",
};

type Tree = Record<string, Record<string, string>>;

const JOBS = readFileSync(resolve(__dirname, "../pages/Jobs.tsx"), "utf8")
  .replace(/\{\/\*[\s\S]*?\*\/\}/g, " ")
  .replace(/\/\*[\s\S]*?\*\//g, " ")
  .replace(/^\s*\/\/[^\n]*/gm, " ");

describe("the note above a for-you order names the fit score", () => {
  it("every language has its words listed, so none goes unchecked", () => {
    expect(Object.keys(COVERAGE).sort()).toEqual([...LOCALE_FILES].sort());
    expect(Object.keys(FIT_TERM).sort()).toEqual([...LOCALE_FILES].sort());
  });

  it.each(LOCALE_FILES)("%s: jobsPage.fitRankingNote says fit score, as the card's tooltip does, and not coverage", (file) => {
    const tree = readLocale(file) as Tree;
    const note = tree.jobsPage.fitRankingNote;
    const tip = tree.boardUi?.fitScoreTip;
    expect(typeof note, `${file} jobsPage.fitRankingNote`).toBe("string");
    expect(typeof tip, `${file} boardUi.fitScoreTip`).toBe("string");
    expect(note, `${file} still calls the order coverage`).not.toMatch(COVERAGE[file]);
    const term = FIT_TERM[file].toLowerCase();
    expect(note.toLowerCase(), `${file} note`).toContain(term);
    expect(tip.toLowerCase(), `${file} tooltip: the term is the tooltip's own`).toContain(term);
  });

  it("the page's English fallback says the same", () => {
    const m = JOBS.match(/t\(\s*"jobsPage\.fitRankingNote",\s*"([^"]+)"/);
    expect(m, "Jobs.tsx reads jobsPage.fitRankingNote with a fallback").toBeTruthy();
    expect(m![1]).toMatch(/keyword fit score/);
    expect(m![1]).not.toMatch(COVERAGE["en.json"]);
  });

  it("teeth: the note each language carried before is caught", () => {
    const before: Record<string, string> = {
      "en.json": "Deterministic keyword coverage vs your scanned resume — postings without stored descriptions show no score.",
      "de.json": "Deterministische Keyword-Abdeckung gegen Ihren gescannten Lebenslauf — Stellen ohne gespeicherte Beschreibung zeigen keinen Wert.",
      "es.json": "Cobertura determinista de palabras clave frente a tu currículum escaneado",
      "fr.json": "Couverture déterministe des mots-clés vs votre CV scanné",
      "hi.json": "आपके स्कैन किए रिज़्यूमे के विरुद्ध नियतात्मक कीवर्ड कवरेज",
      "nl.json": "Deterministische trefwoorddekking tegen je gescande cv",
      "pt.json": "Cobertura determinística de palavras-chave contra seu currículo escaneado",
      "tl.json": "Deterministikong keyword coverage laban sa na-scan mong resume",
    };
    for (const [file, line] of Object.entries(before)) {
      expect(line, file).toMatch(COVERAGE[file]);
      expect(line.toLowerCase(), file).not.toContain(FIT_TERM[file].toLowerCase());
    }
  });
});
