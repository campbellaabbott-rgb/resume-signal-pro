/**
 * A LANDING PAGE DATES A ROW AS THE CARD DOES (full debug D2, 2026-12-31).
 *
 * Live 2026-12-31: /jobs/entry-level/washington-dc and the city pages printed
 * "posted 2026-12-30" beside USAJOBS and Paylocity rows, and the baked Breezy
 * posting page said "Posted 2026-12-11, as stated by the employer". Those
 * systems move their date when a posting is edited or reposted, so the board's
 * card prints no age for them and its pane hedges the day. A vendor's
 * "tomorrow" was also printed as a future day beside markup that clamps it.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { REDATING_SOURCES as AGE_LIST } from "@/lib/listing/age";
import { REDATING_SOURCES, rowPostedOn } from "@/lib/listing/redating";
import { postingPageDescription, postingPostedSentence, type PostingRow } from "@/components/jobs/posting-page";
import { fieldCityReadFrom } from "@/data/field-city-landers";

const NOW = new Date("2026-12-31T12:00:00Z");
const ROOT = resolve(__dirname, "../../..");

describe("the row's posted day on the city, town, hub and field x city pages", () => {
  it("is the stated day for a system that keeps its dates", () => {
    expect(rowPostedOn({ id: "greenhouse:acme:1", source: "greenhouse", postedAt: "2026-12-29T08:00:00Z" }, NOW)).toBe("2026-12-29");
  });
  it("is today for a date after today", () => {
    expect(rowPostedOn({ id: "workday:acme~wd5~X:R1", source: "workday", postedAt: "2027-01-01" }, NOW)).toBe("2026-12-31");
  });
  it("is nothing for every system that moves its date, read from the row's source or its id", () => {
    for (const s of REDATING_SOURCES) {
      expect(rowPostedOn({ id: `${s}:t:1`, source: s, postedAt: "2026-12-30" }, NOW), s).toBeNull();
      expect(rowPostedOn({ id: `${s}:t:1`, postedAt: "2026-12-30" }, NOW), `${s} by id`).toBeNull();
    }
  });
  it("is one list, the card's", () => {
    expect([...AGE_LIST]).toEqual([...REDATING_SOURCES]);
  });
  it("reaches the field x city page's rows", () => {
    const body = {
      total: 2,
      jobs: [
        { id: "usajobs:usajobs:898319300", source: "usajobs", title: "Practical Nurse", company: "VA", location: "Albany, NY", postedAt: "2026-12-30" },
        { id: "greenhouse:acme:1", source: "greenhouse", title: "Nurse", company: "Acme", location: "Albany, NY", postedAt: "2026-12-29" },
      ],
    };
    const read = fieldCityReadFrom(200, body, "Albany");
    expect(read?.rows.map((r) => r.postedOn)).toEqual([null, "2026-12-29"]);
  });
  it("is read by every landing-page reader, none of which slices the raw date any more", () => {
    for (const f of ["src/data/city-pages.ts", "src/data/field-city-landers.ts", "src/data/demand-hubs.ts"]) {
      const src = readFileSync(resolve(ROOT, f), "utf8");
      expect(src, f).toContain("postedOn: rowPostedOn(r)");
      expect(src, f).not.toMatch(/postedOn:\s*dayOf\(/);
    }
  });
});

describe("the baked posting page's posted sentence and its snippet", () => {
  const row = (over: Partial<PostingRow>): PostingRow => ({
    id: "breezy:kimmel-associates:3682ab4811ed-department-manager-safety",
    source: "breezy",
    token: "kimmel-associates",
    company: "Kimmel & Associates",
    title: "Department Manager-Safety",
    location: "Appleton, WI",
    postedAt: "2026-12-11",
    applyUrl: "https://kimmel.breezy.hr/p/3682ab4811ed",
    ...over,
  } as PostingRow);

  it("hedges a date a system moves, in the pane's words", () => {
    const s = postingPostedSentence(row({}), NOW);
    expect(s).toBe("Feed date 2026-12-11; this hiring system can move this date when a posting is edited, so it may be older.");
    expect(s).not.toMatch(/as stated by the employer/);
  });
  it("states the employer's day for a system that keeps it, clamped to today", () => {
    expect(postingPostedSentence(row({ id: "workday:t~wd5~X:R1", source: "workday" }), NOW)).toBe("Posted 2026-12-11, as stated by the employer.");
    expect(postingPostedSentence(row({ id: "workday:t~wd5~X:R1", source: "workday", postedAt: "2027-01-01" }), NOW)).toBe("Posted 2026-12-31, as stated by the employer.");
  });
  it("puts no posting day in the snippet of a system that moves it", () => {
    expect(postingPageDescription(row({}))).not.toMatch(/Posted \d/);
    expect(postingPageDescription(row({ id: "workday:t~wd5~X:R1", source: "workday" }))).toContain("Posted 2026-12-11, as stated by the employer.");
  });
  it("is the sentence the bake prints, and the readers of baked pages still find its day", () => {
    const bake = readFileSync(resolve(ROOT, "scripts/prerender-seo.mjs"), "utf8");
    expect(bake).toContain("D.postingPostedSentence(job,");
    expect(bake).not.toContain("<p>Posted ${esc(String(job.postedAt)");
    const hedged = `<p>${postingPostedSentence(row({}), NOW)} We found no pay figure.</p>`;
    for (const f of ["scripts/google-for-jobs-clean-days.mjs", "scripts/verify-deploy.d/98zzz-seo-1118-bake.sh"]) {
      expect(readFileSync(resolve(ROOT, f), "utf8"), f).toContain("|Feed date (\\d{4}-\\d{2}-\\d{2});/");
    }
    const said = /Posted (\d{4}-\d{2}-\d{2}), as stated by the employer|Feed date (\d{4}-\d{2}-\d{2});/.exec(hedged);
    expect(said?.[1] ?? said?.[2]).toBe("2026-12-11");
  });
});
