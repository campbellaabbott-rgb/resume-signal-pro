// @vitest-environment node
/**
 * AN EQUAL-OPPORTUNITY OR BENEFITS PARAGRAPH IS NEVER A SKILL TO ADD (MATCH-04,
 * S14X-050).
 *
 * The board printed the first four terms a posting had and the résumé did not
 * as "Add to compete" chips. The scorer walked the whole description, so for
 * an ordinary engineering posting the four were "life insurance",
 * "compensation", "benefits" and "medical": the closing paragraphs, not the
 * job. A reader told to add "veteran" to their CV is told something false
 * about what stands between them and the interview. The tracker's gap list
 * (application-fit) carried the same words.
 *
 * Both scorers now keep out of matched and missing every term the posting
 * states only in its equal-opportunity, benefits, privacy and agency-notice
 * SENTENCES (_shared/board-fit.ts, using the filter the posting terms already
 * use). The score itself is main's board score, unchanged: scoring the
 * stripped text moved tiers the wrong way on real postings (the guard is in
 * the-board-and-the-tracker-give-one-posting-one-tier.test.ts). Run on the
 * shipped handlers with only the database faked, and on the 35 real postings
 * the filter was reviewed on (fixtures/posting-terms-boilerplate-2026-11.json):
 * every term the chips no longer name is one the review found only in
 * boilerplate, and every chip is a term the score counts.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { computeFit } from "../../supabase/functions/_shared/fit-score";
import { scoreBoardPosting } from "../../supabase/functions/_shared/board-fit";
import { withoutBoilerplate } from "../../supabase/functions/_shared/self-apply";
import { FakeDb, loadEdgeHandler, type EdgeHandler } from "./helpers/edge-harness";
import { POSTINGS, RESUMES } from "./fixtures/cv-matching-corpus";

const NOT_SKILLS = ["benefits", "medical", "dental", "veteran", "compensation", "life insurance"];

/** A real-shaped posting: the corpus's mid-level software role, then the paragraphs every US posting ends with. */
const DUTIES = POSTINGS.find((p) => p.id === "p-swe-mid")!.description!;
const CLOSING =
  "\n\nWhat we offer\nBenefits include competitive compensation, medical, dental and vision insurance, life insurance, a 401(k) with a match and paid time off.\n" +
  "We are an equal opportunity employer. All qualified applicants will receive consideration for employment without regard to race, color, religion, sex, sexual orientation, gender identity, national origin, disability, or protected veteran status.\n" +
  "If you need a reasonable accommodation during the application process, tell your recruiter.";
const POSTING = DUTIES + CLOSING;
const READER = RESUMES.find((r) => r.id === "swe-senior")!.text;

let jobFit: EdgeHandler;
let applicationFit: EdgeHandler;

