/**
 * GOOGLE FOR JOBS READINESS: EVERY JOBPOSTING IS COMPLETE BY GOOGLE'S LIST
 * AND STATES NOTHING ITS ROW DID NOT (get-found round 3, 2026-12-30).
 *
 * The owner's STOP switch keeps the markup off (src/config/seo-switches.ts).
 * These tests read the markup the switch would turn on (postingJsonLdShape)
 * against src/components/jobs/posting-markup-guard.ts, so the day the owner
 * flips it the only change is the switch:
 *   1. every shape the producer writes, over a grid of row variants, passes
 *      the guard: required fields present, no key outside the allowed set,
 *      each value the one its row states;
 *   2. the guard fails each invented value a regression could introduce (a
 *      first_seen date, a pay figure, a guessed website, TELECOMMUTE on a
 *      label, a job type nobody stated, a key Google never asked for);
 *   3. a closed or expired posting has no shape at all, and the bake's
 *      readiness pass counts only pages it would really mark up;
 *   4. on the built output, every JobPosting a baked page serves passes the
 *      served guard against the page under it (switch on), and none is served
 *      anywhere (switch off).
 */
import { describe, expect, it } from "vitest";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import * as postingPage from "@/components/jobs/posting-page";
import * as companyDisplay from "@/lib/company-display";
import { postingJsonLdShape, type PostingRow } from "@/components/jobs/posting-page";
import {
  G4J_ALLOWED_KEYS,
  G4J_RECOMMENDED,
  G4J_REQUIRED,
  jobPostingCoverage,
  jobPostingProblems,
  jobPostingShapeProblems,
  jobPostingsIn,
  jsonLdBlocks,
  rawRowProblems,
  servedJobPostingProblems,
} from "@/components/jobs/posting-markup-guard";
import * as guard from "@/components/jobs/posting-markup-guard";
import { JOB_POSTING_MARKUP } from "@/config/seo-switches";
import { bakePostingPage, postingMarkupReadiness, postingMarkupReadinessLine, withUnreadWithheld } from "../../scripts/prerender-seo.mjs";
import { skipWithoutDist } from "./helpers/built-output";

const SITE = "https://resumebooster.work";
const NOW = new Date("2026-12-30T12:00:00Z");
// The board stores a description as plain text (decodeJdEntities): its
// paragraphs are blank-line separated, its entities residual.
const DESC =
  "We are hiring a registered nurse for our cardiac unit &amp; step-down beds.\n\nYou will care for patients, work with physicians, and keep records. A current RN licence and two years of acute care experience are required.\nundefined\nTwelve-hour shifts, three days a week.";
const D = { ...companyDisplay, ...postingPage, ...guard };

const row = (over: Partial<PostingRow> = {}): PostingRow => ({
  id: "greenhouse:acmehealth:4012345",
  title: "Registered Nurse - Cardiac Unit",
  company: "Acme Health",
  token: "acmehealth",
  source: "greenhouse",
  location: "Columbus, OH",
  country: "US",
  workMode: "onsite",
  postedAt: "2026-12-20T00:00:00Z",
  missingSince: null,
  applyUrl: "https://boards.greenhouse.io/acmehealth/jobs/4012345",
  salary: null,
  agency: false,
  ...over,
});
const shape = (r: PostingRow, d: string = DESC) => postingJsonLdShape(r, d, { site: SITE, now: NOW });
const problems = (ld: unknown, r: PostingRow, d: string = DESC) => jobPostingProblems(ld, r, d, { site: SITE, now: NOW });

