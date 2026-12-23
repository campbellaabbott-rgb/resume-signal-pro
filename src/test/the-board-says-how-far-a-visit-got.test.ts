// @vitest-environment node
/**
 * THE BOARD SAYS HOW FAR A VISIT GOT (owner, 2026-12-08: "understand our users
 * better"; behaviour plan step 1, ~/.config/resumebooster/behaviour-2026-12-08).
 *
 * One milestone on the board: fit_on, when the board ranks by the reader's
 * résumé, with fromDrop saying whether a résumé was dropped on the board in
 * this tab first. Searches, their result counts and the postings a search led
 * to are already recorded by the server, so they are not sent twice; the rest
 * of the plan's milestones wait for step 2's budget. Held here: fit_on fires
 * from the fit ranking, carries only a boolean, fits the writer's word rule;
 * the drop sets the flag and sends nothing itself, nor the file's name.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const SRC = readFileSync("src/pages/Jobs.tsx", "utf8");

describe("fit_on", () => {
  it("fires once, from the fit ranking, with only fromDrop", () => {
    expect(SRC.split('trackBoard("fit_on"').length - 1).toBe(1);
    expect(SRC).toMatch(/if \(fitRanking\) trackBoard\("fit_on", \{ fromDrop: resumeDroppedRef\.current \}\);[\s\S]{0,120}\}, \[fitRanking\]\);/);
    expect("fit_on").toMatch(/^[a-z][a-z0-9_]{0,29}$/);
  });

  it("a dropped résumé sets the flag first and sends nothing of the file", () => {
    const start = SRC.indexOf("const handleBoardResumeFile");
    expect(SRC.slice(start, start + 200)).toMatch(/if \(parsingResume\) return;\s*resumeDroppedRef\.current = true;/);
    expect(SRC).not.toMatch(/trackBoard\("resume_drop"/);
  });

  it("searches and opens are not sent twice from the browser", () => {
    for (const m of ["search_run", "posting_open", "zero_results_seen", "board_view"]) expect(SRC, m).not.toContain(`trackBoard("${m}"`);
  });
});
