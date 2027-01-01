// @vitest-environment node
/**
 * RÉSUMÉ MATCHING READS WHAT THE RÉSUMÉ SAYS (match1224, fit-accuracy report 2026-12-24).
 *
 * On the held-out-2 run 19 of 60 résumés got no place (worldwide search,
 * P@10 2.2%) and 17 got no search terms at all (an empty page). Career
 * changers were searched as the job they are leaving. And 315 of 478 sampled
 * postings held a null min_years, some stating the years in plain words.
 *
 * Each fix is held to a hand-labelled corpus beside this file, with main's
 * answer on every case recorded when the corpus was built. Two rules:
 *   - never worse than main on any case;
 *   - the safe default: no place rather than a wrong one, no term rather than
 *     a wrong one, no minimum rather than a wrong one.
 * Cases tagged `blind` were written and labelled after the first build and
 * before it was run on them.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { readResumePlace, type ResumePlace } from "../../../supabase/functions/job-fit/resume-place";
import { searchTerms } from "../../../supabase/functions/job-fit/search-terms";
import { postingMinYears } from "../../../supabase/functions/job-fit/min-years";

const here = (f: string) => JSON.parse(readFileSync(resolve(__dirname, f), "utf8"));

type Want = { city?: string; state?: string; country: string; remote?: boolean } | null;
type PlaceCase = { id: string; cat: string; header: string; want: Want; main: "right" | "none" | "wrong" };
const PLACES: PlaceCase[] = here("resume-place-corpus.json");

/** A job-history body that names other countries: none of it may leak into the answer. */
const BODY = "\n\nExperience\nStaff Accountant, Grant Thornton, Tokyo, Japan, 2022 - Present\n- Month-end close\nAnalyst, Acme Corp, Riyadh, Saudi Arabia, 2019 - 2022\n\nEducation\nB.S. Accounting, University of Auckland, Auckland, New Zealand, 2015 - 2019\n";

function gradePlace(got: ResumePlace, want: Want): "right" | "none" | "wrong" {
  if (want === null) return got.source === "none" ? "right" : "wrong";
  if (got.source === "none") return "none";
  const same = got.country === want.country && (want.state ?? null) === (got.state ?? null)
    && (want.city ?? "").toLowerCase() === (got.city ?? "").toLowerCase() && !!want.remote === !!got.remote;
  return same ? "right" : "wrong";
}

describe("the résumé's place, read off its header", () => {
  it("the corpus is at least 300 headers, a fifth of them with no place to read", () => {
    expect(PLACES.length).toBeGreaterThanOrEqual(300);
    expect(PLACES.filter((c) => c.want === null).length).toBeGreaterThanOrEqual(60);
  });

  it("is right on every header, and so never worse than main", () => {
    const off = PLACES.map((c) => ({ c, got: readResumePlace(c.header + BODY) }))
      .filter(({ c, got }) => gradePlace(got, c.want) !== "right")
      .map(({ c, got }) => `${c.id}: ${JSON.stringify(c.header.split("\n").slice(0, 2))} → ${JSON.stringify(got)}, want ${JSON.stringify(c.want)}`);
    expect(off, off.join("\n")).toEqual([]);
  });

  it("main read about half of these; the gain is real, not a relabelling", () => {
    const mainRight = PLACES.filter((c) => c.main === "right").length;
    expect(mainRight / PLACES.length).toBeLessThan(0.55);
    // main put two people in the wrong country: Perth WA as Washington, Recife PE as Prince Edward Island.
    expect(PLACES.filter((c) => c.main === "wrong").map((c) => c.id).sort()).toEqual(["au-10", "intl-18"]);
  });

  it("a city name another country shares is read only when the header's phone and email agree", () => {
    const read = (h: string) => readResumePlace(h + BODY);
    expect(read("Dan Ortiz\nDublin | dub@example.com | (614) 555-0100\nAccountant").source).toBe("none");
    expect(read("Ann Byrne\nDublin 8 | ann@example.ie\nAccountant")).toMatchObject({ city: "Dublin", country: "IE" });
    expect(read("Van Cooper\nVancouver | (360) 555-0100 | v@example.com\nDriver").source).toBe("none");
    expect(read("Lou Grant\nLondon | (519) 555-0177 | lou@example.ca\nPSW").source).toBe("none");
  });
});

type TermsCase = { id: string; cat: string; text: string; want: string[]; mainFirst: string | null; mainRight: boolean; known?: string };
const TERMS: TermsCase[] = here("search-terms-corpus.json");
const termsRight = (terms: string[], want: string[]) => (want.length === 0 ? terms.length === 0 : terms.length > 0 && want.includes(terms[0]));

