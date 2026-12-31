/**
 * SWITCH OFF = NO JOBPOSTING ANYWHERE (get-found round 3, 2026-12-30).
 *
 * The STOP rule fired on 2026-11-29 and JOB_POSTING_MARKUP has been false
 * since (src/config/seo-switches.ts). Round 3 made everything ready for the
 * day the owner turns it back on; these tests hold that the readiness work
 * cannot leak markup while it is off, with the switch AS COMMITTED (read from
 * the file; src/test/setup.ts mocks it on for other tests, so this file mocks
 * it back to the committed value). When the owner commits true, the off
 * section stands down by itself: the switch is then the only change.
 *   - exactly one place in the code builds a JobPosting (postingJsonLdShape),
 *     and only postingJsonLd hands it to a page, behind the switch;
 *   - the bake writes `ld` (postingJsonLd's answer) into a page, never the
 *     shape, and its readiness pass writes no page and no file under dist/;
 *   - with the switch off, no row of any shape gets markup from any writer.
 * The built-output half (no built page serves a JobPosting while off) is in
 * google-for-jobs-r3-markup-guard.test.ts, which joins CI's dist job.
 */
import { describe, expect, it, vi } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import * as postingPage from "@/components/jobs/posting-page";
import * as companyDisplay from "@/lib/company-display";
import * as guard from "@/components/jobs/posting-markup-guard";
import { postingJsonLd, postingJsonLdShape, type PostingRow } from "@/components/jobs/posting-page";
import { bakePostingPage, postingMarkupReadiness } from "../../scripts/prerender-seo.mjs";

// src/test/setup.ts mocks the switch ON for every test; this file judges the
// switch as committed, so it mocks it to the committed value: off.
vi.mock("@/config/seo-switches", () => ({ JOB_POSTING_MARKUP: false }));

const ROOT = resolve(__dirname, "../..");
/** The switch as committed, read as section 98-r2 reads it. */
const COMMITTED = /^export const JOB_POSTING_MARKUP = (true|false);$/m.exec(readFileSync(resolve(__dirname, "../config/seo-switches.ts"), "utf8"))?.[1] ?? null;
const SITE = "https://resumebooster.work";
const D = { ...companyDisplay, ...postingPage, ...guard };
const DESC = "We are hiring a warehouse associate to pick, pack and ship orders on our day shift.\n\nYou will lift up to 50 lb, run a scanner, and keep the floor safe. No degree is required.";

/** Every source file a writer of markup could live in: the app, the scripts, the edge functions, the workers, the static files. */
function sources(): string[] {
  const out: string[] = [];
  const walk = (d: string) => {
    let entries: string[];
    try { entries = readdirSync(d); } catch { return; }
    for (const e of entries) {
      if (e === "node_modules" || e === "test" || e === "dist" || e.startsWith(".")) continue;
      const p = join(d, e);
      const st = statSync(p);
      if (st.isDirectory()) walk(p);
      else if (/\.(ts|tsx|mjs|js|html|json)$/.test(e) && !/\.test\.[cm]?[jt]sx?$/.test(e) && st.size < 3_000_000) out.push(p);
    }
  };
  for (const d of ["src", "scripts", "supabase/functions", "cloudflare", "worker", "public"]) walk(join(ROOT, d));
  out.push(join(ROOT, "index.html"));
  return out;
}

