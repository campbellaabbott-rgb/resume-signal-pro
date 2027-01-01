// @vitest-environment node
/**
 * MORE REAL JOBS JOIN FROM EMPLOYERS' OWN BOARDS (job-board 2026-09-09.115; src/test/fixtures/board-1221-more-jobs.json).
 *
 * Owner, 2026-12-20: "Can we try doing a search and adding more jobs". Every board was found by a web search, a
 * JazzHR sitemap read or a name read on Greenhouse and Ashby; its feed was read once on 2026-12-21, robots first;
 * and it is appended after .113's last board, so no board's place moves. Each carries a job its employer dated in the last
 * 30 days, or, where the feed carries no date (JazzHR), a sampled posting page that does.
 */
import { describe, expect, it } from "vitest";
import { JOB_SOURCES as LIVE_SOURCES } from "../../supabase/functions/job-board/sources";
import { JOB_SOURCES as LIVE_COPY } from "../../supabase/functions/layoff-filings/board-sources";
import { M115, as113 } from "./helpers/board-115-more";
import { as115 } from "./helpers/board-116-more";

/** The catalogue .115 describes: .119's appends (helpers/board-116-more.ts) are undone. */
const JOB_SOURCES = as115(as121(as122(as123(as124(as126(as127(as128(LIVE_SOURCES))))))));
const COPY = as115(as121(as122(as123(as124(as126(as127(as128(LIVE_COPY))))))));
import { M112 } from "./helpers/board-112-more";
import { as121 } from "./board-1230/as121";
import { as122 } from "./board-1230/as122";
import { as123 } from "./board-1230/as123";
import { as124 } from "./board-1230/as124";
import { as126 } from "./board-1230/as126";
import { as127 } from "./board-1230/as127";
import { as128 } from "./board-1230/as128";

type Board = { source: string; token: string; name: string; host?: string; agency?: boolean };
const key = (s: { source: string; token: string }) => `${s.source}:${s.token}`;
const KEYS = JOB_SOURCES.map(key);
const HAS = new Set(KEYS);
/** The owner's list for growth: Ashby by OD14(b), the rest CLEAR. */
const CLEAR = new Set(["greenhouse", "lever", "ashby", "workable", "teamtailor", "personio", "recruitee", "pinpoint", "jazzhr"]);
const BY_KEY = new Map((JOB_SOURCES as Board[]).map((s) => [key(s), s]));

describe(".115 is .113 plus the fixture", () => {
  it("only appends, after .113's last board, and no key twice", () => {
    expect(M115.build).toBe("2026-09-09.115");
    expect(M115.base.catalogSize).toBe(M112.catalogue.after);
    expect(JOB_SOURCES.length).toBe(M115.catalogue.after);
    expect(M115.catalogue.after - M115.catalogue.before).toBe(M115.appended.length);
    expect(key(as113(JOB_SOURCES).at(-1)!)).toBe(M115.base.appendedAfter);
    expect(HAS.size).toBe(KEYS.length);
  });

  it("each append sits on an allowed vendor under the fixture's name, host and agency label", () => {
    for (const a of M115.appended) {
      const s = BY_KEY.get(a.key)!;
      expect(s.name, a.key).toBe(a.name);
      expect(CLEAR.has(s.source), a.key).toBe(true);
      expect(s.host, a.key).toBe(a.host);
      expect(Boolean(s.agency), `${a.key}'s agency label`).toBe(Boolean(a.agency));
      expect(a.nameEvidence, a.key).toMatch(/https:\/\//);
    }
  });

  it("each append had a job dated in the 30 days before it was read", () => {
    const since = new Date(Date.parse(M115.readOn) - 30 * 86400000).toISOString().slice(0, 10);
    for (const a of M115.appended) {
      expect(a.total, a.key).toBeGreaterThan(0);
      if (a.inWindow === null) expect(a.sampled!.some((d) => d >= since), `${a.key}: ${a.sampled}`).toBe(true);
      else expect(a.inWindow, a.key).toBeGreaterThan(0);
    }
  });

  it("no append prints a name, or carries a token, that another board has", () => {
    const names = new Map<string, string[]>(), tokens = new Map<string, string[]>();
    const put = (m: Map<string, string[]>, k: string, v: string) => m.set(k, [...(m.get(k) ?? []), v]);
    for (const s of JOB_SOURCES) { put(names, s.name.toLowerCase(), key(s)); put(tokens, s.token.toLowerCase(), key(s)); }
    for (const a of M115.appended) {
      expect(names.get(a.name.toLowerCase()), a.name).toEqual([a.key]);
      expect(tokens.get(a.key.slice(a.key.indexOf(":") + 1).toLowerCase()), a.key).toEqual([a.key]);
    }
  });

  it("a North America Teamtailor site is read at its own .na host", () => {
    const na = M115.appended.filter((a) => a.key.startsWith("teamtailor:"));
    expect(na.length).toBeGreaterThan(0);
    for (const a of na) expect(a.host, a.key).toBe(`${a.key.slice("teamtailor:".length)}.na.teamtailor.com`);
  });

  it("nothing held back is catalogued, and layoff-filings carries the same catalogue", () => {
    for (const n of M115.notAdded) expect(HAS.has(n.key), n.key).toBe(false);
    expect(COPY.map(key)).toEqual(KEYS);
  });
});
