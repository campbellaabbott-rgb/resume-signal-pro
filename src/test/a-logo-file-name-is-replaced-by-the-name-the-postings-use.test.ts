// @vitest-environment node
/**
 * A LOGO FILE'S NAME IS REPLACED BY THE NAME THE POSTINGS USE (result-quality round, 2026-12-08).
 *
 * Read live through the connector on 2026-12-08: an Austin insurer's postings served under the employer
 * "merged" (its ADP logo file), a New York nonprofit's under "CASES Gold+Coral+Burgundy BurgundyText", a
 * Brooklyn agency's under "ILA full o l", and Universal Music Group's, GoHealth Urgent Care's and Micronesian
 * Legal Services Corporation's under their tenant codes "Umusic", "Gohealthuc" and "Mlscnet". The site's name
 * gate already printed no employer for a caption; the connector and the API printed the caption.
 *
 * Nothing here guesses a name. Each of the 42 boards renamed in sources.ts takes the name its own postings use,
 * read live through the board's list snippets, by one of three rules: two postings name the employer; one
 * posting names it and the logo caption carries the same name; or one posting states it outright ("At Texas
 * Windstorm Insurance Association (TWIA), we're looking for"). The words are in the fixture beside each name.
 * A board whose postings never name it keeps its stored name (65 captions, 17 file names and one fragment
 * remain); the name-sync lane renames stored rows because NAME_SYNC_VERSION moved to 8.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { JOB_SOURCES } from "../../supabase/functions/job-board/sources";
import { REFUSALS_OF_THE_TEXT, repairEmployerName, unpublishableNameReason } from "../../scripts/prerender-names.mjs";
import { codeOf } from "./helpers/strip-comments";

type Rename = { source: string; token: string; old: string; new: string; evidence: string };
const FIXTURE = JSON.parse(readFileSync(resolve(__dirname, "fixtures/result-quality-2026-12-08.json"), "utf8")) as { renames: Rename[] };
const RENAMES = FIXTURE.renames;
const INDEX = codeOf(readFileSync(resolve(__dirname, "../../supabase/functions/job-board/index.ts"), "utf8"));
const catalogue = new Map(JOB_SOURCES.map((s) => [`${s.source}:${s.token}`, s.name]));
const refusedAsText = (name: string, token: string) => {
  const r = unpublishableNameReason(repairEmployerName(name, { token }).name);
  return !!r && REFUSALS_OF_THE_TEXT.has(r);
};
/** A tenant code title-cased: the name is the token's first segment and nothing else. */
const tenantCode = (name: string, token: string) => name.toLowerCase() === token.split("~")[0].toLowerCase();

describe("the names the report saw", () => {
  it.each([
    ["adp:5a22940c-3629-44d9-813a-0ccee8ac9aac", "Texas Windstorm Insurance Association"],
    ["adp:566efbd3-0446-4f82-a192-39a723b842bb", "CASES"],
    ["adp:fa5245a3-6e5a-44a5-80b6-8f47bd9b94c6", "ILA"],
    ["workday:umusic~wd5~UMGUS", "Universal Music Group"],
    ["workday:umusic~wd5~UMGUK", "Universal Music Group"],
    ["workday:gohealthuc~wd12~External", "GoHealth Urgent Care"],
    ["bamboohr:mlscnet", "Micronesian Legal Services Corporation"],
  ])("%s is %s", (board, name) => {
    expect(catalogue.get(board)).toBe(name);
  });
});

describe("every rename rests on the postings' own words", () => {
  it("42 boards, each in the catalogue under its new name", () => {
    expect(RENAMES.length).toBe(42);
    for (const r of RENAMES) expect(catalogue.get(`${r.source}:${r.token}`), r.token).toBe(r.new);
  });

  it("each old name was a caption, a file name, a fragment, a web address or a tenant code, and each new one passes the gate", () => {
    for (const r of RENAMES) {
      const junk = refusedAsText(r.old, r.token) || tenantCode(r.old, r.token) || /^[a-z]+$/.test(r.old) || /\s[Cc]ropped(?:\s|$)/.test(r.old) || /(?:^|\s)[a-z](?=\s|$).*\s[a-z]$/.test(r.old);
      expect(junk, `${r.token}: ${r.old}`).toBe(true);
      expect(unpublishableNameReason(r.new), `${r.token}: ${r.new}`).toBeNull();
    }
  });

  it("each names the words it was read from, and a single posting counts only beside the caption or as a plain statement", () => {
    for (const r of RENAMES) {
      expect(r.evidence, r.token).toMatch(/\d+ postings?|the same/);
      if (/^1 posting/.test(r.evidence)) expect(r.evidence, r.token).toMatch(/caption head|explicit/);
    }
  });

  it("no new name is another employer's catalogue name", () => {
    const renamed = new Set(RENAMES.map((r) => `${r.source}:${r.token}`));
    const others = new Map<string, string>();
    for (const s of JOB_SOURCES) if (!renamed.has(`${s.source}:${s.token}`)) others.set(s.name.trim().toLowerCase(), `${s.source}:${s.token}`);
    for (const r of RENAMES) expect(others.get(r.new.toLowerCase()), r.new).toBeUndefined();
  });

  it("the name-sync lane walks every board again, so the stored rows take the new names", () => {
    // 8 shipped these renames; a later rename round moves it on (.123: 9), which walks every board again too.
    expect(Number(/const NAME_SYNC_VERSION = (\d+);/.exec(INDEX)?.[1])).toBeGreaterThanOrEqual(8);
  });
});
