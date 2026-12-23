// @vitest-environment node
// The experience filter offered "Asks 1 yrs or fewer" (live, 2026-12-20).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { codeOf } from "./helpers/strip-comments";

const JOBS = codeOf(readFileSync("src/pages/Jobs.tsx", "utf8"));

describe("the years filter", () => {
  it("one year is singular wherever the filter names it", () => {
    expect(JOBS.match(/=== 1 \? t\("boardUi\.maxYearsOne"/g)).toHaveLength(2);
    expect(JOBS.match(/t\("jobsPage\.maxYearsOption"/g)).toHaveLength(2);
  });
});