/** Row variants a baked posting can arrive as. Each one either has no shape or a shape the guard passes. */
const VARIANTS: Record<string, Partial<PostingRow>> = {
  "on site, nothing optional stated": {},
  "full time stated": { employmentType: "full_time" },
  "part time stated in Workday's words": { employmentType: "Part time" },
  "a contract title": { title: "Data Analyst (Contract)" },
  "a seasonal title with a stated type": { title: "Seasonal Warehouse Associate", employmentType: "full_time" },
  "an internship title": { title: "Software Engineering Intern" },
  "the employer's own end date, sooner than the window": { employerValidThrough: "2027-01-05" },
  "the employer's own end date, later than the window": { employerValidThrough: "2027-03-01" },
  "a posted pay range": { salary: "$40.00 - $52.00 per hour", salaryMinAnnual: 83200, salaryMaxAnnual: 108160, salaryPeriod: "hour", salaryCurrency: "USD" },
  "remote by the hiring system's own field": { workMode: "remote", workModeSource: "vendor", location: "Remote - US" },
  "remote by a label that names no place": { workMode: "remote", location: "Remote - US" },
  "remote by a label that names a place": { workMode: "remote", location: "Columbus, OH (Remote)" },
  "hybrid": { workMode: "hybrid" },
  "a street address": { location: "1144 State Route 303, Streetsboro, OH 44241-5266" },
  "Workday's dash form": { id: "workday:acme~wd5~Careers:JR77", token: "acme~wd5~Careers", source: "workday", location: "USA - CO - Denver" },
  "a British posting": { location: "Leeds, England", country: "GB" },
  "posted tomorrow by the employer's clock": { postedAt: "2026-12-31" },
  "posted on the window's last day": { postedAt: "2026-11-30T00:00:00Z" },
};

describe("every shape the producer writes passes the guard", () => {
  it("the grid holds rows that are marked up, so no case below passes vacuously", () => {
    const marked = Object.values(VARIANTS).filter((v) => shape(row(v)));
    expect(marked.length).toBeGreaterThanOrEqual(15);
  });

  // The variants the producer gives no markup, pinned so none passes by having no shape.
  const NO_SHAPE = new Set<string>([]);
  for (const [name, over] of Object.entries(VARIANTS)) {
    it(`${name}: ${NO_SHAPE.has(name) ? "no markup" : "no problem, every required field present"}`, () => {
      const r = row(over);
      const ld = shape(r);
      if (NO_SHAPE.has(name)) return expect(ld).toBeNull();
      expect(ld, "this variant is marked up").toBeTruthy();
      if (!ld) return;
      expect(problems(ld, r)).toEqual([]);
      const cov = jobPostingCoverage(ld);
      for (const k of G4J_REQUIRED) expect(cov[k], k).toBe(true);
      // Never carried, by owner decision and for want of an employer-stated source.
      expect(cov.baseSalary).toBe(false);
      expect(cov["hiringOrganization.sameAs"]).toBe(false);
      for (const k of Object.keys(ld)) expect(G4J_ALLOWED_KEYS.has(k), k).toBe(true);
    });
  }

  it("datePosted is the employer's own date, and validThrough the sooner of its end date and the board's window", () => {
    expect(shape(row())!.datePosted).toBe("2026-12-20");
    expect(shape(row())!.validThrough).toBe("2027-01-19T23:59:59+00:00");
    expect(shape(row({ employerValidThrough: "2027-01-05" }))!.validThrough).toBe("2027-01-05T23:59:59+00:00");
    expect(shape(row({ employerValidThrough: "2027-03-01" }))!.validThrough).toBe("2027-01-19T23:59:59+00:00");
    // An employer's "tomorrow" is today, never a future datePosted.
    expect(shape(row({ postedAt: "2026-12-31" }))!.datePosted).toBe("2026-12-30");
  });

  it("TELECOMMUTE only where the work mode is remote AND the hiring system says so", () => {
    const vendor = shape(row(VARIANTS["remote by the hiring system's own field"]))!;
    expect(vendor.jobLocationType).toBe("TELECOMMUTE");
    expect(vendor.applicantLocationRequirements).toEqual({ "@type": "Country", name: "US" });
    for (const k of ["remote by a label that names no place", "remote by a label that names a place", "hybrid", "on site, nothing optional stated"]) {
      const ld = shape(row(VARIANTS[k]));
      expect(ld?.jobLocationType, k).toBeUndefined();
      expect(ld?.applicantLocationRequirements, k).toBeUndefined();
    }
  });

  it("employmentType only when stated, by the employer's type or its own title", () => {
    expect(shape(row())!.employmentType).toBeUndefined();
    expect(shape(row({ employmentType: "full_time" }))!.employmentType).toBe("FULL_TIME");
    expect(shape(row({ title: "Data Analyst (Contract)" }))!.employmentType).toBe("CONTRACTOR");
  });

  it("a posted pay range stays on the visible page and out of the markup (SEO-016)", () => {
    const ld = shape(row(VARIANTS["a posted pay range"]))!;
    expect(ld).not.toHaveProperty("baseSalary");
    expect(JSON.stringify(ld)).not.toMatch(/83200|108160|40\.00/);
  });

  it("the description is the employer's own text, entities decoded and the feed's stray words out, as the page prints it", () => {
    const ld = shape(row())!;
    expect(ld.description).toMatch(/^We are hiring a registered nurse for our cardiac unit & step-down beds\./);
    expect(ld.description).not.toMatch(/&amp;|\bundefined\b/);
    expect(String(ld.description).replace(/\s+/g, " ")).toBe(postingPage.jdParagraphs(DESC).join(" ").replace(/\s+/g, " "));
  });

  it("Google's own field lists are the ones the guard names", () => {
    expect([...G4J_REQUIRED]).toEqual(["title", "description", "datePosted", "hiringOrganization", "jobLocation"]);
    expect([...G4J_RECOMMENDED].sort()).toEqual(["applicantLocationRequirements", "baseSalary", "directApply", "employmentType", "identifier", "jobLocationType", "validThrough"]);
    expect(G4J_ALLOWED_KEYS.has("baseSalary")).toBe(false);
  });
});

