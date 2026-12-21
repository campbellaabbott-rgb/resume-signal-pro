// @vitest-environment node
// "Email me" on an empty search said only "Search saved" (2026-12-20).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { codeOf } from "./helpers/strip-comments";

const JOBS = codeOf(readFileSync("src/pages/Jobs.tsx", "utf8"));

describe("the saved-search message", () => {
  it("a search saved with its alert says the email is on, and a plain save does not", () => {
    expect(JOBS).toMatch(/alert \? t\("boardUi\.savedAlertOn",[^)]*\) : ""/);
  });
});
