/**
 * THE FIELD CURVE SAYS TAKEN DOWN, NOT FILLED, IN NINE LANGUAGES (S11-064).
 *
 * The closure log records a posting leaving its employer's board and staying
 * off. That is a takedown: a hire, a cancelled role and a withdrawn one look
 * the same from outside, and the board's own tooltips say so. The field
 * curve's median line (jobsPage.fieldMedian, and its unread hiring-health
 * twin hhMedian) still said half of the roles "are filled by day {{d}}", in
 * every language. They say taken down for good now, and no closure-count key
 * may call a takedown a fill again.
 *
 * Each language's word for filling a vacancy is listed: a guard that looked
 * for the English word alone would pass "besetzt", "pourvus" and "vervuld".
 */
import { describe, expect, it } from "vitest";
import { LOCALE_FILES, readLocale } from "./helpers/locale-strings";

/** The keys that report a count or a time of closures. */
const CLOSURE_KEYS = ["fieldMedian", "hhMedian", "fieldMedianCensored", "hhMedianCensored", "takedownsLast24h"];

/** How each language says a vacancy was filled. */
const FILLED: Record<string, RegExp> = {
  "en.json": /\bfill(?:ed|s|ing)?\b/i,
  "en-GB.json": /\bfill(?:ed|s|ing)?\b/i,
  "de.json": /besetz/i,
  "es.json": /\bcubr|\bcubiert/i,
  "fr.json": /pourvu/i,
  "hi.json": /भर (?:जाते|जाती|गए|गई|दिए)/,
  "nl.json": /vervuld|ingevuld|\bbezet/i,
  "pt.json": /preench/i,
  "tl.json": /napupunan|napunan|mapunan/i,
};

/** How each language says "for good", which a takedown that stayed off is. */
const FOR_GOOD: Record<string, RegExp> = {
  "en.json": /taken down for good by day \{\{d\}\}/,
  "en-GB.json": /taken down for good by day \{\{d\}\}/,
  "de.json": /endgültig/,
  "es.json": /definitivamente/,
  "fr.json": /définitivement/,
  "hi.json": /स्थायी रूप से/,
  "nl.json": /definitief/,
  "pt.json": /em definitivo/,
  "tl.json": /tuluyang/,
};

const jobsPage = (file: string) => (readLocale(file) as Record<string, Record<string, unknown>>).jobsPage as Record<string, string>;

describe("the closure counts call a takedown a takedown", () => {
  it("every language has its word for a fill listed, so none goes unchecked", () => {
    expect(Object.keys(FILLED).sort()).toEqual([...LOCALE_FILES].sort());
    expect(Object.keys(FOR_GOOD).sort()).toEqual([...LOCALE_FILES].sort());
  });

  it.each(LOCALE_FILES)("%s: no closure-count key says a role was filled", (file) => {
    const jp = jobsPage(file);
    for (const k of CLOSURE_KEYS) {
      expect(typeof jp[k], `${file} jobsPage.${k}`).toBe("string");
      expect(jp[k], `${file} jobsPage.${k} calls a takedown a fill`).not.toMatch(FILLED[file]);
    }
  });

  it.each(LOCALE_FILES)("%s: the median line says taken down for good by day {{d}}", (file) => {
    const jp = jobsPage(file);
    for (const k of ["fieldMedian", "hhMedian"]) {
      expect(jp[k], `${file} jobsPage.${k}`).toMatch(FOR_GOOD[file]);
      expect(jp[k], `${file} jobsPage.${k} lost its day`).toContain("{{d}}");
    }
  });

  it("teeth: the line each language carried before is caught", () => {
    const before: Record<string, string> = {
      "en.json": "Half of these roles are filled by day {{d}}.",
      "de.json": "Die Hälfte dieser Stellen ist bis Tag {{d}} besetzt.",
      "es.json": "La mitad de estos puestos se cubren para el día {{d}}.",
      "fr.json": "La moitié de ces postes sont pourvus au jour {{d}}.",
      "hi.json": "इनमें से आधे पद दिन {{d}} तक भर जाते हैं।",
      "nl.json": "De helft van deze functies is op dag {{d}} vervuld.",
      "pt.json": "Metade destas vagas é preenchida ao dia {{d}}.",
      "tl.json": "Kalahati sa mga posisyong ito ay napupunan pagsapit ng araw {{d}}.",
    };
    for (const [file, line] of Object.entries(before)) {
      expect(line, file).toMatch(FILLED[file]);
      expect(line, file).not.toMatch(FOR_GOOD[file]);
    }
  });
});
