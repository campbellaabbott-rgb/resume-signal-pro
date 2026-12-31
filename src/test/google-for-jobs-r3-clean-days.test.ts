/**
 * THE CLEAN-DAYS CHECK BEFORE GOOGLE FOR JOBS IS TURNED BACK ON (get-found
 * round 3, 2026-12-30): scripts/google-for-jobs-clean-days.mjs reuses the STOP
 * rule's own definitions (posting-closure-check's judged, STOP_SHARE,
 * MAX_UNKNOWN_SHARE), mirrored: two consecutive clean days, as two
 * consecutive days over the line switched the markup off. It is read-only.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  APPLY_SAMPLE,
  CLEAN_DAYS_REQUIRED,
  MAX_NOT_MEASURABLE_SHARE,
  cleanDay,
  cleanStreak,
  historyVerdict,
  liveVerdict,
  pageFacts,
  readLiveSample,
  readinessVerdict,
  statedFileFresh,
  spreadSample,
  switchAsCommitted,
} from "../../scripts/google-for-jobs-clean-days.mjs";
import { MAX_UNKNOWN_SHARE, STOP_SHARE } from "../../scripts/posting-closure-check.mjs";

const rec = (date: string, over: Record<string, unknown> = {}) => ({
  date,
  checked: 200,
  open: 196,
  closed: 2,
  unknown: 2,
  closedShare: 0.0101,
  unknownShare: 0.01,
  served: 200,
  notMeasurable: {},
  notMeasurableShare: 0,
  ...over,
});

describe("a clean day is the STOP rule's own test, mirrored", () => {
  it("reuses the rule's line and ceilings", () => {
    expect(STOP_SHARE).toBe(0.05);
    expect(MAX_UNKNOWN_SHARE).toBe(0.2);
    expect(MAX_NOT_MEASURABLE_SHARE).toBe(MAX_UNKNOWN_SHARE);
    expect(CLEAN_DAYS_REQUIRED).toBe(2);
    expect(APPLY_SAMPLE).toBe(20);
  });

  it("clean: judged, at most 5% closed, at most 20% of served pages not measurable", () => {
    expect(cleanDay(rec("2026-12-30")).clean).toBe(true);
    expect(cleanDay(rec("2026-12-30", { closedShare: 0.05 })).clean).toBe(true);
  });

  it("not clean: over the line, not judged, or unrepresentative", () => {
    expect(cleanDay(rec("2026-12-30", { closedShare: 0.0973 })).why.join(" ")).toMatch(/over the 5\.0% line/);
    expect(cleanDay(rec("2026-12-30", { unknownShare: 0.6055 })).why.join(" ")).toMatch(/not judged/);
    // 2026-12-30 as recorded: Workday challenged, 292 of 474 left out.
    const dec30 = rec("2026-12-30", { checked: 182, closedShare: 0, unknownShare: 0.022, served: 474, notMeasurable: { workday: 292 }, notMeasurableShare: 0.616 });
    expect(cleanDay(dec30).why.join(" ")).toMatch(/61\.6% of the served pages not measurable from CI \(workday 292\)/);
    // Left out only on the owner's explicit word, and only that vendor.
    expect(cleanDay(dec30, { excludeUnmeasured: ["workday"] }).clean).toBe(true);
    expect(cleanDay({ ...dec30, notMeasurable: { workday: 292, icims: 120 } }, { excludeUnmeasured: ["workday"] }).clean).toBe(false);
  });

  it("the streak is consecutive dates ending at the newest record; a gap or a dirty day ends it", () => {
    expect(cleanStreak([rec("2026-12-28"), rec("2026-12-30"), rec("2026-12-29")]).streak).toBe(3);
    expect(cleanStreak([rec("2026-12-27"), rec("2026-12-30"), rec("2026-12-29")]).streak).toBe(2);
    expect(cleanStreak([rec("2026-12-28"), rec("2026-12-30"), rec("2026-12-29", { closedShare: 0.09 })]).streak).toBe(1);
  });

  it("the verdict needs two clean days to a record no older than two days", () => {
    expect(historyVerdict([rec("2026-12-29"), rec("2026-12-30")], "2026-12-30").ok).toBe(true);
    expect(historyVerdict([rec("2026-12-30")], "2026-12-30").ok).toBe(false);
    expect(historyVerdict([rec("2026-12-25"), rec("2026-12-26")], "2026-12-30").message).toMatch(/has not run lately/);
    expect(historyVerdict([], "2026-12-30").ok).toBe(false);
    // 2026-11-28 and 11-29, the two days that fired the STOP rule, are not clean.
    const fired = [rec("2026-11-28", { closedShare: 0.0973, unknownShare: 0.0301 }), rec("2026-11-29", { closedShare: 0.0994, unknownShare: 0.0301 })];
    expect(historyVerdict(fired, "2026-11-29").ok).toBe(false);
  });
});

describe("the readiness report and the --exclude-unmeasured condition", () => {
  it("holds only on a bake that would mark pages up and found no invented value", () => {
    expect(readinessVerdict({ at: "x", live: 474, wouldMark: 170, problems: [] }).ok).toBe(true);
    expect(readinessVerdict({ at: "x", live: 474, wouldMark: 0, problems: [] }).ok).toBe(false);
    expect(readinessVerdict({ at: "x", live: 474, wouldMark: 170, problems: [{ path: "/jobs/posting/a/b/c", wrong: ["invented field baseSalary"] }] }).message).toMatch(/invented field baseSalary/);
    expect(readinessVerdict(null).ok).toBe(false);
  });

  it("the check file is fresh only with an open read within 36 h", () => {
    const now = Date.parse("2026-12-30T12:00:00Z");
    expect(statedFileFresh("/jobs/posting/greenhouse/a/1 2026-12-30T09:53Z open -\n", now).fresh).toBe(true);
    expect(statedFileFresh("/jobs/posting/greenhouse/a/1 2026-12-27T09:53Z open -\n", now).fresh).toBe(false);
    expect(statedFileFresh("# only comments\n", now)).toEqual({ fresh: false, newest: null });
  });

  it("a same-date pair counts once, a gap is named, and a future record fails", () => {
    expect(cleanStreak([rec("2026-12-29"), rec("2026-12-30"), rec("2026-12-30")]).streak).toBe(2);
    expect(historyVerdict([rec("2026-12-27"), rec("2026-12-30")], "2026-12-30").message).toMatch(/no record between 2026-12-27 and 2026-12-30/);
    expect(historyVerdict([rec("2026-12-30"), rec("2026-12-31")], "2026-12-30").message).toMatch(/after 2026-12-30/);
  });
});

describe("the live sample: apply links 20/20, dates the employer's, no JobPosting while off", () => {
  const page = (day: string | null, extra = "") =>
    `<html><head><meta name="robots" content="index, follow">${extra}</head><body>${day ? `<p>Posted ${day}, as stated by the employer.</p>` : ""}<a href="https://acme.example/jobs/1?a=1&amp;b=2" rel="noopener noreferrer nofollow">Apply on Acme's own site</a></body></html>`;
  const sampled = (over: Record<string, unknown> = {}) => ({ path: "/jobs/posting/greenhouse/acme/1", printed: "2026-12-20", noindex: false, jobPostings: 0, state: "open", statedPostedAt: "2026-12-20T00:00:00Z", ...over });

  it("reads what a page prints", () => {
    expect(pageFacts(page("2026-12-20"))).toEqual({ printed: "2026-12-20", applyUrl: "https://acme.example/jobs/1?a=1&b=2", noindex: false, jobPostings: 0 });
    expect(pageFacts(page("2026-12-20", `<script type="application/ld+json">{"@type":"JobPosting"}</script>`)).jobPostings).toBe(1);
    expect(pageFacts(page("2026-12-20", `<script type="application/ld+json">{"@graph":[{"@type":["JobPosting"]}]}</script>`)).jobPostings).toBe(1);
    expect(pageFacts(page("2026-12-20").replace('<meta name="robots" content="index, follow">', '<meta content="noindex" name="robots">')).noindex).toBe(true);
    expect(pageFacts(page("2026-12-20"), "noindex").noindex).toBe(true);
  });

  it("holds only when every sampled posting is open, dated by its employer, indexable, and unmarked while off", () => {
    const all = Array.from({ length: 20 }, () => sampled());
    expect(liveVerdict(all)).toMatchObject({ ok: true, judged: true, open: 20, n: 20 });
    expect(liveVerdict([...all.slice(1), sampled({ state: "closed" })]).ok).toBe(false);
    const unk = liveVerdict([...all.slice(1), sampled({ state: "unknown", why: "timeout" })]);
    expect(unk).toMatchObject({ ok: false, judged: false });
    expect(liveVerdict([...all.slice(1), sampled({ statedPostedAt: "2026-12-12" })]).lines.join(" ")).toMatch(/1 differ/);
    expect(liveVerdict([...all.slice(1), sampled({ printed: null })]).ok).toBe(false);
    expect(liveVerdict([...all.slice(1), sampled({ jobPostings: 1 })]).ok).toBe(false);
    expect(liveVerdict([...all.slice(1), sampled({ jobPostings: 1 })], { switchOn: true }).ok).toBe(true);
    expect(liveVerdict([]).ok).toBe(false);
  });

  it("the sample is spread over the set and the same for the same set", () => {
    const paths = Array.from({ length: 100 }, (_, i) => `/jobs/posting/x/y/${String(i).padStart(3, "0")}`);
    const s = spreadSample(paths, 20);
    expect(s).toHaveLength(20);
    expect(new Set(s).size).toBe(20);
    expect(spreadSample([...paths].reverse(), 20)).toEqual(s);
  });

  it("reads our own site one GET at a time with the probe header, and stops on a 429", async () => {
    const seen: { url: string; headers: Record<string, string> }[] = [];
    const sleeps: number[] = [];
    const fetchImpl = async (url: string, init: { headers: Record<string, string> }) => {
      seen.push({ url, headers: init.headers });
      return { status: 429, headers: { get: () => null }, text: async () => "" };
    };
    const r = await readLiveSample({ site: "https://resumebooster.work", fetchImpl: fetchImpl as never, sleep: async (ms: number) => { sleeps.push(ms); } });
    expect(r.error).toMatch(/stopped/);
    expect(seen).toHaveLength(1);
    expect(seen[0].headers["x-rb-budget"]).toBe("probe");
  });
});

describe("the check is read-only and changes no switch", () => {
  const src = readFileSync(resolve(__dirname, "../../scripts/google-for-jobs-clean-days.mjs"), "utf8");

  it("writes nothing but the CI artifact it downloads into a temporary folder and removes, and sends only GETs", () => {
    expect(src).not.toMatch(/writeFileSync|appendFileSync|unlinkSync|renameSync/);
    expect(src.match(/rmSync\(/g)).toHaveLength(1);
    expect(src).toMatch(/const dir = mkdtempSync\(join\(tmpdir\(\), "g4j-clean-days-"\)\);[\s\S]*?finally \{\s*rmSync\(dir, \{ recursive: true, force: true \}\);/);
    expect(src).not.toMatch(/method:\s*["'](POST|PUT|PATCH|DELETE)/i);
    expect(src).not.toMatch(/seo-switches\.ts["'`][^\n]*write|gh", \["(pr|issue|api|workflow)"/);
  });

  it("reads a CI run whatever its conclusion: an unjudged day fails the run and still uploads its history", () => {
    expect(src).not.toMatch(/--status", "success"/);
    expect(src).toMatch(/"--branch", "main"/);
  });

  it("reads the switch as committed, as section 98-r2 does", () => {
    expect(typeof switchAsCommitted()).toBe("boolean");
  });
});
