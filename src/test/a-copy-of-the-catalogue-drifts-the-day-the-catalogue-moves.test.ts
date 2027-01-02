import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * A COPY OF THE CATALOGUE DRIFTS THE DAY THE CATALOGUE MOVES.
 *
 * The layoff-filings function writes the mirror of board names the layoff
 * matcher compares against, built from the same catalogue job-board serves
 * (sources.ts) and the same facet second names (employer-aliases.ts). It was
 * written to import both from ../job-board/. The deploy on 2026-09-21 could
 * not: the platform uploads one function's folder (plus _shared), so a
 * ../job-board import does not resolve at bundle time, and the deploy runner
 * answered by COPYING both files into layoff-filings/ as board-sources.ts and
 * board-employer-aliases.ts — plain files, mode 100644, though the comment it
 * wrote calls them symlinks.
 *
 * A copy is correct on the day it is made and wrong the day the original
 * moves. The catalogue moves with every census merge. A stale copy fails
 * silently in both directions: a board added to job-board never enters the
 * mirror (its filings match nothing), and a board removed from job-board keeps
 * its mirror row (the prune only drops what a run did not see, and a stale
 * copy still sees it). Nothing in the pipeline would say so — the matcher
 * would report its counts, the partition would refresh, the reader would
 * answer null rows, all with a straight face.
 *
 * WHAT THIS GUARDS. Both copies are byte-identical to their originals. When
 * this fails, the fix is the copy, never an edit to the copy:
 *
 *   cp supabase/functions/job-board/sources.ts          supabase/functions/layoff-filings/board-sources.ts
 *   cp supabase/functions/job-board/employer-aliases.ts supabase/functions/layoff-filings/board-employer-aliases.ts
 *
 * and mirror-catalogue.ts must keep importing the copies, not ../job-board,
 * or the next deploy forks them again. Buffer equality, not string equality:
 * an encoding difference is a difference.
 */

const ROOT = resolve(__dirname, "../..");
const FN = resolve(ROOT, "supabase/functions");

const PAIRS: Array<[original: string, copy: string]> = [
  ["job-board/sources.ts", "layoff-filings/board-sources.ts"],
  ["job-board/employer-aliases.ts", "layoff-filings/board-employer-aliases.ts"],
];

// job-alerts mails in the saved-search digest's words (deploy 2026-12-14: same
// bundling limit). Kept apart from PAIRS, which the layoff-filings pin hashes.
const DIGEST_PAIRS: Array<[original: string, copy: string]> = [
  ["send-search-digest/copy.ts", "job-alerts/digest-copy.ts"],
  ["send-search-digest/posted.ts", "job-alerts/digest-posted.ts"],
];