describe("what the site searches for a résumé", () => {
  it("the corpus is at least 100 résumé openings: other languages, ALL CAPS, stated objectives, and ones that name no job", () => {
    expect(TERMS.length).toBeGreaterThanOrEqual(100);
    for (const cat of ["en-main", "no-terms", "objective", "none", "blind"]) expect(TERMS.some((c) => c.cat === cat)).toBe(true);
  });

  it("never worse than main: every opening main searched right is still searched right", () => {
    const worse = TERMS.filter((c) => c.mainRight && !termsRight(searchTerms(c.text, 4).terms, c.want))
      .map((c) => `${c.id}: main "${c.mainFirst}", now ${JSON.stringify(searchTerms(c.text, 4).terms)}`);
    expect(worse, worse.join("\n")).toEqual([]);
  });

  it("right on every opening except the ones named as still wrong", () => {
    const off = TERMS.filter((c) => !c.known && !termsRight(searchTerms(c.text, 4).terms, c.want))
      .map((c) => `${c.id}: ${JSON.stringify(searchTerms(c.text, 4))}, want ${JSON.stringify(c.want)}`);
    expect(off, off.join("\n")).toEqual([]);
    expect(TERMS.filter((c) => c.known).map((c) => c.id)).toEqual(["blind-03", "blind-17"]);
  });

  it("a résumé that names no occupation still gets no query, never a guess", () => {
    for (const c of TERMS.filter((x) => x.want.length === 0)) expect(searchTerms(c.text, 4), c.id).toEqual({ terms: [], source: "none" });
  });

  it("says where its first term came from", () => {
    const by = (id: string) => searchTerms(TERMS.find((c) => c.id === id)!.text, 4).source;
    expect(by("en-main-01")).toBe("roles");
    expect(by("objective-03")).toBe("objective");
    expect(by("no-terms-04")).toBe("headline");
  });
});

type YearsCase = { id: string; src: "live" | "written"; text: string; want: number | null };
const YEARS: YearsCase[] = here("min-years-corpus.json");

describe("a posting's minimum years, read when the stored column is null", () => {
  it("the corpus holds the stated cases and the traps: ages, company history, wishes", () => {
    expect(YEARS.length).toBeGreaterThanOrEqual(100);
    expect(YEARS.filter((c) => c.want !== null).length).toBeGreaterThanOrEqual(35);
  });

  it("never states a wrong minimum (main, reading only the null column, states none)", () => {
    const wrong = YEARS.map((c) => ({ c, n: postingMinYears(null, c.text) }))
      .filter(({ c, n }) => n !== null && n !== c.want)
      .map(({ c, n }) => `${c.id}: read ${n}, want ${c.want}: ${c.text.slice(0, 120)}`);
    expect(wrong, wrong.join("\n")).toEqual([]);
  });

  it("reads most of the stated ones; the rest are parseMinYears' English gaps, left to job-board", () => {
    const stated = YEARS.filter((c) => c.want !== null);
    const read = stated.filter((c) => postingMinYears(null, c.text) === c.want).length;
    expect(read).toBeGreaterThanOrEqual(27);
  });

  it("a stored number is never replaced", () => {
    expect(postingMinYears(4, "10+ years of experience required")).toBe(4);
    expect(postingMinYears(0, "5+ years of experience required")).toBe(0);
    expect(postingMinYears(null, "5+ years of experience required")).toBe(5);
    expect(postingMinYears(undefined, "Minimaal 3 jaar werkervaring")).toBe(3);
  });
});

describe("job-fit wires the three readers in", () => {
  const RAW = readFileSync(resolve(__dirname, "../../../supabase/functions/job-fit/index.ts"), "utf8");
  const CODE = RAW.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/\/\/[^\n]*/g, " ");
  it("fit-terms answers searchTerms' terms and its source, beside the place", () => {
    const branch = CODE.slice(CODE.indexOf('action === "fit-terms"'), CODE.indexOf('action === "fit-batch"'));
    expect(branch).toMatch(/const found = searchTerms\(resumeText, 4\);/);
    expect(branch).toMatch(/json\(\{ terms: found\.terms, termsSource: found\.source, place, placeSearch: placeSearch\(place\), years: resumeYears\(resumeText\) \}\)/);
  });
  it("fit-batch scores with the stored minimum, else the one the description states", () => {
    expect(CODE).toMatch(/const minYears = postingMinYears\(stored, r\.description\);/);
    expect(CODE).toMatch(/scoreBoardPosting\(r\.description, resumeScan, minYears\)/);
  });
  it("min-years.ts reads ingest's own parseMinYears from a byte-for-byte copy, never across the function folder", () => {
    // The platform uploads one function's folder plus _shared: a ../job-board
    // import does not resolve at bundle time. When this fails, re-copy:
    //   cp supabase/functions/job-board/experience.ts supabase/functions/job-fit/board-experience.ts
    const FN = resolve(__dirname, "../../../supabase/functions");
    expect(readFileSync(resolve(FN, "job-fit/board-experience.ts")).equals(readFileSync(resolve(FN, "job-board/experience.ts")))).toBe(true);
    const MY = readFileSync(resolve(FN, "job-fit/min-years.ts"), "utf8").replace(/\/\/[^\n]*/g, " ");
    expect(MY).toMatch(/import \{ parseMinYears \} from "\.\/board-experience\.ts";/);
    for (const f of ["index.ts", "min-years.ts", "search-terms.ts", "resume-place.ts", "place-tables.ts"]) {
      const code = readFileSync(resolve(FN, "job-fit", f), "utf8").replace(/\/\*[\s\S]*?\*\//g, " ").replace(/\/\/[^\n]*/g, " ");
      expect(code, `${f} must not import from another function's folder`).not.toMatch(/from "\.\.\/(?!_shared\/)[^"]+"/);
    }
  });
  it("names its build", () => {
    // 2026-12-26.1: Check fit round 11 (chips without generic words or job names).
    expect(CODE).toMatch(/const FN_BUILD = "job-fit\.(?:2026-12-(?:2[6-9]|3[01])|20(?:2[7-9]|[3-9]\d)-\d\d-\d\d)\.\d+";/);
  });
});
