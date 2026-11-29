// @vitest-environment node
/**
 * A COUNTRY TYPED THE WAY PEOPLE TYPE IT IS READ, AND THE TABLE NEVER READS
 * WORSE THAN MAIN (lane fix/1122-connector-r2, a8).
 *
 * The reviewer's spellings (KSA, Saudi, Trinidad, St. Vincent, Sao Tome) are
 * not patched in one by one: the table is judged against a labelled corpus of
 * 935 inputs and 18 lists (src/test/fixtures/country-names-corpus-r2.json),
 * built from the ISO short names, Node's ICU display names, the board's own
 * typed spellings and the reviewer's list, with main's verdict frozen beside
 * each. A case either reads its expected code or stays unread; no case main
 * read right reads worse.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { countryArg, readCountry } from "../../supabase/functions/agent-mcp/country-names";

type Case = { input: string; expected: string; source: string; main: string };
type List = { input: string; expected: string[] | "refused"; main: string[] | "refused" };
const corpus = JSON.parse(readFileSync(resolve(__dirname, "fixtures/country-names-corpus-r2.json"), "utf8")) as { cases: Case[]; lists: List[] };
const verdict = (s: string): string => {
  const r = readCountry(s);
  return "code" in r ? r.code : "unread";
};
const listVerdict = (s: string): string[] | "refused" => {
  const a = countryArg(s);
  return a.errors.length ? "refused" : a.codes;
};

describe("the corpus", () => {
  it("is the labelled set this lane was built against", () => {
    expect(corpus.cases.length).toBe(935);
    expect(corpus.lists.length).toBe(18);
  });
  it("every case reads its expected code or stays unread, and an expected refusal stays refused", () => {
    const wrong = corpus.cases.filter((c) => {
      const v = verdict(c.input);
      return c.expected === "unread" ? v !== "unread" : v !== c.expected && v !== "unread";
    }).map((c) => `${JSON.stringify(c.input)} read ${verdict(c.input)}, expected ${c.expected}`);
    expect(wrong).toEqual([]);
  });
  it("no case main read correctly reads worse", () => {
    const worse = corpus.cases.filter((c) => c.main === c.expected && verdict(c.input) !== c.expected)
      .map((c) => `${JSON.stringify(c.input)}: main ${c.main}, now ${verdict(c.input)}`);
    expect(worse).toEqual([]);
  });
  it("the cases main got wrong that the table now gets right are counted and printed", () => {
    const better = corpus.cases.filter((c) => c.main !== c.expected && verdict(c.input) === c.expected);
    console.log(`country table, round 2: ${better.length} cases main missed now read right: ${better.map((c) => `${c.input}=${c.expected}`).join(", ")}`);
    expect(better.length).toBeGreaterThanOrEqual(5);
  });
  it("KSA, Saudi, Trinidad, St. Vincent and Sao Tome read SA, SA, TT, VC and ST", () => {
    expect(["KSA", "Saudi", "Trinidad", "St. Vincent", "Sao Tome"].map(verdict)).toEqual(["SA", "SA", "TT", "VC", "ST"]);
  });
  it("every list reads its expected codes or is refused as labelled, and none main read right reads worse", () => {
    for (const l of corpus.lists) {
      const v = listVerdict(l.input);
      expect(v, l.input).toEqual(l.expected);
    }
  });
});
