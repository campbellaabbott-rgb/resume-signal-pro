// @vitest-environment node
/**
 * A FEDERAL POSTING KEEPS WHO MAY APPLY (board .104, WHO-MAY-APPLY; n1608; OD16 serves it).
 *
 * Not every USAJOBS announcement takes the public: some take only current federal staff, some only Guard
 * members, and an announcement often comes as two consecutive-id twins, one public and one internal. The
 * agency says which in UserArea.Details: WhoMayApply {Name, Code} and HiringPath (codes such as "public" and
 * "fed-internal-search"). The reader downloaded both on every read and stored neither. Now the normaliser
 * reads them as stated, the ingest writes them on insert and patches a stored row whose statement changed,
 * and READER_VERSION's usajobs entry re-seeds the federal board so every row the walk reaches learns them.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { normalizeUsajobs, usajobsWhoMayApply } from "../../supabase/functions/job-board/normalize";
import { codeOf } from "./helpers/strip-comments";
import { compile, constSource } from "./helpers/lift-index";

const ROOT = resolve(__dirname, "../..");
const CODE = codeOf(readFileSync(resolve(ROOT, "supabase/functions/job-board/index.ts"), "utf8"));

const item = (details: Record<string, unknown>, id = "850001") => ({
  MatchedObjectId: id,
  MatchedObjectDescriptor: {
    PositionID: `VA-26-${id}`,
    PositionTitle: "Registered Nurse",
    PositionURI: `https://www.usajobs.gov/job/${id}`,
    ApplyURI: [`https://www.usajobs.gov/job/${id}`],
    PositionLocation: [{ LocationName: "Denver, Colorado", CountryCode: "United States" }],
    OrganizationName: "Veterans Health Administration",
    PublicationStartDate: "2026-11-10T00:00:00Z",
    UserArea: { Details: { JobSummary: "Provides nursing care.", ...details } },
  },
});
const read = (details: Record<string, unknown>) => normalizeUsajobs([item(details) as never], "USAJOBS", "usajobs")[0];

describe("the normaliser reads who may apply as the agency states it", () => {
  it("WhoMayApply's name and the hiring paths, lowercased and once each", () => {
    const j = read({ WhoMayApply: { Name: "United States  Citizens", Code: "15317" }, HiringPath: ["public", "VET", "public"] });
    expect([j.whoMayApply, j.hiringPaths]).toEqual(["United States Citizens", ["public", "vet"]]);
  });

  it("an internal twin says so: current federal staff on the internal path", () => {
    const j = read({ WhoMayApply: { Name: "Current federal employees of this agency", Code: "15318" }, HiringPath: ["fed-internal-search"] });
    expect([j.whoMayApply, j.hiringPaths]).toEqual(["Current federal employees of this agency", ["fed-internal-search"]]);
  });

  it("a bare string and a single path are read too", () => {
    expect(usajobsWhoMayApply({ WhoMayApply: "Status candidates", HiringPath: "Fed-Transition" })).toEqual({ whoMayApply: "Status candidates", hiringPaths: ["fed-transition"] });
  });

  it("silence is null, never a guess", () => {
    const j = read({});
    expect([j.whoMayApply, j.hiringPaths]).toEqual([null, null]);
    expect(usajobsWhoMayApply({ WhoMayApply: { Name: "  " }, HiringPath: [] })).toEqual({ whoMayApply: null, hiringPaths: null });
  });
});

describe("the ingest stores it", () => {
  it("a new federal row is written with both columns, named as the migration names them", () => {
    expect(CODE).toMatch(/\.\.\.\(j\.whoMayApply \? \{ who_may_apply: j\.whoMayApply \} : \{\}\)/);
    expect(CODE).toMatch(/\.\.\.\(j\.hiringPaths\?\.length \? \{ hiring_paths: j\.hiringPaths \} : \{\}\)/);
    const mig = readFileSync(resolve(ROOT, "supabase/migrations/20261119110000_a_federal_posting_keeps_who_may_apply.sql"), "utf8");
    expect(mig).toMatch(/ADD COLUMN IF NOT EXISTS who_may_apply text;/);
    expect(mig).toMatch(/ADD COLUMN IF NOT EXISTS hiring_paths text\[\];/);
  });

  it("a stored federal row is read back with them, and a change lands by its own grouped update", () => {
    expect(CODE).toMatch(/let whoCol = s\.source === "usajobs" \? ",who_may_apply,hiring_paths" : "";/);
    expect(CODE).toMatch(/\.select\(`id,lap_epoch,[^`]*\$\{closesCol\}\$\{whoCol\}`\)/);
    expect(CODE, "patched by id groups, since the corrections RPC drops keys it was never taught").toMatch(
      /\.from\("job_board_postings"\)\.update\(\{ who_may_apply, hiring_paths \}\)\.in\("id", ids\.slice\(i, i \+ 200\)\)/);
  });

  it("before the migration lands, the row is still stored: the insert and the read each drop the two columns on their error", () => {
    expect(CODE).toMatch(/if \(\/who_may_apply\|hiring_paths\/\.test\(error\?\.message \?\? ""\)\) \{/);
    expect(CODE).toMatch(/if \(whoCol && \/who_may_apply\|hiring_paths\/\.test\(res\.error\?\.message \?\? ""\)\) \{ whoCol = ""; from -= 1000; continue; \}/);
  });

  it("the federal reader's version moved, so the next deploy re-seeds the federal board", async () => {
    const rv = await compile(constSource("READER_VERSION"), "return READER_VERSION;")({}) as Record<string, number>;
    expect(rv.usajobs ?? 0).toBeGreaterThanOrEqual(1);
  });
});
