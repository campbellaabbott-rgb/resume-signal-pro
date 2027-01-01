// @vitest-environment node
/**
 * THE BOARD AND THE TRACKER GIVE ONE POSTING ONE TIER (MATCH-11, the scorer
 * half; MATCH-04).
 *
 * The board badge comes from job-fit: the first 20,000 characters, 40 terms
 * and the posting's stated minimum years. The tracker's "Strong match" came
 * from application-fit: 60 terms and no minimum. So a new graduate saved a
 * nurse-manager posting the board had rightly called a Stretch, and the
 * tracker called it a Strong match. Both now call _shared/board-fit.ts, and
 * application-fit reads the stated minimum of the board posting the caller
 * names.
 *
 * Run on the shipped handlers (bundled, with only the database faked) over
 * the 512 pairs of the offline corpus (32 postings, 16 résumés; 480 of them
 * a posting with a description the scorer reads), each posting
 * stamped with min_years the way ingestion stamps the table. Main's two call
 * shapes are reproduced beside them from fit-score.ts, which this lane does
 * not change, so the corpus is shown to tell them apart: if it ever cannot,
 * the agreement below would prove nothing.
 *
 * The offline corpus's postings carry no equal-opportunity or benefits
 * paragraph, so a change to how those are scored could not move one of its
 * pairs. Scoring the posting with those sentences taken out was this lane's
 * first build, and on 1,160 labelled real postings it ranked 121 pairs main
 * had right worse against 107 fixed (the review of 2026-11-28: an accountant
 * made a Possible for a CBT therapist posting).
 * So "never ranked worse" runs on real postings too
 * (fixtures/fit-labelled-postings-with-boilerplate-2026-11.json, each with
 * such a sentence and its board's function label), and the corpus is shown
 * to catch that build first.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { computeFit, scanResume } from "../../supabase/functions/_shared/fit-score";
import { SENTENCE_BREAK, withoutBoilerplate } from "../../supabase/functions/_shared/self-apply";
import { detectExperience } from "../../supabase/functions/job-board/experience";
import { fitTier } from "@/components/jobs/listing/JobCard";
import { FakeDb, loadEdgeHandler, type EdgeHandler } from "./helpers/edge-harness";
import { STAMPED } from "./fixtures/cv-matching-harness";
import { RESUMES } from "./fixtures/cv-matching-corpus";

type Tier = "strong" | "possible" | "stretch" | "none";
const tierOf = (pct: number | null | undefined): Tier => (typeof pct === "number" ? fitTier(pct) : "none");
const RANK: Record<Tier, number> = { none: -1, stretch: 0, possible: 1, strong: 2 };

type RealPosting = { id: string; title: string; function: string; description: string };
const REAL = JSON.parse(readFileSync(resolve(__dirname, "fixtures/fit-labelled-postings-with-boilerplate-2026-11.json"), "utf8")) as {
  resumeFunctions: Record<string, string[]>; rows: RealPosting[];
};
/** Stamped the way ingestion stamps the table, as the offline corpus is. */
const REAL_STAMPED = REAL.rows.map((p) => ({ ...p, minYears: detectExperience(p.title, p.description).minYears }));

let jobFit: EdgeHandler;
let applicationFit: EdgeHandler;
let db: FakeDb;

