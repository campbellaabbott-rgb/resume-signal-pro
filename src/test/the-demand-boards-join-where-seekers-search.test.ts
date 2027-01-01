// @vitest-environment node
/**
 * THE DEMAND BOARDS JOIN WHERE SEEKERS SEARCH (job-board 2026-09-09.111; src/test/fixtures/board-1219-demand-adds.json).
 *
 * Owner, 2026-12-19: "make sure our data is fresh and that we're adding new jobs referencing the jobs search data
 * I gave you". The 30-day search record names Chicago IL (32), Colorado (17) and Austin TX (12), and nurse,
 * warehouse and customer service. Every employer of those roles in those places was traced to its own careers
 * site; nearly all hospital systems run Workday, Oracle, iCIMS, Taleo or Phenom, so they wait for counsel (OD17)
 * and are listed in the fixture's notAdded, not catalogued. What the rules allow:
 *
 *  - Arrive Logistics (Austin 27, Chicago 22) left Lever for Greenhouse; its Lever board answers [] and the
 *    board served 0 rows from it. Repointed in place; lever:arrivelogistics joins RETIRED_TWIN_KEYS because the
 *    token stays carried by another vendor.
 *  - Ibotta (Denver) left Workday for Ashby; the board served 0 rows from ibotta~wd1~Ibotta. Repointed in place;
 *    the token changes, so the orphan prune takes the old rows and no twin key is needed.
 *  - SpotHero (Chicago) is appended after .104's last board, so no board's place moves.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { JOB_SOURCES as LIVE_SOURCES } from "../../supabase/functions/job-board/sources";
import { JOB_SOURCES as COPY } from "../../supabase/functions/layoff-filings/board-sources";
import { codeOf } from "./helpers/strip-comments";
import { M111, as110 } from "./helpers/board-111-demand";
import { as111, twins111 } from "./helpers/board-112-more";
import { as121 } from "./board-1230/as121";
import { as122, twins122 } from "./board-1230/as122";
import { as123, twins123 } from "./board-1230/as123";
import { as124 } from "./board-1230/as124";
import { as126 } from "./board-1230/as126";
import { as127 } from "./board-1230/as127";
import { as128 } from "./board-1230/as128";

const ROOT = resolve(__dirname, "../..");
const INDEX = codeOf(readFileSync(resolve(ROOT, "supabase/functions/job-board/index.ts"), "utf8"));
const key = (s: { source: string; token: string }) => `${s.source}:${s.token}`;
/** The catalogue as .111 left it: .112's more-employers adds undone (helpers/board-112-more.ts). */
const JOB_SOURCES = as111(as121(as122(as123(as124(as126(as127(as128(LIVE_SOURCES))))))));
const KEYS = JOB_SOURCES.map(key);
const HAS = new Set(KEYS);
const TWINS = twins111(twins122(twins123(JSON.parse(`[${/const RETIRED_TWIN_KEYS: readonly string\[\] = \[([^\]]*)\];/.exec(INDEX)?.[1] ?? ""}]`) as string[])));
const CLEAR = new Set(["greenhouse", "ashby", "workable", "teamtailor", "personio"]);

describe(".111 is .110 plus the fixture", () => {
  it("44,191 boards: .110's 44,190 and one append, no key twice", () => {
    expect(JOB_SOURCES.length).toBe(M111.catalogue.after);
    expect(as110(JOB_SOURCES)).toHaveLength(M111.base.catalogSize);
    expect(as110(JOB_SOURCES).at(-1) && key(as110(JOB_SOURCES).at(-1)!)).toBe(M111.base.appendedAfter);
    expect(HAS.size).toBe(KEYS.length);
  });

  it("the append is last, under its own name, on a vendor that needs nobody's permission", () => {
    expect(KEYS.slice(-M111.appended.length)).toEqual(M111.appended.map((a) => a.key));
    for (const a of M111.appended) {
      const s = JOB_SOURCES.find((b) => key(b) === a.key)!;
      expect(s.name).toBe(a.name);
      expect(CLEAR.has(s.source), a.key).toBe(true);
      expect(a.inWindow, `${a.key} lists a role inside the 30-day window`).toBeGreaterThan(0);
    }
  });

  it("each repoint sits at its old board's place, under its old name, and the old key is gone", () => {
    const old = as110(JOB_SOURCES);
    for (const r of M111.repointed) {
      const i = KEYS.indexOf(r.to);
      expect(i, r.to).toBeGreaterThanOrEqual(0);
      expect(key(old[i])).toBe(r.from);
      expect(JOB_SOURCES[i].name).toBe(r.name);
      expect(HAS.has(r.from), `${r.from} is still carried`).toBe(false);
      expect(CLEAR.has(JOB_SOURCES[i].source), r.to).toBe(true);
    }
  });

  it("a repoint whose token another vendor keeps leaves by its twin key; one whose token changed needs none", () => {
    expect(TWINS.slice(-M111.retiredTwinKeysAdded.length)).toEqual(M111.retiredTwinKeysAdded);
    const tokens = new Set(JOB_SOURCES.map((s) => s.token));
    for (const r of M111.repointed) {
      const tk = r.from.slice(r.from.indexOf(":") + 1);
      expect(tokens.has(tk), r.from).toBe(r.twinKey);
      expect(TWINS.includes(r.from), r.from).toBe(r.twinKey);
    }
  });

  it("nothing the fixture holds back is catalogued: the counsel-gated hospitals wait for the owner", () => {
    for (const n of M111.notAdded) expect(HAS.has(n.key), n.key).toBe(false);
    expect(M111.notAdded.map((n) => n.key)).toContain("workday:aah~wd115~External");
  });

  it("layoff-filings carries the same catalogue", () => {
    expect(COPY.map(key)).toEqual(LIVE_SOURCES.map(key));
  });
});
