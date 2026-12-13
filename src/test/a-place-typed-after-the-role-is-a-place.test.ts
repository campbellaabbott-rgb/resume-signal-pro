// @vitest-environment node
/**
 * A PLACE TYPED AFTER THE ROLE IS A PLACE (2026-11-22).
 *
 * Search feedback: searches for "front end developer", "back end developer"
 * and "registered nurse" came back empty. Read live on job-board .103 the same
 * day, the words alone found 424, 1,118 and 10,000, but two shapes still found
 * next to nothing:
 *   - the place typed straight after the role: "registered nurse new york"
 *     found 2 and "software engineer new york" 1, where location New York
 *     found 632; "front end developer toronto" found 0, location Toronto 8.
 *     The board lifts a place only after "in / near / around", so "new" and
 *     "york" were searched as title words;
 *   - a location of "near me": 0 for every role, since the board never learns
 *     where the searcher is and no posting's place says "near me".
 *
 * WHAT HOLDS NOW:
 *   - liftBarePlace reads the last one to three words as the location when the
 *     board knows the place by name (a "City ST" too), and leaves the words
 *     alone for a two-letter code, a place after a separator, a negation or
 *     "of / at / for", and a query that is only the place;
 *   - the list serves that reading, names it in intentFilters (the page's undo
 *     sends noIntent), and on page one leads with up to three rows of the words
 *     as typed: the 1,967-title corpus rule (a title typed whole still finds
 *     its own row) holds for "Teller Washington", posted in Amarillo;
 *   - the "in" rule is unchanged, so the corpus test reads it as main did;
 *   - "near me" as the location is dropped before the lift and named in
 *     ignoredFilters, which the page prints as "We couldn't apply location".
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { liftBarePlace, liftTrailingPlace, nearTheSearcher, typedRowsFirst } from "../../supabase/functions/job-board/query-place";
import { readQuery } from "../../supabase/functions/agent-mcp/query-place";

const ROOT = resolve(__dirname, "../..");
const INDEX = readFileSync(resolve(ROOT, "supabase/functions/job-board/index.ts"), "utf8");
const FILLER = new Set(["jobs", "job"]);

describe("a place typed straight after the role", () => {
  const LIFTED: Array<[string, Record<string, string>, string]> = [
    ["registered nurse new york", { location: "new york" }, "registered nurse"],
    ["registered nurse new york city", { location: "new york city" }, "registered nurse"],
    ["software engineer san francisco", { location: "san francisco" }, "software engineer"],
    ["front end developer toronto", { location: "toronto" }, "front end developer"],
    ["front end developer nyc", { location: "nyc" }, "front end developer"],
    ["back end developer london", { location: "london" }, "back end developer"],
    ["teacher los angeles", { location: "los angeles" }, "teacher"],
    ["data analyst india", { country: "IN" }, "data analyst"],
    ["welder houston tx", { location: "houston, TX" }, "welder"],
    ["software engineer seattle wa", { location: "seattle, WA" }, "software engineer"],
    ["nurse portland or", { location: "portland, OR" }, "nurse"],
    ["jobs london", { location: "london" }, ""],
  ];
  for (const [q, patch, head] of LIFTED) {
    it(`reads "${q}" as ${JSON.stringify(patch)}`, () => {
      const r = liftBarePlace(q, FILLER);
      expect(r?.patch).toEqual(patch);
      expect(r?.head).toBe(head);
    });
  }

  const WORDS = [
    "mobile developer", "java developer", "engineer in training", "warehouse associate",
    "university of texas", "usf university of south florida", "city of chicago", "bank of america",
    "nurse PA", "nurse OR", "nurse or", "manager pa", "physician assistant pa", "nurse la",
    "nurse jobs not texas", "london", "new york",
    "account executive, texas", "manufacturing intern - texas",
    "claims technician - northern ireland", "account manager northern ireland",
    "quereinsteiger augenoptik in wildau bei berlin", "personal banker coastal georgia",
  ];
  for (const q of WORDS) {
    it(`leaves "${q}" as words`, () => expect(liftBarePlace(q, FILLER)).toBeNull());
  }

  it("leaves the \"in\" rule as it was: the bare reading is the list's, never liftTrailingPlace's", () => {
    expect(liftTrailingPlace("registered nurse new york", FILLER)).toBeNull();
    expect(liftTrailingPlace("nurse jobs in Texas", FILLER)?.patch).toEqual({ location: "Texas" });
  });
});

describe("a title typed whole still finds its own row", () => {
  it("page one leads with up to three rows of the words as typed, each posting once", () => {
    const typed = [{ id: "a" }, { id: "b" }, { id: "c" }, { id: "d" }];
    const placed = [{ id: "x" }, { id: "b" }, { id: "y" }];
    expect(typedRowsFirst(typed, placed).map((r) => r.id)).toEqual(["a", "b", "c", "x", "y"]);
    expect(typedRowsFirst([], placed).map((r) => r.id)).toEqual(["x", "b", "y"]);
  });

  it("the corpus titles the bare reading moves are exactly the ones the typed rows are kept for", () => {
    const corpus = JSON.parse(readFileSync(resolve(ROOT, "src/test/fixtures/model-queries-2026-11.json"), "utf8")) as {
      titles: Array<{ title: string; location: string | null }>;
    };
    const moved = corpus.titles.filter((row) => {
      const r = readQuery(row.title) as { query?: string; location?: string; country?: string };
      return !r.location && !r.country && !liftTrailingPlace(String(r.query ?? ""), FILLER) && liftBarePlace(String(r.query ?? ""), FILLER);
    });
    // Real titles do end on a place; the list keeps their own rows on page one.
    expect(moved.length).toBeGreaterThan(0);
    expect(moved.map((r) => r.title)).toContain("Teller Washington");
    expect(moved.map((r) => r.title)).not.toContain("Account Executive, Texas");
  });
});

describe("the list serves the bare reading", () => {
  const wrapper = INDEX.slice(INDEX.indexOf("async function serveListReadingBarePlace("), INDEX.indexOf("async function serveList("));

  it("both list calls go through it", () => {
    expect(wrapper.length).toBeGreaterThan(200);
    expect(INDEX.match(/withCompanyNames\(await serveListReadingBarePlace\(client, body, (?:undefined|meta), t_entry, preMs\), named\)/g)?.length).toBe(2);
    expect(INDEX).not.toMatch(/withCompanyNames\(await serveList\(/);
  });

  it("never reads a place the person gave, undid, or typed after \"in\"", () => {
    expect(wrapper).toMatch(/body\.noIntent !== true/);
    expect(wrapper).toMatch(/\["location", "country"\]\.some\(/);
    expect(wrapper).toMatch(/!liftTrailingPlace\(q, QUERY_FILLER\) && !negatedTrailingPlace\(q, QUERY_FILLER\)/);
  });

  it("names the reading, and the typed read is neither logged nor read for intent", () => {
    expect(wrapper).toMatch(/intentFilters: \[\.\.\.labels, lift\.label\]/);
    // noRescue (2026-12-12): the typed read never runs the no-results rescue either.
    expect(wrapper).toMatch(/noIntent: true, noLog: true, noRescue: true, limit: 3/);
    expect(wrapper).toMatch(/typedRowsFirst\(/);
  });

  it("keeps the place's own paging, so the typed rows never shift page two", () => {
    expect(wrapper).toMatch(/!cursorPaged\(body\) && !\(Number\(body\.offset\) > 0\)/);
    expect(wrapper).toMatch(/nextOffset: placedJobs\.length/);
  });
});

describe("a location of \"near me\"", () => {
  for (const l of ["near me", "Near Me", "nearby", "near by", "close to me", "around me", "jobs near me", "my area", "current location", "local"]) {
    it(`"${l}" names no place`, () => expect(nearTheSearcher(l)).toBe(true));
  }
  for (const l of ["New York", "Nearby Hospital", "near north side", "Remote", "", undefined]) {
    it(`${JSON.stringify(l)} is not read as "near me"`, () => expect(nearTheSearcher(l)).toBe(false));
  }

  it("is dropped before the place lift and named as a location that could not apply", () => {
    const at = INDEX.indexOf("if (nearTheSearcher(body.location)) {");
    expect(at).toBeGreaterThan(INDEX.indexOf("const textShape = textFieldShape(body, locationTerms);"));
    expect(at).toBeLessThan(INDEX.indexOf("const intentLift = liftIntentFilters(body.q, liftView);"));
    expect(INDEX.slice(at, at + 220)).toMatch(/location: ""[\s\S]*textShape\.ignored\.push\("location"\)/);
  });
});
