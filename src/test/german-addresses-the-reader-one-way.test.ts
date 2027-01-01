/**
 * GERMAN ADDRESSES THE READER ONE WAY (AR-05).
 *
 * The German files speak to the reader as "du" on the homepage and through
 * productSuccess.*, and as "Sie" in older strings. The note under a shared
 * analysis (success.sharedViewDeleteNote) told the buyer how to delete it in
 * the formal register while its twin on the purchase page
 * (productSuccess.refusal.notFound.body) said "du". The recommended register
 * is du; the note says du now. The other formal strings wait for a native
 * reader (owner decision 6), so this file does not ask every string for du.
 *
 * What it does ask of every German string: no single string switches between
 * the two. A capital Sie or Ihr* at the start of a sentence can be "she",
 * "they" or "it", so only the forms inside a sentence count as formal. Over
 * the 7,272 German strings on 2026-11-21 that rule finds no string mixing the
 * registers, and the 13 strings a plain capital match flags are all a
 * sentence-initial "Sie" meaning "it" or "they" (two of them are pinned below).
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { I18N_DIR, readLocale, stringLeaves } from "./helpers/locale-strings";

const NOT_LETTER_BEFORE = "(?<![A-Za-zÄÖÜäöüß])";
const NOT_LETTER_AFTER = "(?![A-Za-zÄÖÜäöüß])";

/** The informal address: du and its forms, capitalised or not (a capital Du is still du). */
const DU = new RegExp(`${NOT_LETTER_BEFORE}[dD](?:u|ich|ir|ein|eine|einen|einem|einer|eines)${NOT_LETTER_AFTER}`);

/** The formal address inside a sentence. At a sentence's start the same word can mean she, they or it. */
const FORMAL = new RegExp(`(?<!^|[.!?:;„“"(\\n]\\s*)${NOT_LETTER_BEFORE}(?:Sie|Ihnen|Ihr|Ihre|Ihren|Ihrem|Ihrer|Ihres)${NOT_LETTER_AFTER}`);

type Tree = Record<string, Record<string, unknown>>;
const DE = readLocale("de.json") as Tree;

function everyGermanString(): Array<[string, string]> {
  const out = stringLeaves(DE);
  for (const extra of ["auth", "changelog"]) {
    const p = join(I18N_DIR, extra, "de.json");
    if (existsSync(p)) out.push(...stringLeaves(JSON.parse(readFileSync(p, "utf8"))).map(([k, v]) => [`${extra}:${k}`, v] as [string, string]));
  }
  return out;
}

const at = (path: string): string => {
  let o: unknown = DE;
  for (const p of path.split(".")) o = o && typeof o === "object" ? (o as Record<string, unknown>)[p] : undefined;
  expect(typeof o, `de ${path}`).toBe("string");
  return o as string;
};

describe("the shared analysis's delete note speaks to the buyer as its twin does", () => {
  it("success.sharedViewDeleteNote says du and holds no formal form", () => {
    const note = at("success.sharedViewDeleteNote");
    expect(note, "the note still uses the formal register").not.toMatch(FORMAL);
    expect(note).toMatch(DU);
    expect(note).toContain("{{email}}");
  });

  it("its twin on the purchase page says du as well", () => {
    const twin = at("productSuccess.refusal.notFound.body");
    expect(twin).not.toMatch(FORMAL);
    expect(twin).toMatch(DU);
  });

  it("every German string this round wrote addresses the reader as du or not at all", () => {
    const keys = [
      ...Object.keys(DE.agentConnect).filter((k) => typeof DE.agentConnect[k] === "string").map((k) => `agentConnect.${k}`),
      "jobsPage.fieldMedian",
      "jobsPage.hhMedian",
      "jobsPage.fitRankingNote",
      "jobsPage.dropRateLimited",
      "entryLevelIndex.leadersHeading",
      "resumeRecovery.removeFile",
      "resumeRecovery.chars",
    ];
    expect(keys.length).toBeGreaterThan(40);
    const formal = keys.filter((k) => FORMAL.test(at(k)));
    expect(formal).toEqual([]);
  });
});

describe("no German string switches register inside itself", () => {
  const all = everyGermanString();

  it("the scan reads the whole German site, main file, shards, sign-in and changelog", () => {
    expect(all.length).toBeGreaterThan(7000);
    expect(all.filter(([, v]) => DU.test(v)).length).toBeGreaterThan(500);
    expect(all.filter(([, v]) => FORMAL.test(v)).length).toBeGreaterThan(300);
  });

  it("no string holds both du and a formal form", () => {
    const mixed = all.filter(([, v]) => DU.test(v) && FORMAL.test(v)).map(([k, v]) => `${k}: ${v.slice(0, 120)}`);
    expect(mixed).toEqual([]);
  });

  it("teeth: the note main carried fails, a mixed sentence fails, and a sentence-initial 'it' passes", () => {
    const before =
      "Nur der Käufer kann diese Analyse löschen, über diesen geteilten Link geht das nicht. Wenn Sie sie gekauft haben, löschen Sie sie auf der Seite, die sich nach Ihrer Zahlung geöffnet hat.";
    expect(before).toMatch(FORMAL);
    expect(before).not.toMatch(DU);
    const mixed = "Wenn du sie gekauft hast, löschen Sie sie in Ihrem Konto.";
    expect(DU.test(mixed) && FORMAL.test(mixed)).toBe(true);
    for (const line of ["Die Umformulierung wurde nicht übernommen. Sie steht weiter in deinem Bericht.", "Passung vergleicht Wörter: Sie zeigt, welche Begriffe dein Lebenslauf enthält."]) {
      expect(line, line).not.toMatch(FORMAL);
      expect(line, line).toMatch(DU);
    }
  });
});
