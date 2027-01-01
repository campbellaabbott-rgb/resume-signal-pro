import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * A DEPLOY COMMITTED THE FUNCTION BACK WITH EVERY COMMENT REMOVED.
 *
 * 2026-09-01: a deploy pipeline wrote job-board/index.ts back to the repo
 * stripped of comments and blank lines — 13,208 lines became 6,720, and 6,270
 * lines of recorded reasoning went with them. Nothing was wrong with the
 * deployed code: both files carry exactly 6,349 lines of it, byte-identical
 * once trailing comments are removed, and the live board never faltered.
 *
 * What broke was the guard system. This codebase deliberately writes its
 * contracts into the source and pins them from tests — a rule that lives only
 * in someone's head is a rule that fails the day they are not looking — so
 * removing the prose removed the contracts. The stripped file failed 27 tests
 * across 12 files, none of which said anything about comments; they said
 * things like "the inherited location contract is no longer stated".
 *
 * This test exists to convert that into one legible failure. If it goes red
 * alongside a scattering of contract guards, the cause is almost certainly a
 * tool that rewrote the file rather than a person who edited it — check the
 * comment count before debugging anything else, and restore from the last
 * commit that has them.
 *
 * The threshold is deliberately far below the real figure. It is a
 * catastrophe detector, not a style rule: nobody should have to think about it
 * while deleting a paragraph that stopped being true.
 */
const FN = readFileSync(
  resolve(__dirname, "../../supabase/functions/job-board/index.ts"),
  "utf8",
);

// SECOND OCCURRENCE, 2026-09-01, and wider: the next deploy stripped 22 files
// rather than one — search-routing.ts lost all 281 of its comment lines,
// vendor-canary.ts all 52, and index.ts again. Code was byte-identical in
// every file (verified line-by-line: zero code lines differed across six of
// them), so nothing shipped broken; what vanished was the reasoning the guard
// suite pins. One file was never the boundary, so the guard now watches the
// whole serving module rather than the one file that happened to be hit first.
const MODULE_FILES = ["search-routing.ts", "vendor-canary.ts", "search-alias.ts", "normalize.ts"] as const;

describe("a deploy that strips the reasoning", () => {
  it("keeps the reasoning across the whole serving module, not just one file", () => {
    for (const f of MODULE_FILES) {
      const src = readFileSync(resolve(__dirname, `../../supabase/functions/job-board/${f}`), "utf8");
      const comments = src.split("\n").filter((l) => /^\s*(\/\/|\/\*|\*)/.test(l)).length;
      expect(
        comments,
        `${f} carries ${comments} comment lines. A deploy that rewrites this directory ` +
          `without them takes the pinned contracts with it — restore from the last commit that has them.`,
      ).toBeGreaterThan(20);
    }
  });

  it("keeps the recorded reasoning in the serving function", () => {
    const commentLines = FN.split("\n").filter((l) => /^\s*(\/\/|\/\*|\*)/.test(l)).length;
    expect(
      commentLines,
      `job-board/index.ts carries ${commentLines} comment lines. A tool that rewrites ` +
        `this file without them takes the contracts the guard suite pins with it — ` +
        `restore from the last commit that has them rather than re-deriving the rules.`,
    ).toBeGreaterThan(1_500);
  });

  it("keeps the reasoning the size trim moved out, one resolvable note per pointer", () => {
    // 2026-12-12: the upload-cap trim (scripts/trim-job-board-comments.mjs)
    // moves long comments to docs/job-board-index-notes.md and leaves a
    // "Rationale:" pointer behind. That is a move, not a strip: every pointer
    // must land on a note heading, and the moved prose must still be there.
    const NOTES = readFileSync(resolve(__dirname, "../../docs/job-board-index-notes.md"), "utf8");
    const heads = new Set([...NOTES.matchAll(/^## (n\d+)-/gm)].map((m) => m[1]));
    const ptrs = [...FN.matchAll(/Rationale: docs\/job-board-index-notes\.md#(n\d+)/g)].map((m) => m[1]);
    expect(ptrs.length, "the trim leaves a pointer for each moved comment").toBeGreaterThan(900);
    const dangling = ptrs.filter((p) => !heads.has(p));
    expect(dangling, "a pointer whose note is gone is reasoning stripped by another name").toEqual([]);
    expect(commentLinesPlusNotes(FN, NOTES)).toBeGreaterThan(2_000);
  });

  it("keeps the file readable as source, not as a minified artifact", () => {
    // Every blank line vanished in the same rewrite. Alone it is cosmetic;
    // together with the comment count it identifies the cause precisely.
    const blankLines = FN.split("\n").filter((l) => l.trim() === "").length;
    expect(blankLines, "no blank lines at all is a machine's formatting, not a person's").toBeGreaterThan(20);
  });
});

function commentLinesPlusNotes(fn: string, notes: string): number {
  const inFn = fn.split("\n").filter((l) => /^\s*(\/\/|\/\*|\*)/.test(l)).length;
  const inNotes = notes.split("\n").filter((l) => l.trim() !== "" && !l.startsWith("#")).length;
  return inFn + inNotes;
}