beforeAll(async () => {
  const g = globalThis as Record<string, unknown>;
  const env: Record<string, string> = { SUPABASE_URL: "https://h.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "service-key" };
  g.Deno = { env: { get: (k: string) => env[k] }, serve: (h: unknown) => { g.__edgeHandler = h; } };
  const db = new FakeDb();
  db.rpcs.check_rate_limit = () => ({ data: true, error: null });
  db.tables.job_board_postings = [{ id: "greenhouse:acme:1", description: POSTING, min_years: null }];
  g.__eeoDb = db;
  const stub = "export function createClient() { return globalThis.__eeoDb; }";
  jobFit = await loadEdgeHandler("job-fit", { "https://esm.sh/@supabase/supabase-js@2.45.0": stub });
  applicationFit = await loadEdgeHandler("application-fit", { "https://esm.sh/@supabase/supabase-js@2": stub });
}, 60_000);

const post = (h: EdgeHandler, fn: string, body: unknown) =>
  h(new Request(`https://h.supabase.co/functions/v1/${fn}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "cf-connecting-ip": "203.0.113.9" },
    body: JSON.stringify(body),
  }));

describe("an equal-opportunity or benefits paragraph is never a skill to add", () => {
  it("the posting is a real test: main read every one of those words as a term the reader lacked", () => {
    const main = computeFit(POSTING.slice(0, 20_000), READER, 40).missing;
    expect(main).toEqual(expect.arrayContaining(NOT_SKILLS));
  });

  it("the board's chips never name them, and the job's own terms are still read", async () => {
    const res = await post(jobFit, "job-fit", { action: "fit-batch", ids: ["greenhouse:acme:1"], resumeText: READER });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { fits: Record<string, number | null>; missing: Record<string, string[]>; matched: Record<string, string[]> };
    const chips = body.missing["greenhouse:acme:1"] ?? [];
    for (const w of NOT_SKILLS) expect(chips, w).not.toContain(w);
    expect(typeof body.fits["greenhouse:acme:1"]).toBe("number");
    expect(body.matched["greenhouse:acme:1"]?.length ?? 0, "the duties still match the engineer").toBeGreaterThan(0);
  });

  it("the tracker's whole gap list never names them either", async () => {
    const res = await post(applicationFit, "application-fit", { jobPosting: POSTING, resumeText: READER, jobId: "greenhouse:acme:1" });
    expect(res.status).toBe(200);
    const { data } = (await res.json()) as { data: { pct: number | null; missing: string[]; matched: string[] } };
    for (const w of NOT_SKILLS) expect(data.missing, w).not.toContain(w);
    expect(data.matched.length).toBeGreaterThan(0);
  });

  it("the paragraphs leave the chips, not the number: the score is main's board score", () => {
    const board = computeFit(POSTING.slice(0, 20_000), READER, 40);
    const now = scoreBoardPosting(POSTING, READER, null);
    expect(now.pct).toBe(board.pct);
    expect(now.totalRecognized).toBe(board.totalRecognized);
    // The chips are the board's own terms, in its order, less the closing's:
    // every term the duties state is still there.
    const duties = new Set(computeFit(DUTIES, "", Number.POSITIVE_INFINITY).missing);
    for (const k of ["missing", "matched"] as const) {
      expect(now[k], k).toEqual(board[k].filter((t) => now[k].includes(t)));
      expect(now[k].filter((t) => duties.has(t)), k).toEqual(board[k].filter((t) => duties.has(t)));
    }
    expect(now.missing.length + now.matched.length).toBeLessThan(board.missing.length + board.matched.length);
  });

  it("sentences are judged, never words: a duty that says medical, compensation or benefits keeps it", () => {
    const duty =
      "Medical Biller. Code medical claims in Epic, reconcile insurance payments and post compensation adjustments for each provider. " +
      "Review explanation of benefits forms and resolve denials with payers.";
    const terms = scoreBoardPosting(duty, "", null).missing;
    expect(terms).toEqual(expect.arrayContaining(["compensation", "benefits"]));
    expect(terms.some((t) => t.includes("medical")), terms.join(", ")).toBe(true);
  });

  it("on the 35 real postings the filter was reviewed on, every term the review called the job's own is still read", () => {
    // The review (`main`: main's first 30 terms; `mayDrop`: those of them that
    // sat only in boilerplate) is the judgement this rests on: of the terms it
    // saw, the fit may drop only what it called boilerplate. The fit reads 40
    // terms, so it also drops some the review's 30 never reached; each of
    // those was read on 2026-11-28 and sat in an equal-opportunity or benefits
    // sentence (bug-reconcile-2026-11-19/fit-digest-boilerplate-corpus-2026-11-28.json).
    type Row = { id: string; description: string; main: string[]; mayDrop: string[] };
    const FIX = JSON.parse(readFileSync(resolve(__dirname, "fixtures/posting-terms-boilerplate-2026-11.json"), "utf8")) as { rows: Row[] };
    expect(FIX.rows.length).toBeGreaterThanOrEqual(30);
    let droppedSomewhere = 0;
    for (const r of FIX.rows) {
      const main = computeFit(r.description.slice(0, 20_000), "", 40).missing;
      const now = scoreBoardPosting(r.description, "", null).missing;
      const dropped = main.filter((t) => !now.includes(t));
      if (dropped.length) droppedSomewhere++;
      const real = dropped.filter((t) => r.main.includes(t) && !r.mayDrop.includes(t));
      expect(real, `${r.id}: a term the review found outside the boilerplate`).toEqual([]);
    }
    expect(droppedSomewhere, "the filter must take something out of the real postings").toBeGreaterThan(10);
  }, 60_000);

  it("on those real postings every chip is a term the score counts, and a term is left out only where the posting states it nowhere else", () => {
    // Taking the sentences out of the scored text let terms further down the
    // dictionary into the 40 slots ('clients' and 'federal' matched an
    // accountant to a therapist posting): a chip the score never counted, so
    // adding it to the résumé could not move the number beside it. The chips
    // are the score's own terms, and one is dropped only when computeFit
    // itself finds it nowhere in the text the filter keeps.
    type Row = { id: string; description: string };
    const FIX = JSON.parse(readFileSync(resolve(__dirname, "fixtures/posting-terms-boilerplate-2026-11.json"), "utf8")) as { rows: Row[] };
    const readers = ["", READER, RESUMES.find((r) => r.id === "nurse-icu")!.text];
    let left = 0;
    for (const r of FIX.rows) {
      const window = r.description.slice(0, 20_000);
      const kept = new Set(computeFit(withoutBoilerplate(window), "", Number.POSITIVE_INFINITY).missing);
      for (const reader of readers) {
        const board = computeFit(window, reader, 40);
        const now = scoreBoardPosting(r.description, reader, null);
        expect(now.pct, r.id).toBe(board.pct);
        expect(now.missing, `${r.id}: missing`).toEqual(board.missing.filter((t) => kept.has(t)));
        expect(now.matched, `${r.id}: matched`).toEqual(board.matched.filter((t) => kept.has(t)));
        left += board.missing.length + board.matched.length - now.missing.length - now.matched.length;
      }
    }
    expect(left, "the chips must leave something out of the real postings").toBeGreaterThan(10);
  }, 60_000);
});
