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
 */
import { beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { computeFit, scanResume } from "../../supabase/functions/_shared/fit-score";
import { fitTier } from "@/components/jobs/listing/JobCard";
import { FakeDb, loadEdgeHandler, type EdgeHandler } from "./helpers/edge-harness";
import { STAMPED } from "./fixtures/cv-matching-harness";
import { RESUMES } from "./fixtures/cv-matching-corpus";

type Tier = "strong" | "possible" | "stretch" | "none";
const tierOf = (pct: number | null | undefined): Tier => (typeof pct === "number" ? fitTier(pct) : "none");
const RANK: Record<Tier, number> = { none: -1, stretch: 0, possible: 1, strong: 2 };

let jobFit: EdgeHandler;
let applicationFit: EdgeHandler;
let db: FakeDb;

beforeAll(async () => {
  const g = globalThis as Record<string, unknown>;
  const env: Record<string, string> = { SUPABASE_URL: "https://h.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "service-key" };
  g.Deno = { env: { get: (k: string) => env[k] }, serve: (h: unknown) => { g.__edgeHandler = h; } };
  db = new FakeDb();
  db.rpcs.check_rate_limit = () => ({ data: true, error: null });
  db.tables.job_board_postings = STAMPED.map((p) => ({ id: p.id, description: p.description, min_years: p.minYears }));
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