describe("the guard fails every invented value", () => {
  const r = row({ employmentType: "full_time" });
  const base = shape(r)!;
  const mutate = (f: (ld: Record<string, unknown>) => void) => {
    const ld = JSON.parse(JSON.stringify(base));
    f(ld);
    return problems(ld, r);
  };

  it("the unmutated shape is clean (the control)", () => {
    expect(problems(base, r)).toEqual([]);
  });

  const cases: Record<string, [(ld: Record<string, unknown>) => void, RegExp]> = {
    "our first_seen in place of the employer's date": [(ld) => { ld.datePosted = "2026-12-28"; }, /datePosted .* is not the employer's stated date/],
    "a pay figure": [(ld) => { ld.baseSalary = { "@type": "MonetaryAmount", currency: "USD", value: { "@type": "QuantitativeValue", minValue: 40, maxValue: 52, unitText: "HOUR" } }; }, /invented field baseSalary/],
    "a guessed website": [(ld) => { (ld.hiringOrganization as Record<string, unknown>).sameAs = "https://acmehealth.com"; }, /invented field hiringOrganization\.sameAs/],
    "a logo": [(ld) => { (ld.hiringOrganization as Record<string, unknown>).logo = "https://acmehealth.com/logo.png"; }, /invented field hiringOrganization\.logo/],
    "TELECOMMUTE on an on-site row": [(ld) => { ld.jobLocationType = "TELECOMMUTE"; ld.applicantLocationRequirements = { "@type": "Country", name: "US" }; }, /TELECOMMUTE on a row whose work mode is "onsite"/],
    "a job type nobody stated": [(ld) => { ld.employmentType = ["FULL_TIME", "CONTRACTOR"]; }, /employmentType .* is not what the employer stated/],
    "a key Google never asked for": [(ld) => { ld.experienceRequirements = "2 years"; }, /invented field experienceRequirements/],
    "a validThrough past the window": [(ld) => { ld.validThrough = "2027-02-28T23:59:59+00:00"; }, /validThrough past datePosted \+ 30 days/],
    "a title the employer did not type": [(ld) => { ld.title = "Registered Nurse - $52/hr - Sign-on Bonus"; }, /title .* is not the employer's own title/],
    "a shortened description": [(ld) => { ld.description = String(ld.description).slice(0, 120); }, /description .* is not the employer's own description/],
    "directApply true": [(ld) => { ld.directApply = true; }, /directApply is not false/],
    "another employer's name": [(ld) => { (ld.hiringOrganization as Record<string, unknown>).name = "Indeed"; }, /hiringOrganization "Indeed" is not the employer/],
    "Remote in the locality slot": [(ld) => { ((ld.jobLocation as Record<string, Record<string, unknown>>).address).addressLocality = "Remote"; }, /Remote in the locality slot|addressLocality "Remote"/],
    "another country": [(ld) => { ((ld.jobLocation as Record<string, Record<string, unknown>>).address).addressCountry = "CA"; }, /addressCountry is not the row's country/],
    "no place at all": [(ld) => { delete ld.jobLocation; }, /required jobLocation missing/],
  };
  for (const [name, [f, re]] of Object.entries(cases)) {
    it(`fails ${name}`, () => {
      const got = mutate(f);
      expect(got.some((p) => re.test(p)), got.join(" | ")).toBe(true);
    });
  }

  it("fails markup on a posting its employer's feed no longer serves, or past its window", () => {
    const gone = problems(base, { ...r, missingSince: "2026-12-29T00:00:00Z" });
    expect(gone).toContain("markup on a posting its employer's feed no longer serves");
    expect(gone.some((p) => /runs past the row's own end \(2026-12-29/.test(p))).toBe(true);
    const old = problems(base, { ...r, postedAt: "2026-11-01T00:00:00Z" });
    expect(old.some((p) => /datePosted "2026-12-20" is not the row's own posted day \(2026-11-01\)/.test(p))).toBe(true);
  });

  it("the raw-row half catches what a shared helper could get wrong, with no helper of the producer's", () => {
    // A window that forgot the employer's own end date.
    const ended = { ...r, employerValidThrough: "2027-01-02" };
    expect(rawRowProblems(base, ended, DESC, NOW).some((p) => /runs past the row's own end \(2027-01-02/.test(p))).toBe(true);
    // A type guessed from the description, not stated and not in the title.
    expect(rawRowProblems({ ...base, employmentType: "PART_TIME" }, r, DESC, NOW).join(" ")).toMatch(/neither the stated type nor a word in the employer's title/);
    // Text that is not the employer's.
    expect(rawRowProblems({ ...base, description: `${base.description} Apply today through Resume Booster for the best pay in town now` }, r, DESC, NOW).join(" ")).toMatch(/not the employer's/);
    // TELECOMMUTE on a remote row with no vendor flag.
    const labelRemote = { ...r, workMode: "remote", location: "Remote - US" };
    expect(rawRowProblems({ ...base, jobLocationType: "TELECOMMUTE" }, labelRemote, DESC, NOW).join(" ")).toMatch(/did not flag remote/);
    expect(rawRowProblems(base, r, DESC, NOW)).toEqual([]);
  });
});

describe("a closed or expired posting has no markup to carry", () => {
  it("a posting the employer's feed dropped, one past its window, or one with no employer date: no shape", () => {
    expect(shape(row({ missingSince: "2026-12-29T00:00:00Z" }))).toBeNull();
    expect(shape(row({ postedAt: "2026-11-15T00:00:00Z" }))).toBeNull();
    expect(shape(row({ postedAt: null }))).toBeNull();
    expect(shape(row({ employerValidThrough: "2026-12-29" }))).toBeNull();
  });

  it("the readiness pass counts only live pages it would mark up, and writes no page", () => {
    // The bake reads the wall clock, so these rows are dated from it.
    const postedAt = new Date(Date.now() - 5 * 86_400_000).toISOString();
    const entries = [
      { r: row({ postedAt }), unread: false },
      { r: row({ postedAt, id: "greenhouse:acmehealth:4012346", employmentType: "full_time" }), unread: false },
      { r: row({ postedAt, id: "workday:acme~wd5~Careers:JR9", token: "acme~wd5~Careers", source: "workday", location: "USA - CO - Denver" }), unread: true },
      { r: row({ postedAt, id: "greenhouse:acmehealth:4012347", agency: true }), unread: false },
    ].map(({ r, unread }) => ({ page: withUnreadWithheld(bakePostingPage(r, DESC, { D, SITE, carried: true }), unread), description: DESC, unread }));
    const rd = postingMarkupReadiness(entries, { D, SITE });
    expect(rd.live).toBe(3);
    // The unread Workday page is withheld on either side of the switch.
    expect(rd.wouldMark).toBe(2);
    expect(rd.withheld.unread).toBe(1);
    expect(rd.coverage.title).toBe(rd.wouldMark);
    expect(rd.coverage.employmentType).toBe(1);
    expect(rd.coverage.baseSalary ?? 0).toBe(0);
    expect(rd.problems).toEqual([]);
    expect(postingMarkupReadinessLine(rd, JOB_POSTING_MARKUP)).toMatch(/would carry JobPosting with the switch on/);
    // Readiness reads `shape`; while the switch is off the page's own markup stays null.
    if (!JOB_POSTING_MARKUP) for (const e of entries) expect(e.page.ld).toBeNull();
  });
});

describe("the served guard reads a page's markup against the page", () => {
  const page = (body: string, robots = "index, follow") => `<html><head><meta name="robots" content="${robots}"></head><body>${body}</body></html>`;
  const ld = shape(row())!;
  const posted = `<p>Acme Health — Columbus, OH</p><p>Posted 2026-12-20, as stated by the employer. We found no pay figure.</p>`;

  it("passes the producer's own shape on a page that prints its date", () => {
    expect(jobPostingShapeProblems(ld)).toEqual([]);
    expect(servedJobPostingProblems(ld, page(posted))).toEqual([]);
  });

  it("fails a date the page does not print, a noindex page, a closed page, and TELECOMMUTE the page does not say", () => {
    expect(servedJobPostingProblems({ ...ld, datePosted: "2026-12-10" }, page(posted)).join(" ")).toMatch(/earlier than the date the page prints/);
    expect(servedJobPostingProblems(ld, page(posted, "noindex, follow")).join(" ")).toMatch(/noindex/);
    expect(servedJobPostingProblems(ld, page(`<h1>This posting is no longer listed</h1>${posted}`)).join(" ")).toMatch(/closed or retired/);
    const tele = { ...ld, jobLocationType: "TELECOMMUTE", applicantLocationRequirements: { "@type": "Country", name: "US" } };
    expect(servedJobPostingProblems(tele, page(posted)).join(" ")).toMatch(/does not say Remote/);
  });

  it("finds a JobPosting inside an @graph too", () => {
    const html = `<script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@graph": [{ "@type": "WebSite" }, ld] })}</script>`;
    expect(jobPostingsIn(html)).toHaveLength(1);
  });
});

// THE BUILT OUTPUT. Every .html file under dist/ is read: with the switch off
// no page serves a JobPosting (the STOP rule, provably honoured); with it on,
// only posting pages serve one, each passing the served guard.
const ROOT = resolve(__dirname, "../..");
const DIST = resolve(ROOT, "dist");
const htmlFiles = (dir: string): string[] => {
  const out: string[] = [];
  const walk = (d: string) => {
    for (const e of readdirSync(d)) {
      const p = join(d, e);
      const st = statSync(p);
      if (st.isDirectory()) walk(p);
      else if (e.endsWith(".html")) out.push(p);
    }
  };
  if (existsSync(dir)) walk(dir);
  return out;
};

// dist/ was built with the switch AS COMMITTED, not the one src/test/setup.ts
// mocks on for every test, so it is read from the file as section 98-r2 reads it.
const COMMITTED = /^export const JOB_POSTING_MARKUP = (true|false);$/m.exec(readFileSync(join(ROOT, "src/config/seo-switches.ts"), "utf8"))?.[1] === "true";

describe.skipIf(skipWithoutDist(existsSync(join(DIST, "index.html"))))("the built pages (dist guard)", () => {
  const files = htmlFiles(DIST);

  it(COMMITTED ? "every served JobPosting is on a live posting page and passes the served guard" : "with the switch off, no built page serves a JobPosting", () => {
    const wrong: string[] = [];
    let served = 0;
    for (const f of files) {
      const html = readFileSync(f, "utf8");
      const found = jobPostingsIn(html);
      const rel = f.slice(DIST.length);
      if (!COMMITTED) {
        if (found.length) wrong.push(`${rel}: JobPosting while the switch is off`);
        if (jsonLdBlocks(html).includes("unparsable")) wrong.push(`${rel}: a JSON-LD block that does not parse (it could hide a JobPosting)`);
        continue;
      }
      if (found.length && !rel.startsWith("/jobs/posting/")) wrong.push(`${rel}: JobPosting off a posting page`);
      if (found.length > 1) wrong.push(`${rel}: ${found.length} JobPosting blocks`);
      for (const ld of found) {
        served++;
        const p = servedJobPostingProblems(ld, html);
        if (p.length) wrong.push(`${rel}: ${p.join("; ")}`);
      }
    }
    expect(wrong.slice(0, 20), `${wrong.length} page(s)`).toEqual([]);
    if (COMMITTED) expect(served).toBeGreaterThan(0);
  });
});