describe("a copy of the catalogue drifts the day the catalogue moves", () => {
  for (const [original, copy] of PAIRS) {
    it(`${copy} is byte-identical to ${original}`, () => {
      const a = readFileSync(resolve(FN, original));
      const b = readFileSync(resolve(FN, copy));
      expect(
        a.equals(b),
        `${copy} (${b.length} bytes) has drifted from ${original} (${a.length} bytes); ` +
          `run: cp supabase/functions/${original} supabase/functions/${copy}`,
      ).toBe(true);
    });
  }

  it("mirror-catalogue.ts imports the copies, not ../job-board (which the deploy cannot bundle)", () => {
    const src = readFileSync(resolve(FN, "layoff-filings/mirror-catalogue.ts"), "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    expect(src).toMatch(/from\s+"\.\/board-sources\.ts"/);
    expect(src).toMatch(/from\s+"\.\/board-employer-aliases\.ts"/);
    expect(src, "a ../job-board import in the function breaks the deploy bundle").not.toMatch(/from\s+"\.\.\/job-board\//);
  });

  /**
   * THE COPY AND THE BUILD THAT SHIPS IT MOVE TOGETHER (S8-124). A copy kept
   * byte-identical in the repo is still stale in production until
   * layoff-filings is redeployed, and the deploy ledger lists a function for
   * redeploy only when its build string moves. On 2026-09-27 the copy moved
   * (4293a792) under a BUILD_VERSION set on 09-25, so nothing could say the
   * deployed mirror was the old catalogue. Pinned like build-version-guard pins
   * job-board's: when the copy changes, bump BUILD_VERSION and both values here.
   */
  it("the catalogue copy and layoff-filings' BUILD_VERSION are pinned together", () => {
    const { createHash } = require("node:crypto") as typeof import("node:crypto");
    const h = createHash("sha256");
    for (const [, copy] of PAIRS) h.update(readFileSync(resolve(FN, copy)));
    const copyHash = h.digest("hex").slice(0, 16);
    const version = /export const BUILD_VERSION = "([^"]+)"/.exec(readFileSync(resolve(FN, "layoff-filings/index.ts"), "utf8"))?.[1];
    // 2026-12-30.6: board .127 (free jobs search R6) appends 356 boards to the copy.
    // 2026-12-30.7: board .128 (free jobs search R7): the copy gains `board` and appends 16 boards.
    // 2027-01-01.1: board .135 (room): the copy spells its field separators as the escape \v again; same boards.
    // 2027-01-01.2: board .137 (free jobs search R12; was 2026-12-30.8 on .133) appends 204 boards to the copy in the \v form.
    // 2027-01-01.3: board .138 (free jobs search R13) appends 69 boards to the copy.
    // 2027-01-01.4: board .139 (free jobs search R14) appends 117 boards to the copy.
    const PINNED = { copyHash: "18b5458049be701d", version: "2027-01-01.4" };
    expect(
      { copyHash, version },
      copyHash !== PINNED.copyHash && version === PINNED.version
        ? "the catalogue copy changed and layoff-filings' BUILD_VERSION did not: bump it, so the deploy ledger lists layoff-filings for redeploy, then update PINNED"
        : "update PINNED to the copy's hash and the BUILD_VERSION that ships it",
    ).toEqual(PINNED);
  });

  /**
   * EVERY FILE THE FUNCTION DEPLOYS MOVES WITH ITS BUILD (board .103 review,
   * 2026-11-18). The pin above hashes only the two copies. The .103 merge
   * added one comment line to layoff-filings/index.ts under the lane's stamp
   * 2026-11-17.1, so the lane's tip and the integration shipped two bundles
   * under one build string, which deploy-ledger.mjs --against refuses (exit 3)
   * but which no test saw. The ledger counts every file in the function's
   * folder, comments included, so this pin does too: when it fails with the
   * bump message, bump BUILD_VERSION, then update both values.
   */
  it("every file in layoff-filings' folder and its BUILD_VERSION are pinned together", () => {
    const { createHash } = require("node:crypto") as typeof import("node:crypto");
    const { readdirSync, statSync } = require("node:fs") as typeof import("node:fs");
    const dir = resolve(FN, "layoff-filings");
    const files: string[] = [];
    const walk = (rel: string) => {
      for (const name of readdirSync(resolve(dir, rel)).sort()) {
        const p = rel ? `${rel}/${name}` : name;
        if (statSync(resolve(dir, p)).isDirectory()) walk(p);
        else files.push(p);
      }
    };
    walk("");
    const h = createHash("sha256");
    for (const p of files) h.update(p).update("\0").update(readFileSync(resolve(dir, p))).update("\0");
    const folderHash = h.digest("hex").slice(0, 16);
    const version = /export const BUILD_VERSION = "([^"]+)"/.exec(readFileSync(resolve(dir, "index.ts"), "utf8"))?.[1];
    expect(files.length, "the walk found the function's files").toBeGreaterThan(10);
    // 2026-12-30.6: board .127 (free jobs search R6): the catalogue copy and index.ts's BUILD_VERSION note.
    // 2026-12-30.7: board .128 (free jobs search R7): the catalogue copy and index.ts's BUILD_VERSION note.
    // 2027-01-01.1: board .135 (room): the catalogue copy and index.ts's BUILD_VERSION note.
    // 2027-01-01.2: board .137 (free jobs search R12): the catalogue copy and index.ts's BUILD_VERSION note.
    // 2027-01-01.3: board .138 (free jobs search R13): the catalogue copy and index.ts's BUILD_VERSION note.
    // 2027-01-01.4: board .139 (free jobs search R14): the catalogue copy and index.ts's BUILD_VERSION note.
    const PINNED = { folderHash: "01aa916b1529cf3a", version: "2027-01-01.4" };
    expect(
      { folderHash, version },
      folderHash !== PINNED.folderHash && version === PINNED.version
        ? "a file in layoff-filings/ changed and its BUILD_VERSION did not: bump it, so no two bundles ship under one build string, then update PINNED"
        : "update PINNED to the folder's hash and the BUILD_VERSION that ships it",
    ).toEqual(PINNED);
  });

  it("the copies are files the deploy can upload, not symlinks pointing outside the folder", () => {
    // A symlink to ../job-board would leave the folder the platform uploads;
    // readFileSync follows links, so check the link itself.
    const { lstatSync } = require("node:fs") as typeof import("node:fs");
    for (const [, copy] of PAIRS) {
      expect(lstatSync(resolve(FN, copy)).isSymbolicLink(), `${copy} must be a regular file`).toBe(false);
    }
  });

  for (const [original, copy] of DIGEST_PAIRS) {
    it(`${copy} is byte-identical to ${original}`, () => {
      expect(readFileSync(resolve(FN, original)).equals(readFileSync(resolve(FN, copy))), `run: cp supabase/functions/${original} supabase/functions/${copy}`).toBe(true);
    });
  }

  it("job-alerts imports its digest copies, not ../send-search-digest (which the deploy cannot bundle)", () => {
    const src = readFileSync(resolve(FN, "job-alerts/index.ts"), "utf8");
    expect(src).toMatch(/from "\.\/digest-copy\.ts"/);
    expect(src).toMatch(/from "\.\/digest-posted\.ts"/);
    expect(src).not.toMatch(/from "\.\.\/send-search-digest\//);
  });
});
