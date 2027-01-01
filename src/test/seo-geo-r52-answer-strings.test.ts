/**
 * SEO + GEO ROUND 52: THE ANSWER SENTENCES ARE ONE TEXT IN BOTH RUNTIMES, IN
 * ALL NINE LANGUAGES.
 *
 * The bake prints ANSWER_EN (src/lib/answers/company-answer.ts); the React
 * components print boardUi.answer.* from the board-ui shard. The English shard
 * must be ANSWER_EN letter for letter (no cloaking: a crawler and a person
 * read the same sentence), and every other language carries the same keys and
 * the same placeholders.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { ANSWER_EN } from "@/lib/answers/company-answer";

const LOCALES = ["en", "en-GB", "de", "es", "fr", "hi", "nl", "pt", "tl"];
const shard = (l: string) => JSON.parse(readFileSync(resolve(__dirname, "../i18n/shards/board-ui", `${l}.json`), "utf8")).boardUi.answer as Record<string, string>;
const holes = (s: string) => [...s.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((m) => m[1]).sort();

describe("the answer strings", () => {
  it("the English shard is the bake's text, letter for letter", () => {
    expect(shard("en")).toEqual({ ...ANSWER_EN });
  });

  for (const l of LOCALES) {
    it(`${l} carries every key with the same placeholders, and names no banned source`, () => {
      const s = shard(l);
      expect(Object.keys(s).sort()).toEqual(Object.keys(ANSWER_EN).sort());
      for (const [k, v] of Object.entries(ANSWER_EN)) {
        expect(typeof s[k] === "string" && s[k].trim().length > 0, `${l}.${k}`).toBe(true);
        expect(holes(s[k]), `${l}.${k}`).toEqual(holes(v));
        expect(s[k]).not.toMatch(/USAJOBS/);
      }
    });
  }
});
