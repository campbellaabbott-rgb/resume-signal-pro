// @vitest-environment node
/**
 * FOUR SMALL FREE BOARDS JOIN AFTER .119 (job-board 2026-09-09.121; src/test/fixtures/board-1229-free-jobs.json).
 *
 * Owner, 2026-12-29: "We need to add more jobs. Do 5 rounds to see which jobs we can add for free". The round-1
 * census named seven small boards on CLEAR vendors; each was read once on 2026-12-30. Four hold at least 3 postings
 * with one dated in the last 30 days and are appended after .119's last board, so no board's place moves; the other
 * three have nothing the 30-day fence would serve and are held back with that reason.
 */
import { describe, expect, it } from "vitest";
import { JOB_SOURCES as LIVE_SOURCES } from "../../../supabase/functions/job-board/sources";
import { JOB_SOURCES as LIVE_COPY } from "../../../supabase/functions/layoff-filings/board-sources";
import { M121, as119 } from "../helpers/board-1229-free";
import { M119 } from "../helpers/board-116-more";
import { as121 } from "../board-1230/as121";
import { as122 } from "../board-1230/as122";
import { as123 } from "../board-1230/as123";
import { as124 } from "../board-1230/as124";
import { as126 } from "../board-1230/as126";
import { as127 } from "../board-1230/as127";
import { as128 } from "../board-1230/as128";

/** The catalogue .121 describes: .122's one append (Parkland Health, src/test/board-1230/) is undone. */
const JOB_SOURCES = as121(as122(as123(as124(as126(as127(as128(LIVE_SOURCES)))))));
const COPY = as121(as122(as123(as124(as126(as127(as128(LIVE_COPY)))))));

type Board = { source: string; token: string; name: string; host?: string; agency?: boolean };
const key = (s: { source: string; token: string }) => `${s.source}:${s.token}`;
const KEYS = JOB_SOURCES.map(key);
const HAS = new Set(KEYS);
const CLEAR = new Set(["greenhouse", "ashby", "teamtailor", "personio", "workable", "lever", "usajobs"]);
const BY_KEY = new Map((JOB_SOURCES as Board[]).map((s) => [key(s), s]));

describe(".121 is .119 plus the fixture", () => {
  it("only appends, after .119's last board, and no key twice", () => {
    expect(M121.build).toBe("2026-09-09.121");
    expect(M121.base.catalogSize).toBe(M119.catalogue.after);
    expect(JOB_SOURCES.length).toBe(M121.catalogue.after);
    expect(M121.catalogue.after - M121.catalogue.before).toBe(M121.appended.length);
    expect(key(as119(JOB_SOURCES).at(-1)!)).toBe(M121.base.appendedAfter);
    expect(key(as119(JOB_SOURCES).at(-1)!)).toBe(M119.appended.at(-1)!.key);
    expect(HAS.size).toBe(KEYS.length);
  });

  it("each append sits on a CLEAR vendor under the fixture's name and agency label, with no host override", () => {
    for (const a of M121.appended) {
      const s = BY_KEY.get(a.key)!;
      expect(s, a.key).toBeDefined();
      expect(s.name, a.key).toBe(a.name);
      expect(CLEAR.has(s.source), a.key).toBe(true);
      expect(s.host, a.key).toBeUndefined();
      expect(Boolean(s.agency), `${a.key}'s agency label`).toBe(Boolean(a.agency));
      expect(a.nameEvidence, a.key).toMatch(/https:\/\//);
    }
  });

  it("each append had at least 3 postings and one dated in the 30 days before it was read", () => {
    for (const a of M121.appended) {
      expect(a.total, a.key).toBeGreaterThanOrEqual(3);
      expect(a.inWindow, a.key).toBeGreaterThan(0);
      expect(a.inWindow, a.key).toBeLessThanOrEqual(a.total);
      const days = (Date.parse(M121.readOn) - Date.parse(a.newest)) / 86_400_000;
      expect(days, a.key).toBeLessThanOrEqual(30);
    }
  });

  it("no append prints a name, or carries a token (case-insensitive), that another board has", () => {
    const names = new Map<string, string[]>(), tokens = new Map<string, string[]>();
    const put = (m: Map<string, string[]>, k: string, v: string) => m.set(k, [...(m.get(k) ?? []), v]);
    for (const s of JOB_SOURCES) { put(names, s.name.toLowerCase(), key(s)); put(tokens, s.token.toLowerCase(), key(s)); }
    for (const a of M121.appended) {
      expect(names.get(a.name.toLowerCase()), a.name).toEqual([a.key]);
      expect(tokens.get(a.key.slice(a.key.indexOf(":") + 1).toLowerCase()), a.key).toEqual([a.key]);
    }
  });

  it("the recruiter for clients carries the agency label, and the employers do not", () => {
    expect(M121.appended.filter((a) => a.agency).map((a) => a.key)).toEqual(["lever:cogentanalytics"]);
    expect(BY_KEY.get("greenhouse:optimalcare-evergreen")?.agency).toBeUndefined();
  });

  it("the three held back had nothing in the window, are not catalogued, and layoff-filings carries the same catalogue", () => {
    expect(M121.notAdded.map((n) => n.key).sort()).toEqual(["greenhouse:serenehomenursingagency", "lever:linkrehabwellness", "lever:scismic"]);
    for (const n of M121.notAdded) {
      expect(HAS.has(n.key), n.key).toBe(false);
      expect(n.why, n.key).toMatch(/none dated in the 30 days/);
    }
    expect(COPY.map(key)).toEqual(KEYS);
  });
});
