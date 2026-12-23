/**
 * ONE PLACE RULE AND ONE REACH RULE FOR EVERY RÉSUMÉ SEARCH (account round 4,
 * 2026-12-19).
 *
 * The board's résumé search (pages/Jobs.tsx retrieveForResume) filled the
 * location with the résumé's STATE and sank only seniorityOff titles, while
 * Jobs for you and the scan card search the city first and sink entry and
 * I/II titles for six-year résumés. lib/card-place now holds both rules as
 * pure functions (resumeSearchPlace, reachCompare) so the board can apply
 * them without importing the account's network pipeline. Read on the five
 * real résumés: fit-terms answered by this branch's job-fit code.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { resumeYears } from "../../../supabase/functions/_shared/fit-score";
import { placeSearch, readResumePlace } from "../../../supabase/functions/job-fit/resume-place";
import { cardPlaceFrom, outOfReach, reachCompare, resumeSearchPlace, THIN_POOL } from "@/lib/card-place";

const FX = path.resolve(__dirname, "../fixtures/account-tools-usefulness-2026-12-19");
const resumes: Record<string, string> = JSON.parse(fs.readFileSync(path.join(FX, "resumes.json"), "utf8"));
const responses: Record<string, { status: number; data: { jobs?: Array<{ title: string }> } }> = JSON.parse(fs.readFileSync(path.join(FX, "responses.json"), "utf8"));

const placeFor = (persona: string) => {
  const raw = readResumePlace(resumes[persona]);
  return resumeSearchPlace(cardPlaceFrom(placeSearch(raw)), raw);
};

describe("where the résumé's search starts", () => {
  it("a city résumé starts at its city and widens to its state; a remote one starts remote in its country", () => {
    expect(placeFor("nurse")).toEqual({
      first: { kind: "near", label: "Columbus, OH", filter: { location: "Columbus, OH", country: "US" } },
      stateNext: { label: "Ohio", filter: { location: "Ohio", country: "US" } },
    });
    expect(placeFor("warehouse")?.first.label).toBe("Dallas, TX");
    expect(placeFor("warehouse")?.stateNext?.label).toBe("Texas");
    expect(placeFor("accountant")?.first.filter).toEqual({ location: "Chicago, IL", country: "US" });
    expect(placeFor("marketing")?.first.label).toBe("Austin, TX");
    const eng = placeFor("engineer");
    expect(eng?.first).toMatchObject({ kind: "remote", filter: { workMode: "remote", country: "US" } });
    expect(eng?.stateNext).toBeNull();
  });

  it("no place is no place, and the widening floor is the cards' ten", () => {
    expect(resumeSearchPlace(null, { city: "Columbus", state: "OH", country: "US" })).toBeNull();
    expect(THIN_POOL).toBe(10);
  });
});

describe("the reach order, on the engineer's real board answer", () => {
  it("a nine-year engineer's I, II and early-career titles sit below every title in reach, never removed", () => {
    const titles = new Set<string>();
    for (const r of Object.values(responses)) for (const j of r.data?.jobs ?? []) if (/software engineer/i.test(j.title)) titles.add(j.title);
    const rows = [...titles].slice(0, 40).map((title, i) => ({ title, fit: 30 + ((i * 7) % 40) }));
    const years = resumeYears(resumes.engineer);
    expect(years).toBeGreaterThanOrEqual(6);
    const ordered = [...rows].sort(reachCompare(years, "Software Engineer"));
    expect(ordered).toHaveLength(rows.length);
    const off = ordered.map((r) => outOfReach(r.title, years, "Software Engineer"));
    // Every in-reach title first, then every out-of-reach one: one switch, never back.
    expect(off.slice(off.indexOf(true)).every(Boolean), ordered.map((r) => r.title).join(" | ")).toBe(true);
    const sunk = ordered.filter((_, i) => off[i]).map((r) => r.title);
    expect(sunk.length).toBeGreaterThan(0);
    for (const t of sunk) expect(t, t).toMatch(/early[- ]career|\bI{1,2}\b|intern|new grad|junior|entry|mid[- ]level|associate|\b[12]\b/i);
  });

  it("a shift lead's own \"lead\" is the role, and an unscored row sorts last of its kind", () => {
    const cmp = reachCompare(7, "Shift Lead");
    const out = [{ title: "Warehouse Shift Lead", fit: null }, { title: "Warehouse Shift Lead", fit: 20 }, { title: "Warehouse Associate I", fit: 90 }].sort(cmp);
    expect(out.map((r) => r.fit)).toEqual([20, null, 90]);
  });
});
