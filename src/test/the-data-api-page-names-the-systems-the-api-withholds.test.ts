// @vitest-environment node
/**
 * THE DATA API PAGE NAMES THE SYSTEMS THE API WITHHOLDS (debug round 2026-12-20).
 *
 * The federal feed left the API's withheld list on 2026-11-19, and /data-api
 * went on telling developers that source=usajobs answers 451 and that no
 * endpoint returns a federal row. The page's sentence is read against the
 * API's own list, so it moves when the list does.
 */
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const API = readFileSync("supabase/functions/public-api/index.ts", "utf8");
const PAGE = readFileSync("src/pages/DataApi.tsx", "utf8");

it("the refusal note names exactly the withheld systems", () => {
  const withheld = [...API.match(/const NO_REDISTRIBUTION_SOURCES = \[([^\]]*)\]/)![1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  expect(withheld.length).toBeGreaterThan(0);
  const note = PAGE.split("\n").find((l) => /refused rather than filtered/.test(l)) ?? "";
  for (const s of withheld) expect(note.toLowerCase()).toContain(s);
  if (withheld.length === 1) expect(note).toMatch(/One hiring system/);
  expect(/federal|usajobs/i.test(note)).toBe(withheld.includes("usajobs"));
});

it("federal announcements are described as served behind the who-may-apply gate", () => {
  expect(API).toMatch(/\.or\(FEDERAL_GATE_OR\)/);
  expect(PAGE).toMatch(/source=usajobs\) are served once the agency's own statement of who may apply is stored/);
});