beforeAll(async () => {
  const g = globalThis as Record<string, unknown>;
  const env: Record<string, string> = { SUPABASE_URL: "https://h.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "service-key" };
  g.Deno = { env: { get: (k: string) => env[k] }, serve: (h: unknown) => { g.__edgeHandler = h; } };
  db = new FakeDb();
  db.rpcs.check_rate_limit = () => ({ data: true, error: null });
  db.tables.job_board_postings = [
    ...STAMPED.map((p) => ({ id: p.id, description: p.description, min_years: p.minYears })),
    ...REAL_STAMPED.map((p) => ({ id: p.id, description: p.description, min_years: p.minYears })),
  ];
  g.__fitDb = db;
  const stub = "export function createClient() { return globalThis.__fitDb; }";
  jobFit = await loadEdgeHandler("job-fit", { "https://esm.sh/@supabase/supabase-js@2.45.0": stub });
  applicationFit = await loadEdgeHandler("application-fit", { "https://esm.sh/@supabase/supabase-js@2": stub });
}, 60_000);

const post = (h: EdgeHandler, fn: string, body: unknown) =>
  h(new Request(`https://h.supabase.co/functions/v1/${fn}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "cf-connecting-ip": "203.0.113.7" },
    body: JSON.stringify(body),
  }));

type Pair = { resume: string; posting: string; good: boolean; minYears: number | null; board: number | null; tracker: number | null; trackerUnnamed: number | null; mainBoard: number | null; mainTracker: number | null };
let PAIRS: Pair[] | null = null;

/** Every pair, scored once by each handler and by main's two call shapes. */
async function pairs(): Promise<Pair[]> {
  if (PAIRS) return PAIRS;
  const out: Pair[] = [];
  for (const r of RESUMES) {
    const board: Record<string, number | null> = {};
    for (let i = 0; i < STAMPED.length; i += 20) {
      const ids = STAMPED.slice(i, i + 20).map((p) => p.id);
      const res = await post(jobFit, "job-fit", { action: "fit-batch", ids, resumeText: r.text });
      expect(res.status, `job-fit fit-batch for ${r.id}`).toBe(200);
      Object.assign(board, ((await res.json()) as { fits: Record<string, number | null> }).fits);
    }
    const scan = scanResume(r.text);
    for (const p of STAMPED) {
      const ask = async (named: boolean): Promise<number | null> => {
        if (!p.description || p.description.trim().length < 100) return null; // the tracker's own 400 floor
        const res = await post(applicationFit, "application-fit", { jobPosting: p.description, resumeText: r.text, ...(named ? { jobId: p.id } : {}) });
        expect(res.status, `application-fit for ${r.id} x ${p.id}`).toBe(200);
        return ((await res.json()) as { data: { pct: number | null } }).data.pct;
      };
      const desc = p.description && p.description.length > 150 ? p.description.slice(0, 20_000) : null;
      out.push({
        resume: r.id, posting: p.id, good: r.goodFamilies.includes(p.family), minYears: p.minYears,
        board: board[p.id] ?? null,
        tracker: await ask(true),
        trackerUnnamed: p.minYears === null ? null : await ask(false),
        // Main's shapes: job-fit's call, and application-fit's call on the same window.
        mainBoard: desc ? computeFit(desc, scan, 40, p.minYears).pct : null,
        mainTracker: p.description && p.description.trim().length >= 100 ? computeFit(p.description.slice(0, 20_000), r.text).pct : null,
      });
    }
  }
  return (PAIRS = out);
}

const show = (ps: Pair[]) => ps.slice(0, 12).map((p) => `${p.resume} x ${p.posting} (min ${p.minYears}): board ${p.board}, tracker ${p.tracker}, main board ${p.mainBoard}, main tracker ${p.mainTracker}`).join("\n");

describe("the board and the tracker give one posting one tier", () => {
  it("the corpus is the 480 scored pairs, and main's board and tracker disagreed on some of them", async () => {
    const ps = await pairs();
    expect(ps.length).toBe(512);
    expect(ps.filter((p) => p.mainBoard !== null || p.board !== null).length, "pairs with a description the board reads").toBe(480);
    const split = ps.filter((p) => tierOf(p.mainBoard) !== tierOf(p.mainTracker));
    expect(split.length, "a corpus on which main's two scorers agree cannot show the fix").toBeGreaterThan(0);
    // Every one of them is a posting that states a minimum the tracker never read.
    expect(split.every((p) => typeof p.minYears === "number"), show(split)).toBe(true);
  }, 120_000);

  it("job-fit and application-fit give every pair the same score, so the same tier", async () => {
    const ps = await pairs();
    const off = ps.filter((p) => p.board !== p.tracker);
    expect(off, `pairs the board and the tracker score differently:\n${show(off)}`).toEqual([]);
    const tiers = ps.filter((p) => tierOf(p.board) !== tierOf(p.tracker));
    expect(tiers, show(tiers)).toEqual([]);
  }, 120_000);

  it("no pair main's board ranked correctly is ranked worse", async () => {
    const ps = await pairs();
    // Right on main: a posting in the reader's field scored Possible or
    // better, one outside it a Stretch. Worse: the first falls a tier, the
    // second rises one.
    const right = ps.filter((p) => (p.good ? RANK[tierOf(p.mainBoard)] >= RANK.possible : tierOf(p.mainBoard) === "stretch"));
    expect(right.length).toBeGreaterThan(300);
    const worse = right.filter((p) => (p.good ? RANK[tierOf(p.board)] < RANK[tierOf(p.mainBoard)] : RANK[tierOf(p.board)] > RANK[tierOf(p.mainBoard)]));
    expect(worse, show(worse)).toEqual([]);
  }, 120_000);

  it("a pasted posting the tracker cannot name keeps the keyword score: no minimum, no demotion", async () => {
    const ps = (await pairs()).filter((p) => p.trackerUnnamed !== null);
    expect(ps.length).toBeGreaterThan(0);
    // Unnamed, the minimum is unknown: never lower than the named score.
    expect(ps.filter((p) => (p.trackerUnnamed ?? 0) < (p.tracker ?? 0)), show(ps)).toEqual([]);
    // And somewhere the stated minimum is what moved it, or naming would be decoration.
    expect(ps.some((p) => (p.trackerUnnamed ?? 0) > (p.tracker ?? 0))).toBe(true);
  }, 120_000);

  it("an id the board does not hold, or a read that fails, is no demotion and no failed check", async () => {
    const r = RESUMES.find((x) => x.id === "nurse-newgrad")!;
    const p = STAMPED.find((x) => x.id === "p-rn-cno")!;
    expect(p.minYears).toBeGreaterThan(r.years + 3);
    const ask = async (body: Record<string, unknown>) => {
      const res = await post(applicationFit, "application-fit", { jobPosting: p.description, resumeText: r.text, ...body });
      expect(res.status).toBe(200);
      return ((await res.json()) as { data: { pct: number | null } }).data.pct;
    };
    const named = await ask({ jobId: p.id });
    const unnamed = await ask({});
    expect(named, "the stated minimum demotes a new graduate on a chief nursing officer posting").toBeLessThan(unnamed ?? 0);
    expect(await ask({ jobId: "greenhouse:nobody:0" })).toBe(unnamed);
    expect(await ask({ jobId: "two words" }), "an id with a space is not looked up").toBe(unnamed);
    db.faults.push({ table: "job_board_postings", op: "select", error: { message: "statement timeout" } });
    expect(await ask({ jobId: p.id }), "a failed read scores as unnamed").toBe(unnamed);
  }, 60_000);

  it("the tracker's labels are the board's tiers, so one score is one label", () => {
    const panel = readFileSync(resolve(__dirname, "../components/account/ApplyCopilotPanel.tsx"), "utf8");
    const fn = panel.slice(panel.indexOf("function fitTier("), panel.indexOf("const appsTable"));
    expect(fn).toMatch(/if \(pct >= 20\) return \{ key: "accountPage\.acStrong"/);
    expect(fn).toMatch(/if \(pct >= 10\) return \{ key: "accountPage\.acPossible"/);
    expect([fitTier(20), fitTier(19), fitTier(10), fitTier(9)]).toEqual(["strong", "possible", "possible", "stretch"]);
  });
});

type RealPair = { resume: string; posting: string; title: string; good: boolean; minYears: number | null; board: number | null; main: number | null; stripped: number | null };
let REAL_PAIRS: RealPair[] | null = null;

/** Every real posting against every résumé the review labelled a field for: the board's score, main's, and a score of the stripped text. */
async function realPairs(): Promise<RealPair[]> {
  if (REAL_PAIRS) return REAL_PAIRS;
  const out: RealPair[] = [];
  for (const r of RESUMES) {
    const own = REAL.resumeFunctions[r.id];
    if (!own) continue;
    const board: Record<string, number | null> = {};
    for (let i = 0; i < REAL_STAMPED.length; i += 20) {
      const ids = REAL_STAMPED.slice(i, i + 20).map((p) => p.id);
      const res = await post(jobFit, "job-fit", { action: "fit-batch", ids, resumeText: r.text });
      expect(res.status, `job-fit fit-batch for ${r.id}`).toBe(200);
      Object.assign(board, ((await res.json()) as { fits: Record<string, number | null> }).fits);
    }
    const scan = scanResume(r.text);
    for (const p of REAL_STAMPED) {
      const window = p.description.slice(0, 20_000);
      out.push({
        resume: r.id, posting: p.id, title: p.title, good: own.includes(p.function), minYears: p.minYears,
        board: board[p.id] ?? null,
        // Main's job-fit call, and the call this lane first built.
        main: computeFit(window, scan, 40, p.minYears).pct,
        stripped: computeFit(withoutBoilerplate(window), scan, 40, p.minYears).pct,
      });
    }
  }
  return (REAL_PAIRS = out);
}

/** Right on main: a posting in the reader's field Possible or better, one outside it a Stretch. */
const rightOnMain = (p: RealPair) => (p.good ? RANK[tierOf(p.main)] >= RANK.possible : tierOf(p.main) === "stretch");
/** Worse: the first falls a tier, the second rises one. */
const worseThanMain = (p: RealPair, pct: number | null) =>
  p.good ? RANK[tierOf(pct)] < RANK[tierOf(p.main)] : RANK[tierOf(pct)] > RANK[tierOf(p.main)];
const showReal = (ps: RealPair[], k: "board" | "stripped" = "board") =>
  ps.slice(0, 12).map((p) => `${p.resume} x ${p.title} [${p.posting}] (${p.good ? "in" : "out of"} field): main ${p.main}, ${k} ${p[k]}`).join("\n");

describe("on labelled real postings that carry equal-opportunity and benefits sentences", () => {
  it("the corpus catches a score that reads the posting without those sentences, the review's four cases among them", async () => {
    expect(REAL.rows.length).toBeGreaterThanOrEqual(25);
    for (const p of REAL.rows) {
      const window = p.description.slice(0, 20_000);
      expect(withoutBoilerplate(window), `${p.id} holds a sentence the filter takes out`).not.toBe(window.split(SENTENCE_BREAK).join("\n"));
    }
    const ps = await realPairs();
    expect(ps.length).toBe(REAL.rows.length * Object.keys(REAL.resumeFunctions).length);
    expect(ps.filter((p) => p.good).length, "in-field pairs").toBeGreaterThan(20);
    expect(ps.filter(rightOnMain).length).toBeGreaterThan(200);
    const caught = ps.filter((p) => rightOnMain(p) && worseThanMain(p, p.stripped));
    expect(caught.length, "a corpus that cannot fail the stripped score proves nothing below").toBeGreaterThanOrEqual(10);
    const has = (resume: string, title: string) => caught.some((p) => p.resume === resume && p.title.startsWith(title));
    expect(has("accountant", "CBT Therapist"), showReal(caught, "stripped")).toBe(true);
    expect(has("nurse-icu", "Electrical & Instrumentation Controls (EIC) Technician"), showReal(caught, "stripped")).toBe(true);
    expect(has("nurse-icu", "Director, R&D Learning Business Partner"), showReal(caught, "stripped")).toBe(true);
    expect(has("nurse-icu", "VN Instructor - Per Diem"), showReal(caught, "stripped")).toBe(true);
  }, 300_000);

  it("no pair main's board ranked correctly is ranked worse, because the board gives every pair main's score", async () => {
    const ps = await realPairs();
    const worse = ps.filter((p) => rightOnMain(p) && worseThanMain(p, p.board));
    expect(worse, `pairs main's board ranked right that the board now ranks worse:\n${showReal(worse)}`).toEqual([]);
    // Held for the fit-score round, which recalibrates the tiers: until then
    // no score moves at all, the right way or the wrong one.
    const moved = ps.filter((p) => p.board !== p.main);
    expect(moved, `pairs the board now scores differently from main:\n${showReal(moved)}`).toEqual([]);
  }, 300_000);

  it("the tracker gives every posting the board shows as a match the board's score", async () => {
    const ps = (await realPairs()).filter((p) => RANK[tierOf(p.board)] >= RANK.possible);
    expect(ps.length).toBeGreaterThan(20);
    const text = new Map(RESUMES.map((r) => [r.id, r.text]));
    const desc = new Map(REAL_STAMPED.map((p) => [p.id, p.description]));
    const off: string[] = [];
    for (const p of ps) {
      const res = await post(applicationFit, "application-fit", { jobPosting: desc.get(p.posting), resumeText: text.get(p.resume), jobId: p.posting });
      expect(res.status).toBe(200);
      const pct = ((await res.json()) as { data: { pct: number | null } }).data.pct;
      if (pct !== p.board) off.push(`${p.resume} x ${p.title}: board ${p.board}, tracker ${pct}`);
    }
    expect(off).toEqual([]);
  }, 300_000);
});
