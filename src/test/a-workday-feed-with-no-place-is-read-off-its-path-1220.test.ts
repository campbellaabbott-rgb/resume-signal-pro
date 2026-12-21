// @vitest-environment node
/**
 * A WORKDAY FEED THAT STATES NO PLACE (job-board .114, 2026-12-20). Corewell
 * Health's list items carry bulletFields, externalPath and title and nothing
 * else, so its Royal Oak and Dearborn jobs were stored with a blank place and
 * no city search found them. The path names the town.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { normalizeWorkday, workdayPathPlace } from "../../supabase/functions/job-board/normalize";
import { codeOf } from "./helpers/strip-comments";

const TOKEN = "spectrumhealth~wd5~CorewellHealthCareers";
const read = (externalPath: string, locationsText?: string) =>
  normalizeWorkday([{ title: "Cook", externalPath, ...(locationsText === undefined ? {} : { locationsText }) }], "Corewell Health", TOKEN)[0];

describe("a blank feed place", () => {
  it("is read off the path when that segment is a town and its state", () => {
    expect(read("/job/Royal-Oak-MI/Cook_R237181")).toMatchObject({ location: "Royal Oak, MI", country: "US", placeFromPath: true });
    expect(workdayPathPlace("/job/Grosse-Pointe-MI/RN-Med-Surg_R236515")).toBe("Grosse Pointe, MI");
    expect(workdayPathPlace("/job/McLean-VA/Analyst_R1")).toBe("McLean, VA");
    expect(workdayPathPlace("/job/Fond-du-Lac-WI/Nurse_R1")).toBe("Fond du Lac, WI");
  });
  it("stays blank when the path names no town we can trust", () => {
    for (const p of [
      "/job/Project-Manager_RQ234178",
      "/job/Atlanta/Retail-Store-Team-Leader--Dunwoody-GA_0000041116",
      "/job/Remote-MI/Cook_R1",
      "/job/West-Campus-MI/Cook_R1",
      "/job/Beaumont-Hospital-Troy-MI/Cook_R1",
      "/job/Multiple-Locations-OH/Cook_R1",
      "/job/Dearborn-XX/Cook_R1",
      "",
    ]) expect(workdayPathPlace(p), p).toBeNull();
    expect(read("/job/Project-Manager_RQ234178").location).toBe("");
  });
  it("never replaces a place the feed states", () => {
    const j = read("/job/Royal-Oak-MI/Cook_R237181", "Troy, MI");
    expect(j.location).toBe("Troy, MI");
    expect(j).not.toHaveProperty("placeFromPath");
    expect(read("/job/Royal-Oak-MI/Cook_R237181", "2 Locations").location).toBe("2 Locations");
  });
});

describe("the stored row", () => {
  it("keeps a place it already has, and the fill is not logged as the employer's edit", () => {
    const code = codeOf(readFileSync("supabase/functions/job-board/index.ts", "utf8"));
    expect(code).toMatch(/if \(j\.placeFromPath\) pathPlaced\.add\(j\.id\);/);
    const loop = code.slice(code.indexOf("for (const [id, row] of rowsById)"));
    const guard = loop.indexOf("pathPlaced.has(id) && !isPlacelessLocation(prev.location");
    expect(guard).toBeGreaterThan(-1);
    expect(guard, "the guard runs before the location is compared").toBeLessThan(loop.indexOf('put("location"'));
    expect(loop).toMatch(/if \(field === "location" && pathPlaced\.has\(id\)\) return;/);
  });
});
