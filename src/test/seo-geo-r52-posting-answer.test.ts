/**
 * SEO + GEO ROUND 52: A POSTING PAGE OPENS ON WHERE THE POSTING STANDS.
 *
 * Round 51 (seo-geo-0101/r51.md section 3, item 2): the React posting page
 * says whether the employer's feed still serves the role, its work mode and
 * its hiring system; the baked page a crawler reads said none of it in one
 * place. postingAnswer (src/lib/answers/posting-answer.ts) builds those
 * sentences for both runtimes.
 */
import { describe, expect, it } from "vitest";
import { ENGLISH_RENDER, renderAnswer } from "@/lib/answers/company-answer";
import { postingAnswer } from "@/lib/answers/posting-answer";

const say = (input: Parameters<typeof postingAnswer>[0]) => renderAnswer(postingAnswer(input), ENGLISH_RENDER);

describe("the posting page's opening answer", () => {
  it("an open posting: the build's read, its mode, its system and the employer's count, each dated", () => {
    expect(say({ builtOn: "2027-01-01", read: "open", workMode: "hybrid", system: "Greenhouse", employerOpen: 312, employerCountedOn: "2027-01-01" })).toBe(
      "Open on the employer's own hiring system when this page was built, 1 Jan 2027. "
      + "Work mode, as the board read it from the posting: hybrid. "
      + "Listed on Greenhouse, the employer's own hiring system; the application happens there. "
      + "The board lists 312 open roles at this employer, counted 1 Jan 2027.",
    );
  });

  it("a posting the feed stopped serving says so first, with its day, and nothing that reads as open", () => {
    const text = say({ builtOn: "2027-01-01", read: "open", missingSince: "2026-12-29T04:00:00Z", workMode: "onsite", system: "Workday", employerOpen: 50, employerCountedOn: "2027-01-01" });
    expect(text.startsWith("No longer listed: the employer's feed stopped serving this posting on 29 Dec 2026.")).toBe(true);
    expect(text).not.toMatch(/Open on|application happens there|open roles at this employer/);
  });

  it("the strongest dated read wins: the build's open read, then the board's feed read, then the build's check", () => {
    expect(say({ builtOn: "2027-01-01", recheckedAt: "2026-12-31T22:00:00Z" })).toBe("The board last read this posting in the employer's feed on 31 Dec 2026.");
    expect(say({ builtOn: "2027-01-01" })).toBe("Checked against the board when this page was built, 1 Jan 2027.");
    expect(say({ recheckedAt: null })).toBe("");
  });

  it("remote only where the page may say it (SEO-003); an unknown mode says nothing", () => {
    expect(say({ builtOn: "2027-01-01", workMode: "remote", remoteShown: false })).not.toMatch(/Work mode/);
    expect(say({ builtOn: "2027-01-01", workMode: "remote", remoteShown: true })).toMatch(/Work mode, as the board read it from the posting: remote\./);
    expect(say({ builtOn: "2027-01-01", workMode: "unknown" })).not.toMatch(/Work mode/);
  });

  it("an employer with this one role, or a count with no day, prints no count", () => {
    expect(say({ builtOn: "2027-01-01", employerOpen: 1, employerCountedOn: "2027-01-01" })).not.toMatch(/open roles at this employer/);
    expect(say({ builtOn: "2027-01-01", employerOpen: 40, employerCountedOn: null })).not.toMatch(/open roles at this employer/);
  });

  it("no 'the employer's own hiring system' for an agency's posting, the federal listing site or a career-site platform", () => {
    expect(say({ builtOn: "2027-01-01", system: "Workday", agency: true })).not.toMatch(/Listed on/);
    expect(say({ builtOn: "2027-01-01", system: "USAJOBS", source: "usajobs" })).not.toMatch(/Listed on/);
    expect(say({ builtOn: "2027-01-01", system: "AppVault", source: "appvault" })).not.toMatch(/Listed on/);
    expect(say({ builtOn: "2027-01-01", system: "Workday", source: "workday", agency: false })).toMatch(/Listed on Workday/);
  });

  it("a relative age never reaches a baked page", () => {
    expect(say({ builtOn: "2027-01-01", recheckedAt: "2026-12-31T22:00:00Z", workMode: "hybrid" })).not.toMatch(/\bago\b/);
  });
});