describe("one builder of JobPosting, one door to a page, and the switch on the door", () => {
  it("only postingJsonLdShape writes a JobPosting object", () => {
    const producers: string[] = [];
    for (const f of sources()) {
      let t: string;
      try { t = readFileSync(f, "utf8"); } catch { continue; }
      if (/["']@type["']\s*:\s*["']JobPosting["']/.test(t)) producers.push(f.slice(ROOT.length + 1));
    }
    expect(producers).toEqual(["src/components/jobs/posting-page.ts"]);
    const src = readFileSync(join(ROOT, "src/components/jobs/posting-page.ts"), "utf8");
    const shapeAt = src.indexOf("export function postingJsonLdShape(");
    const next = src.indexOf("\nexport ", shapeAt + 1);
    const literal = src.search(/"@type": "JobPosting"/);
    expect(literal).toBeGreaterThan(shapeAt);
    expect(literal).toBeLessThan(next);
  });

  it("every app caller writes postingJsonLd's answer, and only the bake asks for the bare shape", () => {
    const shapeCallers: string[] = [];
    for (const f of sources()) {
      if (!/\.(ts|tsx|mjs)$/.test(f) || f.endsWith("posting-page.ts")) continue;
      const t = readFileSync(f, "utf8");
      if (/postingJsonLdShape\(/.test(t)) shapeCallers.push(f.slice(ROOT.length + 1));
    }
    expect(shapeCallers).toEqual(["scripts/prerender-seo.mjs"]);
  });

  it("the bake puts `ld`, never the shape, into a page, and its readiness pass writes nothing into dist/", () => {
    const bake = readFileSync(join(ROOT, "scripts/prerender-seo.mjs"), "utf8");
    expect(bake).toMatch(/const ld = shape \? D\.postingJsonLd\(job, description, \{ site: SITE \}\) : null;/);
    // Since get-found round 7 the posting's other block is breadcrumbLd(trail).
    expect(bake).toMatch(/jsonLd: \[\.\.\.\(ld \? \[ld\] : \[\]\), breadcrumbLd\(trail\)\]/);
    expect(bake).not.toMatch(/jsonLd: \[[^\]]*shape/);
    // The readiness pass returns counts; the one file it reaches is the report, refused under dist/.
    const at = bake.indexOf("const reportPath = process.env.PRERENDER_G4J_REPORT");
    expect(at).toBeGreaterThan(0);
    const report = bake.slice(at, at + 900);
    expect(report).toMatch(/reportPath\.startsWith\(`\$\{resolve\(dist\)\}\/`\)/);
    expect(report).toMatch(/else if \(reportPath\) \{\s*try \{\s*writeFileSync\(reportPath,/);
    expect(report).not.toMatch(/join\(dist/);
    // The variable is read in one line, the one that refuses dist/.
    expect(bake.match(/process\.env\.PRERENDER_G4J_REPORT/g)?.length).toBe(2);
  });
});

describe.runIf(COMMITTED === "false")("with the switch as committed (off), no writer writes markup", () => {
  it("the committed switch is off, as the STOP rule left it on 2026-11-29", () => {
    expect(COMMITTED).toBe("false");
  });

  const rows: Partial<PostingRow>[] = [
    {},
    { employmentType: "full_time" },
    { workMode: "remote", workModeSource: "vendor", location: "Remote - US" },
    { workMode: "remote", location: "Remote - US" },
    { employerValidThrough: new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10) },
    { salary: "$18 - $21 an hour", salaryMinAnnual: 37440, salaryMaxAnnual: 43680, salaryPeriod: "hour", salaryCurrency: "USD" },
  ];
  const row = (over: Partial<PostingRow>): PostingRow => ({
    id: "smartrecruiters:acme7:744000123456789",
    title: "Warehouse Associate",
    company: "Acme Logistics",
    token: "acme7",
    source: "smartrecruiters",
    location: "Joliet, IL",
    country: "US",
    workMode: "onsite",
    postedAt: new Date(Date.now() - 4 * 86_400_000).toISOString(),
    missingSince: null,
    applyUrl: "https://jobs.smartrecruiters.com/AcmeLogistics/744000123456789",
    agency: false,
    ...over,
  });

  it("each row has a complete shape, and postingJsonLd answers null for every one", () => {
    for (const over of rows) {
      expect(postingJsonLdShape(row(over), DESC, { site: SITE }), JSON.stringify(over)).toMatchObject({ "@type": "JobPosting" });
      expect(postingJsonLd(row(over), DESC, { site: SITE })).toBeNull();
    }
  });

  it("the bake keeps each page live with no markup, and the readiness pass counts them without writing any", () => {
    const entries = rows.map((over, i) => ({ page: bakePostingPage(row({ ...over, id: `smartrecruiters:acme7:74400012345678${i}` }), DESC, { D, SITE, carried: true }), description: DESC, unread: false }));
    for (const e of entries) expect(e.page).toMatchObject({ live: true, ld: null, switchedOff: true });
    const rd = postingMarkupReadiness(entries, { D, SITE });
    expect(rd).toMatchObject({ live: rows.length, marked: 0, wouldMark: rows.length, problems: [] });
    for (const e of entries) expect(e.page.ld).toBeNull();
  });
});
